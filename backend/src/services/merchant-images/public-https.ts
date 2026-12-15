import { lookup } from "node:dns/promises";
import { request } from "node:https";
import { BlockList, isIP } from "node:net";
import { checkServerIdentity } from "node:tls";
import type { IncomingHttpHeaders } from "node:http";
import { publicHttps } from "./policy.mjs";

const excluded = new BlockList();
for (const [network, bits] of [
  ["0.0.0.0", 8], ["10.0.0.0", 8], ["100.64.0.0", 10], ["127.0.0.0", 8],
  ["169.254.0.0", 16], ["172.16.0.0", 12], ["192.0.0.0", 24], ["192.0.2.0", 24],
  ["192.88.99.0", 24], ["192.168.0.0", 16], ["198.18.0.0", 15], ["198.51.100.0", 24],
  ["203.0.113.0", 24], ["224.0.0.0", 4], ["240.0.0.0", 4],
] as const) {
  excluded.addSubnet(network, bits, "ipv4");
}
for (const [network, bits] of [
  ["2001::", 23], ["2001:db8::", 32], ["2002::", 16], ["3fff::", 20],
] as const) {
  excluded.addSubnet(network, bits, "ipv6");
}

export function isPublicAddress(address: string): boolean {
  const family = isIP(address);
  if (family === 4) return !excluded.check(address, "ipv4");
  // Global unicast allocations only. IPv4-mapped and private IPv6 ranges are outside this block.
  return family === 6 && /^[23][0-9a-f]{3}:/i.test(address) && !excluded.check(address, "ipv6");
}

export function publicWebsiteUrl(value: string | URL | null | undefined): URL | null {
  const url = publicHttps(value);
  if (!url || !url.hostname.includes(".") || isIP(url.hostname) ||
      url.hostname.endsWith(".") || /\.(?:localhost|local|internal|test|invalid|example|onion)$/i.test(url.hostname)) {
    return null;
  }
  return url;
}

export function sameWebsite(host: string, otherHost: string): boolean {
  return host.replace(/^www\./, "") === otherHost.replace(/^www\./, "");
}

class UnavailablePublicUrl extends Error {}

type PublicResponse = {
  url: URL;
  status: number;
  headers: IncomingHttpHeaders;
  body: string;
};

const REQUEST_TIMEOUT_MS = 8000;
const MAX_HTML_BYTES = 2 * 1024 * 1024;

export async function requestOnce(url: URL, method: "GET" | "HEAD", budget: AbortSignal): Promise<PublicResponse> {
  if (!publicWebsiteUrl(url)) throw new UnavailablePublicUrl("Invalid HTTPS destination");
  const signal = AbortSignal.any([budget, AbortSignal.timeout(REQUEST_TIMEOUT_MS)]);
  signal.throwIfAborted();
  const addresses = await new Promise<Array<{ address: string; family: number }>>((resolve, reject) => {
    const onAbort = () => reject(signal.reason);
    signal.addEventListener("abort", onAbort, { once: true });
    void lookup(url.hostname, { all: true }).then(resolve, reject)
      .finally(() => signal.removeEventListener("abort", onAbort));
  });
  if (!addresses.length || addresses.some(({ address }) => !isPublicAddress(address))) {
    throw new UnavailablePublicUrl("Destination is not publicly routable");
  }

  // Connect directly to a checked address so DNS cannot change between validation and connect.
  // Keep the original hostname for SNI, certificate validation, and virtual hosting.
  const { address } = addresses.find(({ family }) => family === 4) ?? addresses[0];
  return new Promise((resolve, reject) => {
    const req = request({
      protocol: "https:",
      hostname: address,
      servername: url.hostname,
      rejectUnauthorized: true,
      checkServerIdentity: (_hostname, certificate) => checkServerIdentity(url.hostname, certificate),
      path: url.pathname + url.search,
      method,
      agent: false,
      signal,
      headers: {
        Host: url.hostname,
        Accept: method === "HEAD" ? "image/*" : "text/html,application/xhtml+xml",
        "Accept-Encoding": "identity",
        "User-Agent": "SaveKaro/1.0 product-image lookup",
      },
    }, (res) => {
      const status = res.statusCode ?? 0;
      const headers = res.headers;
      const contentType = headers["content-type"] ?? "";
      if (method === "HEAD" || status < 200 || status >= 300 ||
          !/^(?:text\/html|application\/xhtml\+xml)(?:;|$)/i.test(contentType)) {
        res.destroy();
        resolve({ url, status, headers, body: "" });
        return;
      }

      if (Number(headers["content-length"]) > MAX_HTML_BYTES ||
          (headers["content-encoding"] && headers["content-encoding"] !== "identity")) {
        res.destroy();
        reject(new UnavailablePublicUrl("Unsupported page response"));
        return;
      }

      const chunks: Buffer[] = [];
      let size = 0;
      res.on("error", reject);
      res.on("data", (chunk: Buffer) => {
        size += chunk.length;
        if (size > MAX_HTML_BYTES) {
          res.destroy(new UnavailablePublicUrl("Product page exceeds response limit"));
        } else {
          chunks.push(chunk);
        }
      });
      res.on("end", () => resolve({ url, status, headers, body: Buffer.concat(chunks).toString("utf8") }));
    });
    req.on("error", reject);
    req.end();
  });
}

export async function requestPublicWebsite(
  url: URL,
  method: "GET" | "HEAD",
  budget: AbortSignal,
): Promise<PublicResponse | null> {
  let next = publicWebsiteUrl(url);
  for (let redirectCount = 0; next && redirectCount <= 2; redirectCount++) {
    let response: PublicResponse;
    try {
      response = await requestOnce(next, method, budget);
    } catch (error) {
      if (error instanceof UnavailablePublicUrl) return null;
      throw error;
    }
    if (response.status < 300 || response.status >= 400) return response;
    if (!response.headers.location) return null;
    try {
      const candidate = publicWebsiteUrl(new URL(response.headers.location, next));
      next = candidate && sameWebsite(url.hostname, candidate.hostname) ? candidate : null;
    } catch {
      return null;
    }
  }
  return null;
}

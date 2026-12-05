import { createServer } from "node:http";
import { readFile, stat } from "node:fs/promises";
import { extname, resolve, sep } from "node:path";
import { parseArgs } from "node:util";
import { publicHttps, sameDeal } from "./policy.mjs";

const { values } = parseArgs({
  options: {
    api: { type: "string", default: "http://127.0.0.1:3146" },
    port: { type: "string", default: "4146" },
    output: { type: "string", default: ".preview/capture" },
    web: { type: "string", default: "frontend/dist" },
  },
});
const api = new URL(values.api);
if (!["127.0.0.1", "localhost"].includes(api.hostname)) {
  throw new Error("The preview requires a local SaveKaro API.");
}
const output = resolve(values.output);
const webRoot = resolve(values.web);
const prefix = "/__merchant-images";
const assetName = /^[a-f0-9]{24}\.png$/;
const mediaTypes = new Map(Object.entries({
  ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8", ".json": "application/json", ".png": "image/png",
  ".avif": "image/avif", ".webp": "image/webp", ".jpg": "image/jpeg",
  ".svg": "image/svg+xml", ".woff2": "font/woff2", ".webm": "video/webm", ".mp4": "video/mp4",
}));

async function captureRows() {
  const manifest = await readFile(resolve(output, "manifest.json"), "utf8")
    .then(JSON.parse).catch(() => ({ rows: [] }));
  const available = await Promise.all(manifest.rows.map(async (row) => {
    if (!assetName.test(row.asset || "")) return row;
    const file = await stat(resolve(output, "images", row.asset)).catch(() => null);
    if (file?.isFile()) return row;
    return { ...row, asset: null, reason: "capture-file-unavailable" };
  }));
  return new Map(available.map((row) => [row.id, row]));
}

function applyCapture(result, rows) {
  if (Array.isArray(result)) return result.map((item) => applyCapture(item, rows));
  if (!result || typeof result !== "object") return result;
  const row = rows.get(result.id);
  if (row?.asset && sameDeal(result, row)) {
    return { ...result, title: row.displayTitle, cleanTitle: row.displayTitle, imageUrl: `${prefix}/images/${row.asset}` };
  }
  return Object.fromEntries(Object.entries(result).map(([key, value]) => [key, applyCapture(value, rows)]));
}

function escape(value) {
  return String(value ?? "").replace(/[&<>"']/g, (char) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]);
}

function comparison(rows) {
  const card = (label, image, title) => `<div class="card"><div class="label">${label}</div>
    <div class="media">${image ? `<img src="${escape(image)}" loading="lazy" decoding="async" alt="" onerror="this.remove()"><span>Image unavailable</span>` : "<span>No deal image</span>"}</div>
    <p>${escape(title)}</p></div>`;
  const results = [...rows.values()];
  const captures = results.filter((row) => row.asset);
  const verified = results.filter((row) => row.reason === "current-image-verified");
  const retained = results.filter((row) => !row.asset && row.reason !== "current-image-verified");
  const renderRow = (row, label) => {
    const before = publicHttps(row.imageUrl)?.href;
    const after = row.asset ? `${prefix}/images/${row.asset}` : before;
    const title = row.cleanTitle || row.title;
    return `<article><h2><a href="/deal/${escape(encodeURIComponent(row.id))}">${escape(row.displayTitle || title)}</a></h2>
      <div class="pair">${card("Original", before, title)}${card(label, after, row.displayTitle || title)}</div></article>`;
  };
  return `<!doctype html><html lang="en"><meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1"><title>Deal image comparison</title>
    <style>
      *{box-sizing:border-box}body{margin:0;background:#f5f4f2;color:#1a1918;font:15px system-ui}
      main{max-width:1100px;margin:auto;padding:32px 16px 64px} h1{font-size:clamp(30px,5vw,52px);margin:12px 0}
      a{color:inherit} header{margin-bottom:30px} article{margin:18px 0;padding:16px;border-radius:20px;background:white}
      h2{margin:0 0 12px;font-size:16px} h2 a{display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;overflow:hidden}
      .pair{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px}
      .card{overflow:hidden;background:#f6f6f5;border-radius:12px;min-width:0}
      .label{padding:9px 12px;color:#524e4a;font-size:13px} .media{display:grid;place-items:center;height:clamp(130px,33vw,320px);background:#ecebe9}
      img{max-height:100%;max-width:100%;height:100%;width:100%;object-fit:contain;min-height:0}.media:has(img) span{display:none}
      p{margin:0;padding:12px;overflow-wrap:anywhere} header p{padding:0}
      details{margin-top:20px} summary{cursor:pointer;padding:10px 0;font-weight:600}
    </style><main><header><a href="/">Open SaveKaro</a><h1>Deal image comparison</h1>
    <p>${captures.length} product captures · ${verified.length} originals verified · ${results.length} deals checked</p></header>
    ${captures.map((row) => renderRow(row, "Merchant capture")).join("")}
    ${verified.length ? `<details><summary>Verified originals (${verified.length})</summary>
      ${verified.map((row) => renderRow(row, "Verified original")).join("")}</details>` : ""}
    ${retained.length ? `<details><summary>Other originals kept (${retained.length})</summary>
      ${retained.map((row) => renderRow(row, "Kept original")).join("")}</details>` : ""}
    </main></html>`;
}

function send(res, status, type, body) {
  res.writeHead(status, { "Content-Type": type, "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" });
  res.end(body);
}

async function sendFile(res, file) {
  const bytes = await readFile(file).catch(() => null);
  if (!bytes) return send(res, 404, "text/plain", "Missing preview file");
  send(res, 200, mediaTypes.get(extname(file)) || "application/octet-stream", bytes);
}

createServer(async (req, res) => {
  try {
    const url = new URL(req.url, "http://127.0.0.1");
    if (req.method !== "GET") {
      return send(res, 405, "application/json", '{"success":false,"error":"Read-only preview"}');
    }
    if (url.pathname === prefix || url.pathname === `${prefix}/`) {
      return send(res, 200, "text/html; charset=utf-8", comparison(await captureRows()));
    }
    if (url.pathname.startsWith(`${prefix}/images/`)) {
      const name = url.pathname.split("/").pop();
      const listed = [...(await captureRows()).values()].some((row) => row.asset === name);
      if (!listed) return send(res, 404, "text/plain", "Capture unavailable");
      return sendFile(res, resolve(output, "images", name));
    }
    if (url.pathname.startsWith("/api/") || url.pathname === "/health") {
      const isDeals = /^\/api\/(?:v1\/)?deals(?:\/|$)/.test(url.pathname);
      const isPublic = isDeals || /^\/api\/(?:v1\/)?categories(?:\/|$)/.test(url.pathname) ||
        /^\/api\/(?:v1\/)?comments(?:\/|$)/.test(url.pathname) || url.pathname === "/health";
      if (!isPublic) return send(res, 401, "application/json", '{"success":false,"error":"Guest preview"}');
      const target = new URL(api);
      target.pathname = url.pathname;
      target.search = url.search;
      const upstream = await fetch(target, { redirect: "error", signal: AbortSignal.timeout(10_000) });
      const data = await upstream.json();
      const body = upstream.ok && isDeals && req.headers["x-savekaro-original"] !== "1"
        ? applyCapture(data, await captureRows())
        : data;
      return send(res, upstream.status, "application/json", JSON.stringify(body));
    }
    const file = resolve(webRoot, `.${decodeURIComponent(url.pathname)}`);
    if (file.startsWith(webRoot + sep) && extname(file)) return sendFile(res, file);
    return sendFile(res, resolve(webRoot, "index.html"));
  } catch {
    send(res, 502, "application/json", '{"success":false,"error":"Preview request failed"}');
  }
}).listen(Number(values.port), "127.0.0.1", () => {
  console.log(`Read-only preview at http://127.0.0.1:${values.port}${prefix}/`);
});

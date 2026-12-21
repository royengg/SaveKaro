import { classifyDealDestination, type MerchantDestination } from "./policy.mjs";
import { publicWebsiteUrl } from "./public-https";

export type AutomaticImageDestination =
  | { kind: "myntra"; host: "www.myntra.com"; url: URL }
  | { kind: "gallery"; host: string; target: MerchantDestination }
  | { kind: "metadata"; host: string; url: URL };

export function classifyAutomaticImageDestination(
  deal: { title: string; productUrl: string },
): AutomaticImageDestination | { kind: "skip"; reason: string } {
  const target = classifyDealDestination(deal);
  if (target.store && target.store.host !== "www.myntra.com") {
    return { kind: "gallery", host: target.store.host, target };
  }
  if (!target.store && target.reason !== "unsupported-store" && target.reason !== "not-a-product-page") {
    return { kind: "skip", reason: target.reason };
  }

  const url = publicWebsiteUrl(deal.productUrl);
  if (!url) return { kind: "skip", reason: "unsupported-link" };
  if (["myntr.it", "myntra.onelink.me", "www.myntra.com", "myntra.com"].includes(url.hostname)) {
    return { kind: "myntra", host: "www.myntra.com", url };
  }
  return { kind: "metadata", host: url.hostname, url };
}

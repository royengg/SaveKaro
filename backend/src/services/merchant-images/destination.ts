import { classifyDealDestination, type MerchantDestination } from "./policy.mjs";
import { publicWebsiteUrl } from "./public-https";

export type AutomaticImageDestination =
  | { kind: "gallery"; host: string; target: MerchantDestination }
  | { kind: "metadata"; host: string; url: URL };

export function classifyAutomaticImageDestination(
  deal: { title: string; productUrl: string },
): AutomaticImageDestination | { kind: "skip"; reason: string } {
  const target = classifyDealDestination(deal);
  if (target.store) return { kind: "gallery", host: target.store.host, target };
  if (target.reason !== "unsupported-store" && target.reason !== "not-a-product-page") {
    return { kind: "skip", reason: target.reason };
  }

  const url = publicWebsiteUrl(deal.productUrl);
  if (!url) return { kind: "skip", reason: "unsupported-link" };
  return { kind: "metadata", host: url.hostname, url };
}

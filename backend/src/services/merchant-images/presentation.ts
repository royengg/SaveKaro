import { preferModernImageUrl } from "../../lib/image";
import { isMerchantImageHostEnabled } from "./config";
import { classifyDealDestination, displayTitle, publicHttps } from "./policy.mjs";

export const merchantImageSelect = {
  productUrl: true,
  originalTitle: true,
  originalImage: true,
  imageUrl: true,
  listingTitle: true,
  validUntil: true,
} as const;

interface ImageRecord {
  productUrl: string | null;
  originalTitle: string | null;
  originalImage: string | null;
  imageUrl: string | null;
  listingTitle: string | null;
  validUntil: Date | null;
}

interface DealImageFields {
  title: string;
  cleanTitle?: string | null;
  productUrl: string;
  imageUrl: string | null;
}

export function getMerchantImageOverride(deal: DealImageFields, image?: ImageRecord | null) {
  if (!image?.imageUrl || !image.listingTitle || !image.validUntil || image.validUntil.getTime() <= Date.now() ||
      deal.productUrl !== image.productUrl || deal.title !== image.originalTitle || deal.imageUrl !== image.originalImage) {
    return {};
  }

  const target = classifyDealDestination(deal);
  const url = publicHttps(image.imageUrl);
  if (!target.store || !isMerchantImageHostEnabled(target.store.host) || !url ||
      (url.hostname !== target.store.host && !target.store.media.includes(url.hostname))) {
    return {};
  }

  const title = displayTitle(deal, image.listingTitle);
  return {
    title,
    cleanTitle: title,
    imageUrl: url.href,
    originalImageUrl: preferModernImageUrl(deal.imageUrl),
  };
}

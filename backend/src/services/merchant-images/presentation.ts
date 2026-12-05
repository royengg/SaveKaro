import { preferModernImageUrl } from "../../lib/image";
import { classifyAutomaticImageDestination } from "./destination";
import { publicWebsiteUrl } from "./public-https";
import { displayTitle } from "./policy.mjs";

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

  const target = classifyAutomaticImageDestination(deal);
  const url = publicWebsiteUrl(image.imageUrl);
  if (target.kind === "skip" || !url) {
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

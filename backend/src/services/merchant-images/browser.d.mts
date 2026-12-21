import type { Browser } from "playwright-core";
import type { MerchantDestination } from "./policy.mjs";

export interface MerchantImageDiscovery {
  reason: string;
  blocked?: boolean;
  retryable?: boolean;
  listingTitle?: string;
  sourceImage?: string;
  dimensions?: { width: number; height: number };
  capture?: Buffer;
}

export function discoverMerchantImage(
  browser: Browser,
  target: MerchantDestination,
  deal: { region: string; imageUrl?: string | null },
  options?: { screenshot?: boolean },
): Promise<MerchantImageDiscovery>;

export function verifyMyntraGallery(
  browser: Browser,
  store: MerchantDestination["store"],
  listingTitle: string,
  images: string[],
  originalImage: string | null,
): Promise<MerchantImageDiscovery>;

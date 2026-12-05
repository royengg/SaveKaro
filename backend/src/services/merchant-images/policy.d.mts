export interface MerchantStore {
  name: string;
  host: string;
  path: RegExp;
  title: string;
  gallery?: string;
  media: string[];
}

export interface MerchantDestination {
  store: MerchantStore;
  id: string;
  url: URL;
}

interface SkippedDestination {
  reason: string;
  store?: undefined;
}

interface SourceDeal {
  title: string;
  cleanTitle?: string | null;
  productUrl: string;
  imageUrl?: string | null;
}

export function publicHttps(value: string | URL | null | undefined): URL | null;
export function classifyDestination(value: string | URL): MerchantDestination | SkippedDestination;
export function classifyDealDestination(deal: SourceDeal): MerchantDestination | SkippedDestination;
export function displayTitle(deal: SourceDeal, listingTitle: string): string;

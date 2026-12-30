import type { ComponentType } from "react";

let loadedDealDetail: ComponentType | null = null;
let loadedDealListing: ComponentType | null = null;

export const loadDealDetailRoute = () =>
  import("@/pages/DealDetail").then((module) => {
    loadedDealDetail = module.default;
    return module;
  });

export const loadDealListingRoute = () =>
  import("@/pages/DealListing").then((module) => {
    loadedDealListing = module.default;
    return module;
  });

export const getLoadedDealDetail = () => loadedDealDetail;
export const getLoadedDealListing = () => loadedDealListing;

let replacesServerDocument = false;
/** True while the page on screen is the one that took over from the server's HTML. */
export const isTakingOverDocument = () => replacesServerDocument;

const RETRY_DELAYS_MS = [1_000, 3_000, 10_000];

/** Resolves after the delay, or as soon as the browser reconnects. */
function waitToRetry(delayMs: number) {
  return new Promise<void>((resolve) => {
    const finish = () => {
      clearTimeout(timer);
      window.removeEventListener("online", finish);
      resolve();
    };
    const timer = setTimeout(finish, delayMs);
    window.addEventListener("online", finish);
  });
}

/**
 * Loads a page before React takes over its server-rendered document. Until then the visitor keeps
 * the server's content: a deal's title, price and store link, or a list of deals. Rejects if the
 * page cannot be loaded, and the server's content is then the page.
 */
export async function loadRouteForDocument(loadRoute: () => Promise<unknown>) {
  replacesServerDocument = true;
  for (const delay of RETRY_DELAYS_MS) {
    try {
      return await loadRoute();
    } catch {
      await waitToRetry(delay);
    }
  }
  return loadRoute();
}

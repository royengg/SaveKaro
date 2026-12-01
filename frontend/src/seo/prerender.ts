import { createElement } from "react";
import { prerender } from "react-dom/static";
import App from "@/App";
import { PageMetadataContext, SITE_URL, type PageMetadata } from "@/hooks/usePageMeta";

export { SITE_URL };
export { publicPaths } from "./paths";

export async function renderPage(path: string) {
  let metadata: PageMetadata | undefined;
  const errors: unknown[] = [];
  const collect = (value: PageMetadata) => { metadata = value; };
  const app = createElement<{ prerenderPath: string }>(App, { prerenderPath: path });
  const { prelude, postponed } = await prerender(
    createElement(PageMetadataContext.Provider, { value: collect }, app),
    {
      signal: AbortSignal.timeout(15_000),
      onError: (error) => { errors.push(error); },
    },
  );
  const body = await new Response(prelude).text();
  if (errors.length) throw new AggregateError(errors, `Could not render ${path}`);
  if (postponed) throw new Error(`Rendering did not finish for ${path}`);
  if (!metadata && path !== "/404.html") {
    throw new Error(`No metadata collected for ${path}`);
  }
  return { body, metadata };
}

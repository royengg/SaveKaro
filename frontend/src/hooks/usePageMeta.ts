import { createContext, useContext, useEffect, useLayoutEffect, useRef } from "react";
import { useLocation } from "react-router-dom";
import { publicPaths } from "@/seo/paths";

interface PageMetaOptions {
  title: string;
  description: string;
  canonicalPath?: string;
  type?: "website" | "article";
  image?: string | null;
  /** null when the server has not said yet: the current robots tag stays as it is. */
  indexable?: boolean | null;
  enabled?: boolean;
  lastUpdated?: string;
}

export const SITE_URL = (import.meta.env.VITE_SITE_URL || "https://savekaro.online").replace(/\/$/, "");

export interface PageMetadata {
  title: string;
  description: string;
  url: string;
  type: "website" | "article";
  lastUpdated?: string;
}

export const PageMetadataContext = createContext<((metadata: PageMetadata) => void) | null>(null);

function setMeta(attribute: "name" | "property", name: string, content: string) {
  const existing = document.head.querySelector<HTMLMetaElement>(`meta[${attribute}="${name}"]`);
  const meta = existing ?? document.createElement("meta");
  meta.setAttribute(attribute, name);
  meta.content = content;
  if (!existing) document.head.appendChild(meta);
}

function ensureLink(selector: string, create: () => HTMLLinkElement): HTMLLinkElement {
  const existing = document.head.querySelector<HTMLLinkElement>(selector);
  if (existing) {
    return existing;
  }

  const element = create();
  document.head.appendChild(element);
  return element;
}

function buildAbsoluteUrl(path: string): string {
  if (/^https?:\/\//i.test(path)) {
    return path;
  }

  const normalizedPath = path.startsWith("/") ? path : `/${path}`;
  return `${SITE_URL}${normalizedPath}`;
}

const ROBOTS = 'meta[name="robots"]';

function setIndexability(indexable: boolean) {
  const robots = document.head.querySelector<HTMLMetaElement>(ROBOTS);
  if (indexable) {
    robots?.remove();
  } else if (robots?.content.includes("noindex")) {
    // Keep the server's own directive.
    robots.removeAttribute("data-provisional");
  } else {
    setMeta("name", "robots", "noindex");
  }
}

/**
 * Between routes a page is noindex until it states its own decision. A page that could not load
 * has no decision, and a temporary failure is not a reason for noindex, so it drops that tag.
 * A noindex the server sent stays.
 */
export function clearProvisionalNoindex() {
  document.head.querySelector(`${ROBOTS}[data-provisional]`)?.remove();
}

export function ResetRouteMetadata() {
  const { pathname } = useLocation();
  const previousPath = useRef(pathname);

  useLayoutEffect(() => {
    if (pathname === previousPath.current) return;
    previousPath.current = pathname;
    document.title = "SaveKaro";
    document.head.querySelectorAll(
      '[data-page-schema], link[rel="canonical"], meta[name="description"], meta[property^="og:"], meta[name^="twitter:"]',
    ).forEach((element) => element.remove());
    setMeta("name", "robots", "noindex");
    document.head.querySelector(ROBOTS)?.setAttribute("data-provisional", "");
  }, [pathname]);

  return null;
}

export function usePageMeta({
  title,
  description,
  canonicalPath,
  type,
  image,
  indexable,
  enabled = true,
  lastUpdated,
}: PageMetaOptions) {
  const location = useLocation();
  const collectMetadata = useContext(PageMetadataContext);
  const pageTitle = title.includes("SaveKaro") ? title : `${title} | SaveKaro`;
  const path = location.pathname.replace(/\/+$/, "") || "/";
  const url = buildAbsoluteUrl(canonicalPath ?? path);
  const pageType = type ?? (path.startsWith("/guides/") ? "article" : "website");
  const isIndexable = indexable === undefined ? publicPaths.includes(canonicalPath ?? path) : indexable;
  const imageUrl = buildAbsoluteUrl(image || "/og-image.webp");

  if (enabled) collectMetadata?.({ title: pageTitle, description, url, type: pageType, lastUpdated });

  useEffect(() => {
    if (!enabled) return;
    document.title = pageTitle;
    if (isIndexable !== null) setIndexability(isIndexable);

    const canonicalLink = ensureLink('link[rel="canonical"]', () => {
      const link = document.createElement("link");
      link.rel = "canonical";
      return link;
    });
    canonicalLink.href = url;

    setMeta("name", "description", description);
    setMeta("property", "og:title", pageTitle);
    setMeta("property", "og:description", description);
    setMeta("property", "og:url", url);
    setMeta("property", "og:type", pageType);
    setMeta("property", "og:image", imageUrl);
    setMeta("property", "og:site_name", "SaveKaro");
    setMeta("name", "twitter:title", pageTitle);
    setMeta("name", "twitter:description", description);
    setMeta("name", "twitter:image", imageUrl);
    setMeta("name", "twitter:card", "summary_large_image");
  }, [description, enabled, imageUrl, isIndexable, pageTitle, pageType, url]);
}

export default usePageMeta;

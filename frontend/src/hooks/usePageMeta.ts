import { createContext, useContext, useEffect, useLayoutEffect, useRef } from "react";
import { useLocation } from "react-router-dom";
import { publicPaths } from "@/seo/paths";

interface PageMetaOptions {
  title: string;
  description: string;
  canonicalPath?: string;
  type?: "website" | "article";
  image?: string | null;
  indexable?: boolean;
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

function setIndexability(indexable: boolean) {
  const selector = 'meta[name="robots"]';
  if (indexable) {
    document.head.querySelector(selector)?.remove();
  } else {
    setMeta("name", "robots", "noindex");
  }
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
    setIndexability(false);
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
  const isIndexable = indexable ?? publicPaths.includes(canonicalPath ?? path);
  const imageUrl = buildAbsoluteUrl(image || "/og-image.webp");

  if (enabled) collectMetadata?.({ title: pageTitle, description, url, type: pageType, lastUpdated });

  useEffect(() => {
    if (!enabled) return;
    document.title = pageTitle;
    setIndexability(isIndexable);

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

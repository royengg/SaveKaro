// The <head> of the documents the backend renders from the app's template.

export const FRONTEND_URL = (
  process.env.FRONTEND_URL || "https://savekaro.online"
).replace(/\/$/, "");
export const HEAD_MARKER = "<!-- savekaro:metadata -->";

export function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

export interface DocumentHead {
  title: string;
  description: string;
  canonicalUrl?: string;
  imageUrl: string;
  type?: "article" | "website";
  noindex?: boolean;
  publishedAt?: string;
  modifiedAt?: string;
}

export function renderHead(params: DocumentHead) {
  const title = escapeHtml(params.title);
  const pageTitle = title.includes("SaveKaro") ? title : `${title} | SaveKaro`;
  const description = escapeHtml(params.description);
  const canonicalUrl = params.canonicalUrl ? escapeHtml(params.canonicalUrl) : null;
  const imageUrl = escapeHtml(params.imageUrl);
  // A deal page describes a third-party offer, so it is marked up as a web page published by
  // SaveKaro rather than as a Product or Offer that SaveKaro sells.
  const schema = params.publishedAt && params.canonicalUrl && !params.noindex ? JSON.stringify({
    "@context": "https://schema.org",
    "@type": "WebPage",
    "@id": params.canonicalUrl,
    name: params.title,
    description: params.description,
    url: params.canonicalUrl,
    datePublished: params.publishedAt,
    ...(params.modifiedAt ? { dateModified: params.modifiedAt } : {}),
    primaryImageOfPage: { "@type": "ImageObject", url: params.imageUrl },
    isPartOf: { "@type": "WebSite", "@id": `${FRONTEND_URL}/#website`, name: "SaveKaro" },
    publisher: { "@id": `${FRONTEND_URL}/#organization` },
  }).replaceAll("<", "\\u003c") : null;

  return `<title>${pageTitle}</title>
    <meta name="description" content="${description}" />
    ${params.noindex ? '<meta name="robots" content="noindex, follow" />' : ""}
    ${canonicalUrl ? `<link rel="canonical" href="${canonicalUrl}" />` : ""}
    <meta property="og:type" content="${params.type ?? "article"}" />
    <meta property="og:site_name" content="SaveKaro" />
    <meta property="og:title" content="${pageTitle}" />
    <meta property="og:description" content="${description}" />
    ${canonicalUrl ? `<meta property="og:url" content="${canonicalUrl}" />` : ""}
    <meta property="og:image" content="${imageUrl}" />
    <meta property="og:image:alt" content="${title}" />
    <meta name="twitter:card" content="summary_large_image" />
    <meta name="twitter:title" content="${pageTitle}" />
    <meta name="twitter:description" content="${description}" />
    <meta name="twitter:image" content="${imageUrl}" />
    ${schema ? `<script type="application/ld+json" data-page-schema="${canonicalUrl}">${schema}</script>` : ""}`;
}

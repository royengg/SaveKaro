import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { build } from "vite";
import { MYNTRA_OFFERS_SLOT } from "@savekaro/content/myntra-deals";
import { HOME_INITIAL_DEALS_SLOT, renderHomeFeedSkeleton } from "@savekaro/content/home-feed";
import { CATEGORIES_SLOT, CATEGORY_GRID_CLASS, renderCategorySkeleton } from "@savekaro/content/categories";

const root = fileURLToPath(new URL("..", import.meta.url));
const dist = join(root, "dist");
const cache = join(root, "node_modules", ".tmp");
const metadataMarker = "<!-- savekaro:metadata -->";
const rootMarker = '<div id="root"></div>';

function escapeHtml(text) {
  return text.replace(/[&<>"']/g, (character) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  })[character]);
}

function renderHead(metadata, siteUrl, schemaType) {
  const fields = [
    `<title>${escapeHtml(metadata.title)}</title>`,
    `<meta name="description" content="${escapeHtml(metadata.description)}">`,
    `<link rel="canonical" href="${escapeHtml(metadata.url)}">`,
    `<meta property="og:type" content="${metadata.type}">`,
    '<meta property="og:site_name" content="SaveKaro">',
    `<meta property="og:title" content="${escapeHtml(metadata.title)}">`,
    `<meta property="og:description" content="${escapeHtml(metadata.description)}">`,
    `<meta property="og:url" content="${escapeHtml(metadata.url)}">`,
    `<meta property="og:image" content="${escapeHtml(siteUrl)}/og-image.webp">`,
    '<meta name="twitter:card" content="summary_large_image">',
    `<meta name="twitter:title" content="${escapeHtml(metadata.title)}">`,
    `<meta name="twitter:description" content="${escapeHtml(metadata.description)}">`,
    `<meta name="twitter:image" content="${escapeHtml(siteUrl)}/og-image.webp">`,
  ];
  const organization = { "@id": `${siteUrl}/#organization`, name: "SaveKaro" };
  const schema = schemaType === "WebSite" ? {
    "@context": "https://schema.org",
    "@graph": [
      { "@type": "Organization", ...organization, url: metadata.url, logo: `${siteUrl}/savekaro-mark.svg` },
      { "@type": "WebSite", "@id": `${siteUrl}/#website`, name: "SaveKaro", url: metadata.url,
        description: metadata.description, publisher: { "@id": organization["@id"] } },
    ],
  } : {
    "@context": "https://schema.org", "@type": schemaType, url: metadata.url,
    name: metadata.title, description: metadata.description,
    ...(metadata.dateModified ? { dateModified: metadata.dateModified } : {}),
    ...(schemaType === "Article" ? {
      headline: metadata.title.replace(/ \| SaveKaro$/, ""),
      mainEntityOfPage: metadata.url,
      author: { "@type": "Organization", ...organization, url: `${siteUrl}/` },
      publisher: { "@type": "Organization", ...organization, url: `${siteUrl}/` },
    } : { isPartOf: { "@type": "WebSite", "@id": `${siteUrl}/#website`, name: "SaveKaro" } }),
  };
  fields.push(`<script type="application/ld+json" data-page-schema="${escapeHtml(metadata.url)}">${JSON.stringify(schema).replaceAll("<", "\\u003c")}</script>`);
  return fields.join("\n    ");
}

await mkdir(cache, { recursive: true });
const serverBuild = await mkdtemp(join(cache, "prerender-"));
try {
  await build({
    root,
    mode: "production",
    build: {
      ssr: "src/seo/prerender.ts",
      outDir: serverBuild,
      copyPublicDir: false,
      rollupOptions: { output: { entryFileNames: "render.mjs" } },
    },
  });

  const { renderPage, publicPaths, SITE_URL } = await import(
    pathToFileURL(join(serverBuild, "render.mjs")).href
  );
  const original = await readFile(join(dist, "index.html"), "utf8");
  const shell = original.replace(/<!-- savekaro:metadata:start -->[\s\S]*?<!-- savekaro:metadata:end -->/, metadataMarker);
  if (!shell.includes(metadataMarker) || !shell.includes(rootMarker)) {
    throw new Error("Could not locate the metadata or root in the client build.");
  }
  const writePage = async (relativePath, head, body = "") => {
    const destination = join(dist, relativePath);
    await mkdir(dirname(destination), { recursive: true });
    await writeFile(destination, shell.replace(metadataMarker, () => head)
      .replace(rootMarker, () => `<div id="root">${body}</div>`));
  };

  await writeFile(join(dist, "_application.html"), shell);
  await writePage("_spa.html", '<title>SaveKaro</title><meta name="robots" content="noindex">');
  const unavailable = await renderPage("/404.html");
  await writePage("404.html", '<title>Page Not Found | SaveKaro</title><meta name="robots" content="noindex">', unavailable.body);

  const pages = new Map();
  for (const path of publicPaths) {
    const { body, metadata } = await renderPage(path);
    if (!/<h1(?:\s|>)/.test(body) || /<template id="B:/.test(body)) {
      throw new Error(`Expected a complete page with a heading at ${path}.`);
    }
    if (path === "/myntra-deals" && !body.includes(`<div id="${MYNTRA_OFFERS_SLOT}"></div>`)) {
      throw new Error("Missing the Myntra offer list in the public document template.");
    }
    // The backend fills these loading grids with live data; see backend/src/routes/public-pages.ts.
    if (path === "/" && !body.includes(`<div id="${HOME_INITIAL_DEALS_SLOT}">${renderHomeFeedSkeleton()}</div>`)) {
      throw new Error("Missing the homepage deal placeholder in the public document template.");
    }
    if (path === "/categories" &&
        !body.includes(`<div id="${CATEGORIES_SLOT}" class="${CATEGORY_GRID_CLASS}">${renderCategorySkeleton()}</div>`)) {
      throw new Error("Missing the category placeholder in the public document template.");
    }
    if (metadata.lastUpdated) {
      // The content shells use English editorial dates without a time zone.
      const date = new Date(`${metadata.lastUpdated} UTC`);
      if (Number.isNaN(date.getTime())) throw new Error(`Invalid editorial date at ${path}.`);
      metadata.dateModified = date.toISOString().slice(0, 10);
    }
    const schemaType = path === "/" ? "WebSite" : path.startsWith("/guides/") ? "Article" : "WebPage";
    const head = renderHead(metadata, SITE_URL, schemaType);
    await writePage(path === "/" ? "index.html" : `${path.slice(1)}/index.html`, head, body);
    // Templates for the backend documents. nginx serves the static copies above if the backend fails.
    if (path === "/") await writePage("_home.html", head, body);
    if (path === "/categories") await writePage("_categories.html", head, body);
    pages.set(path, metadata);
  }

  await writeFile(join(dist, "sitemap-pages.xml"),
    '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
    [...pages.values()].map(({ url, dateModified }) => {
      const lastmod = dateModified ? `<lastmod>${dateModified}</lastmod>` : "";
      return `  <url><loc>${escapeHtml(url)}</loc>${lastmod}</url>`;
    }).join("\n") + "\n</urlset>\n");
  await writeFile(join(dist, "sitemap.xml"), [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ...["sitemap-pages.xml", "sitemap-deals.xml"].map((file) =>
      `  <sitemap><loc>${escapeHtml(SITE_URL)}/${file}</loc></sitemap>`),
    "</sitemapindex>",
    "",
  ].join("\n"));
  const robots = await readFile(join(root, "public", "robots.txt"), "utf8");
  await writeFile(join(dist, "robots.txt"), robots.replace(/^Sitemap: .+$/m, `Sitemap: ${SITE_URL}/sitemap.xml`));

  const llmsSections = [
    ["About SaveKaro", ["/about", "/how-savekaro-works", "/how-savekaro-verifies-deals", "/affiliate-disclosure"]],
    ["Latest offers", ["/myntra-deals"]],
    ["Shopping guides", publicPaths.filter((path) => path === "/guides" || path.startsWith("/guides/"))],
    ["Optional", ["/categories", "/contact", "/privacy-policy", "/terms-and-conditions"]],
  ];
  await writeFile(join(dist, "llms.txt"), [
    "# SaveKaro",
    "",
    "> SaveKaro helps shoppers find online offers in India. Follow the merchant link to confirm the latest price, availability, and coupon terms.",
    "",
    ...llmsSections.flatMap(([heading, paths]) => [
      `## ${heading}`, "",
      ...paths.map((path) => {
        const { title, description, url } = pages.get(path);
        return `- [${title.replace(/ \| SaveKaro$/, "")}](${url}): ${description}`;
      }),
      "",
    ]),
  ].join("\n"));
  console.log(`Pre-rendered ${pages.size} public pages and generated sitemap.xml and llms.txt.`);
} finally {
  await rm(serverBuild, { recursive: true, force: true });
}

// Bun can keep Vite's esbuild service alive after the build and cleanup finish.
process.exit(0);

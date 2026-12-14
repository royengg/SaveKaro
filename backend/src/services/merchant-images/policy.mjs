const stores = [
  ...[
    ["in", "India"], ["ca", "Canada"], ["com", "US"],
    ["co.uk", "UK"], ["de", "Germany"], ["com.au", "Australia"],
  ].map(([domain, region]) => ({
    name: `Amazon ${region}`,
    host: `www.amazon.${domain}`,
    path: /(?:^|\/)(?:dp|gp\/product)\/([A-Z0-9]{10})(?:\/|$)/i,
    title: "#productTitle",
    gallery: "#landingImage, #imgBlkFront",
    media: ["m.media-amazon.com", "images-na.ssl-images-amazon.com", "images-eu.ssl-images-amazon.com"],
  })),
  {
    name: "Myntra",
    host: "www.myntra.com",
    path: /\/(\d{6,12})(?:\/buy)?\/?$/i,
    title: ".pdp-name",
    gallery: ".image-grid-image",
    media: ["assets.myntassets.com", "constant.myntassets.com"],
  },
  {
    name: "Nykaa",
    host: "www.nykaa.com",
    path: /\/p\/(\d+)\/?$/i,
    title: "h1",
    media: ["images-static.nykaa.com", "images-static.nykaaad.com"],
  },
  {
    name: "HP India",
    host: "www.hp.com",
    path: /^\/in-en\/shop\/(?:products\/[^/]+\/)?[^/]+-([a-z0-9]+-acj)\/?$/i,
    title: "h1",
    gallery: "[class*='gallery' i] img, [class*='pdp' i] img[alt*='HP' i]",
    media: ["www.hp.com", "hp.widen.net", "in-media.apjonlinecdn.com", "ssl-product-images.www8-hp.com"],
  },
  {
    name: "Creality",
    host: "store.creality.com",
    path: /^\/ca\/products\/([a-z0-9-]+)\/?$/i,
    title: "h1",
    gallery: ".swiper-slide img",
    media: ["cdn.shopify.com", "store.creality.com"],
  },
  {
    name: "Costco Canada",
    host: "www.costco.ca",
    path: /(?:\/p\/[^?#]+\/|\.product\.)(\d{7,})(?:\.html|\/)?$/i,
    title: "h1",
    gallery: "img[alt*='Enlarge Product Preview'], [class*='product-image' i] img",
    media: ["gdx-assets.costco.com", "images.costco-static.com", "mobilecontent.costco.com"],
  },
];

export function publicHttps(value) {
  try {
    const url = new URL(value);
    return url.protocol === "https:" && !url.username && !url.password && !url.port ? url : null;
  } catch {
    return null;
  }
}

export function classifyDestination(value) {
  const url = publicHttps(value);
  if (!url) return { reason: "unsupported-link" };

  if (/(^|\.)(reddit\.com|redd\.it|redditmedia\.com|reddit\.app\.link)$/i.test(url.hostname)) {
    return { reason: "reddit-root" };
  }

  const store = stores.find(({ host }) => host === url.hostname);
  if (!store) return { reason: "unsupported-store" };

  const id = url.pathname.match(store.path)?.[1]?.toLowerCase();
  if (!id) return { reason: "not-a-product-page" };

  return { store, id, url };
}

export function classifyDealDestination(deal) {
  const target = classifyDestination(deal.productUrl);
  const title = deal.title.trim();
  if ((target.store || target.reason === "unsupported-store" || target.reason === "not-a-product-page") &&
      (/^all deals\b/i.test(title) || /\bmegathread\b/i.test(title))) {
    return { reason: "deal-roundup" };
  }
  return target;
}

function words(value) {
  return (value || "").normalize("NFKD").toLowerCase().match(/[a-z0-9]+/g) ?? [];
}

const genericTitle = /^(?:is this good(?:\b|\?)|indeed a happy black friday\b|(?:this is really a steal|run+n+|run to myntra|guys try your luck)\b)/i;

export function displayTitle(deal, listingTitle) {
  const pastedTitle = (deal.cleanTitle || deal.title).trim();
  const rawTitle = deal.title.trim();

  if (genericTitle.test(rawTitle) && genericTitle.test(pastedTitle)) {
    return listingTitle;
  }

  const ignored = new Set(["with", "from", "only", "offer", "deal", "deals", "price", "discount", "myntra", "amazon"]);
  const dealWords = [...new Set(words(pastedTitle))].filter((word) => word.length >= 4 && !ignored.has(word));
  const listingWords = new Set(words(listingTitle));
  const overlap = dealWords.filter((word) => listingWords.has(word)).length;

  return overlap >= 2 ? pastedTitle : listingTitle;
}

export function sameDeal(deal, candidate) {
  return deal.id === candidate.id &&
    deal.productUrl === candidate.productUrl &&
    deal.title === candidate.title &&
    (deal.cleanTitle ?? null) === candidate.cleanTitle &&
    (deal.imageUrl ?? null) === candidate.imageUrl;
}

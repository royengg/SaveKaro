import { describe, expect, test } from "bun:test";
import { classifyAutomaticImageDestination } from "./destination";
import { isPublicAddress, publicWebsiteUrl, requestPublicWebsite } from "./public-https";
import { findStructuredProduct } from "./structured-image";

const productUrl = new URL("https://retailer.example.com/products/lamp");
const product = {
  "@type": "Product",
  name: "Desk Lamp",
  url: productUrl.href,
  image: "https://images.example.com/lamp.jpg",
  offers: { "@type": "Offer", price: 24.99 },
};
const document = (data: unknown, heading = "Desk Lamp") =>
  `<h1>${heading}</h1><script type="application/ld+json">${JSON.stringify(data)}</script>`;

describe("automatic merchant images", () => {
  test("uses a gallery or Product metadata without deployment settings", () => {
    expect(classifyAutomaticImageDestination({
      title: "Exact merchant listing", productUrl: "https://www.amazon.in/dp/B0CFY3JPVM",
    }).kind).toBe("gallery");
    expect(classifyAutomaticImageDestination({
      title: "Canada product", productUrl: "https://www.amazon.ca/dp/B0CFY3JPVM",
    }).kind).toBe("gallery");
    expect(classifyAutomaticImageDestination({ title: "Desk lamp", productUrl: productUrl.href }).kind).toBe("metadata");
    expect(classifyAutomaticImageDestination({ title: "Desk lamp", productUrl: productUrl.origin }).kind).toBe("metadata");
    expect(classifyAutomaticImageDestination({
      title: "Today's deals megathread", productUrl: productUrl.href,
    })).toEqual({ kind: "skip", reason: "deal-roundup" });
    expect(classifyAutomaticImageDestination({
      title: "Original Reddit deal", productUrl: "https://reddit.com/r/deals/comments/example",
    })).toEqual({ kind: "skip", reason: "reddit-root" });
  });

  test("accepts the linked product and skips a product from another listing", () => {
    const unrelated = { ...product, name: "Unrelated", url: "https://retailer.example.com/products/other" };
    const match = findStructuredProduct(document({ "@graph": [unrelated, product] }), productUrl);
    expect(match?.title).toBe("Desk Lamp");
    expect(match?.images.map((image) => image.href)).toEqual([product.image]);
    expect(findStructuredProduct(document(unrelated), productUrl)).toBeNull();
    expect(findStructuredProduct(document({ "@type": "ItemList", itemListElement: [product] }), productUrl)).toBeNull();
  });

  test("requires metadata for the selected variant", () => {
    const variantUrl = new URL(productUrl.href + "?variant=123");
    expect(findStructuredProduct(document(product), variantUrl)).toBeNull();
    expect(findStructuredProduct(document({
      ...product, offers: { ...product.offers, url: variantUrl.href },
    }), variantUrl)?.title).toBe("Desk Lamp");
  });

  test("keeps only public HTTPS targets and routable DNS addresses", async () => {
    expect(publicWebsiteUrl("https://127.0.0.1/products/lamp")).toBeNull();
    expect(publicWebsiteUrl("https://[::1]/products/lamp")).toBeNull();
    expect(publicWebsiteUrl("https://host.internal/products/lamp")).toBeNull();
    expect(publicWebsiteUrl("https://retailer.example.com:8443/products/lamp")).toBeNull();
    expect(await requestPublicWebsite(new URL("https://169.254.169.254/product"), "GET", AbortSignal.timeout(100))).toBeNull();
    for (const address of ["127.0.0.1", "10.1.2.3", "169.254.169.254", "100.100.100.200", "::1", "fd00::1", "::ffff:7f00:1", "2002:7f00:1::1"]) {
      expect(isPublicAddress(address)).toBe(false);
    }
    expect(isPublicAddress("93.184.216.34")).toBe(true);
    expect(isPublicAddress("2606:4700::1111")).toBe(true);
  });
});

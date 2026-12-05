import React from "react";
import { createRoot } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { DealCarousel } from "../../src/components/home/DealCarousel";
import "../../src/index.css";

const deals = ["one", "two", "three"].map((id, index) => ({
  id,
  title: `Offer ${index + 1}`,
  cleanTitle: null,
  dealPrice: index ? "1299" : null,
  originalPrice: null,
  currency: "INR",
  store: "Myntra",
  productUrl: `https://example.test/${id}`,
  affiliateUrl: index ? null : "https://example.test/affiliate/one",
  imageUrl: index ? "/og-image.webp" : null,
  category: { id: "fashion", name: "Fashion", slug: "fashion" },
} as React.ComponentProps<typeof DealCarousel>["deals"][number]));

createRoot(document.getElementById("root")!).render(
  <QueryClientProvider client={new QueryClient()}>
    <MemoryRouter>
      <button id="outside">Outside carousel</button>
      <div id="populated">
        <DealCarousel title="Sample offers" placement="myntra_carousel" deals={deals} />
      </div>
      <div id="loading">
        <DealCarousel title="Loading offers" placement="myntra_carousel" deals={[]} isLoading />
      </div>
      <div id="empty">
        <DealCarousel title="Empty offers" placement="myntra_carousel" deals={[]} compact />
      </div>
    </MemoryRouter>
  </QueryClientProvider>,
);

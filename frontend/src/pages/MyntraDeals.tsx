import { ShoppingBag } from "lucide-react";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import {
  MYNTRA_OFFERS_DATA,
  MYNTRA_OFFERS_SLOT,
  renderMyntraOffers,
  type MyntraOffer,
} from "@savekaro/content/myntra-deals";
import ContentPageShell from "@/components/content/ContentPageShell";
import { SectionTitle } from "@/components/content/SectionTitle";
import api from "@/lib/api";

function readInitialOffers(): { offers: MyntraOffer[]; loadedAt: number } | undefined {
  if (typeof document === "undefined") return;
  const seed = document.getElementById(MYNTRA_OFFERS_DATA)?.textContent;
  if (!seed) return;
  try {
    return JSON.parse(seed);
  } catch {
    return undefined;
  }
}

export default function MyntraDeals() {
  const [initial] = useState(readInitialOffers);
  const { data, isError, isPending, refetch } = useQuery({
    queryKey: ["public-myntra-offers"],
    queryFn: async ({ signal }) => {
      const { data } = await api.request<{ data: MyntraOffer[] }>("/api/deals/myntra-public", {
        signal,
        auth: false,
        analytics: false,
        credentials: "omit",
      });
      return data;
    },
    initialData: initial?.offers,
    initialDataUpdatedAt: initial?.loadedAt,
    staleTime: 60_000,
  });

  return (
    <ContentPageShell
      title="Myntra deals in India"
      summary="Follow recent Myntra offers from SaveKaro’s deal feed. Compare the listed prices and confirm your size, offer terms, and final total on Myntra."
      icon={ShoppingBag}
      accent="liked"
    >
      <section className="content-wide" aria-label="Latest Myntra offers" id="myntra-offers">
        <h2 className="sr-only">Latest offers</h2>
        <div
          id={MYNTRA_OFFERS_SLOT}
          dangerouslySetInnerHTML={data ? { __html: renderMyntraOffers(data) } : undefined}
        />
        {isPending && typeof document !== "undefined" && (
          <p className="myntra-offer-message" role="status">Loading Myntra deals…</p>
        )}
        {isError && data === undefined && (
          <div className="myntra-offer-message flex flex-wrap items-center justify-between gap-3">
            <p role="status">Myntra deals couldn’t load.</p>
            <button type="button" className="deal-action" onClick={() => void refetch()}>Try again</button>
          </div>
        )}
      </section>

      <section>
        <SectionTitle>How to check a Myntra offer</SectionTitle>
        <p>
          Open the deal to see the original listing and any community comments.
          On Myntra, select your size and colour and enter your delivery pincode.
          Check the coupon or bank offer against your cart before paying.
        </p>
        <Link className="buyer-text-link" to="/guides/how-to-compare-coupons-bank-offers-and-cashback">
          Compare coupons, bank offers, and cashback
        </Link>
      </section>

      <section>
        <SectionTitle>Follow a product you’re waiting to buy</SectionTitle>
        <p>
          Sign in to save a Myntra product link or keyword as a price alert.
          SaveKaro can notify you when a listed deal matches it.
        </p>
        <a className="buyer-text-link" href="/how-savekaro-works#price-alerts">
          See how price alerts work
        </a>
      </section>
    </ContentPageShell>
  );
}

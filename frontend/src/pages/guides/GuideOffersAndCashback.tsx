import ContentPageShell from "@/components/content/ContentPageShell";
import GuideMotionSection from "@/components/guides/GuideMotionSection";
import { SectionTitle } from "@/components/content/SectionTitle";

const LAST_UPDATED = "December 2, 2026";
const QUICK_LINKS = [
  { to: "/guides", label: "Guides" },
  {
    to: "/guides/how-to-tell-if-a-discount-is-actually-good",
    label: "Discount Quality",
  },
  {
    to: "/guides/how-to-compare-coupons-bank-offers-and-cashback",
    label: "Offers and Cashback",
  },
  {
    to: "/guides/best-fashion-deal-stores-in-india",
    label: "Fashion Stores",
  },
];

import { GuideSections } from "@/components/guides/GuideSections";

export default function GuideOffersAndCashback() {
  return (
    <ContentPageShell
      title="How to compare coupons, bank offers, and cashback"
      summary="Most checkout savings are not equal. The useful question is not how many offer labels are shown, but what you will actually pay and what value really reaches you."
      eyebrow="Guides"
      lastUpdated={LAST_UPDATED}
      quickLinks={QUICK_LINKS}
    >
      <GuideMotionSection guideId="offers-and-cashback" />

      <section className="scroll-mt-24 space-y-3" id="checkout-example">
        <SectionTitle>Compare a coupon and cashback on a ₹1,499 item</SectionTitle>
        <p>In this example, both stores charge ₹60 delivery. Store A applies a ₹200 coupon at checkout. Store B offers ₹250 cashback after the order qualifies.</p>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-2 rounded-2xl bg-secondary/65 p-4">
            <h3 className="font-semibold text-foreground">Store A · Coupon</h3>
            <dl className="space-y-1.5 tabular-nums">
              <div className="flex justify-between gap-2"><dt>Pay today</dt><dd className="font-medium">₹1,359</dd></div>
              <div className="flex justify-between gap-2"><dt>Final cost</dt><dd className="font-medium">₹1,359</dd></div>
            </dl>
          </div>
          <div className="space-y-2 rounded-2xl bg-secondary/65 p-4">
            <h3 className="font-semibold text-foreground">Store B · Cashback</h3>
            <dl className="space-y-1.5 tabular-nums">
              <div className="flex justify-between gap-2"><dt>Pay today</dt><dd className="font-medium">₹1,559</dd></div>
              <div className="flex justify-between gap-2"><dt>If cashback arrives</dt><dd className="font-medium">₹1,309</dd></div>
            </dl>
          </div>
        </div>
        <p>The coupon costs ₹200 less today. Cashback saves ₹50 overall if it clears in full and you can use it at face value.</p>
      </section>

      <GuideSections slug="how-to-compare-coupons-bank-offers-and-cashback" />
    </ContentPageShell>
  );
}

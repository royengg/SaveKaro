import { GUIDE_LINKS, GUIDE_LOOKS } from "@/lib/guideLooks";
import { GuideSections } from "@/components/guides/GuideSections";
import ContentPageShell from "@/components/content/ContentPageShell";
import GuideMotionSection from "@/components/guides/GuideMotionSection";
import { SectionTitle } from "@/components/content/SectionTitle";

const LAST_UPDATED = "December 2, 2026";

export default function GuideOffersAndCashback() {
  return (
    <ContentPageShell
      title="How to compare coupons, bank offers, and cashback"
      summary="Most checkout savings are not equal. The useful question is not how many offer labels are shown, but what you will actually pay and what value really reaches you."
      lastUpdated={LAST_UPDATED}
      quickLinks={GUIDE_LINKS}
      {...GUIDE_LOOKS["how-to-compare-coupons-bank-offers-and-cashback"]}
    >
      <GuideMotionSection guideId="offers-and-cashback" />

      <section id="checkout-example">
        <SectionTitle>Compare a coupon and cashback on a ₹1,499 item</SectionTitle>
        <p>In this example, both stores charge ₹60 delivery. Store A applies a ₹200 coupon at checkout. Store B offers ₹250 cashback after the order qualifies.</p>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="page-panel space-y-2 p-5">
            <h3 className="font-semibold text-foreground">Store A · Coupon</h3>
            <dl className="space-y-1.5 tabular-nums">
              <div className="flex justify-between gap-2"><dt>Pay today</dt><dd className="font-medium">₹1,359</dd></div>
              <div className="flex justify-between gap-2"><dt>Final cost</dt><dd className="font-medium">₹1,359</dd></div>
            </dl>
          </div>
          <div className="page-panel space-y-2 p-5">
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

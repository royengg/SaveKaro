import ContentPageShell from "@/components/content/ContentPageShell";
import GuideMotionSection from "@/components/guides/GuideMotionSection";
import { SectionTitle } from "@/components/content/SectionTitle";
import { Link } from "react-router-dom";

const LAST_UPDATED = "December 2, 2026";
const QUICK_LINKS = [
  { to: "/guides", label: "Guides" },
  { to: "/guides/how-to-tell-if-a-discount-is-actually-good", label: "Discount Quality" },
  {
    to: "/guides/how-to-compare-coupons-bank-offers-and-cashback",
    label: "Offers and Cashback",
  },
  { to: "/guides/best-fashion-deal-stores-in-india", label: "Fashion Stores" },
];

import { GuideSections } from "@/components/guides/GuideSections";

export default function GuideDiscountQuality() {
  return (
    <ContentPageShell
      title="How to tell if a discount is actually good"
      summary="A big discount badge is not enough on its own. The useful question is whether the current price is genuinely strong compared with the product’s normal selling behavior."
      eyebrow="Guides"
      lastUpdated={LAST_UPDATED}
      quickLinks={QUICK_LINKS}
    >
      <GuideMotionSection guideId="discount-quality" />

      <section className="space-y-2 rounded-2xl bg-secondary/65 p-4" id="price-history-example">
        <SectionTitle>Checking ₹599 against recent Amazon India prices</SectionTitle>
        <p>
          A December 2, 2026 post listed the 250 ml black AGARO Elite chopper at ₹599 and
          advertised 60% off. The listing gives you a posted price to check. To judge the
          savings, look up ASIN B0C897PVVM in a price-history tool and compare recent selling
          prices for that exact item. If it usually sells for ₹649, a ₹599 cart total would
          save ₹50 before delivery. The ₹649 figure is illustrative.
        </p>
        <Link className="buyer-text-link" to="/deal/cmx51jxng0e6jo201nndi4jqz">See the dated deal post</Link>
      </section>

      <GuideSections slug="how-to-tell-if-a-discount-is-actually-good" />
    </ContentPageShell>
  );
}

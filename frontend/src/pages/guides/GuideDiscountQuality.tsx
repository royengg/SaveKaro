import { GUIDE_LINKS, GUIDE_LOOKS } from "@/lib/guideLooks";
import { GuideSections } from "@/components/guides/GuideSections";
import ContentPageShell from "@/components/content/ContentPageShell";
import { Link } from "react-router-dom";
import GuideMotionSection from "@/components/guides/GuideMotionSection";
import { SectionTitle } from "@/components/content/SectionTitle";

const LAST_UPDATED = "December 2, 2026";

export default function GuideDiscountQuality() {
  return (
    <ContentPageShell
      title="How to tell if a discount is actually good"
      summary="A big discount badge is not enough on its own. The useful question is whether the current price is genuinely strong compared with the product’s normal selling behavior."
      lastUpdated={LAST_UPDATED}
      quickLinks={GUIDE_LINKS}
      {...GUIDE_LOOKS["how-to-tell-if-a-discount-is-actually-good"]}
    >
      <GuideMotionSection guideId="discount-quality" />

      <section className="content-callout" id="price-history-example">
        <SectionTitle>Checking ₹599 against recent Amazon India prices</SectionTitle>
        <p>
          A December 2, 2026 post listed the 250 ml black AGARO Elite chopper at ₹599 and
          advertised 60% off. The listing gives you a posted price to check. To judge the
          savings, look up ASIN B0C897PVVM in a price-history tool and compare recent selling
          prices for that exact item. If it usually sells for ₹649, a ₹599 cart total would
          save ₹50 before delivery. The ₹649 figure is illustrative.
        </p>
        <a className="buyer-text-link" href="https://savekaro.online/deal/cmx51jxng0e6jo201nndi4jqz">
          See the dated deal post
        </a>
      </section>

      <GuideSections slug="how-to-tell-if-a-discount-is-actually-good" />
      <Link className="buyer-text-link" to="/deals">Browse the latest deals in India</Link>
    </ContentPageShell>
  );
}

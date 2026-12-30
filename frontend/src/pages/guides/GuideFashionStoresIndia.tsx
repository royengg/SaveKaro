import { GUIDE_LINKS, GUIDE_LOOKS } from "@/lib/guideLooks";
import { GuideSections } from "@/components/guides/GuideSections";
import ContentPageShell from "@/components/content/ContentPageShell";
import GuideMotionSection from "@/components/guides/GuideMotionSection";
import { Link } from "react-router-dom";

const LAST_UPDATED = "December 2, 2026";

export default function GuideFashionStoresIndia() {
  return (
    <ContentPageShell
      title="Best fashion deal stores in India"
      summary="The best fashion deal store depends on what you are buying. Some stores are better for mainstream brands, some for fast seasonal drops, and some for clearance-led value."
      lastUpdated={LAST_UPDATED}
      quickLinks={GUIDE_LINKS}
      {...GUIDE_LOOKS["best-fashion-deal-stores-in-india"]}
    >
      <GuideMotionSection guideId="fashion-stores" />

      <GuideSections slug="best-fashion-deal-stores-in-india" />
      <p><Link className="buyer-text-link" to="/myntra-deals">Browse current Myntra deals in India</Link></p>
      <p><Link className="buyer-text-link" to="/category/fashion">Browse fashion deals from every store</Link></p>
    </ContentPageShell>
  );
}

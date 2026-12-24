import { BookOpen } from "lucide-react";
import { Link } from "react-router-dom";
import ContentPageShell from "@/components/content/ContentPageShell";
import { FannedCards } from "@/components/layout/page-kit";
import { GUIDE_LOOKS } from "@/lib/guideLooks";

const LAST_UPDATED = "December 2, 2026";

const GUIDES = [
  {
    slug: "how-to-tell-if-a-discount-is-actually-good",
    title: "How to tell if a discount is actually good",
    summary:
      "A straightforward way to judge whether a discounted price is genuinely strong or just dressed up to look better than it is.",
  },
  {
    slug: "how-to-compare-coupons-bank-offers-and-cashback",
    title: "How to compare coupons, bank offers, and cashback",
    summary:
      "A practical way to compare stacked checkout offers without losing sight of the real payable price.",
  },
  {
    slug: "best-fashion-deal-stores-in-india",
    title: "Best fashion deal stores in India",
    summary:
      "A practical look at the stores that are usually worth checking for clothing, shoes, accessories, and sale-season fashion drops.",
  },
  {
    slug: "savekaro-vs-desidime",
    title: "SaveKaro vs DesiDime",
    summary: "Compare how the two sites find deals, handle community feedback, and help you follow an offer.",
  },
] as const;

export default function Guides() {
  return (
    <ContentPageShell
      title="SaveKaro Guides"
      summary="A small set of practical guides for people who want to judge deals better, compare stores more clearly, and avoid getting distracted by flashy discount labels."
      icon={BookOpen}
      accent="trending"
      lastUpdated={LAST_UPDATED}
    >
      <section className="content-wide guide-grid">
        {GUIDES.map((guide) => {
          const look = GUIDE_LOOKS[guide.slug];
          return (
            <Link key={guide.slug} to={`/guides/${guide.slug}`} className="guide-card page-panel">
              <span className="guide-cover" data-accent={look.accent}>
                <FannedCards {...look} />
              </span>
              <span className="guide-copy">
                <h2>{guide.title}</h2>
                <p>{guide.summary}</p>
              </span>
            </Link>
          );
        })}
      </section>
    </ContentPageShell>
  );
}

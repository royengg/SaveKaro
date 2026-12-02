import { Link } from "react-router-dom";
import ContentPageShell from "@/components/content/ContentPageShell";
import { SectionTitle } from "@/components/content/SectionTitle";

const LAST_UPDATED = "December 2, 2026";

const comparisons = [
  {
    topic: "Where deals come from",
    savekaro: "Collects offers from public deal-sharing posts and accepts direct submissions. Listings use a merchant link when available.",
    desidime: "Its public deals feed shows community posts, with views for new, popular, and recently commented deals.",
  },
  {
    topic: "Community feedback",
    savekaro: "Signed-in shoppers can vote, save deals, and leave comments.",
    desidime: "Deals display community votes and comments. It also has dedicated discussion forums.",
  },
  {
    topic: "Deal alerts",
    savekaro: "Save a product link or keyword with an optional maximum price. Incoming matches generate an in-app alert, with optional email.",
    desidime: "Its public navigation lists Deal Alerts. Its Myntra guide describes using alerts to follow a product.",
  },
  {
    topic: "Stores and offers",
    savekaro: "The India feed includes Amazon India, Flipkart, and Myntra. Freshness and the number of listings depend on the deals posted.",
    desidime: "Its directory covers multiple retailers. The Myntra store page brings together coupons, offers, and discussions.",
  },
  {
    topic: "Cost to browse",
    savekaro: "Browsing public deals is free. Sign in to save deals, vote, comment, or set alerts.",
    desidime: "You can open its public deals feed and Myntra store page without an account or paid membership.",
  },
] as const;

export default function GuideSaveKaroVsDesiDime() {
  return (
    <ContentPageShell
      title="SaveKaro vs DesiDime for Indian shopping deals"
      summary="Both are free to browse. SaveKaro suits shoppers who want a feed of shared offers and alerts for incoming matches. DesiDime suits shoppers who want forums and store coupon pages alongside deals."
      lastUpdated={LAST_UPDATED}
    >
      <section className="space-y-3" id="comparison" aria-labelledby="comparison-title">
        <h2 id="comparison-title" className="text-base font-semibold text-foreground">What each site offers</h2>
        <div className="space-y-3">
          {comparisons.map(({ topic, savekaro, desidime }) => (
            <div className="space-y-2 rounded-2xl bg-secondary/65 p-4" key={topic}>
              <h3 className="font-semibold text-foreground">{topic}</h3>
              <dl className="grid gap-3 sm:grid-cols-2 sm:gap-5">
                <div>
                  <dt className="font-medium text-foreground">SaveKaro</dt>
                  <dd className="text-muted-foreground">{savekaro}</dd>
                </div>
                <div>
                  <dt className="font-medium text-foreground">DesiDime</dt>
                  <dd className="text-muted-foreground">{desidime}</dd>
                </div>
              </dl>
            </div>
          ))}
        </div>
      </section>

      <section className="space-y-2">
        <SectionTitle>Sources and examples</SectionTitle>
        <ul className="list-disc space-y-1.5 pl-5">
          <li><Link className="buyer-text-link" to="/myntra-deals">SaveKaro’s current Myntra posts</Link></li>
          <li><a className="buyer-text-link" href="/how-savekaro-works#price-alerts">How SaveKaro matches price alerts</a></li>
          <li><a className="buyer-text-link" href="https://www.desidime.com/new">DesiDime’s public deal feed</a></li>
          <li><a className="buyer-text-link" href="https://www.desidime.com/stores/myntra">DesiDime’s Myntra store page</a></li>
          <li><a className="buyer-text-link" href="https://www.desidime.com/news/myntra-tricks-tips-hacks-to-find-loot-offers-credit-card-offers-coupons">DesiDime’s Myntra shopping guide</a></li>
        </ul>
      </section>
    </ContentPageShell>
  );
}

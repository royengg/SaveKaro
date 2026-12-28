import { CircleAlert, Filter, Layers, Link2, ShieldCheck, Tag, ThumbsUp } from "lucide-react";
import ContentPageShell from "@/components/content/ContentPageShell";
import { SectionTitle } from "@/components/content/SectionTitle";
import { QUICK_LINKS } from "@/lib/navigation";

const LAST_UPDATED = "December 2, 2026";

export default function HowSaveKaroVerifiesDeals() {
  return (
    <ContentPageShell
      title="How SaveKaro Verifies Deals"
      summary="SaveKaro does not promise that every deal is perfect, but it does try to reduce obvious bad links, duplicate posts, and low-value listings before they reach users."
      icon={ShieldCheck}
      accent="drops"
      lastUpdated={LAST_UPDATED}
      quickLinks={QUICK_LINKS}
    >
      <section>
        <SectionTitle icon={Link2} accent="trending">SaveKaro looks for real merchant links first</SectionTitle>
        <p>
          The first goal is to identify the actual store link behind a deal.
          If a merchant link is available in the post itself or in useful
          comments, SaveKaro tries to keep that link instead of sending users to
          a discussion page when it is not necessary.
        </p>
      </section>

      <section>
        <SectionTitle icon={Layers} accent="today">Duplicate and low-value posts are filtered down</SectionTitle>
        <p>
          The platform checks for repeated deals and low-signal posts so the
          feed is not overwhelmed by the same listing in slightly different
          wording. This helps keep the feed cleaner, especially during heavy
          sale periods.
        </p>
      </section>

      <section>
        <SectionTitle icon={Tag} accent="drops">Basic pricing signals are extracted</SectionTitle>
        <p>
          SaveKaro tries to capture deal price, original price, and discount
          information when those values are available in the source material.
          That creates a clearer summary, but users should still confirm the
          final merchant page because prices can change quickly.
        </p>
      </section>

      <section>
        <SectionTitle icon={Filter} accent="liked">Question posts and weak posts can be rejected</SectionTitle>
        <p>
          Not every community post is actually a deal. Support posts, low-detail
          posts, or posts that do not have enough signal can be skipped so they
          do not clutter the public deal inventory.
        </p>
      </section>

      <section>
        <SectionTitle icon={ThumbsUp} accent="trending">Community signals still matter</SectionTitle>
        <p>
          Saves, votes, and comments help show whether a deal is getting useful
          attention. These signals help, but they do not replace final checking
          by the buyer.
        </p>
      </section>

      <section className="content-callout" id="verification-example">
        <SectionTitle>Checking a ₹599 Amazon listing</SectionTitle>
        <p>
          On December 2, 2026, SaveKaro listed a 250 ml black AGARO Elite rechargeable
          chopper for ₹599. That was the price in the deal post. Open the retailer link and
          check that the selected colour and capacity still match. Check the current seller,
          stock and delivery for your pincode, then compare the cart total with the posted price.
        </p>
        <a className="buyer-text-link" href="https://savekaro.online/deal/cmx51jxng0e6jo201nndi4jqz">
          See the original SaveKaro listing
        </a>
      </section>

      <section>
        <SectionTitle icon={CircleAlert} accent="ink">What SaveKaro cannot guarantee</SectionTitle>
        <p>
          SaveKaro cannot guarantee stock, size availability, exact merchant
          variant pages, bank-offer eligibility, shipping terms, or how long a
          coupon will remain valid. The platform improves discovery, but the
          merchant page is still the final source of truth.
        </p>
      </section>
    </ContentPageShell>
  );
}

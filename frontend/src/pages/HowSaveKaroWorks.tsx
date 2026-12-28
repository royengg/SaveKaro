import { Bell, Layers, Link2, Radar, ShieldCheck, Store, ThumbsUp, WandSparkles, Workflow } from "lucide-react";
import { useEffect } from "react";
import { Link, useLocation } from "react-router-dom";
import ContentPageShell from "@/components/content/ContentPageShell";
import { SectionTitle } from "@/components/content/SectionTitle";
import { QUICK_LINKS } from "@/lib/navigation";
import { useAuthStore } from "@/store/authStore";

const LAST_UPDATED = "December 2, 2026";

export default function HowSaveKaroWorks() {
  const { hash } = useLocation();
  const isAuthenticated = useAuthStore((state) => state.isAuthenticated);

  useEffect(() => {
    if (hash === "#price-alerts") document.getElementById("price-alerts")?.scrollIntoView();
  }, [hash]);

  return (
    <ContentPageShell
      title="How SaveKaro Works"
      summary="SaveKaro is built to turn scattered deal posts into cleaner, easier-to-read deal pages with better links, clearer context, and community feedback."
      icon={Workflow}
      accent="trending"
      lastUpdated={LAST_UPDATED}
      quickLinks={QUICK_LINKS}
    >
      <section id="price-alerts">
        <SectionTitle icon={Bell} accent="today">How do SaveKaro price alerts work?</SectionTitle>
        <p>
          Sign in and save an exact product link or a keyword. You can add a maximum price.
          SaveKaro checks incoming deals against your alert and sends an in-app notification
          when a deal matches. You can also receive email if you enable alert emails.
          Retailer price changes only trigger an alert once a matching deal reaches SaveKaro.
        </p>
        <p>
          For example, set a ₹1,500 limit on a Myntra product link. If SaveKaro receives
          a deal for that product with a listed price of ₹1,299, it can send you an alert.
        </p>
        {isAuthenticated ? (
          <Link className="buyer-text-link" to="/alerts">Set a price alert</Link>
        ) : (
          <p>After signing in, open <strong>Price Alerts</strong> from your profile menu.</p>
        )}
      </section>

      <section>
        <SectionTitle icon={Radar} accent="trending">
          1. Deals are discovered from public deal-sharing sources
        </SectionTitle>
        <p>
          SaveKaro can pick up deals from public community deal posts and from
          direct user submissions. The aim is to surface relevant deals quickly
          without forcing users to sift through multiple threads and comments on
          their own.
        </p>
      </section>

      <section>
        <SectionTitle icon={Link2} accent="drops">
          2. Merchant links are cleaned up where possible
        </SectionTitle>
        <p>
          When a post contains a real merchant link, SaveKaro tries to use that
          instead of a discussion permalink. If the useful link is shared in the
          post body or comments, the system tries to pick that up so users can
          reach the actual store page more directly.
        </p>
      </section>

      <section>
        <SectionTitle icon={WandSparkles} accent="liked">3. Titles and prices are normalized</SectionTitle>
        <p>
          Community deal posts are often noisy, repetitive, or inconsistent.
          SaveKaro tries to clean titles, identify basic pricing information,
          and present the deal in a more readable format.
        </p>
      </section>

      <section>
        <SectionTitle icon={Layers} accent="today">4. Duplicate deals are reduced</SectionTitle>
        <p>
          The platform tries to avoid saving the same deal again and again in
          slightly different forms. When possible, overlapping posts are grouped
          or upgraded instead of creating unnecessary clutter.
        </p>
      </section>

      <section>
        <SectionTitle icon={ThumbsUp} accent="trending">
          5. Community feedback helps surface better deals
        </SectionTitle>
        <p>
          Votes, saves, submissions, and comments help signal which deals are
          attracting real interest. These are useful signals, but they are not a
          guarantee that every variant, size, or coupon will still be available
          when you open the store page.
        </p>
      </section>

      <section>
        <SectionTitle icon={Store} accent="drops">
          6. Final verification still happens on the merchant site
        </SectionTitle>
        <p>
          SaveKaro helps with discovery and cleanup, but the final truth still
          lives on the retailer’s website. You should always confirm price,
          availability, shipping, returns, and coupon validity before buying.
        </p>
      </section>

      <section>
        <SectionTitle icon={ShieldCheck} accent="ink">Want the verification detail?</SectionTitle>
        <p>
          If you want the link-checking and deal-validation side explained more
          clearly, read{" "}
          <Link
            to="/how-savekaro-verifies-deals"
            className="buyer-text-link"
          >
            How SaveKaro Verifies Deals
          </Link>
          .
        </p>
      </section>
    </ContentPageShell>
  );
}

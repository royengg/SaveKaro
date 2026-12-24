import { useState } from "react";
import {
  Check,
  Copy,
  HandCoins,
  LifeBuoy,
  Mail,
  PencilLine,
  Shield,
} from "lucide-react";
import { toast } from "sonner";
import ContentPageShell from "@/components/content/ContentPageShell";
import { SectionTitle } from "@/components/content/SectionTitle";
import { IconTile } from "@/components/layout/page-kit";
import { QUICK_LINKS } from "@/lib/navigation";

const LAST_UPDATED = "March 30, 2026";
const CONTACT_EMAIL = "rudrakshroystudy@gmail.com";

const TOPICS = [
  {
    icon: LifeBuoy,
    accent: "trending",
    title: "General support",
    body: "Broken merchant links, incorrect deal pages, site bugs, or account help.",
  },
  {
    icon: PencilLine,
    accent: "today",
    title: "Corrections and submissions",
    body: "Send the deal title and the correct link.",
  },
  {
    icon: Shield,
    accent: "drops",
    title: "Privacy or legal requests",
    body: "Privacy questions, data requests, or policy clarifications.",
  },
  {
    icon: HandCoins,
    accent: "liked",
    title: "Affiliate or disclosure questions",
    body: "How affiliate links work, or a disclosure issue to report.",
  },
] as const;

function CopyEmailButton() {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(CONTACT_EMAIL);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      toast.error("We couldn't copy the address");
    }
  };

  return (
    <button
      type="button"
      className="page-icon-button"
      onClick={handleCopy}
      title="Copy email address"
      aria-label={copied ? "Email address copied" : "Copy email address"}
    >
      {copied ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}
    </button>
  );
}

export default function Contact() {
  return (
    <ContentPageShell
      title="Contact SaveKaro"
      summary="If you need to report a bad link, ask a privacy question, request a correction, or get in touch about the platform, use the contact details below."
      icon={Mail}
      accent="liked"
      lastUpdated={LAST_UPDATED}
      quickLinks={QUICK_LINKS}
    >
      <section className="content-wide space-y-4">
        <div className="page-panel flex flex-wrap items-center gap-x-4 gap-y-3 p-5 md:p-6">
          <div className="min-w-0 flex-1 basis-60">
            <h2 className="flex items-center gap-1 text-lg font-semibold tracking-[-0.025em] text-foreground md:text-xl">
              <span className="min-w-0">{CONTACT_EMAIL}</span>
              <CopyEmailButton />
            </h2>
            <p className="text-sm text-muted-foreground">
              Read and answered by Rudraksh Roy, the solo developer behind SaveKaro.
            </p>
          </div>
          <a href={`mailto:${CONTACT_EMAIL}`} className="deal-action">
            <Mail className="h-4 w-4" aria-hidden="true" />
            Send email
          </a>
        </div>

        <ul className="grid gap-4 sm:grid-cols-2">
          {TOPICS.map((topic) => (
            <li key={topic.title} className="page-panel flex gap-4 p-5">
              <IconTile icon={topic.icon} accent={topic.accent} />
              <div className="min-w-0">
                <h3 className="font-semibold tracking-[-0.015em] text-foreground">{topic.title}</h3>
                <p className="mt-0.5 text-sm leading-relaxed text-muted-foreground">{topic.body}</p>
              </div>
            </li>
          ))}
        </ul>
      </section>

      <section>
        <SectionTitle>What helps in your message</SectionTitle>
        <p>
          To make support faster, include the deal title, the page URL, and a
          short explanation of what is wrong. If a merchant link is broken,
          include the correct working link if you have it.
        </p>
      </section>

      <section>
        <SectionTitle>Response expectations</SectionTitle>
        <p>
          SaveKaro is operated by one person, so replies may not be instant.
          The goal is still to review issues as quickly as possible, especially
          for broken links, privacy concerns, or incorrect public information.
        </p>
      </section>
    </ContentPageShell>
  );
}

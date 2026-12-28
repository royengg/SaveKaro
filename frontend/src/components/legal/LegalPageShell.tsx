import type { ComponentProps } from "react";
import ContentPageShell from "@/components/content/ContentPageShell";

const LEGAL_LINKS = [
  { to: "/privacy-policy", label: "Privacy" },
  { to: "/terms-and-conditions", label: "Terms" },
  { to: "/affiliate-disclosure", label: "Affiliate disclosure" },
];

export function LegalPageShell(
  props: Omit<ComponentProps<typeof ContentPageShell>, "quickLinks"> & { lastUpdated: string },
) {
  return <ContentPageShell quickLinks={LEGAL_LINKS} {...props} />;
}

export default LegalPageShell;

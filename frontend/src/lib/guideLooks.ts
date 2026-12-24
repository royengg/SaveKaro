import { BadgePercent, Scale, Shirt, TicketPercent, type LucideIcon } from "lucide-react";
import type { Accent } from "@/components/layout/page-kit";

export interface GuideLook {
  icon: LucideIcon;
  accent: Accent;
}

/** Icon and accent for each guide, shared by its card and its page. */
export const GUIDE_LOOKS = {
  "how-to-tell-if-a-discount-is-actually-good": { icon: BadgePercent, accent: "drops" },
  "how-to-compare-coupons-bank-offers-and-cashback": { icon: TicketPercent, accent: "today" },
  "best-fashion-deal-stores-in-india": { icon: Shirt, accent: "liked" },
  "savekaro-vs-desidime": { icon: Scale, accent: "trending" },
} as const satisfies Record<string, GuideLook>;

export const GUIDE_LINKS = [
  { to: "/guides/how-to-tell-if-a-discount-is-actually-good", label: "Discount quality" },
  { to: "/guides/how-to-compare-coupons-bank-offers-and-cashback", label: "Offers and cashback" },
  { to: "/guides/best-fashion-deal-stores-in-india", label: "Fashion stores" },
  { to: "/guides/savekaro-vs-desidime", label: "SaveKaro vs DesiDime" },
];

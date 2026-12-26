// The deal data the backend embeds in a deal document, read by the browser at startup.

export const DEAL_DATA = "deal-data";

export interface DealSeed<TDeal = unknown> {
  id: string;
  /** What GET /api/deals/:id returns to a signed-out visitor, without the envelope. */
  deal: TDeal;
  loadedAt: number;
}

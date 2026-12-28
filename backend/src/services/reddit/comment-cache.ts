import type { RedditComment } from "./client";

// Listing sorts overlap. Share successful reads within this worker only.
// Expire even unchanged counts so edits are picked up on a later pass.
export function createCommentCache(now = Date.now) {
  const entries = new Map<string, {
    count: number;
    expires: number;
    comments: RedditComment[];
  }>();
  return async (id: string, count: number | undefined, load: () => Promise<RedditComment[]>) => {
    const hit = entries.get(id);
    if (hit && hit.expires > now() && hit.count === count) return hit.comments;
    entries.delete(id);
    if (count === 0) return [];
    const comments = await load();
    // Empty responses may be temporary (including Reddit 403/404).
    if (count !== undefined && count > 0 && comments.length > 0) {
      if (entries.size >= 1000) entries.delete(entries.keys().next().value!);
      entries.set(id, { count, expires: now() + 45 * 60_000, comments });
    }
    return comments;
  };
}

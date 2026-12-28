/**
 * Extracts and normalizes the hostname from a URL.
 * Strips `www.` and `m.` prefixes and lowercases the result.
 */
export function normalizeHost(url: string): string | null {
  try {
    return new URL(url).hostname.replace(/^(www|m)\./i, "").toLowerCase();
  } catch {
    return null;
  }
}

const AMAZON_SHORT_HOST_PATTERN =
  /^(?:amzn\.(?:to|com|in|co\.uk|de|ca|com\.au)|a\.co|link\.amazon)$/i;

/** Amazon's own short-link hosts. Expects a host without `www.`. */
export function isAmazonShortHost(host: string): boolean {
  return AMAZON_SHORT_HOST_PATTERN.test(host);
}

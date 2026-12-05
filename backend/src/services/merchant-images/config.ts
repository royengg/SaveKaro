const approvedHosts = new Set(
  (process.env.MERCHANT_IMAGE_HOSTS || "")
    .split(",")
    .map((host) => host.trim().toLowerCase())
    .filter(Boolean),
);

export function isMerchantImageHostEnabled(host: string): boolean {
  return approvedHosts.has(host);
}

export function hasMerchantImageHosts(): boolean {
  return approvedHosts.size > 0;
}

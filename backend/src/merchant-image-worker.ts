import { chromium, type Browser } from "playwright-core";
import logger from "./lib/logger";
import prisma from "./lib/prisma";
import { discoverMyntraImage } from "./services/merchant-images/myntra";
import { discoverMerchantImage, verifyMyntraGallery } from "./services/merchant-images/browser.mjs";
import { discoverStructuredImage } from "./services/merchant-images/structured-image";
import { createMerchantImageProcessor } from "./services/merchant-images/jobs";

const IDLE_POLL_MS = 4000;
const BETWEEN_CHECKS_MS = 500;
let browser: Browser | undefined;
let stopping = false;

async function getBrowser(): Promise<Browser> {
  if (browser?.isConnected()) return browser;

  // The browser inherits runtime paths while application credentials stay with the worker.
  const env = Object.fromEntries(
    ["PATH", "HOME", "TMPDIR", "LANG", "LC_ALL", "DISPLAY", "XDG_RUNTIME_DIR"].flatMap(
      (name) => typeof process.env[name] === "string" ? [[name, process.env[name]!]] : [],
    ),
  );
  browser = await chromium.launch({
    env,
    executablePath: process.env.CHROMIUM_PATH || undefined,
    chromiumSandbox: process.env.MERCHANT_IMAGE_CHROMIUM_SANDBOX !== "false",
    args: process.env.MERCHANT_IMAGE_CHROMIUM_SANDBOX === "false" ? ["--no-zygote"] : [],
    timeout: 15_000,
  });
  return browser;
}

async function main() {
  await prisma.$connect();

  const processNext = createMerchantImageProcessor(async (target, deal) => {
    if (target.kind === "myntra") {
      const result = await discoverMyntraImage(target.url, async (title, images, store) =>
        verifyMyntraGallery(await getBrowser(), store, title, images, deal.imageUrl));
      const { host, status, pageTitle, reason } = result;
      logger.info({ host, status, pageTitle, reason }, "Myntra image discovery");
      return result;
    }
    if (target.kind === "metadata") return discoverStructuredImage(target.url, deal.imageUrl);
    const gallery = await discoverMerchantImage(await getBrowser(), target.target, deal);
    if (gallery.blocked || gallery.sourceImage) return gallery;
    const metadata = await discoverStructuredImage(target.target.url, deal.imageUrl);
    return metadata.sourceImage || metadata.blocked || metadata.retryable ? metadata : gallery;
  });

  while (!stopping) {
    try {
      const hadJob = await processNext();
      if (!stopping) await Bun.sleep(hadJob ? BETWEEN_CHECKS_MS : IDLE_POLL_MS);
    } catch (error) {
      logger.error({ error }, "Merchant image job could not be saved");
      if (!stopping) await Bun.sleep(IDLE_POLL_MS);
    }
  }
}

process.on("SIGINT", () => { stopping = true; });
process.on("SIGTERM", () => { stopping = true; });

try {
  await main();
} finally {
  await browser?.close().catch(() => undefined);
  await prisma.$disconnect();
}

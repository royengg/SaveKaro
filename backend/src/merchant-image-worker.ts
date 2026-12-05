import { chromium, type Browser } from "playwright-core";
import logger from "./lib/logger";
import prisma from "./lib/prisma";
import { discoverMerchantImage } from "./services/merchant-images/browser.mjs";
import { hasMerchantImageHosts } from "./services/merchant-images/config";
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
  if (!hasMerchantImageHosts()) {
    logger.info("Merchant image worker will check eligibility with no retailer galleries enabled");
  }

  const processNext = createMerchantImageProcessor(async (target, deal) => {
    return discoverMerchantImage(await getBrowser(), target, deal);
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

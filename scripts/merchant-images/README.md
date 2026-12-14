# Merchant deal image experiment

This experiment uses the saved deal's destination and a signed-out Playwright browser to find the linked product gallery. It skips Reddit destinations, explicit deal roundups, unsupported stores, and merchant pages without a verified product or usable gallery image. The approved image is captured on its own. A working image from the same gallery is reused when the URLs match. A generic or unrelated display title takes the listing name. Capture failures retain the existing title and image.

Run from the SaveKaro repository root with a local API connected to the desired database, a built frontend, and a local Chromium installation.

```sh
npm ci --prefix scripts/merchant-images
CHROMIUM_PATH=/path/to/chromium npm run --prefix scripts/merchant-images capture -- --count 12
node scripts/merchant-images/preview.mjs
```

Use `--count` for up to 100 active deals in a region. Use repeated `--deal ID` arguments for a specific comparison set or `--region CANADA` for a different feed. The capture manifest records which rows reached the browser and why the preview retains an original image. The default source is `http://127.0.0.1:3146`. Specify `--api` for a different local API port. The preview serves the built frontend on `http://127.0.0.1:4146` and the comparison at `/__merchant-images/`.

The preview applies captures only when the deal still has the same root link, title, and source image. The database is read through public deal routes. The preview rejects write requests. Keep the local capture directory private and review each retailer's asset terms before publishing any captures.


## Automatic checks in deployment

The scraper creates one image job in the same database write as each new deal. The Compose `merchant-image-worker` polls for jobs and publishes a verified catalog image URL through the existing deal API. The image check runs separately from ingestion. Reddit links, roundups, and listings without a verified product image keep their original presentation.

Run the Compose stack after the normal backend migrations. The worker needs no retailer setting. It reads product galleries on stores with dedicated adapters and checks a linked page’s Product metadata for other retailers. It uses a merchant-hosted image URL when it can verify one. Unconfirmed pages fall back to the original deal. On Amazon, the worker submits the "Continue shopping" check once when its answer is already filled in, then keeps that store's session cookie for later visits. A check that asks for typed characters counts as blocked. When a store shows a bot check or returns HTTP 403 or 429, the deal keeps its original image and is checked again later, backing off from 30 minutes to 12 hours over up to six attempts. Visits to the same store are spaced at least 20 seconds apart.

Production displays verified merchant URLs. The manual experiment saves screenshots locally for comparison. Successful production image URLs are refreshed about once a day while the deal is active. The app can use the original image if a selected merchant photo stops loading. Existing rows receive checks when a scrape changes the title, root product link, or a previously missing original image.

The worker runs Chromium as a separate unprivileged user with the [Playwright seccomp profile](https://github.com/microsoft/playwright/blob/v1.65.2/utils/docker/seccomp_profile.json) under the accompanying `backend/merchant-image-seccomp.LICENSE`.

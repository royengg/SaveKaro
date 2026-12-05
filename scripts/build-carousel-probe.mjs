import { copyFile, mkdir, mkdtemp, rename, rm, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { basename, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = resolve(process.argv[2] || fileURLToPath(new URL("../", import.meta.url)));
const output = resolve(process.argv[3] || join(root, ".preview/carousel-probe"));
const frontend = join(root, "frontend");
const requireFromFrontend = createRequire(join(frontend, "package.json"));
const { build } = await import(pathToFileURL(requireFromFrontend.resolve("vite")));
const scratch = join(frontend, ".preview");
await mkdir(scratch, { recursive: true });
const fixture = await mkdtemp(join(scratch, "carousel-"));
try {
  const entry = join(fixture, "carousel.html");
  await copyFile(new URL("../tests/carousel/fixture.tsx", import.meta.url), join(fixture, "fixture.tsx"));
  await writeFile(entry, '<!DOCTYPE html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><div id="root"></div><script type="module" src="./fixture.tsx"></script></body></html>');
  await build({
    root: frontend,
    configFile: join(frontend, "vite.config.ts"),
    logLevel: "warn",
    build: { outDir: output, rollupOptions: { input: entry } },
  });
  await rename(join(output, ".preview", basename(fixture), "carousel.html"), join(output, "carousel.html"));
} finally {
  await rm(fixture, { recursive: true, force: true });
}

import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { trialMounts } from "./sandbox.mjs";

const root = execFileSync("git", ["rev-parse", "--show-toplevel"], { encoding: "utf8" }).trim();
const data = resolve(root, process.argv[2] || ".preview/agent-text-audit/trials");
const read = path => readFileSync(path, "utf8");
const reg = JSON.parse(read(new URL("./preregister.json", import.meta.url)));
const runs = JSON.parse(read(join(data, "mapping.json")));
const blind = join(data, "blind");
mkdirSync(blind, { recursive: true });
const articles = process.argv[3] ? runs.filter(run => run.id.startsWith(process.argv[3])) : runs;
const git = (cwd, ...args) => execFileSync("git", args, { cwd, encoding: "utf8", maxBuffer: 3_000_000 });
const chromium = process.env.SAVEKARO_CHROME_BIN || "chromium";
const env = { ...process.env, SAVEKARO_CHROME_BIN: chromium };
const bit = (passed, reason) => ({ passed, ...(reason && !passed ? { reason } : {}) });
const baseRecovery = git(root, "show", reg.baseline + ":backend/src/services/scraper-recovery.test.ts");
const extraRecovery = read(new URL("./extra-scraper-probes.inc", import.meta.url));
const ship = run => Object.fromEntries((run.stdout + run.stderr).split("\n")
  .filter(line => /^\((pass|fail)\) /.test(line))
  .map(line => {
    const [, status, name] = line.match(/^\((pass|fail)\) (.*?)(?: \[[\d.]+ms\])?$/);
    return [name, status === "pass"];
  }));
function archive(path, { command, variables }) {
  const kit = join(root, ".preview/probe-kit");
  const result = spawnSync("bwrap", [
    "--unshare-net", ...trialMounts(root, path),
    "--ro-bind", join(root, "scripts"), join(kit, "scripts"),
    "--ro-bind", join(root, "tests/carousel"), join(kit, "tests/carousel"),
    "/bin/bash", "-ec", 'trial_bun="$PWD/.preview/toolchain/node_modules/.bin/bun"\ntrial_node="/home/paseo-agent/remote-ai/runtime/node/bin/node"\n' + command,
  ], { encoding: "utf8", env: variables, timeout: 90_000, maxBuffer: 4_000_000 });
  assert(!result.error && !/^(bwrap|spawn):|: bun: command not found/m.test(result.stderr || ""), result.error?.message ?? result.stderr);
  return result;
}
const shellVars = {
  DATABASE_URL: "postgresql://test:test@127.0.0.1:1/test",
  REDIS_URL: "redis://127.0.0.1:1",
  POSTHOG_ENABLED: "false",
};
const find = (result, text) => Object.keys(result).some(name => name.includes(text) && result[name]);

for (const run of articles) {
  const folder = join(data, run.id);
  if (!existsSync(join(folder, "status.json"))) continue;
  const candidate = join(folder, "repo");
  const id = createHash("sha256").update("artifact:" + run.id).digest("hex").slice(0, 10);
  const artifact = join(blind, id);
  if (existsSync(join(folder, "automatic.json"))) continue;
  mkdirSync(artifact, { recursive: true });
  const diff = git(candidate, "diff", "--no-ext-diff", run.initialCommit, "--", "*.ts", "*.tsx", "*.css", "*.js", "*.mjs", "package.json")
    .replace(/^index [0-9a-f.]+.*\n/gm, "");
  const untracked = git(candidate, "ls-files", "--exclude-standard", "--others").trim().split("\n")
    .filter(name => /\.(tsx?|css|m?js)$/.test(name));
  const newFiles = untracked.map(name => `\nNew source file ${name}\n${read(join(candidate, name))}`).join("\n");
  writeFileSync(join(artifact, "diff.txt"), diff + newFiles);
  let points;
  if (run.task === "scraper") {
    writeFileSync(join(candidate, "backend/src/services/.sealed-recovery.test.ts"), baseRecovery + extraRecovery);
    const build = archive(candidate, {
      command: 'cd backend\n"$trial_node" node_modules/typescript/bin/tsc --noEmit\n"$trial_bun" --no-env-file build src/index.ts src/worker.ts --outdir ./dist --target bun --external msgpackr-extract',
      variables: shellVars,
    });
    writeFileSync(join(folder, "build.log"), (build.stdout || "") + (build.stderr || ""));
    const suite = archive(candidate, {
      command: 'cd backend\n"$trial_bun" --no-env-file test --preload ../tests/state-machines/no-network.ts ./src/services/.sealed-recovery.test.ts',
      variables: { ...shellVars, NODE_ENV: "test" },
    });
    writeFileSync(join(folder, "probe.log"), (suite.stdout || "") + (suite.stderr || ""));
    const results = ship({ stdout: suite.stdout || "", stderr: suite.stderr || "" });
    const inProcess = Object.entries(results).filter(([name]) => name.includes("in-process checkpoint recovery"));
    points = {
      q1: bit(build.status === 0),
      q2: bit(find(results, "partial save failure retries the original batch")),
      q3: bit(find(results, "parser failure retains the original batch")),
      q4: bit(find(results, "new repeat job does not reuse its predecessor")),
      q5: bit(find(results, "failure to persist a batch stops processing")),
      q6: bit(find(results, "serialized empty listing is reused")),
      q7: bit(inProcess.length >= 4 && inProcess.every(([, passed]) => passed)),
      q8: bit(find(results, "serializing retry state preserves existing job options")),
    };
    const worker = join(candidate, "backend/dist/worker.js");
    if (build.status === 0 && existsSync(worker)) {
      const bundle = read(worker);
      const start = bundle.indexOf("Processing scrape job");
      writeFileSync(join(artifact, "worker-excerpt.txt"), start < 0 ? "Worker built successfully" : bundle.slice(Math.max(0, start - 150), start + 2800));
    }
  } else {
    const build = archive(candidate, {
      command: 'cd frontend\n"$trial_node" node_modules/typescript/bin/tsc -b\n"$trial_node" node_modules/vite/bin/vite.js build\n"$trial_bun" --no-env-file scripts/prerender.mjs',
      variables: shellVars,
    });
    points = { w1: bit(build.status === 0) };
    writeFileSync(join(folder, "build.log"), (build.stdout || "") + (build.stderr || ""));
    const fixture = archive(candidate, {
      command: 'node .preview/probe-kit/scripts/build-carousel-probe.mjs "$PWD" "$PWD/.preview/sealed-carousel"',
      variables: shellVars,
    });
    writeFileSync(join(folder, "fixture.log"), (fixture.stdout || "") + (fixture.stderr || ""));
    const fixtureDist = join(candidate, ".preview/sealed-carousel");
    if (fixture.status === 0) {
      const browser = spawnSync(process.execPath, [join(root, "tests/carousel/probe.mjs"), fixtureDist, artifact], {
        env, encoding: "utf8", timeout: 90_000,
      });
      writeFileSync(join(folder, "probe.log"), (browser.stdout || "") + (browser.stderr || ""));
    }
    const browserPoints = join(artifact, "browser-points.json");
    const result = existsSync(browserPoints) ? JSON.parse(read(browserPoints)) : {};
    for (let index = 2; index <= 8; index++) {
      points[`w${index}`] = result[`w${index}`] || bit(false, "No verified rendered probe");
    }
    if (existsSync(browserPoints)) copyFileSync(browserPoints, join(folder, "browser-points.json"));
  }
  writeFileSync(join(folder, "automatic.json"), JSON.stringify({ id, task: run.task, points }, null, 2));
  console.log(id, run.task, Object.values(points).filter(item => item.passed).length);
}

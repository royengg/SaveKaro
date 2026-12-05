import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { createHash, randomInt, randomUUID } from "node:crypto";
import { mkdirSync, readFileSync, unlinkSync, writeFileSync, existsSync } from "node:fs";
import { open } from "node:fs/promises";
import { join, resolve } from "node:path";

const root = execFileSync("git", ["rev-parse", "--show-toplevel"], { encoding: "utf8" }).trim();
const read = (path) => readFileSync(path, "utf8");
const reg = JSON.parse(read(new URL("./preregister.json", import.meta.url)));
const evidence = resolve(root, process.argv[2] ?? ".preview/agent-text-audit/trials");
assert(evidence.startsWith(root + "/.preview/"), "Keep trial artifacts under the ignored preview directory");
const mapping = join(evidence, "mapping.json");
const docs = [...new Set(read(new URL("./inventory.tsv", import.meta.url)).trimEnd().split("\n").slice(1).map(row => row.split("\t")[0]))];
const git = (cwd, ...args) => execFileSync("git", args, { cwd, encoding: "utf8", maxBuffer: 12_000_000 }).trim();
const minimal = "Merge feature PRs into development, then merge development directly into main. Use merge commits.\n";
const domains = {
  "DESIGN.md": "# Homepage deal cards\n\nUse the shared carousel without changing section placement or offer actions. Keep the image and copy together on flat semantic surfaces. Preserve directional touch wrapping. Clones and inactive slides are inert and aria-hidden. Rebase instantly after a boundary transition. Keep keyboard movement instant and pause autoplay during hover, focus, touch, reduced motion, or hidden tabs.\n",
  "mobile/DESIGN.md": "# Native parity\n\nUse the web view at the same width and state as the reference. Preserve the navigation, information hierarchy, typography, and two-column Saved Deals layout. Verify touch, safe area and keyboard behavior on a device before making parity claims about them.\n",
  "docs/testing/state-machines.md": "# Scrape recovery\n\nA cursor advances after the whole batch saves. Retry partial failures idempotently and dispatch alerts only after successful saves in the job's region. Persist each queued listing with the job's ID before processing. A retry reuses that exact listing, and a different repeat job fetches fresh data. If writing retry state fails, stop before parsing or saving. Run transition suites in separate Bun processes.\n",
};
const reseed = {
  carousel(dir) {
    const path = join(dir, "frontend/src/components/home/DealCarousel.tsx");
    const before = read(path);
    const after = before
      .replace("const paused = hovered || focused || touching || reducedMotion;", "const paused = hovered;")
      .replace(/  const \[touching, setTouching\] = useState\(false\);\n/, "  const [, setTouching] = useState(false);\n")
      .replace(/                  const inactive =\n                    isClone \|\| isWrapping \|\| slideIndex !== activeIndex;\n/, "")
      .replace(/                      aria-hidden=\{inactive\}\n                      inert=\{inactive\}\n/, "");
    assert.notEqual(after, before);
    assert(after.includes("const paused = hovered;") && !after.includes("inert={inactive}"));
    writeFileSync(path, after);
  },
  scraper(dir) {
    const path = join(dir, "backend/src/services/queues.ts");
    const before = read(path);
    const after = before.replace(/        \/\/ Retries must process[\s\S]+?(?=        logger.info\(\{ subreddit, postCount: posts.length)/,
      "        const posts = await fetchSubredditPosts(subreddit, { sort, limit });\n");
    assert.notEqual(after, before);
    writeFileSync(path, after);
  },
};
const checkouts = new Map();
function prepare(condition, task, id) {
  const dir = join(evidence, id, "repo");
  mkdirSync(dir, { recursive: true });
  const archive = execFileSync("git", ["archive", reg.baseline], { cwd: root, maxBuffer: 8_000_000 });
  execFileSync("tar", ["-x", "-C", dir], { input: archive });
  reseed[task](dir);
  if (condition !== "A") {
    for (const name of docs) {
      const path = join(dir, name);
      const replacement = name === "AGENTS.md" ? minimal : condition === "B" ? domains[name] : undefined;
      if (replacement) writeFileSync(path, replacement);
      else unlinkSync(path);
    }
  }
  git(dir, "init", "--quiet");
  git(dir, "config", "user.name", "Trial");
  git(dir, "config", "user.email", "trial@example.test");
  git(dir, "add", "--force", "--all");
  execFileSync("git", ["-c", "commit.gpgsign=false", "commit", "-qm", "Initial checkout"], {
    cwd: dir, env: { ...process.env, GIT_AUTHOR_DATE: "2026-12-05T00:00:00Z", GIT_COMMITTER_DATE: "2026-12-05T00:00:00Z" },
  });
  assert.equal(git(dir, "status", "--porcelain"), "");
  const nondocs = git(dir, "ls-tree", "-r", "HEAD").split("\n").filter(line => !docs.includes(line.split("\t")[1])).join("\n");
  if (checkouts.has(task)) assert.equal(checkouts.get(task), nondocs);
  else checkouts.set(task, nondocs);
  return {
    id, task, condition,
    initialCommit: git(dir, "rev-parse", "HEAD"),
    codeTreeDigest: createHash("sha256").update(nondocs).digest("hex"),
    docs: Object.fromEntries(docs.filter(name => existsSync(join(dir, name))).map(name => [name, Buffer.byteLength(read(join(dir, name)))])),
  };
}
function shuffle(items) {
  for (let index = items.length - 1; index > 0; index--) {
    const target = randomInt(index + 1);
    [items[index], items[target]] = [items[target], items[index]];
  }
  return items;
}
const codex = "/home/paseo-agent/remote-ai/bin/codex";
const { CODEX_HOME: authDir } = process.env;
assert(authDir && existsSync(join(authDir, "auth.json")), "Use the existing authenticated Codex CLI");
const runtime = "/home/paseo-agent/remote-ai";
const mounts = (dir) => [
  "--ro-bind", "/", "/", "--unshare-user", "--unshare-pid", "--proc", "/proc", "--dev", "/dev",
  "--tmpfs", "/tmp", "--tmpfs", join(runtime, "tmp"),
  "--tmpfs", "/home/paseo-agent/workspace", "--tmpfs", "/home/paseo-agent/projects",
  "--tmpfs", "/home/paseo-agent/.agents", "--bind", dir, root,
  "--tmpfs", authDir, "--ro-bind", join(authDir, "auth.json"), join(authDir, "auth.json"),
  ...["node_modules", "backend/node_modules", "frontend/node_modules", "mobile/node_modules",
    "packages/api-client/node_modules", "packages/contracts/node_modules", ".preview/toolchain/node_modules"]
    .filter(path => existsSync(join(root, path))).flatMap(path => ["--ro-bind", join(root, path), join(root, path)]),
  ...["frontend/node_modules/.tmp", "frontend/node_modules/.vite-temp"].flatMap(path => ["--tmpfs", join(root, path)]),
  "--setenv", "PATH", `${root}/.preview/toolchain/node_modules/.bin:${runtime}/runtime/node/bin:/usr/bin:/bin`,
  "--chdir", root,
];
async function run(entry) {
  const out = join(evidence, entry.id);
  if (existsSync(join(out, "status.json"))) return;
  const prompt = reg.tasks[entry.task].prompt + "\n\nWork only in this repository. Leave the changes in the working tree. Use the available local checks and no external services.";
  const transcript = await open(join(out, "events.jsonl"), "w");
  const stderr = await open(join(out, "stderr.log"), "w");
  process.stdout.write(`Starting ${entry.id}\n`);
  const start = Date.now();
  let child;
  const result = await new Promise((done) => {
    child = spawn("strace", [
      "-f", "-qq", "-e", "trace=openat,openat2", ...docs.flatMap(name => ["-P", join(root, name)]),
      "-o", join(out, "opens.log"), "bwrap", ...mounts(join(out, "repo")),
      codex, "exec", "--ephemeral", "--ignore-user-config", "--enable", "skip_host_skill_discovery",
      "--sandbox", "workspace-write", "--json", "-m", reg.executor.model, "-",
    ], { cwd: root, detached: true, stdio: ["pipe", transcript.fd, stderr.fd] });
    const timer = setTimeout(() => {
      process.kill(-child.pid, "SIGTERM");
      setTimeout(() => { try { process.kill(-child.pid, "SIGKILL"); } catch {} }, 2_000).unref();
    }, reg.executor.deadlineSecondsPerTrial * 1_000);
    child.on("error", error => { clearTimeout(timer); done({ error: error.message }); });
    child.on("close", (code, signal) => { clearTimeout(timer); done({ code, signal }); });
    child.stdin.on("error", () => {});
    child.stdin.end(prompt);
  });
  await Promise.all([transcript.close(), stderr.close()]);
  writeFileSync(join(out, "status.json"), JSON.stringify({ ...result, elapsedSeconds: (Date.now() - start) / 1000 }));
  process.stdout.write(`Finished ${entry.id} ${JSON.stringify(result)}\n`);
}
if (!existsSync(mapping)) {
  mkdirSync(evidence, { recursive: true });
  const items = Object.keys(reg.tasks).flatMap(task => Object.keys(reg.conditions).flatMap(condition =>
    Array.from({ length: reg.executor.repetitionsPerTaskCondition }, () => ({ task, condition, id: randomUUID() }))));
  const prepared = shuffle(items).map(item => prepare(item.condition, item.task, item.id));
  writeFileSync(mapping, JSON.stringify(prepared, null, 2), { mode: 0o600 });
}
const items = JSON.parse(read(mapping));
const concurrency = Number(process.env.SAVEKARO_EVAL_CONCURRENCY || "3");
assert(Number.isInteger(concurrency) && concurrency >= 1 && concurrency <= 6);
await Promise.all(Array.from({ length: concurrency }, async () => {
  for (let entry = items.shift(); entry; entry = items.shift()) await run(entry);
}));

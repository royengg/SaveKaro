import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";

const root = execFileSync("git", ["rev-parse", "--show-toplevel"], { encoding: "utf8" }).trim();
const paths = execFileSync("git", ["ls-files", "-z", "--", "*.md", "*.mdx", "*.mdc"], { cwd: root, encoding: "utf8" })
  .split("\0").filter(Boolean);
const failures = [];
for (const path of paths) {
  const file = resolve(root, path);
  if (!existsSync(file)) continue;
  const text = readFileSync(file, "utf8").replace(/^```[^\n]*\n[\s\S]*?^```/gm, "");
  for (const match of text.matchAll(/\]\((?:<([^>]+)>|([^\s)]+))(?:\s+"[^"]*")?\)/g)) {
    const link = match[1] || match[2];
    if (/^(?:[a-z][a-z+.-]*:|\/|#)/i.test(link)) continue;
    const target = decodeURIComponent(link.split(/[?#]/)[0]);
    if (!existsSync(resolve(dirname(file), target))) failures.push(`${path} → ${link}`);
  }
}
assert.deepEqual(failures, [], "Broken relative documentation links");
console.log(`Checked local links in ${paths.length} Markdown files`);

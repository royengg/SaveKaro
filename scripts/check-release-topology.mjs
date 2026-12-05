import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";

const [head, base, source] = process.argv.slice(2);
assert(head && base && source, "Pass the merge commit, previous base, and expected source");
const git = (...args) => execFileSync("git", args, { encoding: "utf8" }).trim();
const parents = git("show", "-s", "--format=%P", head).split(" ");
assert.equal(parents.length, 2, "Release requires a merge commit");
assert.equal(parents[0], git("rev-parse", base), "The base must be the first merge parent");
assert.equal(parents[1], git("rev-parse", source), "The source must be the second merge parent");
console.log("Merge parents preserve both branches");

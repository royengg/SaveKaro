import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = path => JSON.parse(readFileSync(path, "utf8"));
const prompts = read(new URL("./prompts.json", import.meta.url));
const followup = read(new URL("./follow-up.json", import.meta.url));
const baseline = read(new URL("./gemini-baseline.json", import.meta.url));
const byId = new Map(prompts.map(prompt => [prompt.id, prompt]));
assert.equal(byId.size, 29);
assert.deepEqual(
  Object.values(followup.groups).flat().sort(),
  prompts.filter(prompt => prompt.id.startsWith("p")).map(prompt => prompt.id).sort(),
);
const path = process.argv[2];
assert(path, "Pass a JSON array of scored answer records");
const unique = new Set();
const engines = new Map();

function ownSource(value) {
  const url = new URL(value);
  return url.protocol === "https:" && (url.hostname === "savekaro.online" || url.hostname.endsWith(".savekaro.online"));
}

for (const row of read(path)) {
  const { engine, promptId, sample, mentioned, recommended, sourceUrls, accurate } = row;
  assert(typeof engine === "string" && engine && byId.has(promptId));
  assert(Number.isInteger(sample) && sample > 0);
  assert(typeof mentioned === "boolean" && typeof recommended === "boolean");
  assert(Array.isArray(sourceUrls) && sourceUrls.every(url => typeof url === "string"));
  assert(accurate === null || typeof accurate === "boolean");
  const key = JSON.stringify([engine, promptId, sample]);
  assert(!unique.has(key), `Duplicate answer ${key}`);
  unique.add(key);
  const list = engines.get(engine) || [];
  list.push({ ...row, ownSource: sourceUrls.some(ownSource) });
  engines.set(engine, list);
}

function counts(rows) {
  return {
    responses: rows.length,
    mentioned: rows.filter(row => row.mentioned).length,
    recommended: rows.filter(row => row.recommended).length,
    cited: rows.filter(row => row.ownSource).length,
  };
}
const results = Object.fromEntries([...engines].map(([engine, rows]) => {
  const first = rows.filter(row => row.sample === 1);
  const discovery = first.filter(row => row.promptId.startsWith("p"));
  const branded = first.filter(row => row.promptId.startsWith("b"));
  const repeat = rows.filter(row => baseline.repeat.promptIds.includes(row.promptId) && row.sample <= baseline.repeat.samplesPerPrompt);
  return [engine, {
    discovery: counts(discovery),
    branded: {
      responses: branded.length,
      accurate: branded.filter(row => row.accurate === true).length,
      inconclusive: branded.filter(row => row.accurate === null).length,
    },
    repeat: counts(repeat),
    recurring: baseline.repeat.promptIds.filter(id => repeat.filter(row =>
      row.promptId === id && row.accurate && (row.recommended || row.ownSource)
    ).length >= followup.minimumRecurring),
  }];
}));
console.log(JSON.stringify(results, null, 2));

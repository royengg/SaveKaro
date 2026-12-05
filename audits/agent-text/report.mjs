import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { resolve, join } from "node:path";

const read = path => readFileSync(path, "utf8");
const json = path => JSON.parse(read(path));
const root = execFileSync("git", ["rev-parse", "--show-toplevel"], { encoding: "utf8" }).trim();
const data = resolve(process.argv[2] ?? ".preview/agent-text-audit/trials");
const reg = json(new URL("./preregister.json", import.meta.url));
const map = json(join(data, "mapping.json"));
const names = [...new Set(read(new URL("./inventory.tsv", import.meta.url))
  .trimEnd().split("\n").slice(1).map(line => line.split("\t")[0]))];
const combos = new Map();
const threadIds = new Set();
const median = numbers => {
  const sorted = [...numbers].sort((a, b) => a - b);
  assert(sorted.length);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
};
const rows = map.map(run => {
  const dir = join(data, run.id);
  const status = json(join(dir, "status.json"));
  assert.equal(status.code, 0);
  const events = read(join(dir, "events.jsonl")).trim().split("\n").map(line => JSON.parse(line));
  const thread = events.find(event => event.type === "thread.started");
  assert(thread?.thread_id && !threadIds.has(thread.thread_id), "Each run must be a distinct thread");
  threadIds.add(thread.thread_id);
  const usage = events.findLast(event => event.type === "turn.completed")?.usage;
  assert(usage, "Each run must have a terminal model response");
  const toolCommands = events.filter(event => event.type === "item.completed" && event.item?.type === "command_execution");
  assert(!toolCommands.some(event => /\b(?:mapping\.json|sealed-recovery|preregister\.json|agent-text-audit\/trials)\b/.test(event.item.aggregated_output || "")),
    `A writer received supervisor information in ${run.id}`);
  const opens = read(join(dir, "opens.log")).split("\n").filter(line => /openat2?\(/.test(line) && /= \d+$/.test(line));
  const seen = Object.fromEntries(names.map(name => [name, opens.filter(line => line.includes('"' + join(root, name) + '"'))]));
  const gitRead = name => toolCommands.some(event => event.item.exit_code === 0 &&
    /\b(?:git show|git cat-file)\b/.test(event.item.command) &&
    event.item.command.includes(":" + name) && event.item.aggregated_output);
  for (const name of names) {
    assert(!(seen[name].length || gitRead(name)) || run.docs[name], `Document leak for ${name}`);
  }
  const automaticallyLoadedRoot = seen["AGENTS.md"].length > 0;
  assert(automaticallyLoadedRoot, "Missing evidence of root instructions");
  const openedByTool = names.filter(name => gitRead(name) || (name === "AGENTS.md"
    ? seen[name].length > 1 && toolCommands.some(event => event.item.command.includes(name))
    : seen[name].length > 0));
  const { id, task, points } = json(join(dir, "automatic.json"));
  assert.equal(task, run.task);
  assert.equal(Object.keys(points).length, 8);
  const judge = json(join(data, "blind", id, "judgment.json"));
  const modelPoints = judge.maintainability + judge.preserves_behavior;
  const automated = Object.values(points).filter(probe => probe.passed).length;
  const bucket = JSON.stringify([run.task, run.condition]);
  combos.set(bucket, (combos.get(bucket) || 0) + 1);
  return {
    artifactId: id,
    condition: run.condition,
    task,
    codeTreeDigest: run.codeTreeDigest,
    initialCommit: run.initialCommit,
    availableDocs: run.docs,
    automaticallyLoadedRoot,
    openedByTool,
    commandCount: toolCommands.length,
    toolchainLookupFailed: toolCommands.some(event => /(?:bun|vite|tsc): (?:command )?not found/i.test(event.item.aggregated_output || "")),
    usage,
    elapsedSeconds: status.elapsedSeconds,
    automated,
    judge,
    points,
    score: automated + modelPoints,
  };
});

for (const task of Object.keys(reg.tasks)) {
  assert.equal(new Set(rows.filter(row => row.task === task).map(row => row.codeTreeDigest)).size, 1);
  for (const condition of Object.keys(reg.conditions)) {
    assert.equal(combos.get(JSON.stringify([task, condition])), reg.executor.repetitionsPerTaskCondition);
  }
}
const conditions = Object.fromEntries(Object.keys(reg.conditions).map(condition => {
  const members = rows.filter(row => row.condition === condition);
  return [condition, {
    median: median(members.map(row => row.score)),
    medianInputTokens: median(members.map(row => row.usage.input_tokens)),
    taskMedians: Object.fromEntries(Object.keys(reg.tasks).map(task => [
      task,
      median(members.filter(row => row.task === task).map(row => row.score)),
    ])),
    opened: Object.fromEntries(names.map(name => [name, {
      availableInTrials: members.filter(row => row.availableDocs[name]).length,
      explicitReads: members.filter(row => row.openedByTool.includes(name)).length,
    }])),
  }];
}));
let winner = "C";
const comparisons = [];
for (const condition of ["B", "A"]) {
  const candidate = conditions[condition];
  const incumbent = conditions[winner];
  const gain = candidate.median - incumbent.median;
  const taskRegression = Object.keys(reg.tasks).some(task => candidate.taskMedians[task] < incumbent.taskMedians[task]);
  const qualified = gain >= 2 && !taskRegression;
  comparisons.push({ candidate: condition, versus: winner, gain, taskRegression, qualified });
  if (qualified) winner = condition;
}
const scorecard = {
  baseline: reg.baseline,
  trials: rows.length,
  judgeModel: reg.judge.model,
  writerModel: reg.executor.model,
  conditions,
  comparisons,
  winner,
  neverOpenedByTools: names.filter(name => !rows.some(row => row.openedByTool.includes(name))),
  failedProbes: Object.fromEntries(Object.keys(reg.tasks).map(task => {
    const group = rows.filter(row => row.task === task);
    return [task, Object.fromEntries(Object.keys(group[0].points).map(point =>
      [point, group.filter(row => !row.points[point].passed).length]))];
  })),
  rows,
};
writeFileSync(resolve(process.argv[3] || join(data, "scorecard.json")), JSON.stringify(scorecard, null, 2) + "\n");
console.log(JSON.stringify({ trials: rows.length, winner, comparisons, failedProbes: scorecard.failedProbes }, null, 2));

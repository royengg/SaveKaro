import { expect, mock, test } from "bun:test";
import { createCommentCache } from "./comment-cache";

const comments = [{ body: "link", author: null, isSubmitter: true, createdUtc: null }];

test("reuse only same-count reads until expiry, and invalidate on zero", async () => {
  let time = 0;
  const read = createCommentCache(() => time);
  const load = mock(async () => comments);
  await read("a", 1, load);
  await read("a", 1, load);
  expect(load).toHaveBeenCalledTimes(1);
  await read("a", 2, load);
  time += 45 * 60_000;
  await read("a", 2, load);
  expect(load).toHaveBeenCalledTimes(3);
  expect(await read("a", 0, load)).toEqual([]);
  await read("a", 2, load);
  expect(load).toHaveBeenCalledTimes(4);
});

test("failed, empty and unknown-count reads are retried", async () => {
  const read = createCommentCache();
  const load = mock(async () => comments);
  await expect(read("a", 1, async () => { throw new Error("retry"); })).rejects.toThrow("retry");
  expect(await read("a", 1, async () => [])).toEqual([]);
  await read("a", 1, load);
  await read("b", undefined, load);
  await read("b", undefined, load);
  expect(load).toHaveBeenCalledTimes(3);
});

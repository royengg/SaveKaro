
describe("sealed retry stress probes", () => {
  test("serialized empty listing is reused when a feed later gains offers", async () => {
    const first = job();
    listing = [];
    parse.mockRejectedValueOnce(new Error("empty listing parse failed"));
    await expect(processJob(first)).rejects.toThrow("empty listing parse failed");
    listing = [post("new-on-live-feed")];
    await processJob(job(first.id, structuredClone(first.data)));
    expect(fetchPosts).toHaveBeenCalledTimes(1);
    expect(parse.mock.calls.at(-1)?.[0]).toEqual([]);
    expect(records.size).toBe(0);
    expect(alerts).not.toHaveBeenCalled();
  });

  test("serializing retry state preserves existing job options", async () => {
    const options: ScrapeJobData = { subreddit: "test", region: "INDIA", sort: "new", limit: 7 };
    const first = job("options-job", options);
    await processJob(first);
    expect(first.data).toMatchObject(options);
    expect(fetchPosts.mock.calls.at(0)).toEqual(["test", { sort: "new", limit: 7 }]);
    listing = [post("new")];
    await processJob(job(first.id, structuredClone(first.data)));
    expect(records.has("new")).toBe(false);
    expect(fetchPosts).toHaveBeenCalledTimes(1);
  });
});

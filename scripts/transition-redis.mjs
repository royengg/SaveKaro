import { spawn } from "node:child_process";
import { mkdir, mkdtemp, rm, stat } from "node:fs/promises";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";

export async function startTransitionRedis(root) {
  const preview = join(root, ".preview");
  await mkdir(preview, { recursive: true, mode: 0o700 });
  const directory = await mkdtemp(join(preview, "redis-transition-"));
  const socket = join(directory, "r.sock");
  const server = spawn("redis-server", [
    "--port", "0", "--unixsocket", socket, "--unixsocketperm", "700",
    "--save", "", "--appendonly", "no", "--dir", directory,
  ], { cwd: directory, stdio: ["ignore", "ignore", "inherit"] });
  let failure;
  const stopped = new Promise((done) => {
    server.once("error", (error) => { failure = error; done(); });
    server.once("close", (code) => {
      failure ??= new Error(`Dedicated Redis exited (${code})`);
      done();
    });
  });
  async function close() {
    server.kill();
    await stopped;
    await rm(directory, { recursive: true, force: true });
  }

  try {
    for (let attempt = 0; attempt < 100; attempt++) {
      if (failure) throw failure;
      const ready = await stat(socket).catch((error) => {
        if (error.code !== "ENOENT") throw error;
      });
      if (ready?.isSocket()) return { socket, close };
      await delay(50);
    }
    throw new Error("Dedicated Redis did not create its test socket");
  } catch (error) {
    await close();
    throw error;
  }
}

import { existsSync } from "node:fs";
import { join } from "node:path";

const runtime = "/home/paseo-agent/remote-ai";
export const trialMounts = (root, dir, authDir) => [
  "--ro-bind", "/", "/", "--unshare-user", "--unshare-pid", "--proc", "/proc", "--dev", "/dev",
  "--tmpfs", "/tmp", "--tmpfs", join(runtime, "tmp"),
  "--tmpfs", "/home/paseo-agent/workspace", "--tmpfs", "/home/paseo-agent/projects",
  "--tmpfs", "/home/paseo-agent/.agents", "--bind", dir, root,
  ...(process.env.CODEX_HOME ? ["--tmpfs", process.env.CODEX_HOME] : []),
  ...(authDir ? ["--ro-bind", join(authDir, "auth.json"), join(authDir, "auth.json")] : []),
  ...["node_modules", "backend/node_modules", "frontend/node_modules", "mobile/node_modules",
    "packages/api-client/node_modules", "packages/contracts/node_modules", "packages/motion/node_modules",
    ".preview/toolchain/node_modules"]
    .filter(path => existsSync(join(root, path))).flatMap(path => ["--ro-bind", join(root, path), join(root, path)]),
  ...["frontend/node_modules/.tmp", "frontend/node_modules/.vite-temp"].flatMap(path => ["--tmpfs", join(root, path)]),
  "--setenv", "PATH", `${root}/.preview/toolchain/node_modules/.bin:${runtime}/runtime/node/bin:/usr/bin:/bin`,
  "--chdir", root,
];

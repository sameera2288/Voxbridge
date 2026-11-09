import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const viteCli = join(root, "node_modules", "vite", "bin", "vite.js");
const python = join(root, "backend", ".venv", "Scripts", "python.exe");
const children = new Set();
let stopping = false;
let exitCode = 0;

function start(label, command, args) {
  const child = spawn(command, args, {
    cwd: root,
    stdio: "inherit",
    windowsHide: true,
  });
  children.add(child);
  console.log(`[${label}] Starting ${command} ${args.join(" ")}`);

  child.on("error", (error) => {
    console.error(`[${label}] Failed to start: ${error.message}`);
    stop(1);
  });
  child.on("close", (code) => {
    children.delete(child);
    if (!stopping) {
      console.error(`[${label}] Exited unexpectedly with code ${code ?? "unknown"}.`);
      stop(code || 1);
    } else if (children.size === 0) {
      process.exitCode = exitCode;
    }
  });
}

function stop(code) {
  if (stopping) return;
  stopping = true;
  exitCode = code;
  for (const child of children) child.kill();
  if (children.size === 0) process.exitCode = exitCode;
}

process.on("SIGINT", () => stop(130));
process.on("SIGTERM", () => stop(143));

start("backend", python, ["backend/app.py"]);
start("frontend", process.execPath, [
  viteCli,
  "--config",
  "vite.ideahub.config.js",
  "--host",
  "127.0.0.1",
  "--port",
  "5173",
  "--strictPort",
]);

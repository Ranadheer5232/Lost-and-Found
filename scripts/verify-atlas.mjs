import { spawn, execSync } from "child_process";
import path from "path";

async function main() {
  const proc = spawn(
    process.execPath,
    [path.resolve("node_modules/next/dist/bin/next"), "start", "-p", "3007", "-H", "127.0.0.1"],
    { stdio: "ignore" },
  );

  try {
    let ready = null;
    for (let i = 0; i < 40; i++) {
      try {
        const res = await fetch("http://127.0.0.1:3007/api/ready");
        ready = await res.json();
        break;
      } catch {
        await new Promise((r) => setTimeout(r, 400));
      }
    }
    const boardRes = await fetch("http://127.0.0.1:3007/api/public/board?limit=3");
    const board = await boardRes.json();
    console.log("READY_STATUS:", JSON.stringify(ready));
    console.log("BOARD_ITEMS:", board.items?.length ?? 0);
  } finally {
    if (proc.pid) {
      try {
        if (process.platform === "win32") {
          execSync(`taskkill /pid ${proc.pid} /T /F`, { stdio: "ignore" });
        } else {
          proc.kill("SIGTERM");
        }
      } catch {
        // ignore
      }
    }
  }
}

main()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error(err);
    process.exit(1);
  });

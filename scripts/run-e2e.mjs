import { spawn, execSync } from "child_process";
import crypto from "crypto";
import fs from "fs";
import path from "path";
import { MongoMemoryServer } from "mongodb-memory-server";

function findMongod() {
  const candidates = [
    "C:\\Program Files\\MongoDB\\Server\\8.3\\bin\\mongod.exe",
    "C:\\Program Files\\MongoDB\\Server\\8.2\\bin\\mongod.exe",
    "C:\\Program Files\\MongoDB\\Server\\8.0\\bin\\mongod.exe",
  ];
  return candidates.find((p) => fs.existsSync(p));
}

function runStep(command, args, env) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, {
      stdio: "inherit",
      shell: true,
      env,
    });
    child.on("exit", (code) => {
      if (code === 0) resolve();
      else reject(new Error(`${command} ${args.join(" ")} exited with code ${code}`));
    });
    child.on("error", reject);
  });
}

async function waitForHttp(url, timeoutMs = 45000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch {
      // retry
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error(`Timeout waiting for ${url}`);
}

async function main() {
  const systemBinary = findMongod();
  console.log("Starting MongoMemoryServer...", systemBinary ?? "default");
  const mongod = await MongoMemoryServer.create(
    systemBinary ? { binary: { systemBinary } } : undefined,
  );
  const mongoUri = mongod.getUri();
  console.log("MongoDB ready at:", mongoUri);

  const port = process.env.E2E_PORT || "3008";
  const baseUrl = `http://127.0.0.1:${port}`;
  const env = {
    ...process.env,
    MONGODB_URI: mongoUri,
    E2E_BASE_URL: baseUrl,
    AUTH_URL: baseUrl,
    NEXTAUTH_URL: baseUrl,
    NEXT_PUBLIC_APP_URL: baseUrl,
    NEXT_PUBLIC_DEMO_MODE: "false",
    AUTH_SECRET: crypto.randomBytes(32).toString("hex"),
    CRON_SECRET: crypto.randomBytes(32).toString("hex"),
    FIELD_ENCRYPTION_KEYS: `v1=${crypto.randomBytes(32).toString("hex")}`,
  };

  let nextProc = null;
  try {
    console.log("Running seed...");
    await runStep("npm", ["run", "seed"], env);

    if (process.env.SKIP_BUILD !== "1") {
      console.log("Running Next.js production build...");
      await runStep("npm", ["run", "build"], env);
    }

    console.log("Starting Next.js server...");
    nextProc = spawn(
      process.execPath,
      [path.resolve("node_modules/next/dist/bin/next"), "start", "-p", port, "-H", "127.0.0.1"],
      {
        stdio: "inherit",
        env,
      },
    );

    await waitForHttp(`${baseUrl}/api/health`, 45000);
    console.log("Server healthy. Running Playwright E2E tests...");
    await runStep("npx", ["playwright", "test"], env);

    console.log("Running CLI ageing job smoke test...");
    await runStep("npm", ["run", "jobs:ageing"], env);
  } finally {
    if (nextProc && nextProc.pid) {
      try {
        if (process.platform === "win32") {
          execSync(`taskkill /pid ${nextProc.pid} /T /F`, { stdio: "ignore" });
        } else {
          nextProc.kill("SIGTERM");
        }
      } catch {
        // ignore
      }
    }
    await Promise.race([
      mongod.stop({ doCleanup: true, force: true }),
      new Promise((r) => setTimeout(r, 3000)),
    ]);
  }
}

main()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error(err);
    process.exit(1);
  });

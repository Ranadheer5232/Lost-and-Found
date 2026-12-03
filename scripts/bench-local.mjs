import { spawn, execSync } from "child_process";
import fs from "fs";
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
    const child = spawn(command, args, { stdio: "inherit", shell: true, env });
    child.on("exit", (c) => (c === 0 ? resolve() : reject(new Error(`exit ${c}`))));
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
    await new Promise((r) => setTimeout(r, 400));
  }
  throw new Error(`Timeout waiting for ${url}`);
}

function percentile(sorted, p) {
  const idx = Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length));
  return Math.round((sorted[idx] ?? 0) * 100) / 100;
}

async function benchmarkEndpoint(name, url, total = 150, concurrency = 15) {
  const latencies = [];
  let errors = 0;
  let nextIdx = 0;

  async function worker() {
    while (nextIdx < total) {
      nextIdx++;
      const t0 = performance.now();
      try {
        const res = await fetch(url);
        await res.arrayBuffer();
        if (!res.ok) errors++;
      } catch {
        errors++;
      }
      latencies.push(performance.now() - t0);
    }
  }

  const tStart = performance.now();
  await Promise.all(Array.from({ length: concurrency }, () => worker()));
  const elapsedSec = (performance.now() - tStart) / 1000;
  latencies.sort((a, b) => a - b);

  return {
    endpoint: name,
    requests: total,
    concurrency,
    errors,
    rps: Math.round((total / elapsedSec) * 10) / 10,
    p50Ms: percentile(latencies, 50),
    p95Ms: percentile(latencies, 95),
    p99Ms: percentile(latencies, 99),
  };
}

async function main() {
  const systemBinary = findMongod();
  const mongod = await MongoMemoryServer.create(
    systemBinary ? { binary: { systemBinary } } : undefined,
  );
  const env = { ...process.env, MONGODB_URI: mongod.getUri() };
  let nextProc = null;

  try {
    await runStep("npm", ["run", "seed"], env);
    nextProc = spawn("npx", ["next", "start", "-p", "3000", "-H", "127.0.0.1"], {
      stdio: "ignore",
      shell: true,
      env,
    });
    await waitForHttp("http://127.0.0.1:3000/api/health", 45000);

    // Warmup
    await fetch("http://127.0.0.1:3000/api/public/board?limit=12");

    const results = [
      await benchmarkEndpoint("GET /api/health", "http://127.0.0.1:3000/api/health", 200, 20),
      await benchmarkEndpoint("GET /api/public/board?limit=12", "http://127.0.0.1:3000/api/public/board?limit=12", 150, 15),
      await benchmarkEndpoint("GET /api/public/map", "http://127.0.0.1:3000/api/public/map", 150, 15),
    ];
    console.log("BENCHMARK_RESULTS=" + JSON.stringify(results, null, 2));
  } finally {
    if (nextProc && nextProc.pid) {
      try {
        if (process.platform === "win32") execSync(`taskkill /pid ${nextProc.pid} /T /F`, { stdio: "ignore" });
        else nextProc.kill("SIGTERM");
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

// Smoke test of the bundled core (dist/core-host.cjs) outside Electron: fakes the utilityProcess parentPort,
// waits for "ready", then performs the first requests the UI makes. Exit code != 0 on failure.
const { mkdtempSync, rmSync } = require("node:fs");
const { join } = require("node:path");
const { tmpdir } = require("node:os");

const dataDir = mkdtempSync(join(tmpdir(), "idle-smoke-"));
let onMessage = null;
const replies = new Map();
const fail = (msg) => {
  console.error(`SMOKE FAIL: ${msg}`);
  process.exit(1);
};

process.parentPort = {
  postMessage(m) {
    if (m.t === "ready") void run();
    if (m.t === "res") replies.get(m.id)?.(m);
  },
  on(ev, cb) {
    if (ev === "message") onMessage = cb;
  },
};
process.env.TAVERN_DATA_DIR = dataDir;

let seq = 1;
function req(method, path, body) {
  const id = seq++;
  return new Promise((resolve) => {
    replies.set(id, resolve);
    onMessage({ data: { t: "req", id, req: { method, path, body } }, ports: [] });
  });
}

async function run() {
  const status = await req("GET", "/api/auth/status");
  if (status.status !== 200 || status.body.mode !== "setup") fail(`auth/status ${JSON.stringify(status)}`);
  const setup = await req("POST", "/api/auth/setup", { password: "smoke-password-123" });
  if (setup.status !== 200) fail(`auth/setup ${JSON.stringify(setup)}`);
  const tel = await req("GET", "/api/telemetry");
  if (tel.status !== 200 || tel.body.type !== "snapshot") fail(`telemetry ${JSON.stringify(tel)}`);
  console.log("SMOKE OK");
  rmSync(dataDir, { recursive: true, force: true });
  process.exit(0);
}

setTimeout(() => fail("timeout waiting for the core"), 15000).unref();
require(join(__dirname, "..", "dist", "core-host.cjs"));

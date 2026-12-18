/**
 * 用藥查詢平台：在這台電腦啟動（資料庫 → 後端＋畫面，同一個埠 8603）。
 * 由「啟動用藥查詢平台.cmd」呼叫。視窗要開著，關掉就停止。
 * 用 node 寫，不用 PowerShell 腳本：這台電腦停用了 .ps1 執行。
 * 訊息同時寫到 部署\logs\start-platform.log。
 */
const fs = require("fs");
const net = require("net");
const os = require("os");
const path = require("path");
const { spawnSync } = require("child_process");

const ROOT = path.resolve(__dirname, "..");
const BACKEND = path.join(ROOT, "backend");
const FRONTEND = path.join(ROOT, "frontend");
const LOG = path.join(__dirname, "logs", "start-platform.log");
fs.mkdirSync(path.dirname(LOG), { recursive: true });

function log(text) {
  const line = `${new Date().toLocaleString("zh-TW", { hour12: false })} ${text}`;
  console.log(text);
  fs.appendFileSync(LOG, line + os.EOL);
}

function readPort() {
  try {
    const m = fs.readFileSync(path.join(BACKEND, ".env"), "utf8").match(/^PORT=(\d+)/m);
    if (m) return Number(m[1]);
  } catch { /* 沒有 .env */ }
  return 8603;
}

function portOpen(port, host = "127.0.0.1") {
  return new Promise((resolve) => {
    const s = net.connect(port, host);
    s.setTimeout(1000);
    s.on("connect", () => { s.destroy(); resolve(true); });
    s.on("timeout", () => { s.destroy(); resolve(false); });
    s.on("error", () => resolve(false));
  });
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function run(cmd, args, cwd) {
  const r = spawnSync(cmd, args, { cwd, stdio: "inherit", shell: true });
  return r.status === 0;
}

function lanIps() {
  const out = [];
  for (const [name, list] of Object.entries(os.networkInterfaces())) {
    if (/vEthernet|WSL|Docker|Loopback/i.test(name)) continue;
    for (const n of list || []) {
      if (n.family === "IPv4" && !n.internal && !n.address.startsWith("169.254.")) out.push(n.address);
    }
  }
  return out;
}

async function main() {
  const port = readPort();
  process.title = `用藥查詢平台 :${port}`;
  log("==== 啟動用藥查詢平台 ====");

  log("1/4 啟動資料庫容器 med-search-mongo");
  let dockerOk = false;
  for (let i = 0; i < 24; i += 1) {
    const r = spawnSync("docker", ["start", "med-search-mongo"], { shell: true, encoding: "utf8" });
    if (r.status === 0) { dockerOk = true; break; }
    if (i === 0) log(`  Docker 還沒好，等它開（最多 2 分鐘）… ${(r.stderr || "").trim()}`);
    await sleep(5000);
  }
  if (!dockerOk) throw new Error("Docker 沒有回應。請先打開 Docker Desktop，等它顯示 running 再執行一次。");
  let mongo = false;
  for (let i = 0; i < 30 && !mongo; i += 1) {
    mongo = await portOpen(27018);
    if (!mongo) await sleep(1000);
  }
  if (!mongo) throw new Error("資料庫 127.0.0.1:27018 等了 30 秒還沒開，請看 Docker Desktop。");

  log("2/4 檢查後端套件");
  if (!fs.existsSync(path.join(BACKEND, "node_modules"))) {
    if (!run("npm.cmd", ["install"], BACKEND)) throw new Error("後端 npm install 失敗");
  }

  log("3/4 檢查畫面（frontend\\dist）");
  if (!fs.existsSync(path.join(FRONTEND, "dist", "index.html"))) {
    if (!fs.existsSync(path.join(FRONTEND, "node_modules")) && !run("npm.cmd", ["install"], FRONTEND)) throw new Error("前端 npm install 失敗");
    if (!run("npm.cmd", ["run", "build"], FRONTEND)) throw new Error("前端建置失敗");
  }

  if (await portOpen(port)) {
    throw new Error(`埠 ${port} 已經有程式在用。可能平台已經開著，或舊的後端視窗還沒關。先關掉那個視窗再執行一次。`);
  }

  log("4/4 啟動後端（同時提供查詢畫面）");
  log(`  這台電腦：http://localhost:${port}/medication`);
  for (const ip of lanIps()) log(`  公司內網：http://${ip}:${port}/medication`);
  log("  別台電腦連不進來時，執行一次「開放內網連線.cmd」。");

  process.chdir(BACKEND);
  const origError = console.error;
  console.error = (...a) => { origError(...a); try { fs.appendFileSync(LOG, `[error] ${a.map(String).join(" ")}${os.EOL}`); } catch { /* ignore */ } };
  require(path.join(BACKEND, "src", "server.js"));
  setTimeout(async () => {
    if (await portOpen(port)) log(`[ok] 平台已在 ${port} 埠回應`);
  }, 8000);
}

main().catch((e) => {
  log(`[失敗] ${e.message}`);
  process.exitCode = 1;
});

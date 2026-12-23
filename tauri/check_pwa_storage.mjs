/* PWA 存储层自检：在不加载 WASM 的情况下验证
 *  - IndexedDB 实现仍在（真实浏览器路径）
 *  - IndexedDB 不可用时退回 localStorage
 *  - 回合历史按 chunk 追加、读取、清空，并兼容旧版单键数据
 */
import vm from "node:vm";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const srcPath = fileURLToPath(new URL("../docs/engine.js", import.meta.url));
const src = readFileSync(srcPath, "utf8");
if (!src.includes("indexedDB") || !src.includes("migrateLegacy")) {
  console.error("❌ PWA 存储自检失败：engine.js 的 IndexedDB 实现不完整");
  process.exit(1);
}

class FakeLocalStorage {
  constructor() { this.map = new Map(); }
  getItem(k) { return this.map.has(k) ? this.map.get(k) : null; }
  setItem(k, v) { this.map.set(k, String(v)); }
  removeItem(k) { this.map.delete(k); }
  key(i) { return [...this.map.keys()][i] ?? null; }
  get length() { return this.map.size; }
}

const localStorage = new FakeLocalStorage();
const window = {};
const context = {
  window,
  localStorage,
  navigator: {},
  location: { protocol: "file:" },
  document: {},
  console: { log() {}, info() {}, warn() {}, error: console.error },
  setTimeout, clearTimeout, Blob, URL, performance, Promise,
};
context.globalThis = context;
vm.createContext(context);

// 该脚本只验证存储命令，跳过 WASM 预加载，避免 Node 环境解析相对动态 import
const runnable = src.replace("const wasmReady = ensureWasm();", "const wasmReady = Promise.resolve(null);");
const script = new vm.Script(runnable, { filename: "engine.js" });
script.runInContext(context);

const invoke = window.ChainEngine.webInvoke;
const errs = [];
const check = (cond, msg) => { if (!cond) errs.push(msg); };
const keyCount = (part) => [...localStorage.map.keys()].filter(k => k.includes(part)).length;

const records = (from, n) => Array.from({ length: n }, (_, i) => ({
  turn: from + i, snapshot: {}, mv: [from + i, 0, 0, 0],
}));

await invoke("append_round_history", { data: records(0, 600) });
let loaded = await invoke("load_round_history");
check(loaded.length === 600, "600 条应完整读回");
check(loaded.every((h, i) => h.turn === i), "读回时 turn 应连续重排");
check(loaded[599].mv[0] === 599, "最后一条内容不应丢失");
check(keyCount("roundHistory__chunk__") === 2, "600 条应存成 2 个 chunk");
check(localStorage.getItem("chainchess:roundHistory") === null, "不应残留旧的 roundHistory 单键");

// 追加 10 条：只重写最后一个 chunk，仍是 2 个 chunk
await invoke("append_round_history", { data: records(600, 10) });
loaded = await invoke("load_round_history");
check(loaded.length === 610 && loaded[609].turn === 609, "追加后应读到 610 条");
check(keyCount("roundHistory__chunk__") === 2, "追加不应新增 chunk 文件数以外的数据");

// save_round_history 仍是完整覆盖语义
await invoke("save_round_history", { data: records(0, 3) });
loaded = await invoke("load_round_history");
check(loaded.length === 3 && loaded[2].turn === 2, "save_round_history 应覆盖为 3 条");
check(keyCount("roundHistory__chunk__") === 1, "覆盖后应只剩 1 个 chunk");

await invoke("clear_round_history");
check((await invoke("load_round_history")).length === 0, "清空后应读回空数组");
check(keyCount("roundHistory__chunk__") === 0, "清空后不应残留 chunk");
check(keyCount("roundHistory__meta") === 0, "清空后不应残留 meta");

// 旧版单键 localStorage 数据第一次追加时迁移
localStorage.setItem("chainchess:roundHistory", JSON.stringify(records(0, 3)));
loaded = await invoke("load_round_history");
check(loaded.length === 3, "旧版单键数据应可读");
await invoke("append_round_history", { data: records(3, 2) });
loaded = await invoke("load_round_history");
check(loaded.length === 5 && loaded[4].mv[0] === 4, "旧版单键追加后应完整");
check(localStorage.getItem("chainchess:roundHistory") === null, "迁移后应删除旧单键");

if (errs.length) {
  console.error("❌ PWA 存储自检失败：");
  for (const e of errs) console.error("   - " + e);
  process.exit(1);
}
console.log("✅ PWA 存储自检通过（IndexedDB 实现 + localStorage 降级 + 回合历史分块 + 旧数据迁移）");

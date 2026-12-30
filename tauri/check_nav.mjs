import { readFileSync } from "fs";
import { resolve } from "path";
import { readAppSource } from "./js_sources.mjs";

// 页面返回逻辑自检：从真实源码里解析每个页面的 back 声明，
// 逐条验证「从哪进就回哪」。
//
// 为什么需要：about-ai 从「更多」和「关于」都能进入，但 back 曾写死成
// 'about'，用户侧滑返回时会莫名其妙跑到「关于」页。这类问题语法检查
// 发现不了，只有把导航跑一遍才看得出来。
//
// 运行：node tauri/check_nav.mjs
const path = process.argv[2] || resolve(import.meta.dirname, "public/index.html");
const appJs = path.endsWith(".html") ? readAppSource(path) : readFileSync(path, "utf8");

// 只取 Router 对象（不含各页 enter/leave 的业务代码）
const routerSrc = appJs.slice(appJs.indexOf("const Router = {"), appJs.indexOf("// ─── 页面注册 ───"));
const Router = new Function(
  "document", "location", "history",
  routerSrc + "; return Router;"
)({ querySelectorAll: () => [], getElementById: () => null, activeElement: null },
  { hash: "" }, { pushState() {} });

// 从源码里解析每个页面的 back 声明（字符串或函数体）
const regs = [...appJs.matchAll(/Router\.register\('([a-z-]+)',\s*\{([\s\S]*?)\n\}\);/g)];
let parsed = 0;
for (const [, id, body] of regs) {
  const mStr = /^\s*back:\s*'([A-Za-z-]+)'/m.exec(body);
  const mFn = /^\s*back\(\)\s*\{\s*return\s+(.+?);\s*\}/m.exec(body);
  const mNull = /^\s*back:\s*null/m.exec(body);
  if (mStr) { Router.register(id, { back: mStr[1] }); parsed++; }
  else if (mFn) {
    const expr = mFn[1];
    Router.register(id, { back: () => new Function("Router", "return (" + expr + ")")(Router) });
    parsed++;
  } else if (mNull) { Router.register(id, { back: null }); parsed++; }
  else { Router.register(id, {}); }
}
console.log("解析页面:", parsed, "/", regs.length);

const cases = [
  ["settings", "about-ai", "settings"],
  ["settings", "about-rules", "settings"],
  ["settings", "about-changelog", "settings"],
  ["settings", "about", "settings"],
  ["welcome", "about", "welcome"],
  ["about", "about-license", "about"],
  ["about", "about-thirdparty", "about"],
  ["gameSetup", "game-config", "gameSetup"],
  ["gameSetup", "board-editor", "gameSetup"],
  ["settings", "custom-sound", "settings"],
  ["settings", "device-bench", "settings"],
  ["history", "history-rank", "history"],
];

let bad = 0;
for (const [from, to, want] of cases) {
  // 模拟「从 from 进入 to」后的 _prev
  Router._prev = from;
  Router._current = to;
  const got = Router._resolveBack(to, "welcome");
  const ok = got === want;
  if (!ok) bad++;
  console.log((ok ? "OK   " : "FAIL ") + (from + " → " + to).padEnd(34) + "back→ " + got + (ok ? "" : "  期望 " + want));
}

/* ═══════ 首次启动：首页路由状态与历史条目 ═══════
 * 安卓 WebView 的返回键/侧滑只有在 canGoBack() 为 true 时才会交给 popstate。
 * 启动时 history 为空、Router._current 还是 null 的话，首次返回会被原生直接
 * 结束 Activity，既没有退出确认，也不会在首页弹出「退出应用」。
 */
{
  const m = appJs.match(/function initRouterHistory\(\)\{[\s\S]*?\n\}/);
  if (!m || !/^initRouterHistory\(\);$/m.test(appJs)) {
    bad++;
    console.log("FAIL 首次启动：缺少 initRouterHistory() 函数或启动调用");
  } else {
    const calls = [];
    const fakeHistory = {
      replaceState(...args) { calls.push(["replace", ...args]); },
      pushState(...args) { calls.push(["push", ...args]); },
    };
    const fakeRouter = {};
    new Function("Router", "history", "location", m[0] + "; initRouterHistory();")(
      fakeRouter, fakeHistory, { hash: "" }
    );
    const pushed = calls.filter((c) => c[0] === "push").length;
    const ok = fakeRouter._current === "welcome" && pushed >= 2 && calls.length >= 3;
    if (!ok) bad++;
    console.log((ok ? "OK   " : "FAIL ") + "首次启动 → Router._current=welcome，并垫出历史条目" +
      (ok ? "" : "  pushes=" + pushed + " current=" + fakeRouter._current));
  }
}

/* ═══════ 返回键回环：关于 → 许可证 → 返回关于 → 再返回 ═══════
 * 后退时不能把刚离开的子页当成「关于」的来源，否则下一次返回又回到许可证，
 * 在两级页面之间来回打转。
 */
{
  Router._current = "welcome";
  Router._prev = null;
  Router._stack = ["welcome"];
  Router.navigate("about");
  Router.navigate("about-license");
  Router.switchPage(Router._resolveBack("about-license", "welcome"));
  const afterFirst = Router._current;
  const next = Router._resolveBack("about", "welcome");
  Router.switchPage(next);
  const ok = afterFirst === "about" && next === "welcome" && Router._current === "welcome";
  if (!ok) bad++;
  console.log((ok ? "OK   " : "FAIL ") + "返回回环：关于 → 许可证 → 返回关于 → 再返回欢迎页" +
    (ok ? "" : "  afterFirst=" + afterFirst + " next=" + next + " current=" + Router._current));
}

/* 页内「← 返回」按钮也走逻辑栈，不能再把来源改回子页 */
{
  Router._current = "welcome";
  Router._prev = null;
  Router._stack = ["welcome"];
  Router.navigate("about");
  Router.navigate("about-license");
  Router.back();
  const afterFirst = Router._current;
  Router.back();
  const afterSecond = Router._current;
  const ok = afterFirst === "about" && afterSecond === "welcome";
  if (!ok) bad++;
  console.log((ok ? "OK   " : "FAIL ") + "返回回环：页内返回按钮 关于 → 许可证 → 关于 → 欢迎页" +
    (ok ? "" : "  afterFirst=" + afterFirst + " afterSecond=" + afterSecond));
}

console.log(bad ? "\n失败 " + bad + " 条" : "\n全部通过");
process.exit(bad ? 1 : 0);

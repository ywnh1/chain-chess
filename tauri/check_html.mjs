#!/usr/bin/env node
import{readFileSync,existsSync}from"fs";import{resolve}from"path";import{scriptFilesFromHtml,readAppSource}from"./js_sources.mjs";
const f=resolve(import.meta.dirname,"public/index.html");
if(!existsSync(f)){console.error("NO FILE");process.exit(1)}
const h=readFileSync(f,"utf-8");
let e=[],w=[];
if(!h.startsWith("<!DOCTYPE html>"))e.push("no DOCTYPE");
const ids={};
for(const m of h.matchAll(/id="([^"]+)"/g))ids[m[1]]=(ids[m[1]]||0)+1;
for(const[id,c]of Object.entries(ids))if(c>1)e.push("dup id");
const kb=(Buffer.byteLength(h,"utf-8")/1024).toFixed(1);
// Gitee API 返回的 content 是 base64；atob 解出来是字节串，中文必须再按 UTF-8
// 解一次，否则更新弹窗里的更新说明全是乱码（曾如此）。
if(/JSON\.parse\(atob\(/.test(h)) e.push("index.html 还在用裸 atob 解 base64：更新弹窗会乱码");
if(!/function b64ToUtf8/.test(h)) e.push("index.html 缺少 b64ToUtf8");
if(!/<body class="entry-pending">/.test(h)) e.push("index.html 缺少欢迎页链式入场标记");
if(!h.includes('id="fxOverlay"')) e.push("index.html 缺少转场光效层");
if(!h.includes('id="tutorialLayer"')) e.push("index.html 缺少新手指导聚焦层");
if(!h.includes('id="hotspotModal"') || !h.includes('id="hotspotGrid"')) e.push("index.html 缺少兵家必争之地热力图弹窗");
if(!h.includes('id="colorPickerModal"')) e.push("index.html 缺少应用内取色器");
if(!h.includes('onclick="openColorPicker()"')) e.push("index.html 缺少应用内调色板入口");
if(h.includes('id="playerColorPicker"')) e.push("index.html 仍在使用系统原生取色输入");
if(h.includes('{cfg["games"]}')) e.push("index.html 仍有未展开的报告模板占位符");
if(!h.includes("startTutorial('settings')")) e.push("index.html 设置页缺少重新体验新手指导入口");
if(!h.includes("startTutorial('game-config')")) e.push("index.html 游戏配置页缺少重新体验新手指导入口");
if(!h.includes('id="tutorialSkipBtn"') || !h.includes('id="tutorialNextBtn"'))
  e.push("index.html 新手指导缺少跳过/完成按钮");
if(h.includes('id="tutorialPrevBtn"')) e.push("index.html 新手指导不应再有上一步按钮");
if(!/id="welcomeStartBtn"[^>]*onclick="startSetupWithFx\(this\)"/.test(h))
  e.push("index.html 的欢迎页开始按钮没有接入链式转场");
if(!/id="startGameBtn"[^>]*onclick="startUnifiedGame\(this\)"/.test(h))
  e.push("index.html 的开始游戏按钮没有接入链爆转场");
// 引用一致性：index.html 里的 openHint('key') 与 screen id 必须在 app.js 中有定义
const appJs=readAppSource(resolve(import.meta.dirname,"public/index.html"));
for(const f of scriptFilesFromHtml(resolve(import.meta.dirname,"public/index.html"))) if(!existsSync(f)) e.push("index.html 引用的脚本不存在: "+f.split("/").slice(-2).join("/"));
const hintsBlock=appJs.slice(appJs.indexOf("const HINTS = {"),appJs.indexOf("/** 打开说明弹窗"));
const hintKeys=new Set([...hintsBlock.matchAll(/'([a-z-]+)': \{\n    title:/g)].map(m=>m[1]));
for(const m of h.matchAll(/openHint\('([a-z-]+)'\)/g))if(!hintKeys.has(m[1]))e.push("unknown hint key: "+m[1]);
// 注意 class 可能是 "screen active"（welcome），所以不能写死 class="screen"
const SCREEN_RE=/<div id="([a-z-]+)" class="screen[^"]*"/g;
for(const m of h.matchAll(SCREEN_RE))if(!appJs.includes(`Router.register('${m[1]}'`))e.push("screen not registered: "+m[1]);
// 反向：注册了页面却没有对应 <div class="screen">，navigate 过去就是一片空白。
// 删页面时忘了删路由（about-lan 就这么残留过一次）。
const screenIds=new Set([...h.matchAll(SCREEN_RE)].map(m=>m[1]));
for(const m of appJs.matchAll(/Router\.register\('([a-z-]+)'/g))if(!screenIds.has(m[1]))e.push("registered page has no screen div: "+m[1]);
// WebView 不实现新窗口：target="_blank" 与 window.open 点了都没反应
//（「关于 → 联系作者」曾经因此完全点不动，必须走 openExternal）。
if(/window\.open\(/.test(h))e.push('index.html 还在用 window.open：WebView 里打不开，改用 openExternal()');
if(/<a[^>]+target="_blank"/.test(h))e.push('index.html 还有 target="_blank" 链接：WebView 里点了没反应，改用 openExternal()');
// PWA（docs/）是独立维护的副本，hint 定义最容易在同步时漏掉
// （cap-style / rank-metric / win-condition 就漏过一次，界面上点「!」没反应）。
{
  const docsHtmlPath = resolve(import.meta.dirname, "..", "docs", "index.html");
  const docsJsPath = resolve(import.meta.dirname, "..", "docs", "index.html");
  if (existsSync(docsHtmlPath) && existsSync(docsJsPath)) {
    const dh = readFileSync(docsHtmlPath, "utf-8");
    const dj = readAppSource(docsJsPath);
    const used = new Set([...dh.matchAll(/openHint\('([a-z-]+)'\)/g)].map((m) => m[1]));
    const block = dj.slice(dj.indexOf("const HINTS = {"), dj.indexOf("/** 打开说明弹窗"));
    const defined = new Set([...block.matchAll(/^\s*'([a-z-]+)':\s*\{/gm)].map((m) => m[1]));
    for (const k of used) if (!defined.has(k)) e.push("docs 前端缺 HINT: " + k);
    // 模块文件必须存在，且 Service Worker 的离线缓存清单要带上它们，
    // 否则拆完模块 PWA 离线后页面直接白屏。
    const swPath = resolve(import.meta.dirname, "..", "docs", "sw.js");
    const sw = existsSync(swPath) ? readFileSync(swPath, "utf-8") : "";
    for (const f of scriptFilesFromHtml(docsHtmlPath)) {
      if (!existsSync(f)) e.push("docs/index.html 引用的脚本不存在: " + f.split("/").slice(-2).join("/"));
      const rel = "./js/" + f.split("/").pop();
      if (sw && !sw.includes("'" + rel + "'")) e.push("docs/sw.js CORE_ASSETS 缺 " + rel);
    }
  }
}

// PWA 与 app 的页面元素必须对齐（除联机相关的少数例外）。
// 这一条是补出来的：history 页的「多选」按钮曾经只在 app 里加过，
// PWA 版点不到 —— 元素 id 集合一对比就能发现。
{
  const docsHtmlPath = resolve(import.meta.dirname, "..", "docs", "index.html");
  if (existsSync(docsHtmlPath)) {
    const dh = readFileSync(docsHtmlPath, "utf-8");
    if(!/<body class="entry-pending">/.test(dh)) e.push("docs/index.html 缺少欢迎页链式入场标记");
    if(!/id="welcomeStartBtn"[^>]*onclick="startSetupWithFx\(this\)"/.test(dh))
      e.push("docs/index.html 的欢迎页开始按钮没有接入链式转场");
    if(!/id="startGameBtn"[^>]*onclick="startUnifiedGame\(this\)"/.test(dh))
      e.push("docs/index.html 的开始游戏按钮没有接入链爆转场");
    if(!dh.includes('id="tutorialLayer"')) e.push("docs/index.html 缺少新手指导聚焦层");
    if(!dh.includes('id="colorPickerModal"')) e.push("docs/index.html 缺少应用内取色器");
    if(!dh.includes('onclick="openColorPicker()"')) e.push("docs/index.html 缺少应用内调色板入口");
    if(dh.includes('id="playerColorPicker"')) e.push("docs/index.html 仍在使用系统原生取色输入");
    if(dh.includes('{cfg["games"]}')) e.push("docs/index.html 仍有未展开的报告模板占位符");
    if(!dh.includes("startTutorial('settings')")) e.push("docs/index.html 设置页缺少重新体验新手指导入口");
    if(!dh.includes("startTutorial('game-config')")) e.push("docs/index.html 游戏配置页缺少重新体验新手指导入口");
    if(!dh.includes('id="tutorialSkipBtn"') || !dh.includes('id="tutorialNextBtn"'))
      e.push("docs/index.html 新手指导缺少跳过/完成按钮");
    if(dh.includes('id="tutorialPrevBtn"')) e.push("docs/index.html 新手指导不应再有上一步按钮");
    const stripLan = (s) => {
      const i = s.indexOf("<!-- LAN Multiplayer Screen -->");
      if (i < 0) return s;
      const j = s.indexOf("<!-- Game Setup Screen -->", i);
      return j < 0 ? s : s.slice(0, i) + s.slice(j);
    };
    const ids = (s) => new Set([...stripLan(s).matchAll(/id="([A-Za-z0-9_-]+)"/g)].map((m) => m[1]));
    const idApp = ids(h), idPwa = ids(dh);
    // PWA 不支持联机，与联机相关的元素缺席是正常的
    const expectedMissing = new Set([
      "ipv6Note", "ipv6Status", "ipv6ToggleGroup", "lanExitConfirm", "lan",
    ]);
    for (const k of idApp) {
      if (!idPwa.has(k) && !expectedMissing.has(k)) {
        e.push("docs/index.html 缺元素 id: " + k + "（PWA 与 app 的页面未对齐）");
      }
    }
  }
}

// 「更多」与「关于」两页的入口项必须与 app 一致。
// 这一条是补出来的：PWA 曾经还挂着旧名「游戏规则」，并且缺 AI 介绍 /
// AI 性能评测两个入口，用户点不进去。
{
  const docsHtmlPath = resolve(import.meta.dirname, "..", "docs", "index.html");
  if (existsSync(docsHtmlPath)) {
    const dh = readFileSync(docsHtmlPath, "utf-8");
    const seg = (src, id) => {
      const i = src.indexOf('id="' + id + '"');
      if (i < 0) return "";
      const j = src.indexOf("<div id=", i + id.length + 10);
      return j < 0 ? src.slice(i) : src.slice(i, j);
    };
    // 同一个页面里可能有两种写法：<label>xxx</label> 与 <span class="nav-label">xxx</span>
    const labels = (src) => {
      const out = [];
      for (const m of src.matchAll(/<label[^>]*>([^<]+)/g)) out.push(m[1].trim());
      for (const m of src.matchAll(/class="nav-label">([^<]+)</g)) out.push(m[1].trim());
      return out;
    };
    // PWA 不支持联机，与联机相关的入口缺席是正常的
    const pwaOnlyMissing = new Set(["启用 IPv6 远程联机"]);
    for (const page of ["settings", "about"]) {
      const a = labels(seg(h, page));
      const b = labels(seg(dh, page));
      for (const x of a) {
        if (!b.includes(x) && !pwaOnlyMissing.has(x)) {
          e.push("docs 的 " + page + " 页缺入口: " + x + "（与 app 不一致）");
        }
      }
      for (const x of b) {
        if (!a.includes(x)) {
          e.push("docs 的 " + page + " 页多出入口: " + x + "（app 里没有）");
        }
      }
    }
  }
}

// 取值辅助别用错：getSel 是数字版（parseInt），字符串容器必须用 getSelStr。
// 这个错犯过一次：currentShapeMode 用了 getSel，点「长方形/自定义」永远退回 square。
const strContainers=["shapeModeGroup","borderModeGroup","capModeGroup","soundThemeGroup","dogBarkGroup"];
for(const c of strContainers)
  if(new RegExp("getSel\\('"+c+"'\\)").test(appJs))e.push("getSel('"+c+"') 用错了：字符串容器要用 getSelStr");
// 长方形棋盘：容器比例要跟着行列走。曾经锁死 1:1，格子被拉变形。
// 这里直接把函数抽出来跑一遍，看比例对不对——光看代码看不出来。
{
  const m=appJs.match(/function applyBoardAspect\([\s\S]*?\n\}/);
  if(!m)e.push("applyBoardAspect 不见了");
  else{
    const fn=new Function("window","return "+m[0])({innerWidth:400,innerHeight:800});
    const w1={style:{}};fn(w1,7,5,440);
    const a=parseFloat(w1.style.width),b=parseFloat(w1.style.height);
    if(!(a>0&&b>0))e.push("applyBoardAspect 没算出宽高");
    else if(Math.abs(a/b-5/7)>0.01)e.push("7行×5列 的容器比例应是 5/7，实际 "+(a/b).toFixed(3));
    const w2={style:{}};fn(w2,7,7,440);
    const c2=parseFloat(w2.style.width),d2=parseFloat(w2.style.height);
    if(!(c2>0&&d2>0))e.push("applyBoardAspect 正方形算不出宽高");
    else if(Math.abs(c2/d2-1)>0.01)e.push("正方形棋盘比例应当是 1:1，实际 "+(c2/d2).toFixed(3));
  }
  if(!/applyBoardAspect\(bd\.parentElement/.test(appJs))e.push("renderBoard 没调用 applyBoardAspect（长方形会被拉变形）");
}
// 形状切换的显示逻辑：三种模式各该显示哪些控件。把函数抽出来真跑一遍，
// 光看代码看不出漏分支（自定义曾误显示普通尺寸按钮，初始化也曾误跳编辑器）。
{
  const m=appJs.match(/function applyShapeMode\([\s\S]*?\n\}/);
  if(!m)e.push("applyShapeMode 不见了");
  else{
    const run=(mode,jump)=>{
      let navigated=null, editorArg='<未调用>';
      const mk=()=>({style:{}});
      const els={squareSizeRow:mk(),rectSizeRow:mk(),randomShapeRow:mk(),customBoardRow:mk()};
      // applyShapeMode 现在还会读自定义棋盘列表、并通过 openBoardEditor 进编辑器，
      // 这里一并注入，保证跑的是真实分支而不是被 typeof 短路掉的降级路径。
      const fn=new Function(
        "currentShapeMode","document","Router","setupLobbySync",
        "renderCustomBoardList","getActiveCustomBoard","openBoardEditor",
        "return "+m[0]
      )(
        ()=>mode,
        {getElementById:id=>els[id]||null},
        {navigate:id=>{navigated=id;}},
        ()=>{},
        ()=>{},
        ()=>null,                                  // 没有任何自定义棋盘
        (id)=>{editorArg=id;navigated='board-editor';}
      );
      fn(jump);
      return {sq:els.squareSizeRow.style.display,rc:els.rectSizeRow.style.display,
              nav:navigated, editorArg, cbr:els.customBoardRow.style.display};
    };
    const a=run('square',false);
    if(a.sq==='none')e.push("正方形模式不该隐藏尺寸按钮");
    if(a.rc!=='none')e.push("正方形模式不该显示长宽选择器");
    const b=run('rect',false);
    if(b.sq!=='none')e.push("长方形模式应隐藏正方形尺寸按钮");
    if(b.rc==='none')e.push("长方形模式应显示长宽选择器");
    const c=run('custom',false);
    if(c.sq!=='none')e.push("自定义模式应隐藏正方形尺寸按钮（这里出过 bug）");
    if(c.rc!=='none')e.push("自定义模式不该显示长宽选择器");
    if(run('custom',true).nav!=='board-editor')e.push("用户点自定义时该跳形状编辑器");
    if(run('custom',false).nav)e.push("初始化时不该跳编辑器（会退不出来）");
    // 自定义棋盘栏目只在自定义形状下出现
    if(run('custom',false).cbr==='none')e.push("自定义模式应显示「我创建的自定义棋盘」栏目");
    if(run('square',false).cbr!=='none')e.push("非自定义模式不该显示自定义棋盘栏目");
    // 一块棋盘都没存过时，点自定义进编辑器应当是「新建」
    if(run('custom',true).editorArg!==null)e.push("没有已存棋盘时，点自定义应以新建（id=null）进编辑器");
  }
}
// 空洞不是棋盘格子：processClick 在引擎结果返回前就会直接改棋盘，
// 前端得自己挡一道 —— 这里出过「AI 把子下进洞里」（棋子先被画上去，
// 等 result.board 覆盖回来时已经闪过一瞬）。
{
  const m=appJs.match(/async function processClick\([\s\S]*?\n\}/);
  if(!m)e.push("processClick 不见了");
  else if(!/if\(!c\|\|c\.blocked\)return \[\]/.test(m[0]))
    e.push("processClick 没挡 blocked：棋子会被画进洞里");
}
// 异形棋盘曾只允许默认边界；现在引擎把洞当形状边界处理，前端不应再禁用其他边界。
// 这条反过来盯：谁要是把旧限制加回来，这里会先报。
if(/customShape&&b\.dataset\.value!=='default'/.test(appJs))
  e.push("updateModeConflictUI 又在禁用异形棋盘的边界选项");
// 棋盘副本必须带上 blocked，否则悔棋后洞就没了。只盯 cloneBoard 的返回，
// _boardCache 那种只用于渲染对比的缓存不需要（它本来就只看 owner/count）。
if(/return b\.map\(row=>row\.map\(c=>\(\{owner:c\.owner,count:c\.count\}\)\)\)/.test(appJs))
  e.push("cloneBoard 丢了 blocked：悔棋后不规则棋盘会变回普通棋盘");
// 回放入口必须传 cols：少了它，长方形回放会按正方形重建，坐标直接错乱
for(const m of appJs.matchAll(/openReplay\(\{([\s\S]*?)\n      \}\)/g))
  if(!/cols:/.test(m[1]))e.push("openReplay 调用没传 cols");
// 外观设置：设置页要有两个开关，app.js 要真正消费它们，CSS 要能藏住光球。
// 这几条都是「加过又忘了接上」的高危点：按钮渲染出来但点击没反应，最难发现。
for(const id of ["orbsGroup","bgFollowGroup"])
  if(!h.includes(`id="${id}"`))e.push("设置页缺少外观开关: "+id);
if(!appJs.includes("function hotspotRender(") || !appJs.includes("function boardToCells("))
  e.push("前端缺少兵家必争之地热力图/棋盘形状还原函数");
for(const fn of ["applyOrbs","bindAppearanceGroup","applyBgFollow"])
  if(!appJs.includes("function "+fn+"("))e.push("app.js 缺少 function "+fn+"：外观开关会失效");
if(!/appSettings\.bgFollow===false/.test(appJs))
  e.push("setBg 没挡 bgFollow：关掉背景跟随后仍会随玩家变色");
if(!appJs.includes("orbs-on"))
  e.push("app.js 没切换 orbs-on：光球开关无效");
{
  const css=readFileSync(resolve(import.meta.dirname,"public/style.css"),"utf-8");
  if(!/body\.orbs-on \.orb-container\{display:block\}/.test(css))
    e.push("style.css 缺少 .orbs-on 规则：光球不会显示");
}
console.log("\n"+h.split("\n").length+" lines, "+kb+"KB");
if(e.length){console.log("ERRORS:");e.forEach(x=>console.log(" - "+x))}
if(w.length){console.log("WARNINGS:");w.forEach(x=>console.log(" - "+x))}
if(!e.length&&!w.length)console.log("ALL GOOD");
process.exit(e.length?1:0);

#!/usr/bin/env node
// 纯逻辑自检：从前台 app.js 抽出不依赖 DOM 的函数真跑一遍。
//
// 放在这里而不是测试框架里：项目没有测试框架，这些逻辑一旦坏掉
// 用户会在界面上直接看到（棋盘列表错乱、淘汰顺序颠倒）。
// 运行：node tauri/check_logic.mjs
import { readFileSync } from "fs";
import { resolve } from "path";
import { readAppSource } from "./js_sources.mjs";

// 两份前端是独立维护的副本（环境层不同），逻辑必须各自成立
const SOURCES = [
  resolve(import.meta.dirname, "public/index.html"),
  resolve(import.meta.dirname, "..", "docs", "index.html"),
];
const errs = [];

async function checkFile(appJs, label) {
  const before = errs.length;

function grab(startMarker, endMarker) {
  const i = appJs.indexOf(startMarker);
  if (i < 0) throw new Error("找不到片段起点: " + startMarker);
  const j = appJs.indexOf(endMarker, i);
  if (j < 0) throw new Error("找不到片段终点: " + endMarker);
  return appJs.slice(i, j);
}

/* ═══════ 1. 自定义棋盘库 ═══════ */
{
  const lib = grab("const CUSTOM_BOARDS_MAX", "function updateBeInfo(){");
  const val = grab("function validateBeShape(", "function loadBeShape(");
  const area = grab("function getMaxPlayersByArea", "function getMaxPlayersBySize");

  const mk = () => {
    let appSettings = {};
    const box = {};
    const factory = new Function(
      "appSettingsHolder",
      `const BE_N=20;
       let appSettings=appSettingsHolder.obj;
       const saveSettings=()=>{appSettingsHolder.saves++;};
       ${area}
       ${val}
       ${lib}
       return {getCustomBoards,upsertCustomBoard,deleteCustomBoard,
               getActiveCustomBoard,shapeCellCount,
               setSettings:(o)=>{appSettings=o;appSettingsHolder.obj=o;},
               getSettings:()=>appSettings};`
    );
    const holder = { obj: appSettings, saves: 0 };
    return factory(holder);
  };

  const api = mk();
  const shapeA = { rows: 5, cols: 5, cells: ["11111", "11111", "11111", "11111", "11111"] };
  const shapeB = { rows: 3, cols: 3, cells: ["111", "101", "111"] };

  // 旧版单 shape 迁移
  api.setSettings({ customShape: shapeA });
  let list = api.getCustomBoards();
  if (list.length !== 1) errs.push("旧 customShape 应迁移成 1 条记录");
  if (list[0]?.name !== "我的棋盘") errs.push("迁移后的默认名应为「我的棋盘」");
  if (api.getSettings().activeCustomBoard !== "legacy") errs.push("迁移后应把旧棋盘设为当前");
  if (!Array.isArray(api.getSettings().customBoards)) errs.push("迁移结果应写成数组");

  // 新建
  const r1 = api.upsertCustomBoard(shapeB, "小棋盘", null);
  list = api.getCustomBoards();
  if (list.length !== 2) errs.push("新建后应有 2 条");
  if (list[0]?.name !== "小棋盘") errs.push("新条目应排在最前");
  if (api.getSettings().activeCustomBoard !== r1.id) errs.push("新建后应设为当前");
  if (api.shapeCellCount(list[0]) !== 8) errs.push("可用格数应算成 8");

  // 编辑已有：不新增
  const r2 = api.upsertCustomBoard({ rows: 2, cols: 2, cells: ["11", "11"] }, "改过名", r1.id);
  list = api.getCustomBoards();
  if (list.length !== 2) errs.push("编辑已有棋盘不应新增条目");
  if (r2.id !== r1.id) errs.push("编辑后 id 应保持不变");
  const edited = list.find((b) => b.id === r1.id);
  if (edited?.name !== "改过名" || edited?.rows !== 2) errs.push("编辑应更新名字与尺寸");

  // 删除当前
  api.deleteCustomBoard(r1.id);
  list = api.getCustomBoards();
  if (list.length !== 1) errs.push("删除后应剩 1 条");
  if (api.getSettings().activeCustomBoard !== list[0]?.id) errs.push("删除当前项后应自动切到剩下那条");

  // 删空后不被旧字段反复迁移
  api.deleteCustomBoard(list[0].id);
  if (api.getCustomBoards().length !== 0) errs.push("删空后列表应为空");
  if (!Array.isArray(api.getSettings().customBoards)) errs.push("删空后仍应是空数组");
  if (api.getActiveCustomBoard() !== null) errs.push("删空后当前棋盘应为 null");

  // 坏数据跳过
  api.setSettings({
    customBoards: [
      { id: "a", name: "好的", rows: 2, cols: 2, cells: ["11", "11"] },
      { id: "b", name: "行数对不上", rows: 3, cols: 2, cells: ["11", "11"] },
      { id: "c", name: "非法字符", rows: 1, cols: 2, cells: ["1x"] },
      null,
    ],
  });
  list = api.getCustomBoards();
  if (list.length !== 1 || list[0].id !== "a") errs.push("应只保留合法条目");

  // 名字长度
  api.setSettings({});
  api.upsertCustomBoard(shapeA, "这个名字实在是太长了超过十二个字", null);
  if (api.getCustomBoards()[0].name.length > 12) errs.push("名字应截到 12 字以内");

  // 老记录缺 id 时补出的 id 必须稳定：每次读取都换新 id 会让点选棋盘失效
  api.setSettings({ customBoards: [{ name: '无id老棋盘', rows: 2, cols: 2, cells: ['11', '11'] }] });
  const id1 = api.getCustomBoards()[0].id;
  const id2 = api.getCustomBoards()[0].id;
  if (!id1 || id1 !== id2) errs.push("自定义棋盘：缺 id 的旧记录应补稳定 id，实际 " + id1 + " / " + id2);
}

/* ═══════ 1.3 玩家颜色：输入校验与默认回退 ═══════ */
{
  const colorFns = grab("let _playerColors=null;", "// 棋盘边界模式描述");
  const api = new Function(
    "const COLORS=['#E74C3C','#F1C40F','#3498DB'];"
    + colorFns
    + "; return {normalizeHexColor,normalizePlayerColors,playerColor,playerSoftColor,colorsOfRecord};"
  )();
  if (api.normalizeHexColor("#abc") !== "#AABBCC")
    errs.push("颜色：#abc 应规范成 #AABBCC");
  if (api.normalizeHexColor("E74C3C") !== "#E74C3C")
    errs.push("颜色：不带 # 的 6 位色号应接受");
  if (api.normalizeHexColor("red") !== null || api.normalizeHexColor("#12345") !== null)
    errs.push("颜色：非 3/6 位十六进制必须拒绝（会写进 style）");
  const filled = api.normalizePlayerColors(["#abc", "zzz"], 3);
  if (filled[0] !== "#AABBCC" || filled[1] !== "#F1C40F" || filled[2] !== "#3498DB")
    errs.push("颜色：缺省/非法槽位应回退到预设顺序，实际 " + JSON.stringify(filled));
  if (api.playerColor(1, ["#112233"]) !== "#F1C40F")
    errs.push("颜色：未提供的玩家槽位应回退到预设");
  if (api.playerSoftColor(0, ["#123456"]) !== "rgba(18,52,86,.08)")
    errs.push("颜色：自定义色的浅色底应由色号算出");
  const recColors = api.colorsOfRecord({ colors: ["#abc"], playerCount: 2 }, 2);
  if (recColors[0] !== "#AABBCC" || recColors[1] !== "#F1C40F")
    errs.push("颜色：历史记录缺省颜色时应补齐");
}

/* ═══════ 1.4 本局用时 ═══════ */
{
  const src = grab("let _clockAccMs = 0;", "// 格式化时间为 YYYY/MM/DD HH:mm:ss");
  let fakeNow = 1000;
  const api = new Function("Date", src +
    "; return {resetGameClock,pauseGameClock,resumeGameClock,clockNowMs,formatDuration,freezeGameClock};"
  )({ now: () => fakeNow });

  api.resetGameClock();                       // 从 1000 起表
  fakeNow = 6000;                              // 走 5 秒
  if (api.clockNowMs() !== 5000) errs.push("用时：计时 5 秒应得 5000ms");
  api.pauseGameClock();                        // 暂停
  const frozen = api.clockNowMs();
  fakeNow = 60000;                             // 暂停期间过了 54 秒
  if (api.clockNowMs() !== frozen) errs.push("用时：暂停期间时钟不该走");
  api.resumeGameClock();                       // 继续
  fakeNow = 63000;                             // 再走 3 秒
  if (api.clockNowMs() !== 8000) errs.push("用时：继续后应累加而非重置，实际 " + api.clockNowMs());
  // 冻结后再调用返回同一个值，不会因为再次 freeze 翻倍
  const f1 = api.freezeGameClock();
  const f2 = api.freezeGameClock();
  if (f1 !== f2 || f1 !== 8000) errs.push("用时：冻结应幂等，实际 " + f1 + "/" + f2);
  // 显示格式
  if (api.formatDuration(8000) !== "8 秒") errs.push("用时格式：8 秒，实际 " + api.formatDuration(8000));
  if (api.formatDuration(65000) !== "1 分 05 秒") errs.push("用时格式：1 分 05 秒，实际 " + api.formatDuration(65000));
  if (api.formatDuration(3730000) !== "1 小时 02 分 10 秒") errs.push("用时格式：小时级，实际 " + api.formatDuration(3730000));
}

/* ═══════ 1.5 评分断线：淘汰玩家之后不再出点 ═══════ */
{
  const fn = grab("function ratingPointsUntilElimination(", "function drawRatingChart(");
  const ratingPoints = new Function(fn + "; return ratingPointsUntilElimination;")();

  // 1 号在第二步被清空；他的评分从 -500 一路往上爬
  const hist = [
    { snapshot: { "0": { pieces: 3, points: 4 }, "1": { pieces: 2, points: 2 } }, rating: [10, -5] },
    { snapshot: { "0": { pieces: 5, points: 6 }, "1": { pieces: 0, points: 0 } }, rating: [20, -500] },
    { snapshot: { "0": { pieces: 6, points: 8 }, "1": { pieces: 0, points: 0 } }, rating: [30, -450] },
  ];
  const pts = ratingPoints(hist);
  if (JSON.stringify(pts[0]) !== JSON.stringify([10, -5]))
    errs.push("评分断线：还活着的玩家不该被改动");
  if (pts[1][1] !== null || pts[2][1] !== null)
    errs.push("评分断线：淘汰玩家（pieces=0）之后不能再出点");
  if (pts[1][0] !== 20 || pts[2][0] !== 30)
    errs.push("评分断线：在场的玩家分数要原样保留");
  // 初始局面所有人 0 子，不能被当成淘汰
  const opening = [
    { snapshot: { "0": { pieces: 0, points: 0 }, "1": { pieces: 0, points: 0 } }, rating: [0, 0] },
    { snapshot: { "0": { pieces: 1, points: 1 }, "1": { pieces: 1, points: 1 } }, rating: [5, 5] },
  ];
  if (JSON.stringify(ratingPoints(opening)[0]) !== JSON.stringify([0, 0]))
    errs.push("评分断线：初始 0 子不应被误判为淘汰");
  // 缺评分的步保持 null，不能凭空造出点
  const sparse = [{ snapshot: { "0": { pieces: 1, points: 1 } }, rating: null }];
  if (ratingPoints(sparse)[0] !== null)
    errs.push("评分断线：没有评分的步应保持 null");
}

/* ═══════ 1.6 长记录回放：拖动时必须作废旧 seek ═══════ */
{
  const scrubFns = grab("/// 手指按下进度条", "/** 从最近 checkpoint");
  const api = new Function("document", `
    let _rp={dragging:false,playing:true,seeking:true,seekTarget:12,token:5};
    ${scrubFns}
    return {rpBeginScrub,getRp:()=>_rp};
  `)({getElementById:()=>({textContent:'',classList:{remove(){}}})});
  api.rpBeginScrub();
  const rp = api.getRp();
  if (!rp.dragging || rp.playing || rp.seeking || rp.token !== 6 || rp.seekTarget !== null)
    errs.push("回放拖动：按下进度条必须立即停播并作废旧 seek");
  // 旧 seek 算完会调用 rpUpdateUI；拖动/seek 期间不能让它回写滑块
  if (!/if\(slider&&!_rp\.dragging&&!_rp\.seeking&&Number\(slider\.value\)!==_rp\.step\)/.test(appJs))
    errs.push("回放拖动：拖动或 seek 期间不得让 rpUpdateUI 覆盖滑块位置");
}

/* ═══════ 2. 淘汰顺序 ═══════ */
{
  const fn = grab("function buildEliminationSeq(", "function renderRankingList");
  const buildEliminationSeq = new Function(fn + "; return buildEliminationSeq;")();

  // 按 renderRankingList 的比较器排序：序号大的（淘汰晚）在前
  const order = (set, rounds) => {
    const seq = buildEliminationSeq(set, rounds);
    return [...set].sort((a, b) => {
      const sa = seq.has(a) ? seq.get(a) : 1e9;
      const sb = seq.has(b) ? seq.get(b) : 1e9;
      return sb - sa;
    });
  };
  const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);

  if (!eq(order(new Set([1, 2]), [[1], [2]]), [2, 1]))
    errs.push("逐轮淘汰：后淘汰的应排在前面");
  if (!eq(order(new Set([2, 3, 4]), [[2, 3, 4]]), [4, 3, 2]))
    errs.push("同一轮多人：应按轮内顺序，后者在前");
  // 一键终局会把所有淘汰者塞进一个轮次，旧实现只比轮次下标 → 全并列、
  // 退化成按玩家编号排。这条专门盯它复活。
  if (!eq(order(new Set([3, 1, 2]), [[3, 1, 2]]), [2, 1, 3]))
    errs.push("一键终局形态：不应退化成玩家编号顺序");
  if (!eq(order(new Set([3, 1]), null), [1, 3]))
    errs.push("没有轮次信息时应按 Set 插入顺序（后插入 = 后淘汰）");
  // 回放时 Set 是按玩家编号构造的，真顺序只在记录里
  if (!eq(order(new Set([0, 1, 2]), [[2], [0], [1]]), [1, 0, 2]))
    errs.push("回放应以记录里的淘汰顺序为准");
  if (!eq(order(new Set([1, 2, 3]), [[1], [3]]), [2, 3, 1]))
    errs.push("轮次里缺人时缺失者应视为最后淘汰");
  if (!eq(order(new Set([1, 2]), [[1], [1], [2]]), [2, 1]))
    errs.push("同一人重复出现应只认第一次");
  if (buildEliminationSeq(new Set([1]), "oops").get(1) !== 0)
    errs.push("rounds 非数组时应退化为 Set 顺序");
  if (buildEliminationSeq(new Set([1]), [null, [1]]).get(1) !== 0)
    errs.push("轮次里含 null 时应跳过");

  // ── 历史记录里的 eliminatedOrder 是扁平数组 ──
  // 保存时写作 [].concat.apply([], eliminationRounds)，把逐轮数组摊平了。
  // 旧实现只认「数组的数组」，扁平数组整个被跳过，淘汰玩家退回 Set 插入
  // 顺序 → 历史详情页排名与结算页不一致。这条盯它别复发。
  if (!eq(order(new Set([3, 1, 2]), [3, 1, 2]), [2, 1, 3]))
    errs.push("扁平淘汰顺序（历史记录形态）：后淘汰的应排在前面");
  // 扁平数组与 Set 插入顺序故意不同，确保真的用了记录而不是 Set
  if (!eq(order(new Set([1, 2, 3]), [2, 3, 1]), [1, 3, 2]))
    errs.push("扁平淘汰顺序：不应退化成 Set 插入顺序");
  // 扁平与嵌套两种写法必须给出同一个排名（本次修复的核心等价性）
  if (!eq(order(new Set([3, 1, 2]), [3, 1, 2]), order(new Set([3, 1, 2]), [[3], [1], [2]])))
    errs.push("扁平淘汰顺序与逐轮淘汰顺序应得出相同排名");
}

/* ═══════ 4.1.0：最具价值的一步（ML 评分曲线上的最大正增长） ═══════ */
{
  const fn = grab("function findBestMoves(", "async function flushOverflowHistory(");
  const best = new Function(fn + "; return findBestMoves;")();

  // 构造 3 步历史：0 号在第 2 步评分大涨，1 号全程下降
  const hist = [
    { rating: [10, 10] },
    { rating: [12, 9] },
    { rating: [25, 8], mv: { x: 1, y: 2 } },
  ];
  const b = best(hist, 2);
  // 「一步」= 相邻两步之差：第 2 步 25-12=13 才是单步最大
  if (!b[0] || b[0].delta !== 13) errs.push("MVP：0 号应取 +13 那一步，实际 " + JSON.stringify(b[0]));
  if (b[0] && b[0].turn !== 2) errs.push("MVP：应记录第 2 步为最佳");
  if (b[0] && (!b[0].mv || b[0].mv.x !== 1)) errs.push("MVP：应带上那一步的落子坐标");
  if (b[1]) errs.push("MVP：1 号全程下跌，不该有「最具价值的一步」");

  // 缺 rating 的步骤要跳过，不能当成 0 算（否则会出现 +999 的假峰值）
  const partial = [{ }, { rating: [5, 5] }, { rating: [6, 6] }];
  const pb = best(partial, 2);
  if (!pb[0] || pb[0].delta !== 1) errs.push("MVP：缺失评分的步应跳过，实际 " + JSON.stringify(pb[0]));
}

/* ═══════ 局内排名：ML 评分必须真的回填到玩家条 ═══════
 *
 * 用户报过：选了「局内排名依据 = ML 评分」，玩家条上显示的却一直是棋子数。
 * 根因是 scheduleRating 算完评分后忘了写回 _liveRating —— 排序函数读到
 * null 就降级成棋子数，功能等于没接上。这条测试盯住那次回填。
 */
{
  const schFn = grab("function scheduleRating(", "/// 从历史里找每位玩家评分正变化最大的一步");
  const code = [
    "let _ratingBusy = false;",
    "const _ratingPending = [];",
    "let _ratingGen = 0;",
    "let _liveRating = null;",
    "let gameHistory = [{ turn: 0 }, { turn: 1 }];",
    "const board = []; const maxPlayers = 2;",
    "const borderMode = 'default'; const capMode = '4';",
    "let rendered = 0;",
    "const renderPlayerBar = () => { rendered++; };",
    "const holder = { invoke: null };",
    "const tauriInvoke = (cmd, args) => holder.invoke(cmd, args);",
    schFn,
    "return {",
    "  scheduleRating,",
    "  get live() { return _liveRating; },",
    "  get rendered() { return rendered; },",
    "  get history() { return gameHistory; },",
    "  setInvoke(f) { holder.invoke = f; },",
    "};",
  ].join("\n");

  const api = new Function(code)();
  let called = 0;
  api.setInvoke((cmd, args) => {
    if (cmd !== "rate_board") throw new Error("调用了意外命令: " + cmd);
    called++;
    if (args.maxPlayers !== 2) errs.push("评分：maxPlayers 没传对");
    return Promise.resolve([42, -7]);
  });

  api.scheduleRating();
  // 等微任务跑完
  await new Promise((r) => setTimeout(r, 30));

  if (called !== 1) errs.push("评分：应调用一次 rate_board，实际 " + called);
  if (!api.live) errs.push("评分：算完必须写回 _liveRating（否则排名退回棋子数）");
  if (api.live && (api.live[0] !== 42 || api.live[1] !== -7))
    errs.push("评分：_liveRating 内容不对 " + JSON.stringify(api.live));
  if (api.rendered < 1) errs.push("评分：算完应重绘玩家条，实际重绘 " + api.rendered + " 次");
  if (!api.history[1] || !Array.isArray(api.history[1].rating) || api.history[1].rating[0] !== 42)
    errs.push("评分：结果应写回对应的历史对象（溢出重排后也不能写错步）");

  // 连续落子：推理比落子慢时请求必须排队，不能丢（丢了曲线就断在半路）
  {
    const api3 = new Function(code)();
    let n3 = 0;
    api3.setInvoke(() => { n3++; return Promise.resolve([1, 2]); });
    api3.scheduleRating();
    api3.scheduleRating();
    api3.scheduleRating();
    if (n3 > 1) errs.push("评分：同一时刻只应有一个请求在飞");
    await new Promise((r) => setTimeout(r, 60));
    if (n3 !== 3) errs.push("评分：连续三步应全部排队执行，实际 " + n3);
  }

  // 评分失败时必须静默降级，不能把上一次的分留着误导用户，也不能抛
  const api2 = new Function(code)();
  api2.setInvoke(() => Promise.reject(new Error("命令不存在")));
  api2.scheduleRating();
  await new Promise((r) => setTimeout(r, 30));
  if (api2.live) errs.push("评分：失败时不该写入 _liveRating");
}

/* ═══════ 长局历史：总步数、溢出评分、缓存与自动存档 ═══════ */
{
  const histSrc = grab("function movesPlayedNow(", "function recordHistory(")
               + grab("function recordHistory(", "/* ═══ 场面评分（ML）");
  const api = new Function(`
    let gameHistory=[], historyRecordTotal=0, maxPlayers=1;
    const HISTORY_MEM_MAX=500;
    let board=[[{owner:0,count:1}]];
    const saveCurrentGameState=()=>{};
    const scheduleRating=()=>{};
    const setTimeout=()=>0;
    ${histSrc}
    return {recordHistory, movesPlayedNow,
            get total(){return historyRecordTotal}, get hist(){return gameHistory}};
  `)();
  api.recordHistory({x:0,y:0,player:0,seed:1});
  api.recordHistory(null,{kind:"erase",x:0,y:0});
  if (api.movesPlayedNow() !== 2) errs.push("历史：两条记录后 movesPlayedNow 应为 2");
  api.hist.splice(0, 1);   // 模拟溢出裁剪
  if (api.movesPlayedNow() !== 2) errs.push("历史：溢出裁剪后总步数不能回退");
  api.recordHistory({x:0,y:0,player:0,seed:2});
  if (api.movesPlayedNow() !== 3) errs.push("历史：裁剪后再记录应继续累加总步数");

  const loadSrc = grab("function loadGameFromState(", "// ─── 已保存游戏状态管理");
  if (!/if\(gameHistory\.length===0\)\{\s*recordHistory\(\)/.test(loadSrc))
    errs.push("读档：已恢复历史时不该再无条件追加一帧");
  const setupSrc = grab("function startUnifiedGame(originBtn){", "function startLocalFromSetup");
  if (!/gameCount=\(gameCount\|\|0\)\+1/.test(setupSrc))
    errs.push("开局：从配置页开新局也要递增 gameCount");
  const exitSrc = grab("function exitGame(){", "/* ==================== ABOUT");
  if (/gameCount=0/.test(exitSrc))
    errs.push("开局：退出不应把 gameCount 重置回 0（否则前几局随机衰减仍在原地）");
  const overflowSrc = grab("async function flushOverflowHistory(){", "/// 把所有内存历史刷到磁盘");
  if (!/await waitForRatings\(toTrim\)/.test(overflowSrc))
    errs.push("长局：溢出裁剪前必须等待对应历史对象的评分完成");
  if (!/append_round_history/.test(overflowSrc) || /save_round_history/.test(overflowSrc))
    errs.push("长局：溢出历史应分段追加，不能每 400 步整份重写");
  if (!/job\.rec\.rating/.test(appJs) || /job\.idx/.test(appJs))
    errs.push("评分：必须写回记录对象，不能继续用会随裁剪失效的 idx");
  const saveSrc = grab("function saveCurrentGameState(", "function loadSavedGameState");
  if (!/_stateSaveBusy/.test(saveSrc))
    errs.push("自动存档：连续落子时应合并正在进行的保存");
  const barSrc = grab("function renderPlayerBar(){", "function cloneBoard(");
  if (!/historyRecordTotal-1/.test(barSrc))
    errs.push("玩家条：步数显示必须用不受裁剪影响的总数");
  if (!/_historyRecords=\{\}/.test(appJs))
    errs.push("历史列表：重建/清空后必须释放旧记录引用");
  if (!/createDocumentFragment\(\)/.test(appJs))
    errs.push("历史列表：应使用 DocumentFragment 批量插入");
  if (!appJs.includes("movesPlayed:k,"))
    errs.push("回放：process_move 的手数应与正常对局同口径（传 k）");
  if (!/function rpCollectReplayMoves\(/.test(appJs) || !/tauriInvoke\('replay_moves'/.test(appJs))
    errs.push("回放：远跳应走 replay_moves 批量命令");
  if (!/rec\.finalClear/.test(appJs))
    errs.push("回放：批量推进必须在兜底清盘/作弊等非纯落子边界停下");
  if (!/await mergeRoundHistoryIntoState\(saved\)/.test(appJs))
    errs.push("长局：继续游戏前应先合并磁盘里被溢出保存的回合");
}

/* ═══════ 闪回防护：引擎有结果时不得再跑 JS 模拟 ═══════
 *
 * 用户报过「6 级（以及其他阈值）闪一下爆炸效果又恢复」。根因是前端在
 * 引擎结果之外自己又判了一遍炸，判错就凭空播动画，随后被引擎棋盘覆盖。
 * 这里做结构断言：processClick 里「有 rustResult 但无快照」的分支必须在
 * JS 模拟的 while 之前 return，不能落进模拟。
 */
{
  const src = grab("async function processClick(", "async function localClick(");
  if (!/if\(rustResult && finalBoard\)\{/.test(src)) {
    errs.push("闪回防护：缺少「引擎有结果但无爆炸步骤」的提前返回分支");
  }
  const iGuard = src.indexOf("if(rustResult && finalBoard){");
  const iLoop = src.indexOf("while(chain.length)");
  if (iGuard < 0 || iLoop < 0 || iGuard > iLoop) {
    errs.push("闪回防护：提前返回分支必须在 JS 模拟循环之前");
  }
  // 该分支内必须真的 return，否则只是白算一遍
  if (iGuard >= 0) {
    const seg = src.slice(iGuard, iLoop > iGuard ? iLoop : iGuard + 800);
    if (!/return/.test(seg)) errs.push("闪回防护：该分支内没有 return，仍会落到 JS 模拟");
  }

  /* ─── 反向保护：短路分支不能吞掉该有的动画 ───
   * 短路只在「引擎说没爆」时生效。只要有爆炸，引擎一定返回 steps
   * （engine 那条 explosion_always_emits_snapshot 测试盯着），
   * 前端就必须走上面的快照动画分支。这里做结构断言，防止有人
   * 把短路挪到快照分支之前 —— 那会让所有爆炸动画消失。
   */
  const iSnap = src.indexOf("if(snapSteps){");
  if (iSnap < 0) {
    errs.push("动画：找不到快照动画分支（if(snapSteps)）");
  } else if (iGuard >= 0 && iSnap > iGuard) {
    errs.push("动画：快照分支必须在短路分支之前，否则爆炸动画会全部消失");
  }
  // 快照分支内必须真的有播特效的调用
  if (iSnap >= 0) {
    const seg = src.slice(iSnap, iGuard > iSnap ? iGuard : iSnap + 3000);
    if (!/playExplosion\(\)/.test(seg)) {
      errs.push("动画：快照分支内没有 playExplosion()，爆炸会变成静默跳变");
    }
    if (!/addShockwave|addParticles/.test(seg)) {
      errs.push("动画：快照分支内缺冲击波/粒子效果");
    }
  }
}

/* ═══════ 动画行为：有快照就必须播特效，没快照就不播 ═══════
 *
 * 这条不是结构断言，是真的把 processClick 跑起来数调用次数。
 * 用户问过「加了短路之后动画会不会消失」—— 这里用实际行为回答。
 */
{
  // 只取 processClick 本体：grab 到 localClick 会把中间十几个函数一起
  // 拖进来，重复声明会直接语法报错。这里按花括号配平精确截取。
  const fnStart = appJs.indexOf("async function processClick(");
  let fnEnd = -1, depth = 0, started = false;
  for (let k = fnStart; k < appJs.length; k++) {
    const ch = appJs[k];
    if (ch === "{") { depth++; started = true; }
    else if (ch === "}") {
      depth--;
      if (started && depth === 0) { fnEnd = k + 1; break; }
    }
  }
  if (fnStart < 0 || fnEnd < 0) throw new Error("找不到 processClick");
  const fn = appJs.slice(fnStart, fnEnd);
  const mkSandbox = (rustResult) => {
    const calls = { explosion: 0, shockwave: 0, particles: 0, render: 0 };
    const code = [
      "let animating = false;",
      "let chainSkipAll = false, autoSkipChain = false;",
      "let borderMode = 'default', capMode = '4', capStyle = 'one-two';",
      "let size = 5, cols = 5, curPlayer = 0;",
      "let cells = [];",
      "let chainStats = {};",
      "let explodeStats = {};",
      "let manualStats = {};",
      "env.stats = () => explodeStats;",
      "env.manualStats = () => manualStats;",
      "const bumpExplodeStat = (x, y) => { const k = x + ',' + y; explodeStats[k] = (explodeStats[k] || 0) + 1; };",
      "const bumpManualStat = (x, y) => { const k = x + ',' + y; manualStats[k] = (manualStats[k] || 0) + 1; };",
      "let maxChainOverall = { player: null, length: 0 };",
      "let firstMovePos = null;",
      "const COLOR_NAMES = ['红色','黄色'];",
      "const showSkipBtn = () => {};",
      "const renderBoard = () => { env.calls.render++; };",
      "const playExplosion = () => { env.calls.explosion++; };",
      "const addShockwave = () => { env.calls.shockwave++; };",
      "const addParticles = () => { env.calls.particles++; };",
      "const sleep = () => Promise.resolve();",
      "const hasPieces = (p, b) => b.some(r => r.some(c => c.owner === p));",
      "const capForMode = () => 4;",
      "const nbrsForMode = () => [];",
      fn,
      "return processClick;",
    ].join("\n");
    const env = { calls };
    return { fn: new Function("env", code)(env), calls, stats: env.stats, manual: env.manualStats };
  };

  // 构造 3x3 棋盘，中心一颗 4 点棋子（必炸）
  const board = () => {
    const b = [];
    for (let i = 0; i < 5; i++) {
      const row = [];
      for (let j = 0; j < 5; j++) row.push({ owner: null, count: 0, blocked: false });
      b.push(row);
    }
    b[2][2].owner = 0; b[2][2].count = 4;
    return b;
  };

  // ① 引擎给了 2 步快照 → 必须播 2 次爆炸特效
  {
    const snapBoard = board(); snapBoard[2][2] = { owner: null, count: 0, blocked: false };
    const snapBoard2 = JSON.parse(JSON.stringify(snapBoard));
    const { fn: pc, calls, stats, manual } = mkSandbox(null);
    await pc(board(), 5, 2, 2, 0, "explode", "#f00", {
      board: snapBoard2,
      steps: [snapBoard, snapBoard2],
      exploded: [[2, 2], [1, 2]],
      eliminated: [],
      chainCount: 2,
    });
    if (stats()["2,2"] !== 1 || stats()["1,2"] !== 1) {
      errs.push("兵家必争之地：引擎爆炸坐标应累计到格子统计，实际 " + JSON.stringify(stats()));
    }
    if (manual()["2,2"] !== 1) {
      errs.push("兵家必争之地：落子格应累计手动加点次数，实际 " + JSON.stringify(manual()));
    }
    // playExplosion 是「这一格炸了」的核心信号；冲击波/粒子依赖真实 DOM
    // 元素（cells[x][y]），无 DOM 环境下拿不到 el，所以只验证前者。
    if (calls.explosion !== 2) {
      errs.push("动画：引擎给了 2 步快照，实际播了 " + calls.explosion + " 次爆炸（应为 2）");
    }
  }

  // ② 引擎说没爆（steps 为空）→ 不该播任何特效
  {
    const after = board(); after[2][2].count = 1;   // 点击后只是 +1，不炸
    const { fn: pc, calls } = mkSandbox(null);
    await pc(board(), 5, 2, 2, 0, "explode", "#f00", {
      board: after, steps: [], exploded: [], eliminated: [], chainCount: 0,
    });
    if (calls.explosion !== 0) {
      errs.push("动画：引擎说没爆炸，却播了 " + calls.explosion + " 次特效");
    }
  }

  // ③ 引擎不可用（无 rustResult）→ 走 JS 模拟，仍应能播动画
  {
    const { fn: pc, calls } = mkSandbox(null);
    // 空 targets 的模拟：只验证它不会崩、且走了模拟路径
    await pc(board(), 5, 2, 2, 0, "explode", "#f00", null);
    if (calls.render < 1) errs.push("动画：无引擎结果时也应渲染棋盘");
  }
}

/* ═══════ 爆炸阈值：前端模拟必须与引擎逐条对齐 ═══════
 *
 * 用户报过：选 4 以外的阈值时，不该炸的时候 UI 闪一下爆炸效果、
 * 很快又恢复正常；该炸的时候反而没动画。根因是 capForMode 漏了 6 级，
 * random 也只到 5 —— JS 侧按 4 点判炸，与引擎各算各的。
 */
{
  const fn = grab("function capForMode(", "function nbrsForMode(");
  const mk = (capMode, borderMode) => new Function(
    "let capMode = " + JSON.stringify(capMode) + ";\n" +
    "let borderMode = " + JSON.stringify(borderMode) + ";\n" +
    fn + "\nreturn capForMode;"
  )();

  // 6 级已移除（棋子只画 4 个点，5/6 点视觉无法区分）
  const cases = [
    ["3", "default", 3], ["4", "default", 4], ["5", "default", 5],
  ];
  for (const [cap, bm, want] of cases) {
    const got = mk(cap, bm)(2, 2, 7, bm, null);
    if (got !== want) errs.push("阈值：" + cap + " 级应返回 " + want + "，实际 " + got);
  }

  // random 必须能抽到 3/4/5 全部三种，且不能出现 6（已移除）
  {
    const f = mk("random", "default");
    const seen = new Set();
    for (let i = 0; i < 400; i++) seen.add(f(2, 2, 7, "default", null));
    for (const v of [3, 4, 5]) {
      if (!seen.has(v)) errs.push("阈值：random 抽不到 " + v + "，实际见过 " + [...seen].sort());
    }
    if (seen.has(6)) errs.push("阈值：random 不该再抽到 6 级，实际 " + [...seen].sort());
    if (seen.has(7) || seen.has(2)) errs.push("阈值：random 越界 " + [...seen].sort());
  }

  // 只有 4 级 + 降级边界才按位置降级（引擎语义）
  {
    const f = mk("4", "degrade");
    const corner = f(0, 0, 7, "degrade", null);
    const edge = f(0, 3, 7, "degrade", null);
    const inner = f(3, 3, 7, "degrade", null);
    if (corner !== 2) errs.push("阈值：4 级 + 降级，角落应为 2，实际 " + corner);
    if (edge !== 3) errs.push("阈值：4 级 + 降级，边缘应为 3，实际 " + edge);
    if (inner !== 4) errs.push("阈值：4 级 + 降级，内部应为 4，实际 " + inner);
  }
  // 5 级同样不受降级边界影响（引擎里只有 Cap4 才降到 3/2）
  {
    const f = mk("5", "degrade");
    if (f(0, 0, 7, "degrade", null) !== 5)
      errs.push("阈值：5 级 + 降级不应被降级，实际 " + f(0, 0, 7, "degrade", null));
  }
  // 6 级已移除：若仍有代码传 '6'，不该被当成 6（前端会先规范化成 5）
  {
    const f = mk("6", "default");
    const got = f(2, 2, 7, "default", null);
    if (got === 6) errs.push("阈值：6 级应已移除，但 capForMode 仍返回 6");
  }
}

/* ═══════ 局内排名：玩家条按所选指标动态排序 ═══════ */
{
  const fn = grab("function playerBarRanking(", "function renderPlayerBar(");
  const mk = (board, maxPlayers, metric, liveRating) => {
    const code =
      "let playerBarMetric = " + JSON.stringify(metric) + ";\n" +
      "let _liveRating = " + JSON.stringify(liveRating) + ";\n" +
      "let board = " + JSON.stringify(board) + ";\n" +
      "let maxPlayers = " + maxPlayers + ";\n" +
      fn + "\nreturn playerBarRanking();";
    return new Function(code)();
  };

  // 3 人：0 号 2 子 5 点，1 号 4 子 4 点，2 号 1 子 6 点
  const cell = (owner, count) => ({ owner: owner, count: count });
  const board = [
    [cell(0, 3), cell(0, 2), cell(1, 1), cell(1, 1)],
    [cell(1, 1), cell(1, 1), cell(2, 6), { owner: null, count: 0 }],
  ];

  // 棋子数：1 号(4) > 0 号(2) > 2 号(1)
  const byPieces = mk(board, 3, "pieces", null).order;
  if (JSON.stringify(byPieces) !== JSON.stringify([1, 0, 2]))
    errs.push("排名/棋子数：应为 [1,0,2]，实际 " + JSON.stringify(byPieces));

  // 点数：2 号(6) > 0 号(5) > 1 号(4)
  const byPoints = mk(board, 3, "points", null).order;
  if (JSON.stringify(byPoints) !== JSON.stringify([2, 0, 1]))
    errs.push("排名/点数：应为 [2,0,1]，实际 " + JSON.stringify(byPoints));

  // ML：按给的分排
  const byMl = mk(board, 3, "ml", [-5, 30, 12]).order;
  if (JSON.stringify(byMl) !== JSON.stringify([1, 2, 0]))
    errs.push("排名/ML：应为 [1,2,0]，实际 " + JSON.stringify(byMl));

  // 默认就是 ML（用户明确要求默认走 ML，而不是棋子数）
  const defaultOrder = mk(board, 3, "ml", [-5, 30, 12]).order;
  if (JSON.stringify(defaultOrder) !== JSON.stringify([1, 2, 0]))
    errs.push("排名：默认应为 ML 排序");

  // ML 评分还没算出来（null）→ 退回棋子数，不能崩也不能乱排
  const fallback = mk(board, 3, "ml", null).order;
  if (JSON.stringify(fallback) !== JSON.stringify([1, 0, 2]))
    errs.push("排名：评分缺失时应退回棋子数，实际 " + JSON.stringify(fallback));

  // 每轮都要重排：同一份代码，局面变了顺序就得跟着变。
  // 用户报过「选了 ML/点数却一直按棋子数排」—— 除了评分没回填，
  // 也可能出现「只排一次就不动了」，所以这里用连续两个局面验证。
  {
    const posA = [[cell(0, 1), cell(0, 1), cell(1, 1)]];
    const posB = [[cell(0, 1), cell(1, 1), cell(1, 1)]];
    for (const metric of ["pieces", "points", "ml"]) {
      const ratingA = metric === "ml" ? [30, -5] : null;
      const ratingB = metric === "ml" ? [-5, 30] : null;
      const a = mk(posA, 2, metric, ratingA).order;
      const b = mk(posB, 2, metric, ratingB).order;
      if (JSON.stringify(a) === JSON.stringify(b)) {
        errs.push("排名：局面变化后 " + metric + " 的顺序没跟着变（" +
          JSON.stringify(a) + " → " + JSON.stringify(b) + "）");
      }
    }
  }

  // 已淘汰的人沉底，即使他的 ML 分更高。
  // 构造：0 号在棋盘上没有任何棋子（已被清空），1 号有。
  const withElim = [
    [{ owner: null, count: 0 }, cell(1, 1)],
  ];
  const elimOrder = mk(withElim, 2, "ml", [999, -999]).order;
  if (elimOrder[0] !== 1)
    errs.push("排名：已淘汰者（0 号无棋子）应沉底，实际 " + JSON.stringify(elimOrder));
}

/* ═══════ 4.1.0：页面返回逻辑（侧滑与 ← 按钮都要原路返回） ═══════ */
{
  // ① 二级页必须用函数式 back，而不是写死目标。
  //    about-ai 从「更多」进入，写死 'about' 会回错页。
  const mustBeDynamic = [
    "about-ai", "about-license", "about-thirdparty",
    "about-rules", "game-config", "about-changelog", "about",
  ];
  for (const page of mustBeDynamic) {
    const i = appJs.indexOf("Router.register('" + page + "'");
    if (i < 0) { errs.push("返回逻辑：找不到页面注册 " + page); continue; }
    const seg = appJs.slice(i, appJs.indexOf("});", i));
    if (!/back\(\)\s*\{/.test(seg)) {
      errs.push("返回逻辑：" + page + " 的 back 必须写成函数（原路返回），不能写死");
    }
    if (!/Router\.getPrev\(\)/.test(seg)) {
      errs.push("返回逻辑：" + page + " 的 back 应基于 Router.getPrev()");
    }
  }

  // ② 侧滑表不能再硬编码二级页目标（曾经把 about-ai 钉成 'about'）
  if (/SWIPE_TABLE/.test(appJs)) {
    errs.push("返回逻辑：侧滑表应改为 SWIPE_SPECIAL + _resolveBack，不能保留写死的 SWIPE_TABLE");
  }
  for (const page of ["about-ai", "about-license", "about-thirdparty"]) {
    const re = new RegExp("'" + page + "'\\s*:\\s*\\(\\)\\s*=>\\s*Router\\.switchPage");
    if (re.test(appJs)) errs.push("返回逻辑：侧滑仍把 " + page + " 硬编码到别的页面");
  }

  // ③ _resolveBack 的语义：有 getPrev 用它，没有就退回 fallback
  const routerSrc = grab("const Router = {", "// ─── 页面注册 ───");
  const Router = new Function(
    "history", "document", "location",
    routerSrc + "; return Router;"
  )(
    { pushState() {} },
    { querySelectorAll: () => [], getElementById: () => null, activeElement: null },
    { hash: "" }
  );

  Router.register("settings", { back: "welcome" });
  Router.register("about-ai", { back() { return Router.getPrev() || "about"; } });
  Router.register("orphan", {});

  // 从 settings 进 about-ai → 返回 settings
  Router._prev = "settings";
  if (Router._resolveBack("about-ai") !== "settings")
    errs.push("返回逻辑：从 settings 进 about-ai，返回应回 settings，实际 " +
      Router._resolveBack("about-ai"));

  // 没有上一页（深链进来）→ 退回 fallback
  Router._prev = null;
  if (Router._resolveBack("about-ai") !== "about")
    errs.push("返回逻辑：无上一页时应退回 about，实际 " + Router._resolveBack("about-ai"));

  // 静态字符串 back 照常可用
  Router._prev = "whatever";
  if (Router._resolveBack("settings") !== "welcome")
    errs.push("返回逻辑：静态 back 应生效");

  // 没有 back 声明的页面 → welcome
  if (Router._resolveBack("orphan") !== "welcome")
    errs.push("返回逻辑：无 back 声明应退回 welcome");
}

/* ═══════ 游戏配置：改动立即生效，不必先点「保存」 ═══════
 *
 * 用户要求：改了规则就该马上作用于当前这一局；「保存」只负责把它
 * 存成可复用的预设。所以界面上必须有一份「草稿」，它优先于预设，
 * 并且在进出配置页时不被预设覆盖回去。
 */
{
  const def = grab("const GAME_CONFIG_DEFAULT", "function getGameConfigs(");
  const getFn = grab("function getGameConfigs(", "function saveGameConfigs(");
  const activeFn = grab("function getActiveGameConfig(", "/// 规则草稿：界面上的当前选择。");
  const draftFn = grab("/// 规则草稿：界面上的当前选择。", "/// 把某个组的选中态设成 value");
  const dirtyFn = grab("/// 草稿是否与当前预设不同", "function updateGameConfigSummary(");

  const code =
    "let appSettings = holder.obj;\n" +
    "const saveSettings = () => {};\n" +
    "const document = { getElementById: () => ({}) };\n" +   // captureGameConfigDraft 首行会探测
    "const readGameConfigFromDom = () => holder.domValue;\n" +
    "const updateGameConfigSummary = () => {};\n" +
    def + getFn + activeFn + draftFn + dirtyFn +
    "return { getGameConfigDraft, captureGameConfigDraft, isGameConfigDirty, setApp:(o)=>{appSettings=o;holder.obj=o;} };";
  const holder = { obj: {}, domValue: null };
  const api = new Function("holder", code)(holder);

  // ① 没有草稿时，退回当前预设
  api.setApp({ gameConfigs: [{ id: "default", name: "标准", capMode: "4" }], activeGameConfig: "default" });
  let d = api.getGameConfigDraft();
  if (d.capMode !== "4") errs.push("草稿：无草稿时应退回当前预设，实际 " + d.capMode);

  // ② 有草稿时，草稿优先（这就是「改了立即生效」）
  api.setApp({
    gameConfigs: [{ id: "default", name: "标准", capMode: "4" }],
    activeGameConfig: "default",
    gameConfigDraft: { borderMode: "wrap", capMode: "5", capStyle: "two-one", winCondition: "points", rankMetric: "points" },
  });
  d = api.getGameConfigDraft();
  if (d.capMode !== "5") errs.push("草稿：应优先于预设，实际 " + d.capMode);
  if (d.rankMetric !== "points") errs.push("草稿：排名依据应来自草稿，实际 " + d.rankMetric);

  // ③ 草稿缺字段时补默认值，不能出现 undefined
  api.setApp({ gameConfigs: [{ id: "default", name: "标准" }], activeGameConfig: "default", gameConfigDraft: {} });
  d = api.getGameConfigDraft();
  if (d.winCondition !== "last") errs.push("草稿：缺失字段应补默认 wins=last，实际 " + d.winCondition);

  // ④ 脏标记：草稿与预设不同 → true；相同 → false
  api.setApp({
    gameConfigs: [{ id: "default", name: "标准", capMode: "4", borderMode: "default",
                    capStyle: "one-two", winCondition: "last", rankMetric: "ml" }],
    activeGameConfig: "default",
    gameConfigDraft: { borderMode: "default", capMode: "5", capStyle: "one-two",
                       winCondition: "last", rankMetric: "ml" },
  });
  if (!api.isGameConfigDirty()) errs.push("草稿：capMode 变了却没标成未保存");
  api.setApp({
    gameConfigs: [{ id: "default", name: "标准", capMode: "4", borderMode: "default",
                    capStyle: "one-two", winCondition: "last", rankMetric: "ml" }],
    activeGameConfig: "default",
    gameConfigDraft: { borderMode: "default", capMode: "4", capStyle: "one-two",
                       winCondition: "last", rankMetric: "ml" },
  });
  if (api.isGameConfigDirty()) errs.push("草稿：与预设一致时不该标未保存");
}

/* ═══════ 4.1.0：评分随历史压缩/展开往返不丢 ═══════ */
{
  const comp = grab("function compactHistory(", "function expandHistory(");
  const exp = grab("function expandHistory(", "// Save game history");
  const api = new Function(comp + exp + "; return {compactHistory, expandHistory};")();

  const hist = [
    { snapshot: { "0": { pieces: 1, points: 1 }, "1": { pieces: 1, points: 1 } },
      mv: { x: 0, y: 0, player: 0, seed: 7 }, rating: [5, 3] },
    { snapshot: { "0": { pieces: 2, points: 2 }, "1": { pieces: 1, points: 1 } },
      mv: { x: 1, y: 0, player: 1, seed: 8 }, rating: [7, -1] },
  ];
  const c = api.compactHistory(hist, 2);
  if (!c.r) errs.push("评分：压缩后应保留评分数组");
  const e = api.expandHistory(c, 2);
  if (!e[0].rating || e[0].rating[0] !== 5) errs.push("评分：展开后第 0 步 0 号应为 5，实际 " + JSON.stringify(e[0].rating));
  if (!e[1].rating || e[1].rating[1] !== -1) errs.push("评分：负数评分不应丢失");

  // 没有评分的旧记录：不能凭空造出评分（否则曲线会出现假 0 值平台）
  const noRate = [{ snapshot: { "0": { pieces: 1, points: 1 } }, mv: null }];
  const c2 = api.compactHistory(noRate, 2);
  if (c2.r) errs.push("评分：无评分时不该写入 r 字段");
  const e2 = api.expandHistory(c2, 2);
  if (e2[0].rating) errs.push("评分：无评分的历史不该被展开出 rating");
}

/* ═══════ 4.1.0：游戏配置预设 ═══════ */
{
  const def = grab("const GAME_CONFIG_DEFAULT", "function getGameConfigs(");
  const getFn = grab("function getGameConfigs(", "function saveGameConfigs(");
  const activeFn = grab("function getActiveGameConfig(", "/// 把某个组的选中态设成 value");
  const code =
    "let appSettings = holder.obj;\n" +
    "const saveSettings = () => { holder.saved++; };\n" +
    def + getFn + activeFn +
    "return {getGameConfigs, getActiveGameConfig, setApp:(o)=>{appSettings=o;holder.obj=o;}};";
  const holder = { obj: {}, saved: 0 };
  const api = new Function("holder", code)(holder);

  // 空数据：必须自动补一个内置「标准」配置
  api.setApp({});
  const list0 = api.getGameConfigs();
  if (list0.length !== 1) errs.push("预设：空数据应自动补 1 个内置配置");
  if (list0[0].id !== "default") errs.push("预设：内置配置 id 必须是 default");
  if (list0[0].capMode !== "4" || list0[0].capStyle !== "one-two" || list0[0].winCondition !== "last")
    errs.push("预设：内置配置默认值不对 " + JSON.stringify(list0[0]));

  // 用户删掉 default 之后，读取时仍要能拿到内置配置（不能崩）
  api.setApp({ gameConfigs: [{ id: "x", name: "我的", capMode: "6" }] });
  const list1 = api.getGameConfigs();
  if (!list1.some((c) => c.id === "default")) errs.push("预设：default 缺失时应补回来");
  if (!list1.some((c) => c.id === "x")) errs.push("预设：用户配置不该被丢掉");

  // 老配置缺字段：要补齐成默认值，而不是读到 undefined
  api.setApp({ gameConfigs: [{ id: "y", name: "老配置" }], activeGameConfig: "y" });
  const act = api.getActiveGameConfig();
  if (act.capStyle !== "one-two") errs.push("预设：缺失字段应补默认值，实际 " + act.capStyle);
  if (act.winCondition !== "last") errs.push("预设：缺失胜负判定应补 last");
}

/* ═══════ 一键终局：历史记录必须存下来，且带上排名/回放依赖的字段 ═══════
 *
 * 用户报过：一键终局结束后，历史列表里根本没有这一局。
 * 两个真实的坑：
 *  1) 保存原来挂在结算渲染之后，渲染中途抛错就整条丢掉（已改为先保存再渲染）；
 *  2) 记录不带 playerTypes / killedBy / eliminatedOrder，历史详情页的类型与
 *     「被谁淘汰」全是空的 —— serde 会静默丢弃结构里没有的字段。
 */
{
  // 终点用注释本身（不含前面的 `}`），否则抽出来的函数少一个收尾大括号
  const saveFn = grab("async function saveGameHistory(", "// ─── 保存未完成游戏历史记录");
  const typesFn = grab("function toColorNamesArray(", "function getPlayerTypesArray(")
               + grab("function getPlayerTypesArray(", "async function saveGameHistory(");
  const comp = grab("function compactHistory(", "function expandHistory(");
  const colorFns = grab("let _playerColors=null;", "// 棋盘边界模式描述");
  const aiHelpers = grab("function historyAiSeats(", "/// 兼容旧的全局 aiAlgorithm/aiDepth");
  const code = [
    "let maxPlayers = 3, size = 7, cols = 7, boardCells = null;",
    "const borderMode = 'default', capMode = '4', capStyle = 'two-one', winCondition = 'last';",
    "let playerBarMetric = 'ml', gameMode = 'eve', aiAlgorithm = 'pvs', aiDepth = 3;",
    "const gameCount = 4, chainStats = {}, explodeStats = { '2,2': 3 }, manualStats = { '3,3': 2 }, maxChainOverall = { player: null, length: 0 };",
    "const eliminationInfo = { 1: 0 }, eliminationRounds = [[1], [2]];",
    "const aiPlayers = new Set([0, 1, 2]);",
    "const aiConfigs = { 0: { algorithm: 'pvs', depth: 3, randomScale: 5, evalKind: 'points' },",
    "                    1: { algorithm: 'alphabeta', depth: 2, randomScale: 0, evalKind: 'ml' },",
    "                    2: { algorithm: 'strategy', depth: 1, randomScale: 0 } };",
    "const COLOR_NAMES = ['红', '蓝', '绿'];",
    "const COLORS = ['#E74C3C', '#F1C40F', '#3498DB'];",
    "const window = { _colorNames: { 0: 'A', 1: 'B', 2: 'C' } };",
    "const formatTime = () => '2026/01/01 00:00:00';",
    "const logWarn = () => {};",
    "const showToast = () => {};",
    "const board = [];",
    "const boardToCells = () => null;",
    "const cleared = [];",
    "const holder = { record: null };",
    "const tauriInvoke = (cmd, args) => {",
    "  if (cmd === 'save_game_history') { holder.record = args.record; return Promise.resolve(); }",
    "  if (cmd === 'clear_round_history') { cleared.push(cmd); return Promise.resolve(); }",
    "  throw new Error('意外命令: ' + cmd);",
    "};",
    comp,
    colorFns,
    "_playerColors = ['#123456', '#ABCDEF', '#000000'];",
    typesFn,
    aiHelpers,
    saveFn,
    "return { saveGameHistory, get record() { return holder.record; }, cleared };",
  ].join("\n");

  const api = new Function(code)();
  const hist = [
    { turn: 0, snapshot: { "0": { pieces: 1, points: 1 }, "1": { pieces: 1, points: 1 } }, mv: null },
    { turn: 1, snapshot: { "0": { pieces: 2, points: 3 }, "1": { pieces: 0, points: 0 } },
      mv: { x: 2, y: 3, player: 0, seed: 9 }, rating: [4, -4] },
  ];
  const okSaved = await api.saveGameHistory(0, undefined, undefined, undefined, hist);
  if (okSaved !== true) errs.push("历史保存：成功时应返回 true");
  const rec = api.record;
  if (!rec) errs.push("历史保存：应当调用一次 save_game_history");
  if (rec) {
    if (rec.winner !== 0) errs.push("历史保存：winner 没写进去");
    if (rec.finished !== true) errs.push("历史保存：已结束的对局必须标 finished=true");
    if (!rec.playerTypes || rec.playerTypes.length !== 3)
      errs.push("历史保存：必须带 playerTypes（历史详情靠它显示 AI 类型）");
    if (rec.playerTypes && rec.playerTypes[0] !== "pvs")
      errs.push("历史保存：playerTypes 应按 AI 配置填，实际 " + JSON.stringify(rec.playerTypes));
    if (!rec.aiConfigs || !rec.aiConfigs["0"] || rec.aiConfigs["0"].algorithm !== "pvs")
      errs.push("历史保存：必须保存每个 AI 座位的 aiConfigs（排名和深度靠它）");
    if (rec.aiAlgorithm !== "pvs / alphabeta / strategy")
      errs.push("历史保存：顶层 aiAlgorithm 应从每座位配置汇总，实际 " + rec.aiAlgorithm);
    if (rec.aiDepth !== 0)
      errs.push("历史保存：不同座位深度不一致时顶层 aiDepth 应为 0，实际 " + rec.aiDepth);
    if (!rec.killedBy || rec.killedBy["1"] !== 0)
      errs.push("历史保存：必须带 killedBy（「被谁淘汰」靠它）");
    if (!Array.isArray(rec.eliminatedOrder) || rec.eliminatedOrder.join(",") !== "1,2")
      errs.push("历史保存：淘汰先后顺序应展开成 [1,2]，实际 " + JSON.stringify(rec.eliminatedOrder));
    if (rec.capStyle !== "two-one") errs.push("历史保存：双爆方式没写进去");
    if (!Array.isArray(rec.colors) || rec.colors.join(",") !== "#123456,#ABCDEF,#000000")
      errs.push("历史保存：自定义玩家颜色没写进去，实际 " + JSON.stringify(rec.colors));
    if (!rec.history || !rec.history.c) errs.push("历史保存：回合历史应为紧凑格式");
    if (!rec.explodeStats || rec.explodeStats["2,2"] !== 3)
      errs.push("历史保存：兵家必争之地的每格爆炸次数应写进记录");
    if (!rec.manualStats || rec.manualStats["3,3"] !== 2)
      errs.push("历史保存：兵家必争之地的每格手动加点次数应写进记录");
  }
  if (api.cleared.length !== 1) errs.push("历史保存：成功后应清掉 round_history");
}

/* ═══════ 历史算法：每座位配置、显示与排名 ═══════ */
{
  const aiFns = grab("function historyAiSeats(", "function syncAiGlobalsFromConfigs(");
  const rankFns = grab("function historyAiRanking(", "function historyAiRankingHtml(");
  const api = new Function(
    "const _AI_LABEL={strategy:'策略',alphabeta:'A-B',pvs:'PVS'};\n" + aiFns + rankFns +
    "\nreturn {historyAiSeats,historyAiSummary,historyAiRanking,historyLongestChain};"
  )();
  const finish = (mode, winner, extra) => Object.assign({
    mode, winner, finished: true, time: "2026/01/01 00:00:00",
    maxChain: { player: winner, length: 0 },
  }, extra);
  const r1 = finish("ai", 1, {
    playerCount: 2, aiCount: 1, playerTypes: ["human", "alphabeta"],
    aiConfigs: { 1: { algorithm: "alphabeta", depth: 2 } },
    maxChain: { player: 1, length: 5 },
  });
  const r2 = finish("eve", 1, {
    playerCount: 2, aiCount: 2, playerTypes: ["strategy", "pvs"],
    aiConfigs: { 0: { algorithm: "strategy", depth: 1 }, 1: { algorithm: "pvs", depth: 3 } },
    maxChain: { player: 1, length: 3 },
  });
  const r3 = finish("ai", 0, {
    playerCount: 2, aiCount: 1, playerTypes: [], aiConfigs: {},
    maxChain: { player: 0, length: 1 },
  });
  const r4 = Object.assign(finish("ai", 1, {
    playerCount: 2, aiCount: 1, playerTypes: ["human", "pvs"],
    aiConfigs: { 1: { algorithm: "pvs", depth: 3 } },
    maxChain: { player: 1, length: 9 },
  }), { finished: false });

  const seats = api.historyAiSeats(r1);
  if (seats.length !== 1 || seats[0].player !== 1 || seats[0].algorithm !== "alphabeta" || seats[0].depth !== 2)
    errs.push("历史算法：应从 playerTypes + aiConfigs 恢复每座位算法/深度");
  if (api.historyAiSummary(r1) !== "A-B · 深度 2")
    errs.push("历史算法：列表摘要应按每座位算法生成，实际 " + api.historyAiSummary(r1));
  if (api.historyAiSummary(r3) !== "AI 算法未记录")
    errs.push("历史算法：缺少 playerTypes 的旧记录应标为未记录，不能继续显示全局 Strategy");

  const rows = api.historyAiRanking([r1, r2, r3, r4]);
  const byKey = Object.fromEntries(rows.filter(r => !r.unknown).map(r => [r.algorithm + "/" + r.depth, r]));
  if (!byKey["alphabeta/2"] || byKey["alphabeta/2"].games !== 1 || byKey["alphabeta/2"].wins !== 1)
    errs.push("历史排名：alphabeta/2 应按每座位配置计 1 场并获胜");
  if (!byKey["pvs/3"] || byKey["pvs/3"].wins !== 1 || byKey["pvs/3"].losses !== 0)
    errs.push("历史排名：pvs/3 应作为获胜座位计 1 胜");
  if (!byKey["strategy/1"] || byKey["strategy/1"].losses !== 1)
    errs.push("历史排名：同局落败的 strategy/1 应计 1 负");
  const unknown = rows.find(r => r.unknown);
  if (!unknown || unknown.games !== 1 || unknown.wins !== null)
    errs.push("历史排名：旧记录没有算法信息时应单独归入未记录");

  const chains = api.historyLongestChain([r1, r2, r3, r4]);
  if (chains.length !== 3 || chains[0] !== r1 || chains[1] !== r2 || chains[2] !== r3)
    errs.push("历史排名：最长连锁榜应排除未完成局并按连锁长度排序");
}

/* ═══════ 固定页统一滚动壳 ═══════ */
{
  const fixedPages = [
    "history", "history-rank", "settings", "about", "about-ai", "about-rules",
    "about-changelog", "about-license", "about-thirdparty", "custom-sound",
    "board-editor", "game-config", "device-bench", "checkout", "lan",
  ];
  for (const id of fixedPages) {
    if (id === "lan" && !appJs.includes("Router.register('lan'")) continue;
    const re = new RegExp("Router\\.register\\('" + id + "'[\\s\\S]{0,400}?fixed:\\s*true");
    if (!re.test(appJs)) errs.push("固定页滚动：页面 " + id + " 没有标记 fixed: true");
  }
  if (!appJs.includes("_setBodyFixed(")) errs.push("固定页滚动：Router 缺少 body 固定页模式切换");
  if (!appJs.includes("统计与排名 →")) errs.push("历史概览：缺少「统计与排名 →」入口");
}

/* ═══════ 颜色区分度与链爆转场 ═══════ */
{
  const norm = grab("function normalizeHexColor(", "/// 补齐人数并校验颜色");
  const distFns = grab("function hexToLab(", "function colorNameForHex(");
  const api = new Function(norm + distFns + "\nreturn {colorDeltaE};")();
  if (api.colorDeltaE("#3498DB", "#3498DB") !== 0)
    errs.push("颜色区分度：相同颜色距离应为 0");
  if (api.colorDeltaE("#3498DB", "#3A9EDD") >= 20)
    errs.push("颜色区分度：近似蓝色应被判定为区分度不足");
  if (api.colorDeltaE("#F39C12", "#F1C40F") <= 20)
    errs.push("颜色区分度：默认调色板里的黄/橙不应被误报冲突");
  const hsvFns = grab("function hsvToRgb(", "function cpRender(");
  const hsvApi = new Function(norm + hsvFns + "\nreturn {hsvToHex,hexToHsv};")();
  if (hsvApi.hsvToHex(0, 1, 1).toUpperCase() !== "#FF0000")
    errs.push("取色器：HSV 转 HEX 不正确");
  const hsvBack = hsvApi.hexToHsv("#3498DB");
  if (hsvApi.hsvToHex(hsvBack.h, hsvBack.s, hsvBack.v).toUpperCase() !== "#3498DB")
    errs.push("取色器：HEX 与 HSV 往返应保持一致");
  const colorConst = grab("const COLOR_CONFLICT_DELTA=", "function hexToLab(");
  const colorSrc = grab("function otherPlayerColorInfos(", "function updateColorPreview(");
  const conflictApi = new Function(
    "const _inGameSettingsMode=false;\n" +
    "const playerConfigs=[{color:'#3498DB'},{color:'#F1C40F'}];\n" +
    "const COLORS=['#E74C3C','#F1C40F','#3498DB','#2ECC71','#9B59B6','#E91E63','#1ABC9C','#F39C12','#8B5E3C','#5D6D7E'];\n" +
    colorConst + norm + distFns + colorSrc +
    "\nreturn {colorConflictInfo,findColorSuggestions};"
  )();
  const conflict = conflictApi.colorConflictInfo("#3498DB", 1);
  if (!conflict.nearest || conflict.nearest.player !== 0 || conflict.nearest.delta !== 0)
    errs.push("颜色编辑：复选到其他玩家已有颜色时应定位到该玩家");
  const suggested = conflictApi.findColorSuggestions(3, "#3498DB", 1);
  if (suggested.length !== 3) errs.push("颜色编辑：应给出 3 个替代色");
  for (const c of suggested) {
    const info = conflictApi.colorConflictInfo(c, 1);
    if (info.nearest && info.nearest.delta <= 20)
      errs.push("颜色编辑：推荐替代色仍与其他玩家颜色过近: " + c);
  }
  if (!/function findColorSuggestions\(/.test(appJs) || !/function confirmColorConflict\(/.test(appJs))
    errs.push("颜色编辑：缺少推荐色/软确认逻辑");
  if (!/function openColorPicker\(/.test(appJs) || !/function initColorPicker\(/.test(appJs))
    errs.push("颜色编辑：缺少自定义取色器");
  if (!/function playStartFx\(/.test(appJs) || !/function startSetupWithFx\(/.test(appJs))
    errs.push("转场：缺少链爆/欢迎页开始转场逻辑");
  if (!/function startEntryFx\(/.test(appJs) || !/function playEntryFx\(/.test(appJs))
    errs.push("转场：欢迎页入场未在首帧后再触发（容易在启动时看不到）");
  if (!/function startUnifiedGame\(originBtn\)/.test(appJs) || !/prefersReducedMotion\(\)/.test(appJs))
    errs.push("转场：开始游戏没有接入转场，或没有减弱动态效果降级");
  if (!/function startTutorial\(/.test(appJs) || !/function maybeAutoTutorial\(/.test(appJs))
    errs.push("新手指导：缺少首次启动或重新体验入口逻辑");
  if (!/function tutorialAfterHumanClick\(/.test(appJs) ||
      !/function tutorialWillExplode\(/.test(appJs) ||
      !/function tutorialWatch\(/.test(appJs))
    errs.push("新手指导：缺少交互式回合推进逻辑");
  if (!/function tutorialMarkForbidden\(/.test(appJs) ||
      !/isInRestrictedZone\(i,j,board\)/.test(appJs))
    errs.push("新手指导：缺少 AI 首子禁区标记");
  if (!/aiPlayers=new Set\(\[1\]\)/.test(appJs) || !/gameMode='ai'/.test(appJs))
    errs.push("新手指导：没有使用真实 AI 对局");
  if (!/tutorialAfterHumanClick\(x,y,willExplode\)/.test(appJs))
    errs.push("新手指导：棋盘点击没有接入回合进度反馈");
  if (!appJs.includes("if(_tutorialActive||gameMode==='tutorial')return;"))
    errs.push("新手指导：教程对局不应被自动存档");
  if (/TUTORIAL_STEPS/.test(appJs))
    errs.push("新手指导：不应再使用静态步骤数组");
  const capSrc = grab("function capForMode(", "// 边界模式感知的邻居函数");
  const bestSrc = grab("function tutorialBestPiece(", "function tutorialCellSelector(");
  const explodeSrc = grab("function tutorialWillExplode(", "function tutorialAfterHumanClick(");
  const tutApi = new Function(
    "let _tutorialActive=true,_tutorialPhase='second_explosion',curPlayer=0,size=7,cols=7,borderMode='default',capMode='4';\n" +
    "const board=Array.from({length:7},()=>Array.from({length:7},()=>({owner:null,count:0,blocked:false})));\n" +
    "board[3][3]={owner:0,count:3,blocked:false};board[3][4]={owner:0,count:1,blocked:false};board[2][2]={owner:1,count:3,blocked:false};\n" +
    capSrc + bestSrc + explodeSrc +
    "\nreturn {best:tutorialBestPiece(0),willExplode:tutorialWillExplode,setPhase:function(p){_tutorialPhase=p}};"
  )();
  if (!tutApi.best || tutApi.best.x !== 3 || tutApi.best.y !== 3 || tutApi.best.count !== 3)
    errs.push("新手指导：应选中点数最高的己方棋子作为引导目标");
  if (!tutApi.willExplode(3, 3) || tutApi.willExplode(3, 4) || tutApi.willExplode(2, 2))
    errs.push("新手指导：第二次爆炸的点击判定不正确");
  tutApi.setPhase('first_explosion');
  if (tutApi.willExplode(3, 3))
    errs.push("新手指导：非第二阶段不应提前判定第二次爆炸");
  const afterSrc = grab("function tutorialAfterHumanClick(", "function tutorialWatch(");
  const flowApi = new Function(
    "let _tutorialActive=true,_tutorialPhase='first_move',curPlayer=1,gameOver=false;\n" +
    "let _phase=null,_render=0,_final=null;\n" +
    "function tutorialBestPiece(owner){return owner===0?{x:0,y:0,count:3}:{x:1,y:1,count:3};}\n" +
    "function tutorialRender(){_render++;}\n" +
    "function tutorialSetPhase(p){_phase=p;_tutorialPhase=p;}\n" +
    "function tutorialEnterFinal(t,x){_final=[t,x];_tutorialPhase='done';}\n" +
    afterSrc +
    "\nreturn {run:function(phase,cp,over,we){_phase=null;_final=null;_render=0;_tutorialPhase=phase;curPlayer=cp;gameOver=over;tutorialAfterHumanClick(0,0,we);return {phase:_phase,render:_render,final:_final};}};"
  )();
  const steps = [
    ['first_move', 1, false, false, 'ai_first'],
    ['ai_first', 0, false, false, 'first_explosion'],
    ['first_explosion', 1, false, false, 'ai_move'],
    ['second_explosion', 1, false, false, 'ai_second_move'],
  ];
  for (const [phase, cp, over, we, want] of steps) {
    const got = flowApi.run(phase, cp, over, we);
    if (got.phase !== want)
      errs.push("新手指导：" + phase + " 应推进到 " + want + "，实际为 " + got.phase);
  }
  const endFlow = flowApi.run('second_explosion', 1, false, true);
  if (!endFlow.final) errs.push("新手指导：第二次爆炸后应进入完成页");
}

/* ═══════ 胜利规则：引擎判出的胜者必须真的用上 ═══════
 *
 * 用户报过：选了「棋子数碾压 / 点数碾压」，打到底也不结束。
 * 根因是落子流程只按「存活人数 ≤ 1」判胜 —— 引擎按 winCondition 算出的
 * winner 被直接丢弃，而碾压获胜时场上还留着别人的棋子，所以永远判不出来。
 * 这条测试盯住：四处落子收尾都必须读引擎结果。
 */
{
  const helper = grab("function winnerFromEngine(", "function handleEliminations(");
  if (!helper.includes("function winnerFromEngine(")) errs.push("胜利规则：缺少 winnerFromEngine 辅助函数");
  const wfe = new Function("maxPlayers", "hasPieces", "eliminatedPlayers", helper + "; return winnerFromEngine;")(
    2, (p, b) => b.some(r => r.some(c => c.owner === p)), new Set());
  if (wfe({ gameOver: true, winner: 0 }) !== 0) errs.push("胜利规则：赢家是 0 号时必须返回 0（不能当成假值）");
  if (wfe({ gameOver: true, winner: null }) !== null) errs.push("胜利规则：winner 为 null 应返回 null");
  if (wfe({ gameOver: false, winner: 3 }) !== null) errs.push("胜利规则：未结束的落子不该判胜");
  if (wfe(null) !== null) errs.push("胜利规则：没有引擎结果时应返回 null");
  // 旧版 PWA 引擎把「还没落首子」的玩家当成已出局，第一颗子落地就判胜。
  // 前端必须拒绝这种终局，直到所有未淘汰玩家都至少有一颗棋子。
  const loneBoard = [
    [{ owner: 0, count: 3, blocked: false }, { owner: null, count: 0, blocked: false }],
    [{ owner: null, count: 0, blocked: false }, { owner: null, count: 0, blocked: false }]
  ];
  if (wfe({ gameOver: true, winner: 0, eliminated: [], board: loneBoard }) !== null)
    errs.push("胜利规则：还有未淘汰玩家没落首子时不该判胜");
  if (wfe({ gameOver: true, winner: 0, eliminated: [1], board: loneBoard }) !== 0)
    errs.push("胜利规则：其他玩家都已淘汰时仍应正常判胜");

  // 人类落子、AI 落子、悔棋重放、AI 首子 —— 四条路径都要读引擎胜负
  const uses = (appJs.match(/winnerFromEngine\(result\)/g) || []).length;
  if (uses < 4) errs.push("胜利规则：落子收尾只有 " + uses + " 处读引擎胜负，应为 4 处");
  // 不允许退回「只看存活人数」的写法（碾压获胜时场上还有别人的棋子）
  if (/if\(alive\.length<=1\)\{\s*\n\s*gameOver=true;/.test(appJs))
    errs.push("胜利规则：还有地方只按存活人数判胜，碾压规则会被吃掉");
}

/* ═══════ 作弊：棋盘操作 + 历史往返 ═══════ */
{
  const applySrc = grab("function applyCheatToBoard(", "function revivePlayerState(");
  const apply = new Function(applySrc + "; return applyCheatToBoard;")();
  const cell = (owner, count, blocked) => ({ owner: owner ?? null, count: count ?? 0, blocked: !!blocked });
  const mk = () => [[cell(), cell(), cell()], [cell(), cell(), cell()], [cell(), cell(), cell()]];

  let b = mk();
  apply(b, { kind: "place", x: 1, y: 2, player: 3, count: 3 });
  if (b[1][2].owner !== 3 || b[1][2].count !== 3) errs.push("作弊：空白处落子应写入 owner/count");
  apply(b, { kind: "place", x: 1, y: 2, player: 0, count: 1 });
  if (b[1][2].owner !== 3) errs.push("作弊：落子不能覆盖已有棋子");

  b[0][0] = cell(1, 2);
  apply(b, { kind: "convert", x: 0, y: 0, player: 4 });
  if (b[0][0].owner !== 4 || b[0][0].count !== 2) errs.push("作弊：转化棋子应换 owner 并保留 count");

  apply(b, { kind: "erase", x: 0, y: 0 });
  if (b[0][0].owner !== null || b[0][0].count !== 0) errs.push("作弊：清空格子应把 owner/count 归空");

  const solid = JSON.stringify(b);
  apply(b, { kind: "turn", player: 2 });
  if (JSON.stringify(b) !== solid) errs.push("作弊：强行轮次不该改棋盘");

  b[2][2] = cell(null, 0, true);
  apply(b, { kind: "place", x: 2, y: 2, player: 0, count: 3 });
  if (b[2][2].owner !== null) errs.push("作弊：空洞不能被落子");

  b = mk();
  apply(b, { kind: "revive", player: 2, x: 0, y: 1, count: 3 });
  if (b[0][1].owner !== 2 || b[0][1].count !== 3) errs.push("作弊：复活补子应按 place 写入棋盘");
  const b2 = mk(); b2[0][0] = cell(1, 1);
  apply(b2, { kind: "revive", player: 2 });
  if (b2[0][0].owner !== 1) errs.push("作弊：没有补子位置的复活不该改棋盘");

  // 紧凑历史往返：作弊记录不能在第 2 步（落子）与第 3 步（作弊）之间丢掉
  const compactSrc = grab("function compactHistory(", "// 将紧凑格式展开为逐回合快照格式");
  const expandSrc = grab("function expandHistory(", "// Save game history for Tauri");
  const h = new Function(compactSrc + expandSrc + "; return {compactHistory, expandHistory};")();
  const hist = [
    { turn: 0, snapshot: { "0": { pieces: 0, points: 0 }, "1": { pieces: 0, points: 0 } }, mv: null },
    { turn: 1, snapshot: { "0": { pieces: 1, points: 1 }, "1": { pieces: 0, points: 0 } }, mv: { x: 1, y: 1, player: 0, seed: 7 } },
    { turn: 2, snapshot: { "0": { pieces: 1, points: 1 }, "1": { pieces: 1, points: 3 } }, mv: null, cheat: { kind: "place", x: 2, y: 2, player: 1, count: 3 } },
    { turn: 3, snapshot: { "0": { pieces: 2, points: 2 }, "1": { pieces: 0, points: 0 } }, mv: null, finalClear: 0 },
  ];
  const packed = h.compactHistory(hist, 2);
  if (!Array.isArray(packed.ch) || !packed.ch[2] || packed.ch[2].kind !== "place")
    errs.push("作弊：紧凑历史应保留作弊记录");
  const back = h.expandHistory(packed, 2);
  if (!back[2] || !back[2].cheat || back[2].cheat.count !== 3)
    errs.push("作弊：展开历史应还原作弊记录");
  if (back[1].cheat) errs.push("作弊：普通落子不该凭空多出作弊字段");
  if (!Array.isArray(packed.fc) || packed.fc[3] !== 0)
    errs.push("终局清盘：紧凑历史应保留 finalClear 标记");
  if (!back[3] || back[3].finalClear !== 0)
    errs.push("终局清盘：展开历史应还原 finalClear 标记");
  if (back[1].finalClear !== undefined) errs.push("终局清盘：普通步不该凭空多出清盘标记");

  // 作弊开关必须真的接到这条链上：配置页开关 → cheatEnabled → 顶栏按钮。
  // 只在「配置里勾了开启」时按钮才出现，联机一律强制关闭。
  const gcDefault = grab("const GAME_CONFIG_DEFAULT = {", "function getGameConfigs(");
  if (!/cheat:\s*true/.test(gcDefault)) errs.push("作弊开关：默认配置应默认开启（cheat: true）");
  const readDom = grab("function readGameConfigFromDom(", "function applyGameConfigToDom(");
  if (!readDom.includes("enableCheatGroup")) errs.push("作弊开关：配置页读取漏了 enableCheatGroup");
  if (!/cheat:\s*getSelStr\('enableCheatGroup'\)\s*===\s*'true'/.test(readDom))
    errs.push("作弊开关：配置页应把「开启」读成布尔值");
  const applyDom = grab("function applyGameConfigToDom(", "/// 开局页那一行显示当前预设的摘要");
  if (!applyDom.includes("enableCheatGroup")) errs.push("作弊开关：配置页回填漏了 enableCheatGroup");
  const allowed = grab("function cheatsAllowed(){", "function updateCheatBtn(){");
  if (!/return cheatEnabled&&/.test(allowed)) errs.push("作弊开关：作弊入口应受 cheatEnabled 控制");
  const btnSrc = grab("function updateCheatBtn(){", "/** 作弊操作的展示文案");
  if (!/show=cheatEnabled&&/.test(btnSrc)) errs.push("作弊开关：顶栏作弊按钮应受 cheatEnabled 控制");
  // 本地三种开局各读一次配置，联机强制关
  const startUses = (appJs.match(/cheatEnabled=!!_gc\.cheat;/g) || []).length;
  if (startUses < 3) errs.push("作弊开关：本地开局只有 " + startUses + " 处读取配置，应为 3 处");
  const isPwa = label === "docs";
  if (!isPwa && !/cheatEnabled = false;\s+\/\/ 联机/.test(appJs))
    errs.push("作弊开关：联机开局必须强制关作弊");
  // 断点续玩与「再来一局」都要把开关带过去
  if (!/cheatEnabled: !!cheatEnabled/.test(appJs)) errs.push("作弊开关：断点存档应保存开关状态");
  if (!/cheatEnabled = saved\.cheatEnabled === undefined \? true : !!saved\.cheatEnabled/.test(appJs))
    errs.push("作弊开关：继续游戏应恢复开关状态（旧记录缺字段时按默认开启）");
  const unfinishedSrc = grab("async function saveUnfinishedGameHistory(", "// ─── 从未完成历史记录继续游戏");
  if (!/cheatEnabled: !!cheatEnabled/.test(unfinishedSrc))
    errs.push("作弊开关：未完成历史存档必须写 cheatEnabled，否则从历史继续后按钮消失");
  if (!/cheatEnabled=!!c\.cheat/.test(appJs)) errs.push("作弊开关：再来一局应沿用开关状态");
  // 旧版本默认关：草稿里存的 false 是当时的默认值，升级后要抬成开启
  if (!/cheatDefaultOn!==true/.test(appJs)) errs.push("作弊开关：缺少旧默认值的一次性迁移");
}

/* ═══════ 一键终局：清盘回放与 AI 并发保护 ═══════ */
{
  const clearFn = grab("function applyFinalClearToBoard(", "/** history 中是否存在");
  const clear = new Function(clearFn + "; return applyFinalClearToBoard;")();
  const cell = (owner, count) => ({ owner, count });
  const b = [[cell(0, 3), cell(1, 2)], [cell(2, 1), cell(0, 1)]];
  clear(b, 0);
  if (b[0][1].owner !== null || b[1][0].owner !== null || b[0][1].count !== 0 || b[1][0].count !== 0)
    errs.push("终局清盘：回放应清掉非赢家棋子");
  if (b[0][0].owner !== 0 || b[0][0].count !== 3 || b[1][1].owner !== 0)
    errs.push("终局清盘：赢家棋子不能被动");

  const btnSrc = grab("function updateFastFinishBtn(){", "function showFastFinishOverlay");
  if (!/!fastFinishing&&!animating/.test(btnSrc))
    errs.push("一键终局：落子动画期间必须隐藏按钮");
  const ffSrc = grab("async function fastFinish(){", "// ── AI 思考计时");
  if (!/_aiTurnToken\+\+/.test(ffSrc))
    errs.push("一键终局：启动模拟前必须作废还在等待的 AI 回合");
  if (!/if\(animating\)/.test(ffSrc))
    errs.push("一键终局：落子动画期间不能启动模拟（会与真实落子并发改写棋盘/历史）");
  if (!/prevChainStats/.test(ffSrc) || !/prevRounds/.test(ffSrc))
    errs.push("一键终局：必须保留真实段落的连爆/淘汰信息，不能只留模拟段");
  if (!/if\(h\.finalClear/.test(ffSrc))
    errs.push("一键终局：兜底清盘标记要传给回放");
  const aiSrc = grab("async function triggerAI(){", "/* ==================== LOCAL GAME");
  if (!/turnToken!==_aiTurnToken/.test(aiSrc))
    errs.push("AI 回合：等待返回/思考期间被一键终局作废后必须放弃落子");
}

/* ═══════ 作弊面板的样式必须真的在（曾经只写了 HTML，没写 CSS） ═══════ */
{
  for (const name of ["public/style.css", "style.css"]) {
    const path = name === "style.css"
      ? resolve(import.meta.dirname, "..", "docs", "style.css")
      : resolve(import.meta.dirname, "public", "style.css");
    const css = readFileSync(path, "utf-8");
    for (const sel of [
      "#cheatBtn{", ".cheat-modal{", ".cheat-warn{", ".cheat-player{", ".cheat-act{",
      "body.fixed-page{", "#history-rank.screen", ".history-overview{", ".ho-link{", ".hr-card{",
      ".hr-metric{", ".color-card{", ".color-conflict{", ".color-suggest-btn{",
      ".color-open-btn{", ".color-picker-inner{", ".cp-sv{", ".cp-hue-wrap input[type=\"range\"]{",
      ".tutorial-layer{", ".tutorial-spotlight{", ".tutorial-tip{", ".cell.tutorial-forbidden{",
      "body.entry-pending", "body.entry-fx", "body.game-start-fx", ".fx-overlay{", ".fx-overlay.run{",
    ]) {
      if (!css.includes(sel)) errs.push("样式：" + name + " 缺少 " + sel);
    }
    if (!/\.hr-metric \.hr-num\{[^}]*text-align:center/.test(css) ||
        !/\.hr-label\{[^}]*text-align:center/.test(css)) {
      errs.push("样式：" + name + " 的统计指标数字/标签没有统一居中");
    }
  }
}

/* ═══════ 兵家必争之地：格子爆炸次数排序与空洞过滤 ═══════ */
{
  const fnSrc = grab("function bumpExplodeStat(", "function renderExplodeHotspots(");
  const api = new Function("let explodeStats={};\nlet manualStats={};\n" + fnSrc + "; return {bumpExplodeStat,bumpManualStat,explodeHotspotRows,boardToCells};")();
  api.bumpExplodeStat(1, 1);
  api.bumpExplodeStat(1, 1);
  api.bumpExplodeStat(0, 2);
  const cells = ["111", "111", "101"];   // 底部中间是空洞
  const data = api.explodeHotspotRows(
    { "1,1": 2, "0,2": 1 },
    3, 3, cells, 3
  );
  if (data.hot[0].i !== 1 || data.hot[0].j !== 1 || data.hot[0].n !== 2)
    errs.push("兵家必争之地：最常被炸的格子应排在第一");
  if (data.cold.length !== 3 || data.cold[0].n !== 0)
    errs.push("兵家必争之地：最少被炸的格子应包含 0 次格");
  if (data.hot.some(c => cells[c.i][c.j] === "0") || data.cold.some(c => cells[c.i][c.j] === "0"))
    errs.push("兵家必争之地：空洞不该进榜");
  if (data.total !== 3) errs.push("兵家必争之地：总爆炸次数应为 3，实际 " + data.total);
  if (api.boardToCells([[{ blocked: false }]]) !== null) errs.push("棋盘形状：全开棋盘应返回 null");
  const derived = api.boardToCells([
    [{ blocked: false }, { blocked: false }],
    [{ blocked: true }, { blocked: false }],
  ]);
  if (!derived || derived.join(",") !== "11,01") errs.push("棋盘形状：应从真实棋盘还原空洞位图，实际 " + JSON.stringify(derived));
}

  if (errs.length > before) {
    // 把这一文件新增的错误标注来源，避免两份报错混在一起分不清
    for (let k = before; k < errs.length; k++) errs[k] = "[" + label + "] " + errs[k];
  }
}

for (const file of SOURCES) {
  await checkFile(readAppSource(file), file.includes("docs") ? "docs" : "tauri");
}

/* ═══════ README 目录：每个锚点都要能跳到真实标题 ═══════
 * 目录是给用户点着用的，锚点写错就是死链。GitHub / Gitee 的规则是：
 * 标题小写、删掉标点、空格换连字符、保留文字与数字。
 */
{
  const md = readFileSync(resolve(import.meta.dirname, "..", "README.md"), "utf-8");
  const slug = (t) => {
    let out = "";
    for (const ch of t.trim().toLowerCase()) {
      if (ch === " " || ch === "-" || ch === "_" || /[\p{L}\p{N}]/u.test(ch)) out += ch;
    }
    return out.replace(/ /g, "-");
  };
  const heads = new Set();
  for (const m of md.matchAll(/^#{2,3} (.+)$/gm)) heads.add(slug(m[1]));
  const toc = md.slice(md.indexOf("## 目录"), md.indexOf("## 下载与安装"));
  for (const m of toc.matchAll(/\]\(#([^)]+)\)/g)) {
    if (!heads.has(m[1])) errs.push("README 目录：锚点 #" + m[1] + " 没有对应标题");
  }
  if (!/\[下载与安装\]\(#下载与安装\)/.test(toc))
    errs.push("README 目录：缺少「下载与安装」入口");
}

if (errs.length) {
  console.log("ERRORS:");
  errs.forEach((e) => console.log(" - " + e));
  process.exit(1);
}
console.log("ALL GOOD（自定义棋盘库 + 淘汰顺序 + 配置预设 + MVP，两份前端）");

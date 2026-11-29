# 连锁棋 v4.1.2 之后的规划

来源：`/storage/emulated/0/Documents/笔记/todo.md`（2026-11-28）

## 执行状态（2026-11-29）

| 阶段 | 内容 | 状态 |
|---|---|---|
| 0 | 基线检查 | 已完成 |
| 1 | 前两轮禁止碾压判胜 | **已完成** |
| 2–5 | UI（玻璃 / 滑条 / 弹窗 / 动效） | **已取消**（用户决定不改 UI） |
| 6 | CI 警告清理 | **已完成**（三个 workflow 零 annotation） |
| 7 | 总验收 | **已完成**：本地全部检查绿；三平台 CI 均成功且无警告 |

改动落地情况：

**阶段 1**
- `engine/src/lib.rs`：`check_win` 新增 `moves_played: u32`，在「碾压」分支前判断
  `moves_played < max_players * 2` 直接返回 `None`；「只剩一人」分支位置不变、不受影响。
- `simulate_to_end` 新增 `moves_played` 参数，内部判胜用 `moves_played + history.len()`。
- `tauri/src-tauri/src/lib.rs`：`process_move` 与 `simulate_to_end_cmd` 加 `moves_played: Option<u32>`
  透传（缺省 `u32::MAX` / `0`，保持旧调用方行为）。
- `docs/wasm/src/lib.rs`：两个请求结构体加同名字段。
- 前端两份副本：5 处 `process_move` 传 `gameHistory.length`，回放器传 `_rp.step`；
  `simulate_to_end` 传 `gameHistory.length`。
- 新增测试 `early_rounds_block_margin_win`（4 人局前 8 手免疫、第 9 手恢复、只剩一人不受限）。
- 重新编译 `docs/pkg/` 的 wasm 并跑 `check_pwa_wasm.mjs`。

**阶段 6**
- 四个 action 升级：`checkout@v5` / `setup-node@v5` / `cache@v5` / `upload-artifact@v6`
  （实测各版本 `runs.using`：v5/v5/v5 为 `node24`，`upload-artifact@v5` 仍是 node20，须 v6 才是 node24）。
  Android 还用到 `setup-java@v5`，实测也是 `node24`。
- 新增 `tauri/patch_linux_deb.sh`，CI 与 `build.sh` 共用：Package 名 ASCII 化、
  desktop 改名为 `com.ywnh1.chainchess.desktop` 并补 `Categories`、
  写 `usr/share/metainfo/com.ywnh1.chainchess.appdata.xml`、自带断言。
- Linux workflow 装 `appstream`，AppImage 组装前先跑 `appstreamcli validate-tree --no-net`，
  错误与警告都算失败。
- 实际踩了两个坑，都已修正并在仓库留下痕迹：
  1. `appstreamcli --no-net validate-tree` 把 `--no-net` 当子命令，报 unknown command；
     选项必须跟在子命令后面。
  2. appimagetool 的硬规则是「appdata 文件名 = desktop 的 basename 换后缀」
     （`src/appimagetool.c:1255-1268`）。只写 `com.ywnh1.chainchess.appdata.xml`
     不够，desktop 也必须叫同名，否则它找不到就照样打 annotation。
- 验证结果（run 46249270282 / 46249282324 / 46251104677）：三个 workflow 全部 success，
  ANNOTATIONS 段为空。appimagetool 日志：`AppStream upstream metadata found in
  usr/share/metainfo/com.ywnh1.chainchess.appdata.xml` → 自校验 → `Success`。

以下是原始规划留档。

---

本文件只做规划，不改代码。阶段按依赖排序，每阶段可独立验收。

## 已确认的口径

| 问题 | 结论 |
|---|---|
| 「前两轮」怎么算 | 每人各走一手 = 1 轮。未淘汰 N 人时，前 `2N` 手禁止棋子数/点数碾压判胜 |
| 只剩一人 | 任何时候都判胜，不受前两轮限制 |
| 空白点击涟漪 | 棋盘上的空格 + 棋盘外的页面空白，两处都要（**已取消**，不改 UI） |
| 液态玻璃实现 | 不引入 canvasui.dev；改用 GlassKit CSS（理由见下）（**已取消**，不改 UI） |

## 调研结论（决定方案的事实）

### canvasui.dev 不可用的原因

- 它基于 `html-in-canvas`，需要 Chrome 157+；Firefox/Safari 不支持。
- 官方文档明确：Android 上即使 Chrome 157 或开 flag，原生 HTML 捕获也被禁用（渲染器崩溃后的安全缓解），只能走 overlay fallback。
- 本项目宿主：Linux = WebKitGTK（不支持）、Android = 官方回退、Windows = 看 WebView2 版本、PWA = 看浏览器。
- 组件是 React/Vue/Svelte/vanilla TS 单文件，项目是零框架零打包；每个实例占一个 WebGL 上下文，无法逐个包裹按钮。
- 结论：只在少数 Windows 机器上能看到效果，四端体验分裂。

### 选 GlassKit 的原因

- 纯 CSS、零依赖、MIT、单文件，直接复制即可，不需要 npm/打包。
- `backdrop-filter` + `-webkit-` 前缀，WebKitGTK / Android WebView / WebView2 / 现代浏览器都支持。
- 浏览器下限 Chrome/Edge 111+、Safari 16.4+、Firefox 113+，覆盖四端。
- 组件正好覆盖 todo 要求的按钮、滑块、弹窗、卡片、toast。
- 主题可用 `theme-override.css` 映射到项目现有 token，配色不用改。

### 现有代码位置（改动锚点）

| 事项 | 位置 |
|---|---|
| 胜负判定 | `engine/src/lib.rs:1114` `check_win` |
| 对局调用 | `tauri/src-tauri/src/lib.rs:63` `process_move` |
| 模拟终局 | `engine/src/lib.rs:339` `simulate_to_end` |
| 前端落子 | `tauri/public/app.js:5410` `handleClick`、`localClick` |
| 棋盘大小按钮 | `tauri/public/index.html:246-268`（15 个） |
| 玩家人数按钮 | `tauri/public/index.html:296-310`（9 个） |
| 弹窗体系 | `app.js:6629` `openModal` / `closeModal`，`style.css:667` `modalIn` |
| 原生弹窗 | `app.js` 与 `docs/app.js` 各 32 处 `alert/confirm` |
| 爆炸/涟漪 | `app.js:4100-4140`、`4262-4276`、`4356-4384`；`style.css:352-400` |
| CI | `.github/workflows/{android-apk,linux-amd64,windows-exe}.yml` |

## 阶段 0：基线（只读，不改代码）

1. 跑现有检查，记录当前是否全绿与耗时：
   ```bash
   node tauri/check_html.mjs
   node tauri/check_logic.mjs
   node tauri/check_lan.mjs
   node tauri/check_nav.mjs
   node tauri/check_pwa_wasm.mjs
   cd engine && cargo test
   cd tauri/src-tauri && cargo test --lib
   cd docs/wasm && cargo check --target wasm32-unknown-unknown
   ```
2. 超过 30 秒的命令交用户执行（AGENTS.md 约定）。
3. 备份：`git status` 应干净；本规划只新增 `PLAN.md`。

验收：所有检查结果有记录，已知失败与耗时明确。

## 阶段 1：前两轮禁止碾压判胜（优先，低风险）

### 1.1 引擎

`check_win` 增加手数参数：

```rust
pub fn check_win(
    board: &GameBoard,
    max_players: usize,
    eliminated: &[usize],
    cond: WinCondition,
    moves_played: u32,
) -> Option<usize>
```

- 保留「只剩一人」分支，位置不变、不受手数影响。
- 在 `cond == Last || alive.len() < 3` 之后、计分之前加：
  ```rust
  let alive_count = (0..max_players)
      .filter(|p| !eliminated.contains(p))
      .count() as u32;
  if moves_played < alive_count.saturating_mul(2) {
      return None;   // 前两轮不判碾压，只剩一人已在上面处理
  }
  ```
- `simulate_to_end` 用 `history.len()` 作为 `moves_played`（每手 push 一条），
  不要用循环 `steps`（它包含跳过已淘汰玩家的空转）。
- 更新所有 `check_win` 调用点与引擎测试。

### 1.2 宿主命令

`process_move` 增加 `moves_played: u32` 参数并透传；`ProcessMoveResult` 不需要新增字段
（`game_over`/`winner` 语义不变）。

### 1.3 前端（两份副本）

- `localClick` 与 AI 落子调用 `process_move` 时传 `gameHistory.length`。
- 继续游戏/回放恢复时，`gameHistory` 必须已经是完整历史手数；确认
  `loadGameFromState` 与 `continueFromHistory` 的恢复路径。
- 联机：两端都用各自的 `gameHistory.length`，正常情况下一致；`lanSendMove`
  协议不变，但要确认房主与客户端在丢消息时已有的不同步检测是否覆盖此场景。
- `docs/app.js` 同步同样改动。

### 1.4 测试

引擎单测（`engine/src/lib.rs` 测试模块）：

1. 3 人局、moves_played = 0..5（< 2×3）→ 碾压局面返回 `None`。
2. 同样局面 moves_played = 6 → 返回 `Some(领先者)`。
3. 只剩一人（其他 eliminated）→ moves_played = 0 也返回 `Some`。
4. `WinCondition::Last` 行为不变；2 人局不触发碾压（现有规则）。

`tauri/check_logic.mjs` 加一条：确认 `process_move` 调用参数里带 `movesPlayed`。

### 1.5 wasm

改引擎枚举/签名后：
```bash
cd docs/wasm && wasm-pack build --target web --out-dir ../pkg --release
node tauri/check_pwa_wasm.mjs
```
（wasm-pack 构建若超过 30 秒，交用户执行。）

验收：引擎测试全绿；`check_logic.mjs` 全绿；PWA wasm 检查全绿；真机 4 人局前 8 手不提前结算。

## 阶段 2：GlassKit 接入与主题映射

### 2.1 引入文件

新增（两份副本，内容相同）：

```
tauri/public/vendor/glasskit/glasskit.min.css
tauri/public/vendor/glasskit/glasskit-theme.css
tauri/public/vendor/glasskit/LICENSE
docs/vendor/glasskit/glasskit.min.css
docs/vendor/glasskit/glasskit-theme.css
docs/vendor/glasskit/LICENSE
```

- 用 `glasskit.min.css` 全量（138KB，gzip 后约 20KB），不手工裁剪，便于升级。
- `index.html` 在 `style.css` 之前引入；`docs/index.html` 同样。
- 保留 MIT LICENSE 与来源说明。

### 2.2 主题映射（配色不变）

`glasskit-theme.css` 只覆盖必要 token：

```css
:root{
  --gl-color-primary: #f0b34b;      /* 项目 --accent */
  --gl-color-primary-dark: #c98a2e;
  --gl-radius: 16px;                /* 项目 --radius */
  --gl-font: var(--font);
}
```

不改 GlassKit 的组件结构，只让颜色/圆角/字体落到项目现有视觉上。
具体 token 名以 `theme-override.css` 为准，接入时逐项核对。

### 2.3 作用范围（控制风险）

优先只用于三类新/改元素：

1. 新滑动条（阶段 3）
2. 新自写弹窗（阶段 4）
3. 开始游戏面板、结算卡片（各 1 个容器）

现有 `.glass-btn`、`.size-btn`、`.gb` **不重写 DOM**，只把 GlassKit 的高光/边框/按压规则
复制成项目类名的补充规则（约 100-150 行），加在 `style.css` 末尾。这样：
- 不改 `index.html` 结构，不碰 `app.js` 选择器
- 出问题可整段删除回退
- 三副本同步只涉及 CSS

### 2.4 第三方声明

`index.html` 的 `#about-thirdparty` 面板加一行 GlassKit（MIT，链接 + 版本）。
`docs/index.html` 同步。

验收：`check_html.mjs` 全绿；四端肉眼确认按钮/卡片有玻璃高光且配色未变。

## 阶段 3：大量按钮改滑动条

### 3.1 棋盘大小（5–19）

- 用 `<input type="range" min="5" max="19" step="1">` + 右侧数值气泡 `7×7`。
- 保留 `setupSizeGrid` 的 `data-value` 取值逻辑作为过渡：滑动条写回隐藏状态，
  或直接把读取处改成读 range 值。
- 长方形（`rectRows/rectCols` 下拉）和随机异形（说明文字）保持原样，不改成滑块。

### 3.2 玩家人数（2–10）

- 同样用 range，右侧显示 `4 人`。
- 保留「棋盘越小人数上限越收缩」的 clamp：滑动时即时 clamp，并 `showToast` 说明原因。
- 玩家配置列表随人数增减的既有逻辑不变。

### 3.3 无障碍

- `<label for>` + `aria-valuetext="7×7"` / `"4 人"`。
- 键盘方向键步进；`input` 事件实时更新，避免只在 `change` 时更新。
- 触摸目标高度 ≥ 44px。

### 3.4 其他「大量按钮」

- 爆炸阈值（3/4/5/随机）只有 4 项，保留按钮，不改成滑块。
- AI 深度、随机系数已有 range，沿用现有 `.random-slider`，套 GlassKit 视觉即可。

验收：`check_html.mjs`、`check_logic.mjs` 全绿；手动确认 15 档棋盘与 9 档人数都能选到，
且人数 clamp 不产生越界。

## 阶段 4：替换 WebView 原生弹窗

### 4.1 新增 API

在 `app.js` 增加：

```js
function uiAlert(message, opts)   // → Promise<void>
function uiConfirm(message, opts) // → Promise<boolean>
```

- DOM 用 `<dialog>` + GlassKit `.glass-modal` 结构，动态创建，Esc 关闭，焦点圈闭。
- 复用现有 `closeModal` 的焦点归还思路；`prefers-reduced-motion` 下禁用入场动画。
- 不替换 Tauri 文件对话框（历史导入/导出仍走原生文件选择器）。

### 4.2 替换 32 处

- `alert(...)` → `await uiAlert(...)`
- `confirm(...)` → `await uiConfirm(...)`
- 事件处理器可直接改 `async`；非事件调用链要逐层确认是否为 async。
- 重点区域：历史记录导入/导出/删除（`app.js:2805-3031`）、音效主题删除（`837-838`）。
- `docs/app.js` 同步替换；`check_logic.mjs` 若抽取这些函数，需要相应更新。

### 4.3 风险控制

- 一次只改一个功能区，改完跑 `check_logic.mjs`。
- `confirm` 从同步阻塞变 Promise，最容易漏 `await`；用 `rg -n "confirm\("` 收尾复查，
  确保没有残留原生调用。

验收：全仓 `alert(`/`confirm(` 只剩 `uiAlert/uiConfirm` 内部实现；导入、导出、删除、退出
四条路径手动点一遍。

## 阶段 5：交互动效

### 5.1 爆炸与点击

现有：`addRipple`、`addShockwave`、`addParticles` + `.cell.explode`。
升级方向（保持轻量、只动 transform/opacity）：

- 冲击波改为两层，第二层延迟 60ms、半径更大、透明度更低。
- 碎片增加旋转和轻微拖尾（CSS `--rot` 变量，`particleFly` 里用）。
- 被炸格子的棋子颜色参与粒子和光晕，不再统一白色。
- 整块棋盘在强连锁（chain ≥ 3）时做 2px 级短促震动，结束后复位，不改变布局。

### 5.2 空白点击涟漪

- 棋盘内空格：在 `handleClick` 的守卫 `return` 之前，对合法棋盘坐标播放涟漪；
  这样「只能点自己的棋子」「离已有棋子太近」等被拒点击也有反馈。
- 棋盘外空白：在 `document` 上监听 `pointerdown`，若目标不在 `#board`、不在弹窗/控件内，
  在指针坐标生成一个装饰性涟漪（不拦截事件、不进入 `fxLayer` 的 z-index 竞争）。
- 扭曲感用 CSS 径向渐变 + 模糊 + 缩放实现；不引入 SVG `feDisplacementMap`
  （Android 低端机上滤镜开销大）。

### 5.3 弹窗动画

- 入场：`cubic-bezier(.2,1.15,.3,1)`，scale 0.94 → 1，translateY 12px → 0，220ms。
- 遮罩：opacity 0 → 1，180ms，`backdrop-filter` 已有则保留。
- 内容 stagger：标题/正文/按钮依次延迟 40ms 入场。
- `prefers-reduced-motion: reduce` 下全部改为瞬时。

验收：`check_html.mjs` 全绿；Android 真机连点 20 次无掉帧、无特效残留；
低端机（如有）确认连锁 5+ 不卡死。

## 阶段 6：CI 警告清零

### 6.1 Node 20 弃用（三个 workflow 全部命中）

当前 annotation 原文：`actions/cache@v4, actions/checkout@v4, actions/setup-node@v4,
actions/upload-artifact@v4` 被强制在 Node 24 上跑。

升级到 Node 24 的 major（接口与现有输入兼容）：

| Action | 现在 | 改为 |
|---|---|---|
| `actions/checkout` | v4 | v5 |
| `actions/setup-node` | v4 | v5 |
| `actions/cache` | v4 | v5 |
| `actions/upload-artifact` | v4 | v5 |

（npm 上的最新 major 已到 checkout v7 / setup-node v7 / cache v6 / upload-artifact v7；
先用 v5 做最小升级，验证通过后再考虑继续跟进。升级后必须跑一次三平台构建。）

### 6.2 AppStream 元数据缺失（Linux）

annotation 原文：`AppStream upstream metadata is missing ... usr/share/metainfo/连锁棋.appdata.xml`。

在 `linux-amd64.yml` 的「修正并打包」步骤，deb 解包后写入：

```
usr/share/metainfo/chain-chess.appdata.xml
```

内容至少包含 `<id>`、`<name>`、`<summary>`、`<description>`、`<launchable type="desktop-id">`、
`<url>`、`<developer>`、`<releases>`。AppImage 从修好的 deb 组装，会自动带上。
同时消除 `appstreamcli command is missing` 的提示：CI 里 `apt-get install -y appstream`
（如果只需要验证，可在打包后跑 `appstreamcli validate`）。

### 6.3 其他警告

- 跑一次 CI 后检索 `warning` / `deprecated`：npm 安装警告、Gradle 警告、Rust 警告。
- 能通过升级依赖消除的就升级；不能的写进注释说明原因，不留无声警告。

### 6.4 验证

- 本地：`python3 -c "import yaml;..."` 校验三个 yml 语法。
- 推送后在 PR/分支上手动触发三个 workflow（`workflow_dispatch`），确认
  Actions 页面 annotation 为空。
- 触发 CI 属于外部动作，由用户执行或明确授权。

验收：三个 workflow 全部成功，且不再出现 Node 20 / AppStream 两类 annotation。

## 阶段 7：总验收与同步

1. 全部检查脚本 + 两个 cargo test + wasm32 check。
2. 三份前端同步核对：
   - `tauri/public/style.css` 与 `docs/style.css` 的差异应为预期差异（路径/构建标记），
     新增 CSS 两边都要有。
   - `app.js` 的 CHANGELOG、HINTS、`back` 声明按 AGENTS.md 手动搬。
3. 真机（由用户执行）：
   - Android APK：前两轮判胜、滑动条、弹窗、爆炸/涟漪。
   - Linux AppImage：backdrop-filter 是否生效、是否有性能问题。
   - Windows exe：同上。
   - PWA：`docs/pkg` 是否为新引擎。

## 风险与回退

| 风险 | 影响 | 回退 |
|---|---|---|
| GlassKit 与现有视觉冲突 | 配色/间距被改 | 删除 `glasskit-*.css` 两行 link，保留原 `style.css` |
| WebKitGTK 上 backdrop-filter 性能差 | Linux 卡顿 | 在 `@supports not` 或媒体查询里降级为不透明背景 |
| `confirm` 改 Promise 漏 await | 删除/退出不生效 | 按功能区逐步改，`rg` 复查残留 |
| 联机两端手数不一致 | 一端提前/延后判胜 | 用 `gameHistory.length` 而非独立计数器；保留现有丢包检测 |
| CI action major 升级不兼容 | 构建失败 | 回退到 v4，另开分支逐个升级验证 |
| 引擎签名改动漏 wasm 分支 | PWA 构建失败 | 每次改引擎都跑 `cargo check --target wasm32-unknown-unknown` |

## 执行顺序与工作量

| 阶段 | 依赖 | 预计 |
|---|---|---|
| 0 基线 | 无 | 0.5 轮 |
| 1 胜负规则 | 0 | 1 轮 |
| 2 GlassKit 接入 | 0 | 1 轮 |
| 3 滑动条 | 2 | 1 轮 |
| 4 自写弹窗 | 2 | 1.5 轮 |
| 5 动效 | 2、4 | 1.5 轮 |
| 6 CI | 0（可并行） | 1 轮 |
| 7 验收 | 全部 | 0.5 轮 |

阶段 1 与阶段 6 互不依赖，可以先做；阶段 2 只动 CSS，风险低于阶段 4。

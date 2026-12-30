// 局域网联机（Rust 传输层 lan.rs：主机 TCP + UDP 广播发现）
//
// 对局只同步「动作」：落子坐标 + 随机种子。双方用同一引擎各自推演，
// 棋盘进度自然一致，流量只有几十字节。主机是唯一的转发点。
// ════════════════════════════════════════════════════════
let lanRole = null;        // 'host' | 'client' | null
let lanMyPid = 0;          // 本机座位号（主机 = 0）
let lanPlayers = [];       // 按 pid 索引：{pid,name,ready,host}
let lanSeats = null;       // 主机：peerId -> pid
let lanRoomAddr = '';
// 房主正在编辑的对局规则。客户端不用它，只存房主广播过来的 lanRemoteCfg。
let lanCfg = {shape:'square', size:7, rows:7, cols:7, customId:null, customName:'',
              borderMode:'default', capMode:'4', aiList:[]};
// 可选的 AI 算法。顺序即下拉里的顺序，第一项是默认。
const LAN_AI_ALGOS = [
  ['strategy', '策略 · 快'],
  ['alphabeta', 'A-B 剪枝 · 中'],
  ['pvs', 'PVS 深搜 · 强'],
];
// 算法 → 搜索深度。策略算法不用深度，其余给一个够用又不至于卡手机的默认值。
function lanDepthForAlgo(alg){
  if(alg === 'pvs') return 3;
  if(alg === 'alphabeta') return 2;
  return 2;
}
let lanRemoteCfg = null;
// 本机 IPv6 情况：{available, addr, raw, reason}。进页面时探测一次。
let lanV6 = null;
// 本机房主监听是否真的覆盖 IPv6（由 lan_host 返回，不是靠探测猜）
let lanHostIpv6 = false;
let lanPollTimer = null;
let lanDrainBusy = false;

function lanSupported(){
  return !!(window.__TAURI_INTERNALS__ && window.__TAURI_INTERNALS__.invoke);
}
function lanNickValue(){
  const el = document.getElementById('lanNick');
  const n = lanCleanName(el && el.value, '玩家' + Math.floor(Math.random() * 900 + 100));
  try{ localStorage.setItem('lanNick', n); }catch(e){}
  return n;
}
/// 远端玩家名进 UI 前先洗一遍：去掉控制字符与 HTML 元字符。
/// 这些名字会被写进玩家条 / 结算标题，虽然现在都用 textContent 插入，
/// 但输入侧不校验就等于把安全性押在「以后没人用 innerHTML」上。
function lanCleanName(raw, fallback){
  const t = String(raw == null ? '' : raw)
    .replace(/[\u0000-\u001f\u007f]/g, '')
    .replace(/[<>&"'`]/g, '')
    .trim()
    .slice(0, 12);
  return t || fallback;
}
function lanRosterData(){
  return lanPlayers.filter(Boolean).map(p => ({pid:p.pid, name:p.name, ready:!!p.ready, host:!!p.host}));
}
function lanSend(msg){
  return tauriInvoke('lan_send', {msg});
}
function lanSendTo(id, msg){
  return tauriInvoke('lan_send_to', {id, msg});
}
function lanBroadcastExcept(exceptPeerId, msg){
  if(!lanSeats) return;
  lanSeats.forEach(function(pid, peerId){
    if(peerId !== exceptPeerId) lanSendTo(peerId, msg).catch(function(){});
  });
}

/* ─── 轮询事件队列 ─── */
function lanStartPolling(){
  if(lanPollTimer) return;
  lanPollTimer = setInterval(lanDrainEvents, 120);
}
function lanStopNet(){
  if(lanPollTimer){ clearInterval(lanPollTimer); lanPollTimer = null; }
  try{ tauriInvoke('lan_stop').catch(function(){}); }catch(e){}
  lanRole = null; lanSeats = null; lanPlayers = []; lanMyPid = 0; lanRoomAddr = '';
  lanInbox = [];
  lanHostIpv6 = false;
}
async function lanDrainEvents(){
  if(lanDrainBusy) return;
  lanDrainBusy = true;
  try{
    let evs = [];
    try{ evs = await tauriInvoke('lan_poll'); }catch(e){ return; }
    for(const ev of (evs || [])) await lanHandleEvent(ev);
  }finally{
    lanDrainBusy = false;
  }
}
async function lanHandleEvent(ev){
  if(!ev || typeof ev !== 'object') return;
  if(ev.type === 'msg'){ await lanHandleMessage(ev.id, ev.data); return; }
  if(ev.type === 'peer'){
    if(ev.event === 'leave') lanHostPeerLeft(ev.id);
    return;
  }
  if(ev.type === 'closed') lanOnConnectionLost();
}
async function lanHandleMessage(peerId, msg){
  if(!msg || typeof msg !== 'object') return;
  if(lanRole === 'host'){
    if(msg.t === 'hello') lanHostHello(peerId, msg.name);
    else if(msg.t === 'ready') lanHostSetReady(peerId, !!msg.ready);
    // 不 await：一手落子的动画有几百毫秒，阻塞在这里会拖住整个事件队列
    //（leave / ready 都排在后面）。落子本身由 lanApplyRemote 串行化。
    else if(msg.t === 'move') lanHostGotMove(peerId, msg).catch(function(e){ logWarn('lan move failed:', e); });
    else if(msg.t === 'leave') lanHostPeerLeft(peerId);
  }else if(lanRole === 'client'){
    if(msg.t === 'welcome'){
      lanMyPid = msg.you | 0;
      lanPlayers = [];
      // 主机发来的名字不可信（对端可能被改过），本地再洗一遍
      (msg.players || []).forEach(function(p){
        const pid = p.pid | 0;
        lanPlayers[pid] = {pid: pid, name: lanCleanName(p.name, '玩家' + (pid + 1)),
                           ready: !!p.ready, host: !!p.host};
      });
      if(msg.cfg) lanRemoteCfg = msg.cfg;
      lanRenderRoom();
    }else if(msg.t === 'roster'){
      lanPlayers = [];
      (msg.players || []).forEach(function(p){
        const pid = p.pid | 0;
        lanPlayers[pid] = {pid: pid, name: lanCleanName(p.name, '玩家' + (pid + 1)),
                           ready: !!p.ready, host: !!p.host};
      });
      if(msg.cfg) lanRemoteCfg = msg.cfg;
      lanRenderRoom();
    }else if(msg.t === 'config'){
      // 房主在对局开始前改规则：客户端只读刷新
      lanRemoteCfg = msg.cfg || null;
      lanRenderRoom();
    }else if(msg.t === 'start'){
      if(msg.you != null) lanMyPid = msg.you | 0;
      const safeNames = {};
      Object.keys(msg.names || {}).forEach(function(k){
        const n = parseInt(k, 10);
        if (isFinite(n) && n >= 0) safeNames[n] = lanCleanName(msg.names[k], '玩家' + (n + 1));
      });
      lanBeginGame({
        size: msg.size | 0, cols: (msg.cols | 0) || (msg.size | 0),
        maxPlayers: msg.maxPlayers | 0, names: safeNames,
        borderMode: msg.borderMode || 'default', capMode: msg.capMode || '4',
        cells: msg.cells || null,
        capStyle: msg.capStyle || 'one-two',
        winCondition: msg.winCondition || 'last',
        rankMetric: msg.rankMetric || 'ml',
        aiSeats: Array.isArray(msg.aiSeats) ? msg.aiSeats : [],
        aiConfigs: (msg.aiConfigs && typeof msg.aiConfigs === 'object') ? msg.aiConfigs : {}
      });
    }else if(msg.t === 'move'){
      const mx = msg.x | 0, my = msg.y | 0;
      // 越界坐标直接丢掉：localClick 会按 board[x][y] 取格子，负下标会抛异常
      if(board[mx] && board[mx][my]) {
        lanApplyRemote({player: msg.player | 0, x: mx, y: my, seed: msg.seed >>> 0});
      }
    }else if(msg.t === 'reject'){
      showMsg('主机没有接受这一手，请重新落子', 'error');
    }else if(msg.t === 'peerGone'){
      gameOver = true;
      showMsg((msg.name || '对手') + ' 已离开，对局结束', 'error');
    }else if(msg.t === 'error'){
      showMsg(msg.msg || '主机报错', 'error');
    }
  }
}

/* ─── 主机侧 ─── */
function lanHostHello(peerId, name){
  if(!lanSeats) lanSeats = new Map();
  if(gameMode === 'lan'){
    lanSendTo(peerId, {t:'error', msg:'对局已开始，请稍后再加入'}).catch(function(){});
    return;
  }
  if(!lanSeats.has(peerId)){
    if(lanSeats.size >= 9){   // 加房主共 10 人
      lanSendTo(peerId, {t:'error', msg:'房间已满'}).catch(function(){});
      return;
    }
    const used = new Set([0].concat(Array.from(lanSeats.values())));
    let pid = 1;
    while(used.has(pid)) pid++;
    lanSeats.set(peerId, pid);
  }
  const pid = lanSeats.get(peerId);
  lanPlayers[pid] = {
    pid: pid,
    name: lanCleanName(name, '玩家' + (pid + 1)),
    ready: false, host: false
  };
  lanSendTo(peerId, {t:'welcome', you:pid, players:lanRosterData(), cfg: lanCfgWire()}).catch(function(){});
  lanSend({t:'roster', players:lanRosterData(), cfg: lanCfgWire()}).catch(function(){});
  lanRenderRoom();
}
function lanHostSetReady(peerId, ready){
  if(!lanSeats) return;
  const pid = lanSeats.get(peerId);
  if(pid === undefined || !lanPlayers[pid]) return;
  lanPlayers[pid].ready = ready;
  lanSend({t:'roster', players:lanRosterData(), cfg: lanCfgWire()}).catch(function(){});
  lanRenderRoom();
}
function lanHostPeerLeft(peerId){
  if(!lanSeats) return;
  const pid = lanSeats.get(peerId);
  if(pid === undefined) return;
  const p = lanPlayers[pid];
  lanSeats.delete(peerId);
  lanPlayers[pid] = null;
  if(gameMode === 'lan'){
    gameOver = true;
    lanBroadcastExcept(peerId, {t:'peerGone', name:(p && p.name) || '对手'});
    showMsg(((p && p.name) || '对手') + ' 已离开，对局结束', 'error');
  }else{
    lanSend({t:'roster', players:lanRosterData(), cfg: lanCfgWire()}).catch(function(){});
    lanRenderRoom();
  }
}
async function lanHostGotMove(peerId, msg){
  if(!lanSeats || gameMode !== 'lan') return;   // 大厅里收到的落子一律不理
  const pid = lanSeats.get(peerId);
  if(pid === undefined) return;
  const x = msg.x | 0, y = msg.y | 0, seed = msg.seed >>> 0;
  // 先做一遍与 localClick 相同的合法性校验：非法落子不往外转发，
  // 否则其他客户端已经应用、主机却拒绝了，两边就分叉了。
  const c = board[x] && board[x][y];
  if(!c || c.blocked) return;
  const mine = hasPieces(pid, board);
  if(mine){
    if(c.owner !== pid) return;
  }else{
    if(c.owner !== null) return;
    if(isInRestrictedZone(x, y, board)) return;
  }
  // 走同一个队列：主机也在播动画时，这一手不能丢，
  // 且必须「先应用成功、再转发」，否则转发出去的和本地棋盘会对不上。
  await lanApplyRemote({player: pid, x: x, y: y, seed: seed, exceptPeerId: peerId});
}

/* ─── 远端落子队列 ───
 * 落子动画期间（animating）不能直接改棋盘，但消息也不能丢：
 * 丢掉一手，两端 curPlayer 就永久错位，只能重开。所以先入队，
 * 等本地空闲了按序应用。每手都带发起者的随机种子，两端推演结果一致。
 */
let lanInbox = [];
let lanInboxBusy = false;

async function lanApplyRemote(entry){
  lanInbox.push(entry);
  if(lanInboxBusy) return;
  lanInboxBusy = true;
  // 动画最多等这么久：真卡住了（异常中断、动画状态没复位）也要放行，
  // 不能因为一个标志位让整局永久卡死。
  const waitStart = Date.now();
  try{
    while(lanInbox.length){
      if(gameOver || !lanRole){ lanInbox = []; break; }
      const m = lanInbox[0];
      if(animating || aiThinking || isPaused){
        if(Date.now() - waitStart > 20000){
          lanInbox.shift();
          showMsg('落子等待超时，这一手被跳过', 'error');
          continue;
        }
        await new Promise(function(r){ setTimeout(r, 60); });
        continue;
      }
      lanInbox.shift();
      if(m.player !== curPlayer){
        // 不是他的回合（重复包 / 越权 / 两端状态已分叉）
        if(lanRole === 'host' && m.exceptPeerId != null){
          lanSendTo(m.exceptPeerId, {t:'reject'}).catch(function(){});
        }else if(lanRole === 'client'){
          showMsg('与主机的状态不同步，建议退出重进','error');
        }
        continue;
      }
      const beforeCur = curPlayer, wasOver = gameOver;
      await localClick(m.x, m.y, m.seed);
      // 主机：应用成功（回合推进或终局）才转发给其他客户端
      if(lanRole === 'host' && m.exceptPeerId != null){
        if(curPlayer !== beforeCur || gameOver !== wasOver){
          lanBroadcastExcept(m.exceptPeerId, {t:'move', player: m.player, x: m.x, y: m.y, seed: m.seed});
        }else{
          lanSendTo(m.exceptPeerId, {t:'reject'}).catch(function(){});
        }
      }
    }
  }finally{
    lanInboxBusy = false;
  }
}

/* ─── 联机对局规则（房主设定，其他人只读展示） ───
 * 覆盖的形状/边界/阈值与单机开局完全同一套语义，但随机项（随机棋盘、
 * 随机边界、随机阈值）必须由房主在开局时解析一次再把确定值发下去 ——
 * 各端各自抽会得到不同结果，棋盘当场分叉。
 */

function lanSelStr(id, dflt){
  const c = document.getElementById(id);
  const sel = c && c.querySelector('.selected');
  return (sel && sel.dataset.value) || dflt;
}
function lanSelNum(id, dflt){
  const c = document.getElementById(id);
  const sel = c && c.querySelector('.selected');
  const v = sel ? parseInt(sel.dataset.value, 10) : NaN;
  return isFinite(v) ? v : dflt;
}
function lanFindCustomBoard(id){
  if(typeof getCustomBoards !== 'function') return null;
  const list = getCustomBoards();
  if(!list.length) return null;
  return list.find(function(b){ return b.id === id; }) || list[0];
}

/// 从页面读房主当前选的规则
function lanReadCfgFromDom(){
  const shape = lanSelStr('lanShapeGroup', 'square');
  const cfg = {
    shape: shape,
    size: 7, rows: 7, cols: 7, customId: null, customName: '',
    borderMode: lanSelStr('lanBorderGroup', 'default'),
    capMode: normalizeCapMode(lanSelStr('lanCapGroup', '4')),
    // 与单机开局页同一套规则项，控件也一一对应（bug：之前只读了
    // 边界和阈值，双爆方式/胜负判定根本没读，一直用全局默认值）
    capStyle: lanSelStr('lanCapStyleGroup', 'one-two'),
    winCondition: lanSelStr('lanWinConditionGroup', 'last'),
    rankMetric: lanSelStr('lanRankMetricGroup', 'ml'),
    aiList: [],
  };
  // 每个 AI 各自的算法，从动态生成的那几行里读
  const rows = document.getElementById('lanAiRows');
  if(rows){
    rows.querySelectorAll('.lan-ai-row').forEach(function(row){
      const sel = row.querySelector('select');
      const alg = (sel && sel.value) || 'strategy';
      cfg.aiList.push({algorithm: alg, depth: lanDepthForAlgo(alg)});
    });
  }
  if(shape === 'square'){
    cfg.size = lanSelNum('lanSizeGrid', 7);
    cfg.rows = cfg.cols = cfg.size;
  }else if(shape === 'rect'){
    const rr = document.getElementById('lanRectRows');
    const cc = document.getElementById('lanRectCols');
    cfg.rows = parseInt(rr && rr.value, 10) || 7;
    cfg.cols = parseInt(cc && cc.value, 10) || 7;
  }else if(shape === 'custom'){
    const sel = document.getElementById('lanCustomBoard');
    const rec = lanFindCustomBoard(sel && sel.value);
    if(rec){ cfg.customId = rec.id; cfg.customName = rec.name; cfg.rows = rec.rows; cfg.cols = rec.cols; }
  }else{
    cfg.rows = cfg.cols = 0;   // 随机棋盘：开局按人数生成
  }
  return cfg;
}

/// 广播给客户端的精简版（不含 cells：那玩意儿只在 start 里发一次）
function lanCfgWire(){
  const c = lanCfg || {};
  return {
    shape: c.shape || 'square',
    size: c.size | 0, rows: c.rows | 0, cols: c.cols | 0,
    customName: c.customName || '',
    borderMode: c.borderMode || 'default',
    capMode: c.capMode || '4',
    capStyle: c.capStyle || 'one-two',
    winCondition: c.winCondition || 'last',
    rankMetric: c.rankMetric || 'ml',
    aiList: Array.isArray(c.aiList) ? c.aiList.map(function(a){
      return {algorithm: a.algorithm || 'strategy', depth: a.depth || 2};
    }) : [],
  };
}

function lanFillCustomBoards(){
  const el = document.getElementById('lanCustomBoard');
  if(!el) return;
  const list = (typeof getCustomBoards === 'function') ? getCustomBoards() : [];
  const prev = el.value;
  el.innerHTML = '';
  if(!list.length){
    const o = document.createElement('option');
    o.value = '';
    o.textContent = '（还没有自定义棋盘：开始游戏 → 棋盘形状 → 自定义 里建一块）';
    el.appendChild(o);
    return;
  }
  for(const b of list){
    const o = document.createElement('option');
    o.value = b.id;
    o.textContent = b.name + ' · ' + b.rows + '×' + b.cols;
    el.appendChild(o);
  }
  if(prev && list.some(function(b){ return b.id === prev; })) el.value = prev;
}

function lanApplyShapeVisibility(){
  const mode = lanSelStr('lanShapeGroup', 'square');
  const sq = document.getElementById('lanSquareRow');
  const rc = document.getElementById('lanRectRow');
  const cu = document.getElementById('lanCustomRow');
  const rh = document.getElementById('lanRandomHint');
  if(sq) sq.style.display = mode === 'square' ? '' : 'none';
  if(rc) rc.style.display = mode === 'rect' ? '' : 'none';
  if(cu) cu.style.display = mode === 'custom' ? '' : 'none';
  if(rh) rh.style.display = mode === 'random' ? '' : 'none';
  if(mode === 'custom') lanFillCustomBoards();
}

/// 按「人机数量」生成对应行数的算法选择器。
/// 已经选过的算法要保留 —— 只是加减一个 AI，不该把前面几个的选择清掉。
function lanRenderAiRows(){
  const box = document.getElementById('lanAiRows');
  const hint = document.getElementById('lanAiHint');
  if(!box) return;
  const n = parseInt((document.getElementById('lanAiCount') || {}).value, 10) || 0;
  if(hint) hint.style.display = n > 0 ? '' : 'none';

  // 先把现有选择读出来，重建后再填回去
  const prev = [];
  box.querySelectorAll('.lan-ai-row').forEach(function(row){
    const sel = row.querySelector('select');
    prev.push((sel && sel.value) || 'strategy');
  });

  box.innerHTML = '';
  for(let k = 0; k < n; k++){
    const row = document.createElement('div');
    row.className = 'lan-ai-row';

    const dot = document.createElement('span');
    dot.className = 'color-dot';
    dot.style.background = COLORS[k] || '#888';
    row.appendChild(dot);

    const label = document.createElement('span');
    label.className = 'lan-ai-label';
    label.textContent = 'AI ' + (k + 1);
    row.appendChild(label);

    const sel = document.createElement('select');
    sel.setAttribute('aria-label', 'AI ' + (k + 1) + ' 的算法');
    for(const [val, text] of LAN_AI_ALGOS){
      const o = document.createElement('option');
      o.value = val;
      o.textContent = text;
      sel.appendChild(o);
    }
    sel.value = prev[k] || 'strategy';
    sel.onchange = function(){ lanOnRuleChange('ai'); };
    row.appendChild(sel);

    box.appendChild(row);
  }
}

function lanSyncRuleDesc(){
  const bd = document.getElementById('lanBorderDesc');
  const cd = document.getElementById('lanCapDesc');
  const b = lanSelStr('lanBorderGroup', 'default');
  const c = lanSelStr('lanCapGroup', '4');
  if(bd && BORDER_MODE_DESC[b]) bd.textContent = BORDER_MODE_DESC[b];
  if(cd && CAP_MODE_DESC[c]) cd.textContent = CAP_MODE_DESC[c];

  // 双爆方式只在阈值 5/6 时有意义，其余时候藏起来（与单机一致）
  const csRow = document.getElementById('lanCapStyleRow');
  if(csRow) csRow.style.display = (c === '5') ? '' : 'none';
  const csd = document.getElementById('lanCapStyleDesc');
  if(csd){
    csd.textContent = (lanSelStr('lanCapStyleGroup', 'one-two') === 'two-one')
      ? '某个方向相邻的「两格」各送 1 点，多推一格出去'
      : '某个方向相邻的「一格」送 2 点，把那一格直接压到临界';
  }
  const wcd = document.getElementById('lanWinConditionDesc');
  if(wcd){
    const wv = lanSelStr('lanWinConditionGroup', 'last');
    wcd.textContent = {
      last: '其他玩家的棋子被全部同化即出局，最后剩下的人赢',
      pieces: '某人棋子数 ≥ 其余所有在场玩家棋子数之和时立刻获胜',
      points: '某人点数 ≥ 其余所有在场玩家点数之和时立刻获胜',
    }[wv] || '';
  }
  const rmd = document.getElementById('lanRankMetricDesc');
  if(rmd){
    const rv = lanSelStr('lanRankMetricGroup', 'ml');
    rmd.textContent = {
      ml: '按 ML 评估出的场面分排名（默认）',
      pieces: '按棋盘上的棋子数排名',
      points: '按棋子点数总和排名',
    }[rv] || '';
  }
}

/// 房主改了规则：互斥纠正 → 刷新描述 → 广播
/// caller: 'shape' | 'size' | 'border' | 'cap'
function lanOnRuleChange(caller){
  // 降级边界与 3/5 级阈值互斥（与单机同一规则）：后点的生效，另一方弹回兼容值
  const bg = document.getElementById('lanBorderGroup');
  const cg = document.getElementById('lanCapGroup');
  if(bg && cg){
    const b = bg.querySelector('.selected');
    const c = cg.querySelector('.selected');
    if(b && c && b.dataset.value === 'degrade' &&
       (c.dataset.value === '3' || c.dataset.value === '5')){
      if(caller === 'cap'){
        const d = bg.querySelector('.gb[data-value="default"]');
        if(d) setSelected(bg, d);
      }else{
        const d = cg.querySelector('.gb[data-value="4"]');
        if(d) setSelected(cg, d);
      }
    }
  }
  if(caller === 'shape') lanApplyShapeVisibility();
  lanRenderAiRows();
  lanSyncRuleDesc();
  lanCfg = lanReadCfgFromDom();
  if(lanRole === 'host'){
    lanSend({t:'config', cfg: lanCfgWire()}).catch(function(){});
    lanRenderRoom();
  }
}

/// 房主开局时解析规则：随机项解析成确定值，随机棋盘按实际人数生成
/// 返回 {rows, cols, cells, borderMode, capMode} 或 {error}
function lanResolveMatch(raw, playerCount){
  let border = raw.borderMode || 'default';
  let cap = raw.capMode || '4';
  // 随机项只在这里抽一次；抽到的值原样发给所有客户端
  if(border === 'random') border = resolveRandomBorder(cap);
  if(cap === 'random') cap = resolveRandomCap(border);
  // 降级边界与 3/5 级阈值互斥（与单机 updateModeConflictUI 同一规则）
  if(border === 'degrade' && (cap === '3' || cap === '5')) cap = '4';
  const capStyle = raw.capStyle || 'one-two';
  let winCondition = raw.winCondition || 'last';
  // 两人局不提供碾压判定（「其余人之和」在两人时没有意义）
  if(playerCount < 3) winCondition = 'last';

  let rows = 7, cols = 7, cells = null;
  if(raw.shape === 'random'){
    const b = makeRandomShape(playerCount, true);   // force：每局重新生成
    rows = b.rows; cols = b.cols; cells = b.cells;
  }else if(raw.shape === 'custom'){
    const rec = lanFindCustomBoard(raw.customId);
    if(!rec) return {error:'自定义棋盘不存在了，请重新选一块'};
    rows = rec.rows; cols = rec.cols; cells = rec.cells;
  }else if(raw.shape === 'rect'){
    rows = raw.rows | 0; cols = raw.cols | 0;
  }else{
    rows = cols = raw.size | 0;
  }
  if(rows < 5 || cols < 5) return {error:'棋盘尺寸不合法（至少要 5×5）'};

  // 容量：不规则棋盘挖掉的洞不算，否则会出现开局就有人没地方落子
  const open = cells ? countOpenCells(cells) : rows * cols;
  const maxP = getMaxPlayersByArea(open);
  if(playerCount > maxP){
    return {error:'现在是 ' + playerCount + ' 人，这块棋盘最多 ' + maxP + ' 人；换个更大的棋盘或减少玩家'};
  }
  return {rows:rows, cols:cols, cells:cells, borderMode:border, capMode:cap,
          capStyle:capStyle, winCondition:winCondition, open:open, maxP:maxP};
}

/// 只读摘要（客户端看的）
function lanConfigSummary(cfg){
  if(!cfg) return '<p style="color:var(--dim);font-size:.8rem;margin:0">等待房主选择规则…</p>';
  const shapeLabel = {square:'正方形', rect:'长方形', random:'随机棋盘', custom:'自定义'}[cfg.shape] || '正方形';
  let where;
  if(cfg.shape === 'random') where = '按人数生成异形盘';
  else if(cfg.shape === 'custom') where = (cfg.customName || '自定义棋盘') + '（' + (cfg.rows||0) + '×' + (cfg.cols||0) + '）';
  else if(cfg.shape === 'rect') where = (cfg.rows||0) + '×' + (cfg.cols||0);
  else where = (cfg.size||7) + '×' + (cfg.size||7);
  const borderLabel = {default:'默认边界', wrap:'回环边界', bounce:'反弹边界',
                       degrade:'降级边界', random:'随机（开局抽一个）'};
  const capLabel = {'3':'3 级速爆', '4':'4 级标准', '5':'5 级重炮', random:'随机（开局抽一个）'};
  const aiLabel = {strategy:'策略', alphabeta:'A-B 剪枝', pvs:'PVS 深搜'};
  const aiList = Array.isArray(cfg.aiList) ? cfg.aiList : [];
  const aiText = aiList.length
    ? aiList.map(function(a, k){
        return 'AI ' + (k + 1) + ' ' + (aiLabel[a.algorithm] || a.algorithm);
      }).join('、')
    : '无（只和真人打）';
  const rows = [
    ['棋盘', shapeLabel + (cfg.shape === 'random' ? '' : ' · ' + where)],
    ['边界', borderLabel[cfg.borderMode] || cfg.borderMode],
    ['阈值', capLabel[cfg.capMode] || cfg.capMode],
    ['人机', aiText],
    ['胜负', {last:'只剩一人', pieces:'棋子数碾压', points:'点数碾压'}[cfg.winCondition] || '只剩一人'],
    ['排名', {ml:'ML 评分', pieces:'棋子数', points:'点数'}[cfg.rankMetric] || 'ML 评分'],
  ];
  return '<div class="lan-cfg-summary">' + rows.map(function(r){
    return '<div class="lan-cfg-row"><span class="lan-cfg-k">' + htmlEsc(r[0]) +
           '</span><span class="lan-cfg-v">' + htmlEsc(r[1]) + '</span></div>';
  }).join('') + '</div>';
}

/// 规则区渲染：房主可编辑，其他人只读
function lanRenderRules(){
  const hostBox = document.getElementById('lanConfigHost');
  const roBox = document.getElementById('lanConfigReadonly');
  const owner = document.getElementById('lanRulesOwner');
  if(!hostBox || !roBox) return;
  const isHost = lanRole === 'host';
  hostBox.style.display = isHost ? '' : 'none';
  roBox.style.display = isHost ? 'none' : '';
  if(owner) owner.textContent = isHost ? '（由你决定）' : '（房主已定）';
  if(!isHost) roBox.innerHTML = lanConfigSummary(lanRemoteCfg);
}

/* ─── 公网 IPv6 与复制 ─── */

/// 复制到剪贴板。WebView 里 navigator.clipboard 通常可用；
/// 老 WebView / 非安全上下文下回退到 execCommand，再不行就让用户长按选中。
function lanCopyText(text, okMsg){
  const done = function(){
    showMsg(okMsg || '已复制', '');
    try{ vibrate(8); }catch(e){}
  };
  const fallback = function(){
    try{
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.cssText = 'position:fixed;top:-1000px;opacity:0';
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand('copy');
      document.body.removeChild(ta);
      if(ok){ done(); return; }
    }catch(e){}
    // 都失败：把文字塞进提示里，让用户手动选中（地址本身可 user-select:all）
    showMsg('复制失败，请长按地址手动选择', 'error');
  };
  if(navigator.clipboard && navigator.clipboard.writeText){
    navigator.clipboard.writeText(text).then(done).catch(fallback);
  }else{
    fallback();
  }
}

/// IPv6 地址拼成可连的 `[addr]:port`。缺任一半都返回空串 ——
/// 拼出 `[2409::1]:` 这种半成品粘给对方只会白折腾。
function lanV6Endpoint(addr, port){
  if(!addr || !port) return '';
  return '[' + addr + ']:' + port;
}

/// 探测本机 IPv6。只在「更多 → 启用 IPv6 远程联机」打开时才会被调用；
/// 关着的时候整个功能不出现，也不对外暗示任何东西。
async function lanCheckIpv6(){
  if(!appSettings.ipv6Lan){
    lanV6 = null;
    return;
  }
  if(!lanSupported()){
    lanV6 = { available:false, code:'unsupported', reason:'网页版不支持局域网 / 远程联机，请用桌面或 Android 应用。' };
    return;
  }
  let info = null;
  let failure = null;
  try{
    info = await tauriInvoke('lan_ipv6');
  }catch(e){
    failure = String((e && (e.message || e)) || e || '');
  }
  if(info && typeof info === 'object'){
    lanV6 = info;
  }else{
    const missing = /not found|unknown command|not allowed|not registered/i.test(failure || '');
    lanV6 = {
      available: false, addr: null, raw: null,
      code: missing ? 'too_old' : 'error',
      reason: missing
        ? '当前版本还没有 IPv6 检测功能，升级到 4.1.0 或更新的版本后再试'
        : ('检测 IPv6 时出错：' + (failure || '未知原因')),
    };
  }
}

/// 「更多」页里的开关状态回显
function syncIpv6Toggle(){
  const g = document.getElementById('ipv6ToggleGroup');
  if(g){
    g.querySelectorAll('.tg-btn').forEach(function(b){
      b.classList.toggle('selected', (b.dataset.value === 'true') === !!appSettings.ipv6Lan);
    });
  }
  const note = document.getElementById('ipv6Note');
  if(note) note.style.display = appSettings.ipv6Lan ? '' : 'none';
  const st = document.getElementById('ipv6Status');
  if(st){
    if(!appSettings.ipv6Lan){ st.style.display = 'none'; st.textContent = ''; }
  }
  if(appSettings.ipv6Lan && !lanSupported() && st){
    st.style.display = '';
    st.textContent = '当前环境不支持：网页版无法监听端口，请用桌面或 Android 应用。';
  }
}

/// 探测一次并把结果写进「更多」页的状态行（只在开关打开时调用）
async function refreshIpv6Status(){
  const st = document.getElementById('ipv6Status');
  if(!st) return;
  if(!appSettings.ipv6Lan){ st.style.display = 'none'; return; }
  if(!lanSupported()){
    st.style.display = '';
    st.textContent = '当前环境不支持：网页版无法监听端口，请用桌面或 Android 应用。';
    return;
  }
  st.style.display = '';
  st.textContent = '正在检测…';
  await lanCheckIpv6();
  const v6 = lanV6 || { available:false };
  if(v6.available){
    // 只说事实：地址是什么。不下「可以远程联机」这种没验证过的结论。
    st.innerHTML = '本机 IPv6 地址：<code style="user-select:all;word-break:break-all">' +
      htmlEsc(v6.addr) + '</code>';
  }else{
    st.textContent = '当前网络没有可用的公网 IPv6：' + (v6.reason || '未知原因');
  }
}

/// 房间地址区：局域网地址总是显示；公网 IPv6 地址只在
/// 「更多 → 启用 IPv6 远程联机」打开、且本机确实有可用地址、且监听覆盖 IPv6 时
/// 才追加一行。开关关着的时候这里不出现任何 IPv6 痕迹 —— 用户要求
/// 「其他处不要暗示或者明示」，所以不做「未启用」之类的说明。
function lanRenderRoomAddr(){
  const box = document.getElementById('lanAddrBox');
  if(!box) return;
  box.querySelectorAll('.lan-v6-row').forEach(function(n){ n.remove(); });

  const lanRow = document.getElementById('lanCopyLan');
  if(lanRow){
    lanRow.onclick = function(){ lanCopyText(lanRoomAddr, '局域网地址已复制'); };
  }

  if(lanRole !== 'host') return;
  if(!appSettings.ipv6Lan) return;
  const v6 = lanV6 || {};
  if(!v6.available || !v6.addr || !lanHostIpv6) return;

  const portMatch = /:(\d+)$/.exec(lanRoomAddr || '');
  const port = portMatch ? portMatch[1] : '';
  if(!port) return;
  const endpoint = lanV6Endpoint(v6.addr, port);

  const row = document.createElement('p');
  row.className = 'lan-v6-row';
  row.style.margin = '8px 0 0';

  const label = document.createTextNode('公网地址：');
  row.appendChild(label);

  const strong = document.createElement('strong');
  strong.style.cssText = 'user-select:all;word-break:break-all';
  strong.textContent = endpoint;
  row.appendChild(strong);

  const btn = document.createElement('button');
  btn.className = 'glass-btn lan-copy-btn';
  btn.textContent = '复制';
  btn.onclick = function(){ lanCopyText(endpoint, '公网地址已复制'); };
  row.appendChild(btn);

  box.appendChild(row);
}

/* ─── 入口与房间 ─── */
async function lanCreateRoom(){
  if(!lanSupported()){ showMsg('局域网联机需要桌面 / Android 应用', 'error'); return; }
  const name = lanNickValue();
  lanStopNet();
  lanCfg = lanReadCfgFromDom();   // 建房时把页面上的默认规则记下来
  let hostInfo = null;
  try{
    hostInfo = await tauriInvoke('lan_host', {port:null, name:name});
  }catch(e){
    showMsg('创建房间失败：' + ((e && e.message) || e), 'error');
    return;
  }
  // 兼容旧返回（裸 u16）与新返回（{port, ipv6}）
  const port = (hostInfo && typeof hostInfo === 'object') ? (hostInfo.port | 0) : (hostInfo | 0);
  // 实际监听是否覆盖 IPv6。为 false 时下面不会给公网地址 ——
  // 否则用户复制出去一个「地址合法但没人监听」的端点，永远连不上。
  lanHostIpv6 = !!(hostInfo && typeof hostInfo === 'object' && hostInfo.ipv6);
  let ip = '127.0.0.1';
  try{ ip = await tauriInvoke('lan_local_ip'); }catch(e){}
  lanRole = 'host';
  lanSeats = new Map();
  lanMyPid = 0;
  lanRoomAddr = ip + ':' + port;
  lanPlayers = [{pid:0, name:name, ready:true, host:true}];
  lanStartPolling();
  lanRenderRoomAddr();
  lanRenderRoom();
}
async function lanJoinRoom(addr){
  if(!lanSupported()){ showMsg('局域网联机需要桌面 / Android 应用', 'error'); return; }
  addr = String(addr || '').trim();
  if(!/^.+:\d+$/.test(addr)){
    showMsg('地址要写成 IP:端口，例如 192.168.1.23:41234 或 [2409:8a02:...:d93f]:41234', 'error');
    return;
  }
  const name = lanNickValue();
  lanStopNet();
  try{
    await tauriInvoke('lan_join', {addr:addr, name:name});
  }catch(e){
    showMsg('加入失败：' + ((e && e.message) || e), 'error');
    return;
  }
  lanRole = 'client';
  lanMyPid = -1;
  lanPlayers = [];
  lanRoomAddr = addr;
  lanStartPolling();
  lanSend({t:'hello', name:name}).catch(function(){});
  lanRenderRoom();
}
function lanToggleReady(){
  if(lanRole !== 'client') return;
  const me = lanPlayers[lanMyPid];
  const next = !(me && me.ready);
  if(me) me.ready = next;
  lanSend({t:'ready', ready:next}).catch(function(){});
  lanRenderRoom();
}
function lanHostStart(){
  if(lanRole !== 'host') return;
  const others = lanPlayers.filter(Boolean).filter(function(p){ return !p.host; });
  if(!others.length){
    showMsg((lanReadCfgFromDom().aiList || []).length > 0
      ? '还需要至少一位真人加入（只想和 AI 打，用首页的「开始游戏」更快）'
      : '至少还需要一位玩家加入', 'error');
    return;
  }
  if(others.some(function(p){ return !p.ready; })){ showMsg('还有玩家没准备', 'error'); return; }
  // 座位可能因为中途有人离开而出现空洞（pid 不连续）。开局前按当前在座的人
  // 重新编号，否则 maxPlayers 和实际 pid 对不上，空位还会把回合推进卡死。
  const alive = lanPlayers.filter(Boolean).slice().sort(function(a, b){ return a.pid - b.pid; });
  const pidMap = new Map();
  const names = {};
  alive.forEach(function(p, idx){ pidMap.set(p.pid, idx); names[idx] = p.name; });
  // 读房主选的规则，随机项（随机棋盘/随机边界/随机阈值）在这里解析一次。
  // 客户端不能自己解析：各端各自抽会得到不同结果，棋盘当场分叉。
  lanCfg = lanReadCfgFromDom();

  // 人机座位接在真人后面。AI 由房主这一台设备计算，其他人只收结果 ——
  // 各端都跑一遍 AI 会各自算出不同的落子，棋盘当场分叉。
  const humanCount = alive.length;
  const wanted = Array.isArray(lanCfg.aiList) ? lanCfg.aiList : [];
  const aiCount = Math.min(wanted.length, Math.max(0, 10 - humanCount));
  const total = humanCount + aiCount;
  const aiSeats = [];
  const aiConfigsOut = {};
  for(let k = 0; k < aiCount; k++){
    const pid = humanCount + k;
    const alg = (wanted[k] && wanted[k].algorithm) || 'strategy';
    aiSeats.push(pid);
    // 每个 AI 用各自的算法与深度；深度按算法取默认（策略算法不看深度）
    aiConfigsOut[pid] = {
      algorithm: alg,
      depth: (wanted[k] && wanted[k].depth) || lanDepthForAlgo(alg),
      randomScale: 10,
      evalKind: 'ml',
      useMlEval: true,
    };
    names[pid] = 'AI ' + (k + 1);
  }

  const m = lanResolveMatch(lanCfg, total);
  if(m.error){ showMsg(m.error, 'error'); return; }
  const cfg = {
    size: m.rows, cols: m.cols, maxPlayers: total,
    names: names, borderMode: m.borderMode, capMode: m.capMode, cells: m.cells,
    capStyle: m.capStyle, winCondition: m.winCondition,
    rankMetric: lanCfg.rankMetric || 'ml',
    aiSeats: aiSeats, aiConfigs: aiConfigsOut
  };
  // 每个客户端单独发，带上它自己的新座位号。
  // lanSeats 必须跟着重编号：主机的落子校验、准备状态、掉线清理都靠它
  // 把 peerId 映射到座位号，只改 lanPlayers 会让高座位客户端再也落不了子。
  if(lanSeats){
    const reseat = new Map();
    lanSeats.forEach(function(oldPid, peerId){
      const newPid = pidMap.get(oldPid);
      if(newPid === undefined) return;
      reseat.set(peerId, newPid);
      lanSendTo(peerId, {t:'start', you:newPid, size:cfg.size, cols:cfg.cols,
        maxPlayers:cfg.maxPlayers, names:cfg.names, borderMode:cfg.borderMode,
        capMode:cfg.capMode, cells:cfg.cells,
        capStyle:cfg.capStyle, winCondition:cfg.winCondition, rankMetric:cfg.rankMetric,
        aiSeats:cfg.aiSeats, aiConfigs:cfg.aiConfigs}).catch(function(){});
    });
    lanSeats = reseat;
  }
  // 本地座位号与玩家表同步重编号
  lanMyPid = pidMap.get(lanMyPid) || 0;
  lanPlayers = [];
  alive.forEach(function(p){ const np = pidMap.get(p.pid); lanPlayers[np] = {pid:np, name:p.name, ready:!!p.ready, host:!!p.host}; });
  lanBeginGame(cfg);
}
function lanBeginGame(cfg){
  if(!cfg || !cfg.maxPlayers) return;
  playStartFx(document.getElementById('lanStartBtn'),'game');
  clearSavedGameState();
  resetRoundHistory();
  undoStack = [];
  size = cfg.size | 0;
  cols = (cfg.cols | 0) || size;
  maxPlayers = cfg.maxPlayers | 0;
  boardCells = cfg.cells || null;
  borderMode = cfg.borderMode || 'default';
  capMode = normalizeCapMode(cfg.capMode || '4');
  capStyle = cfg.capStyle || 'one-two';
  winCondition = cfg.winCondition || 'last';
  board = mkBoard(size, cols, boardCells);
  curPlayer = 0; gameOver = false; isPaused = false; firstMovePos = null;
  // 排名依据由房主决定，随 start 消息同步过来（两端必须一致）
  playerBarMetric = cfg.rankMetric || 'ml';
  cheatEnabled = false;   // 联机不做本地作弊：两端棋盘必须一致
  _liveRating = null;
  const pauseBtn = document.getElementById('pauseBtn');
  if(pauseBtn) pauseBtn.textContent = '退出';   // 联机不能暂停，这个按钮只用于离开对局
  gameMode = 'lan';
  _originPage = 'lan';
  // AI 座位两端都要知道：客户端靠它显示「AI 1」、禁止点别人的回合；
  // 但只有房主会真的驱动它们思考（见 triggerAI 开头）。
  aiPlayers = new Set();
  aiConfigs = {};
  const seats = Array.isArray(cfg.aiSeats) ? cfg.aiSeats : [];
  for(const pid of seats){
    const n = pid | 0;
    if(n >= 0 && n < maxPlayers){
      aiPlayers.add(n);
      const c = (cfg.aiConfigs && cfg.aiConfigs[n]) || {};
      aiConfigs[n] = {
        algorithm: c.algorithm || 'strategy',
        depth: c.depth || 2,
        randomScale: (c.randomScale ?? 10),
        evalKind: evalKindOf(c),
        useMlEval: evalKindOf(c) === 'ml',
      };
    }
  }
  aiThinking = false;
  eliminatedPlayers = new Set(); eliminationRounds = []; eliminationInfo = {};
  gameHistory = []; chainStats = {};explodeStats = {};manualStats = {};
  maxChainOverall = {player:null, length:0};
  _colorNames = {};
  for(let i = 0; i < maxPlayers; i++) _colorNames[i] = (cfg.names && cfg.names[i]) || ('玩家' + (i + 1));
  _playerColors = normalizePlayerColors(cfg.colors, maxPlayers);
  resetGameClock();   // 联机开局：本局用时归零
  recordHistory();
  renderBoard(true);
  show('game');
  document.body.style.background = '';
  renderPlayerBar();
  updateFastFinishBtn();
  lanStartPolling();
  // 房主端：座位 0 若是 AI（极端情况：没人加入但已有 AI），起手交给它
  if(lanRole === 'host' && aiPlayers.has(curPlayer) && !gameOver){
    setTimeout(()=>triggerAI(), 400);
  }
}
/// 对局页的暂停/退出按钮：联机时不能暂停（会挡住远端落子），改为退出确认
function onPauseBtn(){
  // 断线后 lanRole 会先被清掉，但仍在 lan 对局页：也要走退出确认，不能落回「暂停」
  if(gameMode === 'lan'){ openModal('lanExitConfirm'); return; }
  togglePause();
}
function lanSendMove(x, y, seed){
  if(gameMode !== 'lan' || !lanRole) return;
  if(lanRole === 'host') lanSend({t:'move', player:curPlayer, x:x, y:y, seed:seed}).catch(function(){});
  else lanSend({t:'move', x:x, y:y, seed:seed}).catch(function(){});
}
function lanOnConnectionLost(){
  const wasPlaying = gameMode === 'lan';
  lanStopNet();
  if(wasPlaying){
    gameOver = true;
    showMsg('与主机断开连接，对局结束', 'error');
  }else{
    showMsg('与主机断开连接', 'error');
    lanRenderRoom();
  }
}
function lanLeaveRoom(){
  if(lanRole) lanSend({t:'leave'}).catch(function(){});
  lanStopNet();
  if(gameMode === 'lan'){ exitGame(); return; }
  lanRenderRoom();
}

/* ─── 页面渲染 ─── */
function lanRenderRoom(){
  const intro = document.getElementById('lanIntroView');
  const room = document.getElementById('lanRoomView');
  if(!intro || !room) return;
  if(!lanRole){
    intro.style.display = '';
    room.style.display = 'none';
    return;
  }
  intro.style.display = 'none';
  room.style.display = '';
  const addrEl = document.getElementById('lanRoomAddr');
  if(addrEl) addrEl.textContent = lanRoomAddr || '—';
  const tip = document.getElementById('lanRoomTip');
  if(tip){
    if(lanRole === 'host'){
      tip.textContent = lanRoomAddr.indexOf('127.') === 0
        ? '没拿到本机局域网 IP（检查 Wi-Fi 是否已连接），其他人可能连不上。'
        : '让其他设备在同一 Wi-Fi 下输入上面的地址，或点「搜索附近房间」。';
    }else{
      tip.textContent = '已连接到主机，等待房主开始。';
    }
  }
  const readyBtn = document.getElementById('lanReadyBtn');
  const startBtn = document.getElementById('lanStartBtn');
  const hint = document.getElementById('lanRoomHint');
  if(readyBtn){
    readyBtn.style.display = lanRole === 'client' ? '' : 'none';
    const me = lanPlayers[lanMyPid];
    readyBtn.textContent = (me && me.ready) ? '取消准备' : '准备';
  }
  if(startBtn) startBtn.style.display = lanRole === 'host' ? '' : 'none';
  if(hint){
    if(lanRole === 'host'){
      const others = lanPlayers.filter(Boolean).filter(function(p){ return !p.host; });
      const total = others.length + 1;
      // 容量预检：规则里的棋盘放不下现在这么多人时先说清楚，别等点开始才报错
      const capWarn = lanCapacityWarning(total);
      hint.textContent = capWarn ? capWarn
        : (!others.length ? '等待其他玩家加入…'
        : (others.every(function(p){ return p.ready; }) ? '都准备好了，可以开始' : '等待玩家准备'));
      hint.style.color = capWarn ? 'var(--danger, #ff6060)' : '';
    }else{
      const me = lanPlayers[lanMyPid];
      hint.textContent = (me && me.ready) ? '已准备，等待房主开始…' : '点「准备」告诉房主你好了';
      hint.style.color = '';
    }
  }
  lanRenderRules();
  lanRenderRoomAddr();
  lanRenderPlayerList();
}

/// 房主端容量预检：当前规则下这个人数是否放得下。
/// 随机棋盘按人数生成，天然够；只对固定尺寸和自定义棋盘检查。
function lanCapacityWarning(humanCount){
  if(lanRole !== 'host') return '';
  const raw = lanReadCfgFromDom();
  // AI 也占座位，人数上限要把它们算进去
  const aiN = Array.isArray(raw.aiList) ? raw.aiList.length : 0;
  const total = humanCount + aiN;
  if(raw.shape === 'random') return '';
  let open, label;
  if(raw.shape === 'custom'){
    const rec = lanFindCustomBoard(raw.customId);
    if(!rec) return '还没有可用的自定义棋盘';
    open = countOpenCells(rec.cells);
    label = rec.name;
  }else{
    open = raw.rows * raw.cols;
    label = raw.rows + '×' + raw.cols;
  }
  const maxP = getMaxPlayersByArea(open);
  if(total > maxP){
    const aiNote = aiN ? '（含 ' + aiN + ' 个 AI）' : '';
    return '当前 ' + total + ' 人' + aiNote + '，' + label + ' 最多 ' + maxP + ' 人';
  }
  return '';
}
function lanRenderPlayerList(){
  const box = document.getElementById('lanPlayerList');
  if(!box) return;
  box.innerHTML = '';
  // AI 座位不是真人，不占 lanPlayers；但房主选了人机数量就得让人看见会开几个 AI
  const cfgNow = (lanRole === 'host') ? (lanCfg || {}) : (lanRemoteCfg || {});
  const aiListNow = Array.isArray(cfgNow.aiList) ? cfgNow.aiList : [];
  const humans = lanPlayers.filter(Boolean).length;
  if(aiListNow.length > 0){
    for(let k = 0; k < aiListNow.length; k++){
      const pid = humans + k;
      const row = document.createElement('div');
      row.style.cssText = 'display:flex;align-items:center;gap:8px;padding:8px 10px;border-radius:10px;' +
        'background:' + (COLORS_LIGHT[pid] || 'rgba(255,255,255,.06)') + ';color:' + (COLORS[pid] || '#ccc') +
        ';opacity:.85';
      const dot = document.createElement('span');
      dot.style.cssText = 'width:8px;height:8px;border-radius:50%;background:' + (COLORS[pid] || '#888');
      const name = document.createElement('span');
      name.style.flex = '1';
      name.textContent = 'AI ' + (k + 1);
      const tag = document.createElement('span');
      tag.style.cssText = 'font-size:.72rem;color:var(--dim)';
      const algNow = (aiListNow[k] && aiListNow[k].algorithm) || 'strategy';
      const algLabel = {strategy:'策略', alphabeta:'A-B', pvs:'PVS'};
      tag.textContent = algLabel[algNow] || algNow;
      row.appendChild(dot); row.appendChild(name); row.appendChild(tag);
      box.appendChild(row);
    }
  }
  const list = lanPlayers.filter(Boolean).slice().sort(function(a, b){ return a.pid - b.pid; });
  for(const p of list){
    const row = document.createElement('div');
    row.style.cssText = 'display:flex;align-items:center;gap:8px;padding:8px 10px;border-radius:10px;' +
      'background:' + (COLORS_LIGHT[p.pid] || 'rgba(255,255,255,.06)') + ';color:' + (COLORS[p.pid] || '#ccc');
    const dot = document.createElement('span');
    dot.style.cssText = 'width:8px;height:8px;border-radius:50%;background:' + (COLORS[p.pid] || '#888');
    const name = document.createElement('span');
    name.style.flex = '1';
    name.textContent = p.name + (p.pid === lanMyPid ? '（你）' : '');
    const tag = document.createElement('span');
    tag.style.cssText = 'font-size:.72rem;color:var(--dim)';
    tag.textContent = p.host ? '房主' : (p.ready ? '已准备' : '未准备');
    row.appendChild(dot); row.appendChild(name); row.appendChild(tag);
    box.appendChild(row);
  }
}
async function lanDiscoverRooms(){
  const box = document.getElementById('lanFoundBox');
  if(box){ box.textContent = '搜索中…'; box.style.cssText = 'color:var(--dim);font-size:.78rem;margin-top:8px'; }
  let list = [];
  try{ list = await tauriInvoke('lan_discover', {timeoutMs:700}); }catch(e){}
  if(!box) return;
  box.innerHTML = '';
  if(!list || !list.length){
    box.textContent = '没找到房间（确认同一 Wi-Fi，或直接输入地址）';
    return;
  }
  for(const r of list){
    const b = document.createElement('button');
    b.className = 'glass-btn';
    b.textContent = (r.name || '房间') + ' · ' + r.addr;
    b.onclick = function(){ lanJoinRoom(r.addr); };
    box.appendChild(b);
  }
}
function lanInitPage(){
  const nick = document.getElementById('lanNick');
  if(nick && !nick.value){
    try{ nick.value = localStorage.getItem('lanNick') || ''; }catch(e){}
  }
  const hostBtn = document.getElementById('lanHostBtn');
  const joinBtn = document.getElementById('lanJoinBtn');
  const discBtn = document.getElementById('lanDiscoverBtn');
  const readyBtn = document.getElementById('lanReadyBtn');
  const startBtn = document.getElementById('lanStartBtn');
  const leaveBtn = document.getElementById('lanLeaveBtn');
  if(hostBtn) hostBtn.onclick = lanCreateRoom;
  if(joinBtn) joinBtn.onclick = function(){ lanJoinRoom(document.getElementById('lanAddrInput') && document.getElementById('lanAddrInput').value); };
  if(discBtn) discBtn.onclick = lanDiscoverRooms;
  if(readyBtn) readyBtn.onclick = lanToggleReady;
  if(startBtn) startBtn.onclick = lanHostStart;
  if(leaveBtn) leaveBtn.onclick = lanLeaveRoom;

  lanInitRuleControls();
  lanRenderRoom();
}

/// 规则控件的初始化与事件绑定（只在 lan 页进入时跑一次即可，重复绑定无害）
function lanInitRuleControls(){
  // 长方形下拉：5~19（与单机开局页同一范围）
  ['lanRectRows', 'lanRectCols'].forEach(function(id){
    const el = document.getElementById(id);
    if(!el || el.options.length) return;
    for(let v = 5; v <= 19; v++){
      const o = document.createElement('option');
      o.value = String(v); o.textContent = String(v);
      el.appendChild(o);
    }
    el.value = '7';
  });

  // 形状组是 .tg-btn，不在文档级 .size-btn/.gb 委托里，得自己绑。
  const sg = document.getElementById('lanShapeGroup');
  if(sg && !sg.dataset.bound){
    sg.dataset.bound = '1';
    sg.querySelectorAll('.tg-btn').forEach(function(b){
      b.onclick = function(){
        sg.querySelectorAll('.tg-btn').forEach(function(x){ x.classList.remove('selected'); });
        this.classList.add('selected');
        lanOnRuleChange('shape');
      };
    });
  }

  // 尺寸/边界/阈值走文档级委托（自动 setSelected），这里只补后续动作。
  // 用 capture 不行 —— 委托在冒泡阶段改的 selected，所以等一拍再读。
  [['lanSizeGrid','size'], ['lanBorderGroup','border'], ['lanCapGroup','cap'],
   ['lanCapStyleGroup','capStyle'], ['lanWinConditionGroup','win'], ['lanRankMetricGroup','rank']].forEach(function(pair){
    const box = document.getElementById(pair[0]);
    if(!box || box.dataset.bound) return;
    box.dataset.bound = '1';
    box.addEventListener('click', function(){
      setTimeout(function(){ lanOnRuleChange(pair[1]); }, 0);
    });
  });

  // 自定义棋盘下拉
  const cb = document.getElementById('lanCustomBoard');
  if(cb && !cb.dataset.bound){
    cb.dataset.bound = '1';
    cb.onchange = function(){ lanOnRuleChange('shape'); };
  }
  const rr = document.getElementById('lanRectRows');
  const cc = document.getElementById('lanRectCols');
  [rr, cc].forEach(function(el){
    if(el && !el.dataset.boundRect){ el.dataset.boundRect = '1'; el.onchange = function(){ lanOnRuleChange('shape'); }; }
  });

  // 人机数量 / 强度
  const aiN = document.getElementById('lanAiCount');
  if(aiN && !aiN.dataset.boundAi){
    aiN.dataset.boundAi = '1';
    aiN.onchange = function(){ lanRenderAiRows(); lanOnRuleChange('ai'); };
  }

  lanApplyShapeVisibility();
  lanRenderAiRows();
  // 开关关着就完全不探测，页面上也不出现任何 IPv6 内容
  if(appSettings.ipv6Lan) lanCheckIpv6().then(lanRenderRoomAddr);
  lanSyncRuleDesc();
  lanCfg = lanReadCfgFromDom();
}

Router.register('lan', {
  back: 'welcome',
  fixed: true,
  enter() {
    document.body.style.background = '';
    // 还能从别的页回到这里，只有一条路：对局打完后按返回。旧房间已经没用了。
    if(gameMode === 'lan' && gameOver) { gameMode = null; lanStopNet(); }
    lanInitPage();
  },
  // 离开页面就断开，不留幽灵房间。这里只断网、不再调 exitGame：
  // 结算后返回本页时 gameMode 还是 'lan'，exitGame 会再跳一次 welcome 把导航绕死。
  leave() {
    // 关键：开局也是「离开 lan 页」（lanBeginGame 里 show('game')），
    // 那时不能断网，否则一开局就断线。只有还在房间里等开局才拆连接。
    if(!lanRole || gameMode === 'lan') return;
    lanSend({t:'leave'}).catch(function(){});
    lanStopNet();
  }
});


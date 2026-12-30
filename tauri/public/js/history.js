/* ═══ 本局用时 ═══
 * 只累计「真正在打」的时间：暂停、退出对局、应用被杀掉期间都不算。
 * 做法是累计活跃毫秒（_clockAccMs）+ 当前段起点（_clockSegStart），
 * 而不是记一个绝对开局时间戳再减去暂停 —— 后者在重启后无法区分
 * 「退出期间」和「游玩期间」。存档只写累计值，读回来重新开始计时，
 * 于是退出那一刻到重新进入之间的墙钟时间天然被排除在外。
 */
let _clockAccMs = 0;        // 已累计的活跃毫秒
let _clockSegStart = null;  // 当前段起点；null 表示停表
function clockNowMs(){ return _clockAccMs + (_clockSegStart ? (Date.now() - _clockSegStart) : 0); }
function resetGameClock(){ _clockAccMs = 0; _clockSegStart = Date.now(); }
function pauseGameClock(){ if(_clockSegStart !== null){ _clockAccMs += Date.now() - _clockSegStart; _clockSegStart = null; } }
function resumeGameClock(){ if(_clockSegStart === null) _clockSegStart = Date.now(); }
/// 冻结并返回本局用时（毫秒）。结算后时钟不再走，避免刷新结算页时数字还在涨。
function freezeGameClock(){ pauseGameClock(); return _clockAccMs; }
/// 从存档恢复：只恢复累计值，从现在重新开始计时
function restoreGameClock(ms){ _clockAccMs = Math.max(0, ms | 0); _clockSegStart = Date.now(); }
/// 毫秒 → 「1 小时 02 分 03 秒」/「12 分 03 秒」/「43 秒」
function formatDuration(ms){
  let total = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(total / 3600); total -= h * 3600;
  const m = Math.floor(total / 60); const sec = total - m * 60;
  const pad = function(n){ return n < 10 ? '0' + n : '' + n; };
  if(h > 0) return h + ' 小时 ' + pad(m) + ' 分 ' + pad(sec) + ' 秒';
  if(m > 0) return m + ' 分 ' + pad(sec) + ' 秒';
  return sec + ' 秒';
}

/// 往结算/暂停面板里插一行「本局用时」。两处外观一致，抽出来避免各写一份。
function appendDurationLine(container, ms){
  if(!container) return;
  const line = document.createElement('div');
  line.className = 'game-duration-line';
  line.style.cssText = 'text-align:center;font-size:.82rem;color:var(--dim);margin:0 0 8px 0';
  line.textContent = '本局用时 ' + formatDuration(ms);
  container.appendChild(line);
}

// 格式化时间为 YYYY/MM/DD HH:mm:ss
function formatTime(d){
  let y=d.getFullYear(),m=d.getMonth()+1,dd=d.getDate();
  let h=d.getHours(),mi=d.getMinutes(),s=d.getSeconds();
  return y+'/'+(m<10?'0'+m:m)+'/'+(dd<10?'0'+dd:dd)+' '+(h<10?'0'+h:h)+':'+(mi<10?'0'+mi:mi)+':'+(s<10?'0'+s:s);
}
/** 历史记录里是否含作弊步（r.history 可能是紧凑格式或旧数组格式） */
function historyHasCheat(h){
  if(!h)return false;
  if(Array.isArray(h))return h.some(function(x){return x&&x.cheat});
  return !!(h.c&&Array.isArray(h.ch)&&h.ch.some(Boolean));
}
// ─── 紧凑历史格式转换 ───
// 将逐回合快照 [{turn,snapshot:{pid:{pieces,points}}}] 压缩为 {c:true,t:回合数,p:[[pieces..],[pieces..]],pt:[[points..],[points..]]}
function compactHistory(history, playerCount){
  if(!history||history.length===0)return null;
  const n=history.length;
  const pieces=Array.from({length:playerCount},()=>new Array(n).fill(0));
  const points=Array.from({length:playerCount},()=>new Array(n).fill(0));
  // 每步落子 (x,y,player)，无落子的初始状态为 null
  const mvList=new Array(n).fill(null);
  // 作弊步也要存：回放靠它重现作弊后的局面。
  // 普通步留 null，不能给每条记录加空字段。
  let cheat=null;
  // 场面评分也要存：结算页和历史详情的评分曲线靠它。
  // 缺失时留 null，展开时该步就没有评分点。
  let rating=null;
  // 兜底终局清掉非赢家棋子的标记；回放靠它重现最终盘面。
  let finalClear=null;
  for(let t=0;t<n;t++){
    const snap=history[t].snapshot||{};
    for(let p=0;p<playerCount;p++){
      const d=snap[String(p)];
      if(d){pieces[p][t]=d.pieces||0;points[p][t]=d.points||0}
    }
    if(Array.isArray(history[t].rating)){
      if(!rating) rating=Array.from({length:playerCount},()=>new Array(n).fill(null));
      for(let p=0;p<playerCount;p++){
        const v=history[t].rating[p];
        if(v!==undefined&&v!==null) rating[p][t]=v;
      }
    }
    if(history[t].cheat){
      if(!cheat)cheat=new Array(n).fill(null);
      cheat[t]=history[t].cheat;
    }
    if(history[t].finalClear!==undefined&&history[t].finalClear!==null){
      if(!finalClear)finalClear=new Array(n).fill(null);
      finalClear[t]=history[t].finalClear;
    }
    const mv=history[t].mv;
    if(mv&&(mv.x!==undefined||Array.isArray(mv))){
      // 兼容对象 {x,y,player,seed} 与数组 [x,y,player,seed]（tauri round_history 存数组）
      mvList[t]=Array.isArray(mv)?[mv[0],mv[1],mv[2],mv[3]||0]:[mv.x,mv.y,mv.player,mv.seed!==undefined?mv.seed:0];
    }
  }
  const out={c:true,t:n,p:pieces,pt:points,m:mvList};
  if(rating) out.r=rating;
  if(cheat) out.ch=cheat;
  if(finalClear) out.fc=finalClear;
  return out;
}
// 将紧凑格式展开为逐回合快照格式（供图表渲染用）
function expandHistory(compact, playerCount){
  if(!compact||!compact.c)return compact; // 已经是旧格式或空
  const n=compact.t||0;
  const history=[];
  for(let t=0;t<n;t++){
    const snapshot={};
    for(let p=0;p<playerCount;p++){
      snapshot[String(p)]={
        pieces:(compact.p&&compact.p[p]?compact.p[p][t]:0),
        points:(compact.pt&&compact.pt[p]?compact.pt[p][t]:0),
      };
    }
    const m=compact.m&&compact.m[t];
    const mv=(m&&m.length>=3)?{x:m[0],y:m[1],player:m[2],seed:(m.length>=4?m[3]:0)}:null;
    const rec={turn:t, snapshot, mv};
    // 展开评分：任一人该步有值才建数组，避免全 null 的空数组干扰判断。
    // 缺失的点保持 null（不能补 0）：补 0 会在曲线上画出一次虚假的暴跌
    if(compact.ch&&compact.ch[t])rec.cheat=compact.ch[t];
    if(compact.fc&&compact.fc[t]!==undefined&&compact.fc[t]!==null)rec.finalClear=compact.fc[t];
    if(compact.r&&compact.r.some(function(arr){return arr&&arr[t]!==null&&arr[t]!==undefined;})){
      rec.rating=[];
      for(let p=0;p<playerCount;p++){
        const v=compact.r[p]?compact.r[p][t]:null;
        rec.rating[p]=(v===null||v===undefined)?null:v;
      }
    }
    history.push(rec);
  }
  return history;
}
// Save game history for Tauri（紧凑存储）
// historyArg 可选：若传入则用其代替 gameHistory（用于 gameHistory 已被清空的场景）
// 将 _colorNames（可能为对象）转为数组，确保 Rust Vec<String> 正确反序列化
function toColorNamesArray(src){
  if(Array.isArray(src))return src;
  if(src&&typeof src==='object'){
    var arr=[];
    for(var i=0;i<maxPlayers;i++){
      arr.push(src[i]||COLOR_NAMES[i]||'玩家 '+(i+1));
    }
    return arr;
  }
  return COLOR_NAMES;
}
function getPlayerTypesArray(){
  var arr=[];
  for(var i=0;i<maxPlayers;i++){
    if(aiPlayers.has(i)){
      var cfg=aiConfigs[i]||{};
      arr.push(cfg.algorithm||'strategy');
    }else{
      arr.push('human');
    }
  }
  return arr;
}
async function saveGameHistory(winner, mode, aiAlg, aiDp, historyArg){
  const src = historyArg || gameHistory;
  const compact = compactHistory(src, maxPlayers);
  const _types = getPlayerTypesArray();
  const _aiCfg = {};
  for(const p of aiPlayers){
    const cfg=(aiConfigs||{})[p];
    if(cfg)_aiCfg[p]=JSON.parse(JSON.stringify(cfg));
  }
  const _aiSeats = historyAiSeats({playerCount:maxPlayers, playerTypes:_types, aiConfigs:_aiCfg, aiCount:aiPlayers.size});
  try {
    await tauriInvoke('save_game_history', {
      record: {
        id: Date.now(),
        time: formatTime(new Date()),
        mode: mode || gameMode || 'local',
        aiAlgorithm: aiAlg || aiSeatsAlgorithmSummary(_aiSeats),
        aiDepth: aiDp || aiSeatsDepthSummary(_aiSeats),
        gameCount: gameCount,
        playerCount: maxPlayers,
        aiCount: aiPlayers.size,
        boardSize: size,
        boardCols: cols,
        boardCells: boardToCells(board),
        borderMode: borderMode || 'default',
        capMode: capMode || '4',
        capStyle: capStyle || 'one-two',
        winCondition: winCondition || 'last',
        rankMetric: playerBarMetric || 'ml',
        winner: winner !== null && winner !== undefined ? winner : null,
        colorNames: toColorNamesArray(window._colorNames || COLOR_NAMES),
        colors: normalizePlayerColors(_playerColors, maxPlayers),
        chainStats: chainStats,
        explodeStats: explodeStats,
        manualStats: manualStats,
        maxChain: maxChainOverall,
        finished: true,
        history: compact,
        playerTypes: _types,
        aiConfigs: _aiCfg,
        killedBy: {...eliminationInfo},
        // 淘汰先后（轮次展开后的扁平顺序）。没有它，回放只能按玩家编号排，
        // 会让「先淘汰的人」显示在后淘汰的人前面。
        eliminatedOrder: [].concat.apply([], eliminationRounds || []),
      }
    });
    // 保存成功后清理磁盘上的回合数据（不再需要）
    tauriInvoke('clear_round_history').catch(e=>logWarn('Clear round history after save failed:', e));
    return true;
  } catch(e) {
    logWarn('Save history failed:', e);
    // 存储失败必须让用户知道，否则他会以为这局存下了（配额满是最常见原因）
    try{showToast('❌ 历史记录保存失败，存储空间可能已满')}catch(_e){}
    return false;
  }
}// ─── 保存未完成游戏历史记录（用于异常退出后继续游戏） ───
async function saveUnfinishedGameHistory(allowSingle){
  if(!gameMode||gameOver)return false;
  if(_tutorialActive||gameMode==='tutorial')return false;
  // 联机对局不存断点：离开后房间就不在了，续不上反而添乱
  if(gameMode==='lan')return false;
  // ★ 在 await 之前捕获所有全局变量的快照（避免 exitGame 在 await 期间重置全局变量后读取到空值）
  const _board = board;
  const _size = size;
  const _cols = cols;
  const _boardCells = boardToCells(_board);
  const _maxPlayers = maxPlayers;
  const _curPlayer = curPlayer;
  const _firstMovePos = firstMovePos;
  const _gameMode = gameMode;
  const _aiPlayers = Array.from(aiPlayers);
  const _aiConfigs = aiConfigs || {};
  const _eliminatedPlayers = Array.from(eliminatedPlayers);
  const _eliminationInfo = {...eliminationInfo};
  const _chainStats = JSON.parse(JSON.stringify(chainStats || {}));
  const _explodeStats = JSON.parse(JSON.stringify(explodeStats || {}));
  const _manualStats = JSON.parse(JSON.stringify(manualStats || {}));
  const _maxChainOverall = maxChainOverall ? {...maxChainOverall} : {player:null,length:0};
  const _gameCount = gameCount || 0;
  const _aiAlgorithm = aiAlgorithm || "";
  const _aiDepth = aiDepth || 0;
  const _colorNames = window._colorNames || COLOR_NAMES;
  const _playerColorsSnap = _playerColors ? _playerColors.slice() : null;
  // 本局已用时间。此刻就把时钟冻结，退出期间的墙钟一律不算进本局。
  const _elapsedMs = Math.round(freezeGameClock());
  // 先同步保存当前游戏状态（确保 exitGame 等后续清理前已保存）
  saveCurrentGameState();
  // 再检查存活人数（保持与原代码一致的顺序）
  const _liveCount = _maxPlayers - _eliminatedPlayers.length;
  if(_liveCount < 2 && !allowSingle) return false;
  // 再异步合并磁盘历史得到完整历史，专用于 history 记录的 gameState
  let fullHistory = [...gameHistory];
  try {
    const disk = await tauriInvoke('load_round_history');
    if (disk && Array.isArray(disk) && disk.length > 0) {
      const merged = [...disk];
      const offset = merged.length;
      const memAdjusted = fullHistory.map((h, i) => ({...h, turn: offset + i}));
      fullHistory = [...merged, ...memAdjusted];
    }
  } catch(e) {
    logWarn('Load round history for save failed:', e);
  }
  // 用之前捕获的局部快照构建 state（避免 exitGame 重置全局变量后的空值问题）
  const state = {
    board: _board,
    size: _size,
    cols: _cols,
    maxPlayers: _maxPlayers,
    curPlayer: _curPlayer,
    firstMovePos: _firstMovePos,
    gameMode: _gameMode,
    aiPlayers: _aiPlayers,
    aiConfigs: _aiConfigs,
    eliminatedPlayers: _eliminatedPlayers,
    eliminationInfo: _eliminationInfo,
    chainStats: _chainStats,
    explodeStats: _explodeStats,
    manualStats: _manualStats,
    maxChainOverall: _maxChainOverall,
    gameCount: _gameCount,
    historyRecordTotal: fullHistory.length,
    boardCells: _boardCells,
    borderMode: borderMode || 'default',
    capMode: capMode || '4',
    capStyle: capStyle || 'one-two',
    winCondition: winCondition || 'last',
    rankMetric: playerBarMetric || 'ml',
    aiAlgorithm: _aiAlgorithm,
    aiDepth: _aiDepth,
    cheatEnabled: !!cheatEnabled,
    colorNames: toColorNamesArray(_colorNames),
    colors: _playerColorsSnap ? normalizePlayerColors(_playerColorsSnap, _maxPlayers) : null,
    aiCount: _aiPlayers.length,
    undoStack: [],
    savedHistory: fullHistory.length > 0 ? compactHistory(fullHistory, _maxPlayers) : null,
    elapsedMs: _elapsedMs,
  };
  const stateJson = JSON.stringify(state);
  const compact = fullHistory.length > 0 ? compactHistory(fullHistory, _maxPlayers) : {};
  // 生成未完成游戏的 playerTypes
  var _playerTypes=[];
  for(var _pi=0;_pi<_maxPlayers;_pi++){
    if(_aiPlayers.indexOf(_pi)>=0){
      var _pcfg=_aiConfigs[_pi]||{};
      _playerTypes.push(_pcfg.algorithm||'strategy');
    }else{
      _playerTypes.push('human');
    }
  }
  const _unfinishedAiSeats=historyAiSeats({playerCount:_maxPlayers, playerTypes:_playerTypes, aiConfigs:_aiConfigs, aiCount:_aiPlayers.length});
  const _aiConfigsSnap={};
  for(const p of _aiPlayers){
    if(_aiConfigs[p])_aiConfigsSnap[p]=JSON.parse(JSON.stringify(_aiConfigs[p]));
  }
  try {
    await tauriInvoke("save_game_history", {
      record: {
        id: Date.now(),
        time: formatTime(new Date()),
        mode: _gameMode,
        aiAlgorithm: aiSeatsAlgorithmSummary(_unfinishedAiSeats),
        aiDepth: aiSeatsDepthSummary(_unfinishedAiSeats),
        gameCount: _gameCount,
        playerCount: _maxPlayers,
        aiCount: _aiPlayers.length,
        boardSize: _size,
        boardCols: _cols,
        boardCells: _boardCells,
        winner: null,
        colorNames: toColorNamesArray(_colorNames),
        colors: _playerColorsSnap ? normalizePlayerColors(_playerColorsSnap, _maxPlayers) : null,
        chainStats: _chainStats,
        explodeStats: _explodeStats,
        manualStats: _manualStats,
        maxChain: _maxChainOverall,
        finished: false,
        history: compact,
        gameState: stateJson,
        playerTypes: _playerTypes,
        aiConfigs: _aiConfigsSnap,
      }
    });
    return true;
  } catch(e) {
    logWarn("Save unfinished history failed:", e);
    return false;
  }
}

// ─── 从未完成历史记录继续游戏 ───
async function continueFromHistory(record){
  if(!record || !record.gameState){
    showMsg("该记录缺少游戏状态，无法继续","");
    return;
  }
  let saved;
  try { saved = JSON.parse(record.gameState); } catch(e) {
    showMsg("游戏状态解析失败","");
    return;
  }
  if(!saved || !saved.board || !saved.size){
    showMsg("未找到可继续的游戏记录","");
    return;
  }
  // 消耗此历史记录（从磁盘删除，避免重复恢复）
  if(record.id){
    tauriInvoke("delete_game_history_record", {recordId: record.id}).catch(()=>{});
  }
  clearSavedGameState();
  loadGameFromState(saved);
}

// ─── 从状态对象恢复游戏（内部函数，continueGame 和 continueFromHistory 共用） ───
function loadGameFromState(saved){
  if(!saved || !saved.board || !saved.size) return;
  clearBoardDOM();
  location.hash = "#game";
  resetRoundHistory();
  undoStack = [];

  size = saved.size;
  cols = saved.cols || saved.size;   // 老存档没有 cols，按正方形算
  maxPlayers = saved.maxPlayers;
  curPlayer = saved.curPlayer;
  firstMovePos = saved.firstMovePos || null;
  gameMode = saved.gameMode || "local";
  gameOver = false;
  isPaused = false;
  aiThinking = false;
  gameCount = (saved.gameCount || 0) + 1;
  // 本局用时接着上次的累计值走，退出期间的墙钟时间不算进去
  restoreGameClock(saved.elapsedMs || 0);
  aiAlgorithm = saved.aiAlgorithm || "";
  aiDepth = saved.aiDepth || 0;
  borderMode = saved.borderMode || "default";
  capMode = normalizeCapMode(saved.capMode || "4");
  capStyle = saved.capStyle || "one-two";
  winCondition = saved.winCondition || "last";
  playerBarMetric = saved.rankMetric || "ml";
  // 未完成历史里的 gameState 曾经漏写 cheatEnabled；旧记录缺这个字段时
  // 按当前默认值（本地对局开启作弊）恢复，免得从历史继续后按钮消失。
  cheatEnabled = saved.cheatEnabled === undefined ? true : !!saved.cheatEnabled;
  // 降级边界与 3/5 级爆炸互斥：旧存档冲突时降级优先，阈值归 4
  if(borderMode==='degrade'&&(capMode==='3'||capMode==='5'))capMode='4';

  document.getElementById("pauseBtn").textContent = "暂停";
  _originPage = gameMode === "ai" ? "aiLobby" : (gameMode === "eve" ? "eveLobby" : "localLobby");

  board = saved.board;

  aiPlayers = new Set();
  if(saved.aiPlayers && saved.aiPlayers.length > 0){
    saved.aiPlayers.forEach(p => aiPlayers.add(p));
  }

  aiConfigs = saved.aiConfigs || {};
  syncAiGlobalsFromConfigs();

  eliminatedPlayers = new Set();
  eliminationRounds = [];
  eliminationInfo = {};
  if(saved.eliminatedPlayers && saved.eliminatedPlayers.length > 0){
    saved.eliminatedPlayers.forEach(p => eliminatedPlayers.add(p));
    // 重建淘汰轮次
    saved.eliminatedPlayers.forEach(p => eliminationRounds.push([p]));
  }
  if(saved.eliminationInfo)eliminationInfo = saved.eliminationInfo;

  _colorNames = saved.colorNames || COLOR_NAMES;
  _playerColors = normalizePlayerColors(saved.colors, maxPlayers);
  boardCells = saved.boardCells || null;
  chainStats = saved.chainStats || {};
  explodeStats = saved.explodeStats || {};
  manualStats = saved.manualStats || {};
  maxChainOverall = saved.maxChainOverall || {player:null,length:0};

  gameHistory = [];
  if(saved.savedHistory){
    const expanded = expandHistory(saved.savedHistory, maxPlayers);
    if(expanded && expanded.length > 0){
      gameHistory = expanded;
    }
  }
  if(gameHistory.length===0){
    recordHistory();   // 只有完全没有历史时才补初始快照
  }else{
    // 恢复的历史已经包含当前局面；以前这里再 recordHistory() 会凭空多出一步
    historyRecordTotal=Math.max(saved.historyRecordTotal||0, gameHistory.length);
  }

  renderBoard(true);
  show("game");
  document.body.style.background = "";
  renderPlayerBar();
  if(aiPlayers.has(curPlayer) && !gameOver) setTimeout(() => triggerAI(), 400);
}


// ─── 已保存游戏状态管理（用于继续游戏） ───
function saveCurrentGameState(historyOverride){
  if(!gameMode||gameOver)return;
  if(_tutorialActive||gameMode==='tutorial')return;
  if(gameMode==='lan')return;   // 同上：联机对局不做本地断点
  if(_stateSaveBusy){_stateSaveDirty=true;return;}
  _stateSaveBusy=true;_stateSaveDirty=false;
  // historyOverride 可选：外部传入完整历史（解决刷盘后 gameHistory 不全的问题）
  const hist = historyOverride || gameHistory;
  // 构建用于恢复的完整游戏状态
  const state = {
    board: board,
    size: size,
    cols: cols,
    boardCells: boardToCells(board) || null,
    maxPlayers: maxPlayers,
    curPlayer: curPlayer,
    firstMovePos: firstMovePos,
    gameMode: gameMode,
    aiPlayers: Array.from(aiPlayers),
    aiConfigs: aiConfigs || {},
    eliminatedPlayers: Array.from(eliminatedPlayers),
    eliminationInfo: {...eliminationInfo},
    chainStats: chainStats || {},
    explodeStats: explodeStats || {},
    manualStats: manualStats || {},
    maxChainOverall: maxChainOverall ? {...maxChainOverall} : {player:null,length:0},
    gameCount: gameCount || 0,
    historyRecordTotal: historyRecordTotal,
    borderMode: borderMode || 'default',
    capMode: capMode || '4',
    aiAlgorithm: aiAlgorithm || '',
    cheatEnabled: !!cheatEnabled,
    aiDepth: aiDepth || 0,
    colorNames: _colorNames || COLOR_NAMES,
    colors: _playerColors ? normalizePlayerColors(_playerColors, maxPlayers) : null,
    aiCount: (aiPlayers && aiPlayers.size) || 0,
    undoStack: [],
    // 保存回合历史（紧凑格式，用于图表渲染）
    savedHistory: hist.length > 0 ? compactHistory(hist, maxPlayers) : null,
    // 本局已用时间（累计活跃毫秒）。恢复时从这里接着走，
    // 而不是记绝对开局时间戳 —— 那样退出期间的墙钟会被算进本局。
    elapsedMs: Math.round(clockNowMs()),
  };
  const json = JSON.stringify(state);
  let req;
  try{ req=tauriInvoke('save_game_state', {stateJson: json}); }
  catch(e){ req=Promise.reject(e); }
  Promise.resolve(req).catch(e=>logWarn('Save game state failed:', e)).then(function(){
    _stateSaveBusy=false;
    if(_stateSaveDirty){
      _stateSaveDirty=false;
      if(gameMode&&!gameOver&&gameMode!=='lan')saveCurrentGameState();
    }
  });
}
function loadSavedGameState(){
  return tauriInvoke('load_game_state').then(json => {
    if(!json) return null;
    try { return JSON.parse(json); } catch(e) { return null; }
  }).catch(() => null);
}
function clearSavedGameState(){
  _unfinishedHistorySaved = false;
  _stateSaveDirty=false;
  // 清除 localStorage 中的未完成游戏备份
  try {
    localStorage.removeItem('unfinishedGameRecord');
    localStorage.removeItem('unfinishedGameState');
  } catch(e) {}
  tauriInvoke('clear_game_state').catch(e => logWarn('Clear game state failed:', e));
}
// 自动保存：页面隐藏/关闭时保存当前游戏状态
// 标记当前游戏是否已经保存过未完成历史（避免重复保存）
let _unfinishedHistorySaved = false;
function setupAutoSave(){
  if(typeof document !== 'undefined'){
    document.addEventListener('visibilitychange', function(){
      if(document.hidden){
        // 切到后台/锁屏：停表。回来时再接着走，这段时间不该算进本局。
        pauseGameClock();
        if(!gameOver && gameMode && gameMode!=='tutorial' && !_tutorialActive && !_unfinishedHistorySaved){
          _unfinishedHistorySaved = true;
          saveUnfinishedGameHistory();
        }
      }else if(!isPaused && !gameOver && gameMode){
        resumeGameClock();
      }
    });
    window.addEventListener('beforeunload', function(){
      if(!gameOver && gameMode && gameMode!=='tutorial' && !_tutorialActive && !_unfinishedHistorySaved){
        _unfinishedHistorySaved = true;
        saveUnfinishedGameHistory();
      }
    });
  }
}
setupAutoSave();


let selectedPlayerColor = 0;

// ─── Fork分叉：复制一份未完成记录（原记录保留，可继续其中一份） ───
async function forkHistoryRecord(r){
  if(!r||!r.gameState){showMsg('该记录缺少游戏状态，无法 Fork','');return;}
  try{
    const copy=JSON.parse(JSON.stringify(r));
    let nid=Date.now();
    while(_historyRecords&&_historyRecords[nid])nid++;
    copy.id=nid;
    copy.time=formatTime(new Date());
    await tauriInvoke('save_game_history', {record: copy});
    try{showToast('已 Fork 一份可继续的记录')}catch(e){}
    loadHistoryList();
  }catch(e){
    logWarn('Fork history record failed:', e);
    try{showToast('❌ Fork 失败：存储空间可能已满')}catch(_e){}
  }
}

function replayGame(){
  const c=_lastGameConfig;
  if(!c)return;
  if(c.capMode)capMode=normalizeCapMode(c.capMode);
  if(c.borderMode)borderMode=c.borderMode;
  if(c.capStyle)capStyle=c.capStyle;
  if(c.winCondition)winCondition=c.winCondition;
  if(c.rankMetric)playerBarMetric=c.rankMetric;
  cheatEnabled=!!c.cheat;
  // 随机模式：再来一局同样在开局瞬间重新随机确定，整局不再改变
  if(capMode==='random')capMode=resolveRandomCap();
  if(borderMode==='random')borderMode=resolveRandomBorder();
  _colorNames=c.colorNames||null;
  const replayColors=Array.isArray(c.colors)?c.colors:null;
  // 恢复棋盘形状（随机/自定义棋盘靠它，否则「再来一局」会变回普通矩形）
  boardCells=c.cells||null;
  if(c.mode==='ai'){
    clearBoardDOM();
    location.hash='#game';
    resetRoundHistory();
    undoStack=[];
    size=c.size;cols=c.cols||c.size;
    maxPlayers=c.aiCount+1;
    _playerColors=normalizePlayerColors(replayColors,maxPlayers);
    aiAlgorithm=c.aiAlgorithm||'strategy';
    selectedPlayerColor=c.humanIdx;
    board=mkBoard(size,cols,boardCells);curPlayer=0;gameOver=false;isPaused=false;firstMovePos=null;
    document.getElementById('pauseBtn').textContent='暂停';
    gameMode='ai';
    aiPlayers=new Set();
    aiConfigs=c.aiConfigs?JSON.parse(JSON.stringify(c.aiConfigs)):{};
    for(let p=0;p<maxPlayers;p++){if(p!==c.humanIdx)aiPlayers.add(p)}
    syncAiGlobalsFromConfigs();
    aiThinking=false;
    eliminatedPlayers=new Set();
    gameHistory=[];
    chainStats={};explodeStats={};manualStats={};
    maxChainOverall={player:null,length:0};
    _liveRating=null;
    gameCount=(gameCount||0)+1;
    resetGameClock();   // 再来一局同样是新局
    recordHistory();
    renderBoard(true);
    show('game');
    document.body.style.background='';
    renderPlayerBar();
    if(aiPlayers.has(0))setTimeout(()=>triggerAI(),400);
  }else if(c.mode==='local'){
    clearBoardDOM();
    location.hash='#game';
    resetRoundHistory();
    undoStack=[];
    size=c.size;cols=c.cols||c.size;
    maxPlayers=c.maxPlayers;
    _playerColors=normalizePlayerColors(replayColors,maxPlayers);
    board=mkBoard(size,cols,boardCells);curPlayer=0;gameOver=false;isPaused=false;firstMovePos=null;
    document.getElementById('pauseBtn').textContent='暂停';
    gameMode='local';
    aiPlayers=new Set();
    aiConfigs={};
    aiThinking=false;
    syncAiGlobalsFromConfigs();
    eliminatedPlayers=new Set();
    gameHistory=[];
    chainStats={};explodeStats={};manualStats={};
    maxChainOverall={player:null,length:0};
    _liveRating=null;
    resetGameClock();   // 再来一局同样是新局
    recordHistory();
    renderBoard(true);
    show('game');
    document.body.style.background='';
    renderPlayerBar();
  }else if(c.mode==='eve'){
    clearBoardDOM();
    location.hash='#game';
    resetRoundHistory();
    undoStack=[];
    size=c.size;cols=c.cols||c.size;
    maxPlayers=c.maxPlayers||c.aiCount;
    _playerColors=normalizePlayerColors(replayColors,maxPlayers);
    board=mkBoard(size,cols,boardCells);curPlayer=0;gameOver=false;isPaused=false;firstMovePos=null;
    document.getElementById('pauseBtn').textContent='暂停';
    gameMode='eve';
    aiPlayers=new Set();
    aiConfigs={};
    for(let p=0;p<maxPlayers;p++){
      aiPlayers.add(p);
      aiConfigs[p]={algorithm:(c.aiConfigs[p]||{}).algorithm||'strategy',depth:(c.aiConfigs[p]||{}).depth||2,randomScale:(c.aiConfigs[p]||{}).randomScale??10};
    }
    syncAiGlobalsFromConfigs();
    aiThinking=false;
    eliminatedPlayers=new Set();
    gameHistory=[];
    chainStats={};explodeStats={};manualStats={};
    maxChainOverall={player:null,length:0};
    _liveRating=null;
    gameCount=(gameCount||0)+1;
    resetGameClock();   // 再来一局同样是新局
    recordHistory();
    renderBoard(true);
    show('game');
    document.body.style.background='';
    renderPlayerBar();
    if(aiPlayers.has(0))setTimeout(()=>triggerAI(),400);
  }
}

/// 长局溢出后 saved_game.json 只带内存中的最近一段，更早的回合在 round_data.json。
/// 继续游戏前把两段拼回去，否则恢复后的图表/回放会丢掉前半局。
async function mergeRoundHistoryIntoState(saved){
  if(!saved||!saved.savedHistory||!saved.maxPlayers)return;
  const mem=expandHistory(saved.savedHistory,saved.maxPlayers)||[];
  const want=Math.max(saved.historyRecordTotal||0, mem.length);
  if(want<=mem.length)return;
  let disk=[];
  try{disk=await tauriInvoke('load_round_history')}catch(e){}
  if(!Array.isArray(disk)||!disk.length){
    saved.historyRecordTotal=mem.length;
    return;
  }
  const need=want-mem.length;
  const prefix=disk.slice(0,Math.min(need,disk.length)).map(function(h,i){
    const m=Array.isArray(h.mv)?{x:h.mv[0],y:h.mv[1],player:h.mv[2],seed:h.mv[3]||0}:h.mv;
    return {...h,turn:i,mv:m||null};
  });
  const full=[...prefix,...mem].map(function(h,i){return {...h,turn:i}});
  saved.savedHistory=compactHistory(full,saved.maxPlayers);
  saved.historyRecordTotal=full.length;
}

// ─── 继续未完成的游戏 ───
async function continueGame(){
  let saved = await loadSavedGameState();
  if(!saved || !saved.board || !saved.size){
    try {
      const raw = localStorage.getItem('unfinishedGameState');
      if(raw) saved = JSON.parse(raw);
    } catch(e) {}
  }
  if(!saved || !saved.board || !saved.size){
    showMsg('未找到可继续的游戏记录','');
    return;
  }
  await mergeRoundHistoryIntoState(saved);
  // 消耗旧记录（清除 localStorage + 后端，标记历史记录为已用）
  let recordIdToDelete = null;
  try {
    const rawRec = localStorage.getItem('unfinishedGameRecord');
    if(rawRec){
      const rec = JSON.parse(rawRec);
      if(rec && rec.id) recordIdToDelete = rec.id;
    }
  } catch(e) {}
  clearSavedGameState();
  if(recordIdToDelete){
    tauriInvoke('delete_game_history_record', {recordId: recordIdToDelete}).catch(()=>{});
  }
  loadGameFromState(saved);
}

async function showSettlement(winner,colorNames,history){
  clearAiHint();
  updateCheatBtn();   // 对局结束后把顶栏的作弊按钮收起来
  updateFastFinishBtn();   // 对局结束后把「一键终局」收起来
    // 清理动态 settlement overlay（如果有残留）
  document.querySelectorAll('.settlement').forEach(e=>{if(e.id!=='pauseOverlay')e.remove()});
  clearSavedGameState();
  const fullHistory = await flushAndGetFullHistory();
  // 先落盘再渲染：后面任何一步（排名/图表/回放按钮）抛错都不该让这局记录丢掉。
  // 一键终局曾经因为保存挂在渲染之后而整条记录没写进历史列表。
  // 失败提示由 saveGameHistory 内部统一弹出，这里不重复
  await saveGameHistory(winner, undefined, undefined, undefined, fullHistory);
  const settleColors=normalizePlayerColors(_playerColors,maxPlayers);
  // 设置外框标题（放在玻璃框上方，作为页面固定标题）
  const titleEl = document.getElementById('chkOuterTitle');
  if(winner!==null&&winner!==undefined){
    // 名字可能来自局域网对端：色块用 DOM 建，名字走 textContent
    titleEl.textContent = '';
    const dot = document.createElement('span');
    dot.className = 'winner-color';
    dot.style.background = playerColor(winner,settleColors);
    titleEl.appendChild(dot);
    titleEl.appendChild(document.createTextNode(' ' + (colorNames?.[winner]||getPlayerLabel(winner)) + ' 获胜'));
  }else{
    titleEl.textContent = '对局统计';
  }
  // 渲染到 #checkout 页面（包 settlement 容器使 CSS 选择器生效）
  const prevPage = _originPage || 'welcome';
  const content = document.getElementById('checkoutContent');
  content.innerHTML = '<div class="settlement"><div class="settlement-inner" id="chkInner"></div></div>';
  const inner = document.getElementById('chkInner');
  // 排名列表
  let rankTitle=document.createElement('h4');
  rankTitle.style.cssText='margin:0 0 6px 0;font-size:.85rem;color:var(--text);text-align:center';
  rankTitle.textContent='最终排名';
  // 结算那一刻冻结本局用时，之后再进结算页数字也不会继续涨
  appendDurationLine(inner, freezeGameClock());
  renderExplodeHotspots(inner, explodeStats, size, cols, boardCells, manualStats);
  inner.appendChild(rankTitle);
  renderRankingList(inner, board, maxPlayers, eliminatedPlayers, colorNames||_colorNames||COLOR_NAMES, aiConfigs, winner, chainStats, fullHistory, null, null, null, null, eliminationRounds, null, settleColors);
  renderGameCharts(inner, fullHistory, {
    winner, colorNames, colors: settleColors, eliminated: eliminatedPlayers,
    chainStats, maxChain: maxChainOverall, showTitle: false, _noBack: true, _noGrid: true,
    // 联机局不给「再来一局」：房间状态在别人手里，重开要走房间流程
    onReplay: gameMode === 'lan' ? null : () => { Router.navigate(_originPage || 'welcome'); }
  });
  // 回放对局按钮
  if(hasReplayMoves(fullHistory)){
    const replayBtn = document.createElement('button');
    replayBtn.className = 'glass-btn primary';
    replayBtn.textContent = '▶ 回放对局';
    replayBtn.style.marginTop = '6px';
    replayBtn.onclick = () => {
      openReplay({
        size: size,
        cols: cols,
        cells: boardToCells(board),
        maxPlayers: maxPlayers,
        borderMode: borderMode || 'default',
        capMode: capMode || '4',
        capStyle: capStyle || 'one-two',
        winCondition: winCondition || 'last',
        gameCount: gameCount || 0,
        colorNames: _colorNames || colorNames || COLOR_NAMES,
        colors: settleColors,
        history: fullHistory,
      });
    };
    inner.appendChild(replayBtn);
  }
  // 返回主菜单按钮
  const homeBtn = document.createElement('button');
  homeBtn.className = 'glass-btn primary';
  homeBtn.textContent = '返回主菜单';
  homeBtn.style.marginTop = '6px';
  homeBtn.onclick = () => { if(gameMode==='lan'&&lanRole)lanLeaveRoom(); else Router.navigate('welcome'); };
  inner.appendChild(homeBtn);
  Router.navigate('checkout', prevPage);
}

function showHistoryDetail(r){
  const prevPage = 'history';
  const recColors=colorsOfRecord(r,r.playerCount||maxPlayers);
  // 设置外框标题
  const titleEl = document.getElementById('chkOuterTitle');
  if(r.winner!==null&&r.winner!==undefined){
    // 使用 DOM 方法避免 XSS：用户数据只通过 textContent 插入
    titleEl.innerHTML = '<span class="winner-color"></span> 获胜';
    const wSpan = titleEl.querySelector('.winner-color');
    if(wSpan) wSpan.style.background = playerColor(r.winner,recColors);
    const wName = document.createTextNode(r.colorNames?.[r.winner]||'玩家 '+(r.winner+1));
    titleEl.insertBefore(wName, titleEl.lastChild);
  }else{
    titleEl.textContent = '对局统计';
  }
  const content = document.getElementById('checkoutContent');
  content.innerHTML = '<div class="settlement"><div class="settlement-inner" id="chkHistoryInner"></div></div>';
  const inner = document.getElementById('chkHistoryInner');
  // 展开紧凑格式（若为旧版全量格式则原样返回）
  const historyData = expandHistory(r.history, r.playerCount||maxPlayers);
  if(!historyData||historyData.length<2){
    inner.innerHTML = '<p style="text-align:center;color:var(--dim);margin-top:12px">该记录无完整快照数据，无法展示图表</p>';
    Router.navigate('checkout', prevPage);
    return;
  }
  // 用记录中 playerCount 临时覆盖 maxPlayers 以复用统一渲染，不显示默认"返回主界面"
  const origMax = maxPlayers;
  const histPlayerCnt = r.playerCount || maxPlayers;
  maxPlayers = histPlayerCnt;
  // 排名列表（从最后一幕提取棋子数/点数）
  var rankingTitle=document.createElement('h4');
  rankingTitle.style.cssText='margin:0 0 6px 0;font-size:.85rem;color:var(--text);text-align:center';
  rankingTitle.textContent='最终排名';
  inner.appendChild(rankingTitle);
  var finalSnap={};
  if(historyData&&historyData.length>0){
    var lastTurn=historyData[historyData.length-1];
    if(lastTurn&&lastTurn.snapshot){
      for(var ps in lastTurn.snapshot){
        finalSnap[ps]=lastTurn.snapshot[ps];
      }
    }
  }
  // 判断被淘汰的玩家（最后一幕棋子数为0）
  var histEliminated=new Set();
  for(var pe=0;pe<histPlayerCnt;pe++){
    if(!finalSnap[String(pe)]||!finalSnap[String(pe)].pieces)histEliminated.add(pe);
  }
  // 回放必须用记录自己的淘汰顺序；传 null 而不是省略，
  // 否则会读到当前对局残留的全局 eliminationRounds（串味）
  renderRankingList(inner, [], histPlayerCnt, histEliminated, r.colorNames, r.aiConfigs||null, r.winner, r.chainStats, historyData, finalSnap, r.playerTypes, null, r.killedBy, r.eliminatedOrder||null, null, recColors);
  renderExplodeHotspots(inner, r.explodeStats, r.boardSize||size, r.boardCols||r.boardSize||cols, r.boardCells||null, r.manualStats);
  renderGameCharts(inner, historyData, {
    winner: r.winner, colorNames: r.colorNames, colors: recColors,
    chainStats: r.chainStats, maxChain: r.maxChain,
    showTitle: false, _noBack: true, _noGrid: true,
  });
  // 回放对局按钮（从记录中的落子数据重放）
  if(hasReplayMoves(historyData)){
    const replayBtn = document.createElement('button');
    replayBtn.className = 'glass-btn primary';
    replayBtn.textContent = '▶ 回放对局';
    replayBtn.onclick = () => {
      openReplay({
        size: r.boardSize || size,
        cols: r.boardCols || r.boardSize || size,
        cells: r.boardCells || null,
        maxPlayers: histPlayerCnt,
        borderMode: r.borderMode || 'default',
        capMode: r.capMode || '4',
        gameCount: r.gameCount || 0,
        colorNames: r.colorNames,
        colors: recColors,
        history: historyData,
      });
    };
    inner.appendChild(replayBtn);
  }
  // 添加"关闭"按钮（还原 maxPlayers）
  const closeBtn = document.createElement('button');
  closeBtn.className = 'glass-btn primary';
  closeBtn.textContent = '关闭';
  closeBtn.onclick = () => { maxPlayers = origMax; Router.back(); };
  inner.appendChild(closeBtn);
  Router.navigate('checkout', prevPage);
}

function showFullscreenChart(canvasId){
  let ctx=_chartCtx[canvasId];
  if(!ctx)return;
  // ---------- 创建全屏覆盖层 ----------
  let overlay=document.createElement('div');
  overlay.dataset.fschart='1';
  overlay.style.cssText='position:fixed;inset:0;z-index:2000;background:rgba(0,0,0,.93);display:flex;justify-content:center;align-items:center;padding:48px 20px 20px;animation:fadeIn .2s ease';
  // 压入一条虚拟历史，确保安卓侧滑/返回键触发 popstate 时先关闭预览（12 => 7,8,9）
  history.pushState(null,'');
  window._chartFsState=1;
  // 上方多留空间，避免图标紧贴边缘
  // overflow 不设 hidden，缩放后的内容可溢出显示
  let closeBtn=document.createElement('button');
  closeBtn.textContent='✕';
  closeBtn.style.cssText='position:fixed;top:16px;right:16px;z-index:2002;width:36px;height:36px;border-radius:50%;border:1px solid rgba(255,255,255,.15);background:rgba(0,0,0,.5);color:#fff;font-size:1.1rem;cursor:pointer;display:flex;align-items:center;justify-content:center;transition:.15s';
  closeBtn.onmouseover=()=>{closeBtn.style.background='rgba(255,255,255,.15)'};
  closeBtn.onmouseout=()=>{closeBtn.style.background='rgba(0,0,0,.5)'};
  // 容器：初始无 max 限制（transform 会让视觉尺寸变化）
  let container=document.createElement('div');
  container.style.cssText='display:flex;justify-content:center;align-items:center;transform-origin:center center';
  let bigCanvas=document.createElement('canvas');
  bigCanvas.style.cssText='max-width:90vw;max-height:90vh;border-radius:10px;box-shadow:0 8px 40px rgba(0,0,0,.5);cursor:grab;user-select:none;-webkit-user-select:none';
  bigCanvas.onclick=(e)=>e.stopPropagation();
  overlay.appendChild(container);
  container.appendChild(bigCanvas);
  overlay.appendChild(closeBtn);
  document.body.appendChild(overlay);

  // ----- 侧滑/触摸：阻止事件穿透到下层页面 -----
  let swipeStartX=null;
  overlay.addEventListener('touchstart',e=>{
    // 阻止 touch 事件穿透到下方页面
    e.stopPropagation();
    // 记录背景区域的触摸起点用于侧滑关闭检测
    if(e.target===overlay||e.target===closeBtn){
      swipeStartX=e.touches[0].clientX;
    }else{
      swipeStartX=null;
    }
  },{passive:true});

  overlay.addEventListener('touchmove',e=>{
    // 阻止 touch 事件穿透
    e.stopPropagation();
  },{passive:true});

  overlay.addEventListener('touchend',e=>{
    e.stopPropagation();
    // 检测水平侧滑关闭（背景区域或关闭按钮上的滑动）
    if(swipeStartX!==null){
      const endX=e.changedTouches[0].clientX;
      const dx=endX-swipeStartX;
      // 向右滑动超过 40px 视为侧滑关闭
      if(dx>40){
        closeFsOverlay();
      }
    }
    swipeStartX=null;
  },{passive:true});

  // ---------- 从数据重绘 ----------
  let baseW=0,baseH=0;
  setTimeout(()=>{
    let rect=bigCanvas.getBoundingClientRect();
    if(rect.width===0||rect.height===0)return;
    baseW=rect.width;baseH=rect.height;
    let dpr=window.devicePixelRatio||1;
    bigCanvas.width=baseW*dpr;
    bigCanvas.height=baseH*dpr;
    bigCanvas.style.width=baseW+'px';
    bigCanvas.style.height=baseH+'px';
    drawLineChart(bigCanvas,ctx.history,ctx.colorNames,ctx.colors,ctx.valueKey);
  },50);
  // ---------- 缩放 + 平移状态 ----------
  let scale=1,tx=0,ty=0;
  let isDragging=false;
  let dragStartX=0,dragStartY=0,panStartX=0,panStartY=0;
  let lastDist=0;
  function applyTransform(){
    container.style.transform=`translate(${tx}px,${ty}px) scale(${scale})`;
  }
  // ----- 统一关闭函数（清理所有事件监听） -----
  function closeFsOverlay(){
    document.removeEventListener('mousemove',onMouseMove);
    document.removeEventListener('mouseup',onMouseUp);
    if(overlay.parentNode)overlay.remove();
    // 弹回虚拟历史，并标记下次 popstate 跳过页面导航
    if(window._chartFsState){
      window._chartFsState=0;
      window._chartFsManualClose=1;  // 标记手动关闭，防止 popstate 误导航
      history.back();
    }
  }
  // ------- 鼠标拖拽平移（缩放后才可拖动） -------
  function onMouseDown(e){
    if(scale>1){
      isDragging=true;
      dragStartX=e.clientX;dragStartY=e.clientY;
      panStartX=tx;panStartY=ty;
      bigCanvas.style.cursor='grabbing';
    }
  }
  function onMouseMove(e){
    if(isDragging){
      tx=panStartX+(e.clientX-dragStartX);
      ty=panStartY+(e.clientY-dragStartY);
      applyTransform();
    }
  }
  function onMouseUp(){
    if(isDragging){
      isDragging=false;
      bigCanvas.style.cursor='grab';
    }
  }
  bigCanvas.addEventListener('mousedown',onMouseDown);
  document.addEventListener('mousemove',onMouseMove);
  document.addEventListener('mouseup',onMouseUp);
  // 背景点击或关闭按钮 -> 关闭
  overlay.onclick=function(e){
    if(e.target===overlay||e.target===closeBtn){
      closeFsOverlay();
    }
  };
  // ------- 双指缩放 + 单指平移（touch）-------
  bigCanvas.addEventListener('touchstart',e=>{
    e.preventDefault();
    if(e.touches.length===2){
      let dx=e.touches[0].clientX-e.touches[1].clientX;
      let dy=e.touches[0].clientY-e.touches[1].clientY;
      lastDist=Math.sqrt(dx*dx+dy*dy);
    }else if(e.touches.length===1&&scale>1){
      let t=e.touches[0];
      isDragging=true;
      dragStartX=t.clientX;dragStartY=t.clientY;
      panStartX=tx;panStartY=ty;
    }
  },{passive:false});
  bigCanvas.addEventListener('touchmove',e=>{
    e.preventDefault();
    if(e.touches.length===2){
      let dx=e.touches[0].clientX-e.touches[1].clientX;
      let dy=e.touches[0].clientY-e.touches[1].clientY;
      let dist=Math.sqrt(dx*dx+dy*dy);
      if(lastDist>0){
        let delta=dist/lastDist;
        scale=Math.max(0.5,Math.min(5,scale*delta));
        applyTransform();
      }
      lastDist=dist;
    }else if(e.touches.length===1&&isDragging&&scale>1){
      let t=e.touches[0];
      tx=panStartX+(t.clientX-dragStartX);
      ty=panStartY+(t.clientY-dragStartY);
      applyTransform();
    }
  },{passive:false});
  bigCanvas.addEventListener('touchend',e=>{
    e.preventDefault();
    lastDist=0;isDragging=false
  },{passive:false});
  // ------- 鼠标滚轮缩放 -------
  overlay.addEventListener('wheel',e=>{
    e.preventDefault();
    let newScale=Math.max(0.5,Math.min(5,scale+(e.deltaY>0?-0.1:0.1)));
    scale=newScale;
    applyTransform();
  },{passive:false});
}


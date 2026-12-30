/* ==================== LOCAL GAME ==================== */




// ─── 评估函数选择 ───
// 三种常驻选项：ML 模型 / 点数 / 棋子数。「手写规则」只在当前配置本来就是
// 手写时作为第 4 项出现 —— 旧存档里的手写 AI 不会被悄悄改成别的评估。
const EVAL_LABELS={ml:'ML 模型',points:'点数',pieces:'棋子数',handcraft:'手写规则'};
const EVAL_BASE=['ml','points','pieces'];
/** 从 AI 配置读评估函数（兼容只有 useMlEval 的旧配置 / 联机对端传来的旧格式） */
function evalKindOf(cfg){
  if(cfg&&typeof cfg.evalKind==='string'&&EVAL_LABELS[cfg.evalKind])return cfg.evalKind;
  return (cfg&&cfg.useMlEval===false)?'handcraft':'ml';
}
/** 写回评估函数：同时维护 useMlEval，旧代码与旧存档继续能用 */
function applyEvalKind(cfg,kind){
  if(!cfg)return;
  cfg.evalKind=kind;
  cfg.useMlEval=(kind==='ml');
}
/** 评估函数按钮组：按当前值渲染（手写只在需要时出现） */
function renderEvalToggle(box,current){
  if(!box)return;
  box.innerHTML='';
  const kinds=EVAL_BASE.slice();
  if(current==='handcraft')kinds.push('handcraft');
  for(const k of kinds){
    const b=document.createElement('button');
    b.type='button';b.className='tg-btn'+(k===current?' selected':'');
    b.dataset.value=k;b.textContent=EVAL_LABELS[k];
    b.onclick=function(){
      box.querySelectorAll('.tg-btn').forEach(function(x){x.classList.remove('selected')});
      this.classList.add('selected');
    };
    box.appendChild(b);
  }
}
/** 读按钮组当前选中的评估函数 */
function readEvalToggle(box,fallback){
  const sel=box?box.querySelector('.tg-btn.selected'):null;
  const v=sel?sel.dataset.value:'';
  return EVAL_LABELS[v]?v:(fallback||'ml');
}
/** 排名卡/详情里显示的评估函数名 */
function evalKindLabel(cfg){
  const k=evalKindOf(cfg);
  return k==='handcraft'?'手写评估':(k==='ml'?'ML评估':(k==='points'?'点数评估':'棋子数评估'));
}



function togglePause(){
  if(gameOver)return;
  if(gameMode==='lan'){showMsg('局域网对局不能暂停','');return;}
  isPaused=!isPaused;
  // 暂停期间不计入本局用时；继续时从此刻接着走
  if(isPaused)pauseGameClock(); else resumeGameClock();
  let btn=document.getElementById('pauseBtn');
  if(isPaused){
    btn.textContent='▶ 继续';
    showPauseOverlay();
  } else {
    btn.textContent='暂停';
    hidePauseOverlay();
    updateUndoBtn();
  }
}
async function showPauseOverlay(){
  let overlay=document.getElementById('pauseOverlay');
  // 先放加载占位，避免面板以空内容（深色背景）闪一下黑，
  // 数据（排名+图表）就绪后再替换
  let ps0=document.getElementById('pauseStats');
  let pc0=document.getElementById('pauseCharts');
  if(ps0)ps0.innerHTML='<div style="text-align:center;color:var(--dim);font-size:.82rem;padding:24px 0">正在加载统计…</div>';
  if(pc0)pc0.innerHTML='';
  overlay.style.display='flex';

  // 追加快照：从板面实时状态
  let liveSnap={};
  for(let p=0;p<maxPlayers;p++){
    let pieces=0,points=0;
    for(let r of board)for(let c of r)if(c.owner===p){pieces++;points+=c.count}
    liveSnap[p]={pieces,points};
  }
  let lastSnap=gameHistory.length>0?gameHistory[gameHistory.length-1].snapshot:{};
  let stale=false;
  for(let p=0;p<maxPlayers;p++){
    let old=lastSnap[String(p)],cur=liveSnap[String(p)];
    if(!old||old.pieces!==cur.pieces||old.points!==cur.points){stale=true;break}
  }
  if(stale||gameHistory.length===0){
    gameHistory.push({turn:gameHistory.length,snapshot:liveSnap});
  }

  // 刷盘获取完整历史
  const fullHistory=await flushAndGetFullHistory();

  // 排名列表
  let statsGrid=document.getElementById('pauseStats');
  statsGrid.innerHTML='';
  // 添加排名标题
  let rankTitle=document.createElement('h4');
  rankTitle.style.cssText='margin:0 0 6px 0;font-size:.85rem;color:var(--text);text-align:center';
  rankTitle.textContent='当前排名';
  // 暂停时用当前累计值（时钟已在此刻停表）
  appendDurationLine(statsGrid, clockNowMs());
  renderExplodeHotspots(statsGrid, explodeStats, size, cols, boardCells, manualStats);
  statsGrid.appendChild(rankTitle);
  renderRankingList(statsGrid, board, maxPlayers, eliminatedPlayers, _colorNames||COLOR_NAMES, aiConfigs, null, chainStats, fullHistory, null, null, curPlayer, null, eliminationRounds, null, _playerColors);
  // 图表区域
  let chartArea=document.getElementById('pauseCharts');
  chartArea.innerHTML='';
  renderGameCharts(chartArea,fullHistory,{
    colorNames:_colorNames||COLOR_NAMES,colors:normalizePlayerColors(_playerColors,maxPlayers),eliminated:eliminatedPlayers,
    _noBack:true,_noGrid:true
  });
  // 图表额外放进 chartArea（因为 pauseOverlay 布局分 stats 和 charts 两个容器）
  // 移动图表到 chartArea
  let chartBoxes=statsGrid.querySelectorAll('.chart-box');
  chartBoxes.forEach(b=>chartArea.appendChild(b));
  // 被动监听：ResizeObserver 替代 requestAnimationFrame 轮询
  chartBoxes.forEach(b=>{
    let cv=b.querySelector('canvas');
    if(cv&&cv.id&&_chartCtx[cv.id]){
      let ro=new ResizeObserver(()=>{
        let r=cv.getBoundingClientRect();
        if(r.width>0&&r.height>0){
          drawLineChart(cv,_chartCtx[cv.id].history,_chartCtx[cv.id].colorNames,_chartCtx[cv.id].colors,_chartCtx[cv.id].valueKey);
          ro.disconnect();
        }
      });
      ro.observe(cv);
    }
  });
}
/* ═══ 悔棋 ═══ */
function saveUndoState(){
  undoStack.push({
    board: cloneBoard(board),
    curPlayer: curPlayer,
    firstMovePos: firstMovePos,
    eliminatedPlayers: new Set(eliminatedPlayers),
    eliminationInfo: {...eliminationInfo},
    eliminationRounds: eliminationRounds.slice(),
    chainStats: JSON.parse(JSON.stringify(chainStats)),
    explodeStats: JSON.parse(JSON.stringify(explodeStats||{})),
    manualStats: JSON.parse(JSON.stringify(manualStats||{})),
    maxChainOverall: {...maxChainOverall},
    aiMove: null,  // AI 缓存走法，悔棋时无需重算
  });
  // 最多保留 50 步防止内存溢出
  if(undoStack.length>50)undoStack.shift();
  updateUndoBtn();
}
function undoLastMove(){
  if(gameMode==='lan'){showMsg('局域网对局不能悔棋','');return;}
  if(undoStack.length===0||gameOver||aiThinking||animating)return;

  // 悔棋一步就退到「上一位真人落子之前」。
  // 每项 undoStack 记录的是落子前的局面 + 该步的落子者（curPlayer）：
  // 如果弹出那一步是 AI 走的，说明退回去之后还是 AI 在等它自己落子，
  // 玩家会看到 AI 立刻又走一遍，等于没悔。所以继续往前退，直到轮到的
  // 是真人。整局没有真人（AI 斗蛐蛐）时只退一步 —— 否则会一路退到开局。
  let hasHuman=false;
  for(let p=0;p<maxPlayers;p++){ if(!aiPlayers.has(p)){ hasHuman=true; break; } }

  let state=undoStack.pop();
  let steps=1;
  if(hasHuman){
    while(state&&aiPlayers.has(state.curPlayer)&&undoStack.length>0){
      state=undoStack.pop();
      steps++;
    }
  }
  if(!state)return;

  board=state.board;
  curPlayer=state.curPlayer;
  firstMovePos=state.firstMovePos;
  eliminatedPlayers=state.eliminatedPlayers;
  eliminationInfo=state.eliminationInfo||{};
  eliminationRounds=state.eliminationRounds||[];
  chainStats=state.chainStats;
  explodeStats=state.explodeStats||{};
  manualStats=state.manualStats||{};
  maxChainOverall=state.maxChainOverall;
  // 移除 gameHistory 最后一条
  if(gameHistory.length>0)gameHistory.pop();
  renderBoard(true);
  renderPlayerBar();
  setBg(curPlayer);
  updateFastFinishBtn();
  updateUndoBtn();
  showMsg(steps>1?('已撤销 '+steps+' 步（退回到你的回合）'):'已撤销上一步','');
  // 如果当前轮到 AI 且有缓存走法，直接重放无需重算
  if(aiPlayers.has(curPlayer)&&!gameOver&&state.aiMove){
    replayAiMove(state.aiMove);
    return;
  }
  // 如果当前轮到 AI（无缓存），触发 AI
  if(aiPlayers.has(curPlayer)&&!gameOver)setTimeout(()=>triggerAI(),300);
}

/** 重放缓存 AI 走法（直接应用，节约 Rust 计算开销） */
async function replayAiMove(move){
  if(!move||move.length!==2)return;
  // 给用户反应时间，看清悔棋后的局面
  await sleep(300);
  let[x,y]=move;
  let el=cells?.[x]?.[y];
  if(el)addRipple(el);
  playClick();
  const rndSeed=(Math.floor(Math.random()*0x7fffffff))>>>0;
  let elim, killedBy, engWinner=null;
  try {
    let result=await tauriInvoke('process_move',{
      board:board,size:size,x:x,y:y,
      player:curPlayer,maxPlayers:maxPlayers,
      borderMode:borderMode,
      capMode:capMode,
      capStyle:capStyle,
      winCondition:winCondition,
      movesPlayed:movesPlayedNow(),
      seed:rndSeed
    });
    elim=await processClick(board,size,x,y,curPlayer,null,playerColor(curPlayer),result);
    board=result.board;
    killedBy=result.killedBy;
    elim=result.eliminated||[];
    engWinner=winnerFromEngine(result);
  }catch(e){
    elim=await processClick(board,size,x,y,curPlayer,null,playerColor(curPlayer));
  }
  handleEliminations(elim, killedBy, curPlayer);
  recordHistory({x:x,y:y,player:curPlayer,seed:rndSeed});
  renderBoard(true);
  let alive=[];
  for(let p=0;p<maxPlayers;p++){
    if(eliminatedPlayers.has(p))continue;
    alive.push(p);
  }
  // 引擎已按 winCondition 判过：棋子/点数碾压时场上还有别人的棋子
  if(engWinner!==null||alive.length<=1){
    gameOver=true;
    playGameOver();
    showSettlement(engWinner!==null?engWinner:alive[0],_colorNames||COLOR_NAMES,gameHistory);
    return;
  }
  let idx=alive.indexOf(curPlayer);
  if(idx<0)idx=0;
  curPlayer=alive[(idx+1)%alive.length];
  renderPlayerBar();
  setBg(curPlayer);
  updateFastFinishBtn();
  if(aiPlayers.has(curPlayer)&&!gameOver)setTimeout(()=>triggerAI(),400);
}
function updateUndoBtn(){
  let btn=document.getElementById('undoBtn');
  if(btn)btn.disabled=undoStack.length===0||gameOver||aiThinking;
}
function hidePauseOverlay(){
  let overlay=document.getElementById('pauseOverlay');
  overlay.style.display='none';
  // 清理图表 DOM 释放内存
  document.getElementById('pauseStats').innerHTML='';
  document.getElementById('pauseCharts').innerHTML='';
  // 回收 Canvas 资源
  ['pauseChartPieces','pauseChartPoints'].forEach(id=>{
    let el=document.getElementById(id);
    if(el){el.width=0;el.height=0}
  });
}
function resumeGame(){
  isPaused=false;
  resumeGameClock();   // 暂停期间的时间不算进本局
  document.getElementById('pauseBtn').textContent='暂停';
  hidePauseOverlay();
  updateUndoBtn();
  // 如果是 AI 回合，继续触发 AI
  if(aiPlayers.has(curPlayer)&&!gameOver)setTimeout(()=>triggerAI(),300);
}
async function endGameNow(){
  // 关闭暂停覆盖层
  hidePauseOverlay();
  isPaused=false;
  clearSavedGameState();
  if(gameOver){
    exitGame();
    return;
  }
  // 统计存活人数
  let survivorCount = 0;
  for(let p=0;p<maxPlayers;p++){
    if(!eliminatedPlayers.has(p) && hasPieces(p, board)){
      survivorCount++;
    }
  }
  if(survivorCount >= 2){
    // 2+ 存活 → 保存未完成记录，退回主菜单
    await saveUnfinishedGameHistory();
    gameOver = true;
    exitGame();
    return;
  }
  // 仅 1 人存活 → 正常结束，结算
  gameOver=true;
  updateUndoBtn();
  let bestP = 0, bestCnt = -1;
  for(let p=0;p<maxPlayers;p++){
    if(eliminatedPlayers.has(p))continue;
    let cnt=0;
    for(let r of board)for(let c of r)if(c.owner===p)cnt++;
    if(cnt>bestCnt){bestCnt=cnt;bestP=p}
  }
  recordHistory();
  playGameOver();
  const fullHistory = await flushAndGetFullHistory();
  showSettlement(bestCnt>0?bestP:null, _colorNames||COLOR_NAMES, fullHistory);
}

async function animateBoardDiff(oldBoard, newBoard, sz){
  // 对比老棋盘和新棋盘，找出变化的格子逐个展示爆炸动画
  let changed=[];
  for(let i=0;i<sz;i++)for(let j=0;j<sz;j++){
    let o=oldBoard[i][j],n=newBoard[i][j];
    if(o.owner!==null&&(n.owner===null||n.count<o.count||n.owner!==o.owner)){
      changed.push([i,j]);
    }
  }
  if(changed.length===0){renderBoard(true);return}
  for(let[cx,cy]of changed){
    renderBoard(true);
    let el=cells?.[cx]?.[cy];
    if(el)el.classList.add('explode');
    await sleep(180);
    if(el)el.classList.remove('explode');
  }
  renderBoard(true);
}

async function localClick(x,y,seedOverride){
  if(gameOver||aiThinking||isPaused||animating)return;
  // seedOverride 非空 = 这一手来自局域网对端（含房主算好的 AI 落子）。
  // 远端来的落子已经由发起端判定过合法性，这里不能再按「轮到 AI 就挡」处理，
  // 否则客户端会把房主发来的 AI 着法静默吞掉，棋盘从此停在原地。
  const fromRemote = seedOverride != null;
  // AI 首子由玩家放置：轮到 AI 且 AI 无棋子时，人类可点击为空 AI 放置首子
  if(!fromRemote && aiPlayers.has(curPlayer) && hasPieces(curPlayer,board)){
    showMsg('轮到 AI 思考，请等待', '');
    return;
  }
  if(aiPlayers.has(curPlayer) && !hasPieces(curPlayer,board)){
    // AI 无棋子：人类点击为空 AI 放置首子
    let c=board[x][y];
    if(c.owner!==null){showMsg('该位置已有棋子','');return}
    if(isInRestrictedZone(x,y,board)){
      showMsg('这里离已有棋子太近，换个位置','');return
    }
    saveUndoState();
    playClick();
    const clickEl=cells?.[x]?.[y];
    if(clickEl)addRipple(clickEl);
    // 联机下这一手可能来自远端：必须沿用对端的 seed，否则两端的爆炸随机不同
    const rndSeed=seedOverride!=null?seedOverride:((Math.floor(Math.random()*0x7fffffff))>>>0);
    let elim, killedBy, engWinner=null;
    try {
      let result=await tauriInvoke('process_move',{
        board:board,size:size,x:x,y:y,
        player:curPlayer,maxPlayers:maxPlayers,
        borderMode:borderMode,
        capMode:capMode,
        capStyle:capStyle,
        winCondition:winCondition,
        movesPlayed:movesPlayedNow(),
        seed:rndSeed
      });
      elim=await processClick(board,size,x,y,curPlayer,'explode',playerColor(curPlayer),result);
      board=result.board;
      killedBy=result.killedBy;
      elim=result.eliminated||[];
      engWinner=winnerFromEngine(result);
    }catch(e){
      elim=await processClick(board,size,x,y,curPlayer,'explode',playerColor(curPlayer));
    }
    handleEliminations(elim, killedBy, curPlayer);
    recordHistory({x:x,y:y,player:curPlayer,seed:rndSeed});
    // 联机：给 AI 放首子这一手也要广播；远端来的（seedOverride 非空）不再回发
    if(gameMode==='lan'&&lanRole==='host'&&seedOverride==null)lanSendMove(x,y,rndSeed);
    renderBoard(true);
    let alive=[];
    for(let p=0;p<maxPlayers;p++){
      if(eliminatedPlayers.has(p))continue;
      alive.push(p);
    }
    // 引擎已按 winCondition 判过：棋子/点数碾压时场上还有别人的棋子
    if(engWinner!==null||alive.length<=1){
      gameOver=true;
      playGameOver();
      showSettlement(engWinner!==null?engWinner:alive[0],_colorNames||COLOR_NAMES,gameHistory);
      return;
    }
    let idx=alive.indexOf(curPlayer);
    if(idx<0)idx=0;
    curPlayer=alive[(idx+1)%alive.length];
    renderPlayerBar();
    setBg(curPlayer);
    updateFastFinishBtn();
    if(aiPlayers.has(curPlayer)&&!gameOver)setTimeout(()=>triggerAI(),400);
    return;
  }
  saveUndoState();
  let c=board[x][y];
  let mine=hasPieces(curPlayer,board);
  if(mine){
    if(c.owner!==curPlayer){showMsg('只能点击自己的棋子','');return}
  }else{
    if(c.owner!==null){showMsg('不能抢占别人的格子','');return}
    if(isInRestrictedZone(x,y,board)){
      showMsg('这里离已有棋子太近，换个位置','');return
    }
  }
  playClick();
  // 落子波纹视觉反馈
  const clickEl=cells?.[x]?.[y];
  if(clickEl)addRipple(clickEl);
  const rndSeed=seedOverride!=null?seedOverride:((Math.floor(Math.random()*0x7fffffff))>>>0);
  let elim, killedBy, engWinner=null;
  try {
    let result=await tauriInvoke('process_move',{
      board:board,size:size,x:x,y:y,
      player:curPlayer,maxPlayers:maxPlayers,
      borderMode:borderMode,
      capMode:capMode,
      capStyle:capStyle,
      winCondition:winCondition,
      movesPlayed:movesPlayedNow(),
      seed:rndSeed
    });
    elim=await processClick(board,size,x,y,curPlayer,'explode',playerColor(curPlayer),result);
    board=result.board;
    killedBy=result.killedBy;
    elim=result.eliminated||[];
    engWinner=winnerFromEngine(result);
  }catch(e){
    elim=await processClick(board,size,x,y,curPlayer,'explode',playerColor(curPlayer));
  }
  handleEliminations(elim, killedBy, curPlayer);
  recordHistory({x:x,y:y,player:curPlayer,seed:rndSeed});
  // 联机：本地落子广播给其他设备；远端落子（seedOverride 非空）不再回发
  if(gameMode==='lan'&&seedOverride==null)lanSendMove(x,y,rndSeed);
  renderBoard(true);
  let alive=[];
  for(let p=0;p<maxPlayers;p++){
    if(eliminatedPlayers.has(p))continue;
    alive.push(p);
  }
  // 引擎已按 winCondition 判过：棋子/点数碾压时场上还有别人的棋子
  if(engWinner!==null||alive.length<=1){
    gameOver=true;
    playGameOver();
    showSettlement(engWinner!==null?engWinner:alive[0],_colorNames||COLOR_NAMES,gameHistory);
    return;
  }
  let idx=alive.indexOf(curPlayer);
  if(idx<0)idx=0;
  curPlayer=alive[(idx+1)%alive.length];
  renderPlayerBar();
  setBg(curPlayer);
  updateFastFinishBtn();
  if(aiPlayers.has(curPlayer)&&!gameOver)setTimeout(()=>triggerAI(),400);
}


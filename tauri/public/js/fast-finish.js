/* ═══════ 一键终局（场上只剩 AI 时快速结算） ═══════ */
function allAliveAreAI(){
  let aliveCnt=0;
  for(let p=0;p<maxPlayers;p++){
    if(eliminatedPlayers.has(p))continue;
    aliveCnt++;
    if(!aiPlayers.has(p))return false;
  }
  return aliveCnt>=2;
}
function updateFastFinishBtn(){
  updateAiHelpBtn();
  const btn=document.getElementById('fastFinishBtn');
  if(!btn)return;
  // 联机禁用「一键终局」：它在本机模拟到终局，对端收不到，会直接分叉
  const show=!gameOver&&!fastFinishing&&!animating&&gameMode!=='lan'&&
    allAliveAreAI()&&typeof board!=='undefined'&&board.length>0;
  btn.style.display=show?'inline-block':'none';
}
function showFastFinishOverlay(show){
  const ov=document.getElementById('fastFinishOverlay');
  if(ov)ov.style.display=show?'flex':'none';
}
function confirmFastFinish(){
  if(animating){showMsg('AI 正在落子，等动画结束再试','');return;}
  openModal('fastFinishConfirm');
}
async function fastFinish(){
  if(gameOver||fastFinishing)return;
  if(animating){showMsg('AI 正在落子，等动画结束再试','');return;}
  // 作废正在等待的 AI 回合：否则它返回后会继续改写 board/gameHistory，
  // 造成模拟段和真实段落交错，回放/图表/结算互相对不上。
  _aiTurnToken++;
  fastFinishing=true;
  aiThinking=true;         // 拦截排队的 setTimeout(triggerAI) 与人类点击
  isPaused=true;           // 暂停游戏状态，后台棋盘不再继续
  clearAiHint();
  showFastFinishOverlay(true);
  updateFastFinishBtn();
  // 配置要给「所有未淘汰的 AI」，不能只给已经有棋子的：
  // 还没落首子的 AI 也在场上，模拟里会轮到它，漏配就会退回默认策略
  const alive=[];
  for(let p=0;p<maxPlayers;p++){if(!eliminatedPlayers.has(p))alive.push(p);}
  const cfgArg={};
  for(const p of alive){
    const ac=aiConfigs[p]||{};
    cfgArg[p]={algorithm:ac.algorithm||aiAlgorithm,depth:ac.depth||aiDepth,randomScale:(ac.randomScale??10),evalKind:evalKindOf(ac)};
  }
  const prevEliminated=new Set(eliminatedPlayers);
  const prevRounds=eliminationRounds.map(function(r){return r.slice()});
  const prevElimInfo={...eliminationInfo};
  const prevChainStats=JSON.parse(JSON.stringify(chainStats||{}));
  const prevMaxChain=maxChainOverall?{...maxChainOverall}:{player:null,length:0};
  try{
    const r=await tauriInvoke('simulate_to_end',{
      board:board,size:size,maxPlayers:maxPlayers,
      curPlayer:curPlayer,
      eliminated:[...eliminatedPlayers],
      borderMode:borderMode,
      capMode:capMode,
      // 规则必须与真实落子一致：漏传这两项时 two-one 会在第一次 5 级爆炸处分叉，
      // 回放重算出来的局面和模拟结果对不上
      capStyle:capStyle,
      winCondition:winCondition,
      firstMovePos:firstMovePos,
      gameCount:gameCount,
      // simulate_to_end 在每步落子后判胜；movesPlayedNow() 含初始快照，
      // 这里减 1 才是“开始模拟前真正落下的手数”，与正常对局口径一致。
      movesPlayed:Math.max(0,movesPlayedNow()-1),
      aiConfigs:cfgArg
    });
    board=r.board;
    const simElim=r.eliminatedOrder||[];
    eliminatedPlayers=new Set(simElim);
    // 保留真实落子步骤，追加模拟步骤（带每步落子 mv，供回放使用）
    // rating 由引擎逐步骤同步补算（结算评分曲线要画满整局），必须原样带过来
    const simHist=(r.history||[]).map(function(h){
      const rec={turn:h.turn,snapshot:h.snapshot,mv:h.mv?{x:h.mv[0],y:h.mv[1],player:h.mv[2],seed:h.mv[3]||0}:null,rating:Array.isArray(h.rating)?h.rating:null};
      if(h.finalClear!==undefined&&h.finalClear!==null)rec.finalClear=h.finalClear;
      return rec;
    });
    // 模拟段每一手也是一次手动加点：补记到格子上（真实段已在 processClick 里记过）
    for(const h of simHist){ if(h.mv) bumpManualStat(h.mv.x,h.mv.y); }
    const baseTurn=gameHistory.length;
    gameHistory=[...gameHistory,...simHist.map(function(h){return {...h,turn:baseTurn+h.turn}})];
    historyRecordTotal+=simHist.length;
    // 保留真实段落已有的连爆/淘汰信息，再合并模拟段；否则结算/图表只统计后半局。
    const mergedChain=prevChainStats;
    for(const [pid,st] of Object.entries(r.chainStats||{})){
      const cur=mergedChain[pid]||{triggered:0,maxChain:0};
      cur.triggered=(cur.triggered||0)+(st.triggered||0);
      cur.maxChain=Math.max(cur.maxChain||0,st.maxChain||0);
      mergedChain[pid]=cur;
    }
    chainStats=mergedChain;
    const mergedExplode=Object.assign({},explodeStats||{});
    for(const [cellKey,cnt] of Object.entries(r.explodeCounts||{})){
      mergedExplode[cellKey]=(mergedExplode[cellKey]||0)+(Number(cnt)||0);
    }
    explodeStats=mergedExplode;
    const simMax=r.maxChain||{player:null,length:0};
    maxChainOverall=simMax.length>prevMaxChain.length?simMax:prevMaxChain;
    eliminationRounds=prevRounds;
    const newElims=simElim.filter(function(p){return !prevEliminated.has(p)});
    if(newElims.length)eliminationRounds.push(newElims);
    eliminationInfo={...prevElimInfo};
    for(const kb of (r.killedBy||[])){
      if(eliminationInfo[kb[0]]===undefined||eliminationInfo[kb[0]]===null)eliminationInfo[kb[0]]=kb[1];
    }
    // 真实段落最后几步的评分可能还在异步队列里；不等它跑完就 flush，
    // 图表会缺掉真实段落末尾的点，看起来和回放/终局结果对不上。
    await waitForRatingIdle();
    gameOver=true;
    isPaused=false;
    aiThinking=false;
    fastFinishing=false;
    renderBoard(true);
    renderPlayerBar();
    showFastFinishOverlay(false);
    showSettlement(r.winner,_colorNames||COLOR_NAMES,gameHistory);
  }catch(e){
    logWarn('simulate_to_end failed:',e);
    isPaused=false;
    aiThinking=false;
    fastFinishing=false;
    showFastFinishOverlay(false);
    showMsg('终局计算失败：'+e,'error');
    updateFastFinishBtn();
    // 刚才被作废的 AI 回合要接回来，否则失败后轮到 AI 会卡住
    if(!gameOver&&aiPlayers.has(curPlayer))setTimeout(()=>triggerAI(),400);
  }
}

// ── AI 思考计时：长考时让用户知道还要等多久 ──
// 计时器自己检测 aiThinking 归零后停表，不必在每个 aiThinking=false 处插桩。
let _aiTimer=null;
function startAiWaitHint(){
  stopAiWaitHint();
  const el=document.getElementById('msg');
  if(!el)return;
  showMsg('AI 思考中…','');            // 只播报这一次
  el.setAttribute('aria-live','off');   // 计时数字静默更新，否则读屏每秒重复播报
  const t0=Date.now();
  _aiTimer=setInterval(()=>{
    if(!aiThinking){stopAiWaitHint();return;}
    el.textContent='AI 思考中… '+((Date.now()-t0)/1000).toFixed(0)+'s';
  },500);
}
function stopAiWaitHint(){
  if(_aiTimer){clearInterval(_aiTimer);_aiTimer=null;}
}

async function triggerAI(){
  if(gameOver||aiThinking||isPaused||animating||fastFinishing)return;
  if(!aiPlayers.has(curPlayer))return;
  // 联机：AI 只在房主那一台设备上算，落子再广播给其他人。
  // 客户端要是也跑一遍，会各自算出不同的着法，棋盘立刻分叉。
  if(gameMode==='lan' && lanRole!=='host')return;
  // AI 首子由玩家放置：AI 无棋子时，由玩家点击落子
  if(!hasPieces(curPlayer,board)){
    const who=(window._colorNames&&window._colorNames[curPlayer])||('AI '+(curPlayer+1));
    if(gameMode==='lan'){
      showMsg('请为 '+who+' 落下首子（房主点任意空位）', 'hint');
    }else{
      showMsg('请为 '+who+' 落下首子，点击空位置', 'hint');
    }
    return;
  }
  const turnToken=++_aiTurnToken;
  saveUndoState();
  aiThinking=true;
  startAiWaitHint();
  updateFastFinishBtn();
  await sleep(50);
  if(turnToken!==_aiTurnToken)return;
  let move;
  // 获取当前 AI 的配置（eve 模式用 per-AI config，其他模式用全局配置）
  let alg = aiConfigs[curPlayer] ? aiConfigs[curPlayer].algorithm : aiAlgorithm;
  let dep = aiConfigs[curPlayer] ? aiConfigs[curPlayer].depth : aiDepth;
  let randomScale = aiConfigs[curPlayer] ? (aiConfigs[curPlayer].randomScale ?? 10) : 10;
  let evalKind = evalKindOf(aiConfigs[curPlayer]);
  // 所有算法统一走 Rust 引擎
  let cmd;
  if(alg==='pvs'){cmd='ai_move_v2';}
  else if(alg==='alphabeta'){cmd='ai_move';}
  else{cmd='ai_move_strategy';}
  const args = {
    board: board,
    size: size,
    player: curPlayer,
    depth: dep,
    eliminated: [...eliminatedPlayers],
    maxPlayers: maxPlayers,
    borderMode: borderMode,
    capMode: capMode,
    gameCount: gameCount,
    firstMovePos: firstMovePos,
    randomScale: randomScale,
    evalKind: evalKind,
    capStyle: capStyle,
  };
  if(alg==='pvs')args.algorithm=alg;
  try {
    const result = await tauriInvoke(cmd, args);
    if(turnToken!==_aiTurnToken)return;
    if (result && result.length === 2) {
      move = [result[0], result[1]];
    }
  } catch(e) {
    if(turnToken!==_aiTurnToken)return;
    logWarn('AI move failed:', e);
  }
  // 缓存 AI 走法到 undo 栈顶，悔棋时直接重放无需重算
  if(undoStack.length>0)undoStack[undoStack.length-1].aiMove=move;
  if(!move){
    showMsg(`${_colorNames?.[curPlayer]||'AI '+(curPlayer+1)} 无合法落子，跳过`,'error');
    aiThinking=false;
    let alive=[];
    for(let p=0;p<maxPlayers;p++){if(!eliminatedPlayers.has(p))alive.push(p);}
    if(alive.length<=1){
      if(alive.length===1){gameOver=true;playGameOver();showSettlement(alive[0],_colorNames||COLOR_NAMES,gameHistory);}
      return;
    }
    let idx=alive.indexOf(curPlayer);
    if(idx<0)idx=0;
    curPlayer=alive[(idx+1)%alive.length];
    renderPlayerBar();setBg(curPlayer);
    updateFastFinishBtn();
    if(aiPlayers.has(curPlayer)&&!gameOver)setTimeout(()=>triggerAI(),400);
    return;
  }
  let[x,y]=move;
  let el=cells[x][y];
  if(el)el.style.background='rgba(255,255,255,.15)';
  await new Promise(r=>setTimeout(r,350));
  if(el)el.style.background='';
  if(turnToken!==_aiTurnToken)return;
  aiThinking=false;
  updateFastFinishBtn();
  let c=board[x][y];
  if(c.owner!==null&&c.owner!==curPlayer){return}
  // AI 落子也显示波纹
  const aiClickEl=cells?.[x]?.[y];
  if(aiClickEl)addRipple(aiClickEl);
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
  // 联机：AI 的落子也要广播，否则其他端的棋盘停在这一步。
  // curPlayer 还没推进，正好是 AI 的座位号；seed 由房主生成后原样下发。
  if(gameMode==='lan'&&lanRole==='host')lanSendMove(x,y,rndSeed);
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


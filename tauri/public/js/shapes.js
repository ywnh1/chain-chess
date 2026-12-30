// ─── 棋盘形状（开局页） ───
// 正方形走原来的尺寸按钮；长方形在这里选行/列；自定义跳形状编辑器页面。
function currentShapeMode(){
  // 注意用 getSelStr：getSel 是数字版，对 'square' 这种值取 parseInt 会得到 NaN
  const v=getSelStr('shapeModeGroup');
  return (v==='rect'||v==='custom'||v==='random')?v:'square';
}

/* ═══════ 随机棋盘 ═══════
 * 按人数挑一个大小合适的棋盘，再挖成连通的异形。
 * 生成结果必须满足两件事：
 *   1) 可用格连通 —— 断开的区域等于死棋，对局没法展开
 *   2) 可用格数折算的人数上限 ≥ 当前人数 —— 否则开局就有一半人没地方落子
 * 随机挖法：先挖贴边/贴角的矩形块（天然形成 L / U / 口 这类形状），
 * 再撒几个散点。每挖一次都校验上面两条，不合格就回滚。 */
let _randomShapeCache={cnt:0,board:null};

function randomBoardSize(cnt){
  // 与 getMaxPlayersByArea 的分档对齐，并留出挖洞后仍够用的余量
  if(cnt<=2)return 6;
  if(cnt<=4)return 7;
  if(cnt<=6)return 9;
  return 11;
}

// 连通性检查：从第一个可用格出发，能否走遍所有可用格
function isConnectedCells(cells){
  const rows=cells.length,cols=cells[0]?cells[0].length:0;
  let start=null,total=0;
  for(let i=0;i<rows;i++)for(let j=0;j<cols;j++)if(cells[i][j]==='1'){total++;if(!start)start=[i,j]}
  if(!start)return false;
  const seen=new Set([start[0]*cols+start[1]]);
  const q=[start];
  while(q.length){
    const [i,j]=q.pop();
    const nb=[[i-1,j],[i+1,j],[i,j-1],[i,j+1]];
    for(const [ni,nj] of nb){
      if(ni<0||nj<0||ni>=rows||nj>=cols)continue;
      if(cells[ni][nj]!=='1')continue;
      const k=ni*cols+nj;
      if(seen.has(k))continue;
      seen.add(k);q.push([ni,nj]);
    }
  }
  return seen.size===total;
}

function countOpenCells(cells){
  let n=0;
  for(const row of cells)for(const c of row)if(c==='1')n++;
  return n;
}

// 生成一块随机异形棋盘。force=true 时忽略缓存，重新生成（点「开始游戏」时用）
function makeRandomShape(cnt,force){
  if(!force&&_randomShapeCache.cnt===cnt&&_randomShapeCache.board)return _randomShapeCache.board;
  const need=Math.max(12,cnt*6);        // 每人至少 6 个可用格，否则挤成一团
  let best=null;
  for(let attempt=0;attempt<40;attempt++){
    const size=randomBoardSize(cnt);
    const cells=Array.from({length:size},()=>Array(size).fill('1'));
    const area=size*size;
    const keepTarget=Math.max(need,Math.floor(area*(0.6+Math.random()*0.25)));
    let open=area;

    const tryCarve=(i,j)=>{
      if(cells[i][j]!=='1')return false;
      cells[i][j]='0';
      const left=open-1;
      if(left<keepTarget||left<need){cells[i][j]='1';return false}
      if(!isConnectedCells(cells)){cells[i][j]='1';return false}
      open=left;return true;
    };

    // 1) 挖 2~4 个贴角或贴边的矩形块
    const blocks=2+Math.floor(Math.random()*3);
    for(let b=0;b<blocks;b++){
      const h=1+Math.floor(Math.random()*Math.max(1,Math.floor(size/3)));
      const w=1+Math.floor(Math.random()*Math.max(1,Math.floor(size/3)));
      const i0=Math.random()<0.5?0:size-h;
      const j0=Math.random()<0.5?0:size-w;
      for(let i=i0;i<i0+h;i++)for(let j=j0;j<j0+w;j++){
        if(open<=keepTarget)break;
        tryCarve(i,j);
      }
    }
    // 2) 散点：随机再抠掉几个边角格，形状不会太规整
    const dots=Math.floor(size*size*0.04);
    for(let k=0;k<dots;k++){
      if(open<=keepTarget)break;
      const i=Math.floor(Math.random()*size),j=Math.floor(Math.random()*size);
      const nearEdge=(i===0||j===0||i===size-1||j===size-1);
      if(nearEdge)tryCarve(i,j);
    }

    const board={rows:size,cols:size,cells:cells.map(r=>r.join(''))};
    if(getMaxPlayersByArea(open)>=cnt&&isConnectedCells(cells)){
      best=board;
      break;
    }
    if(!best&&getMaxPlayersByArea(open)>=cnt)best=board;
  }
  if(!best){
    // 极端情况兜底：整盘可用，至少保证能开局
    const size=randomBoardSize(cnt);
    best={rows:size,cols:size,cells:Array.from({length:size},()=>'1'.repeat(size))};
  }
  _randomShapeCache={cnt,board:best};
  return best;
}
function fillRectSizeSelects(){
  [['rectRows',size||7],['rectCols',cols||7]].forEach(function(p){
    const el=document.getElementById(p[0]);
    if(!el)return;
    if(!el.options.length){
      for(let v=5;v<=19;v++){
        const o=document.createElement('option');
        o.value=String(v);o.textContent=String(v);
        el.appendChild(o);
      }
    }
    if(!el.value)el.value=String(p[1]);
  });
}
// 读出当前选中的棋盘尺寸（长方形走行/列选择器，其余按正方形）
function readSetupBoard(){
  const mode=currentShapeMode();
  if(mode==='random'){
    // 用当前人数生成（带缓存，setup 页反复调用不会抖动）；
    // 真正开局时 startUnifiedGame 会强制重新生成一次
    const cnt=getSel('setupPlayersGroup')||2;
    return makeRandomShape(cnt,false);
  }
  if(mode==='custom'){
    const rec=getActiveCustomBoard();
    if(rec)return {rows:rec.rows,cols:rec.cols,cells:rec.cells};
    const s=getSel('setupSizeGrid')||7;   // 一块都还没建：退回正方形，别让开局卡住
    return {rows:s,cols:s,cells:null};
  }
  if(mode==='rect'){
    fillRectSizeSelects();
    const rr=document.getElementById('rectRows'), cc=document.getElementById('rectCols');
    const r=parseInt(rr&&rr.value,10)||7;
    const c=parseInt(cc&&cc.value,10)||7;
    return {rows:r,cols:c,cells:null};
  }
  const s=getSel('setupSizeGrid')||7;
  return {rows:s,cols:s,cells:null};
}
// 形状切换：显示对应的尺寸控件
// jumpToEditor：只有用户亲手点「自定义」才跳编辑器。
// 初始化时不能跳 —— 否则从编辑器返回开局页又会被弹回去，永远退不出来。
function applyShapeMode(jumpToEditor){
  const mode=currentShapeMode();
  const sq=document.getElementById('squareSizeRow');
  const rc=document.getElementById('rectSizeRow');
  const rr=document.getElementById('randomShapeRow');
  // 只有正方形才显示那排尺寸按钮；长方形走行/列选择器；自定义与随机都不显示
  if(sq)sq.style.display=(mode==='square')?'':'none';
  if(rc)rc.style.display=(mode==='rect')?'':'none';
  if(rr)rr.style.display=(mode==='random')?'block':'none';
  if(mode==='random'){
    const hint=document.getElementById('randomShapeHint');
    const cnt=getSel('setupPlayersGroup')||2;
    const b=makeRandomShape(cnt,false);
    if(hint)hint.textContent='按当前 '+cnt+' 人生成：'+b.rows+'×'+b.cols+'，'
      +countOpenCells(b.cells)+' 个可用格（每次点「开始游戏」都会重新随机）。';
  }
  const cbr=document.getElementById('customBoardRow');
  if(cbr)cbr.style.display=(mode==='custom')?'flex':'none';
  if(mode==='custom')renderCustomBoardList();
  // 形状变化可能影响边界/阈值的兼容性（如降级 + 3/5 级互斥），刷新一次按钮状态
  if(typeof updateModeConflictUI==='function')updateModeConflictUI();
  if(mode==='custom'&&jumpToEditor){
    // 点「自定义」进来 = 编辑当前选中的那块；一块都没有就走新建
    const a=getActiveCustomBoard();
    openBoardEditor(a?a.id:null);
    return;
  }
  setupLobbySync();
}
// 进入开局页时初始化形状选择（默认正方形）
function initShapeMode(){
  fillRectSizeSelects();
  // 自定义棋盘栏目的三个按钮：都走 openBoardEditor / deleteCustomBoard，
  // 只在「自定义」形状下可见，但绑定一次即可（板块常驻 DOM）
  const nb=document.getElementById('customBoardNewBtn');
  if(nb)nb.onclick=function(){openBoardEditor(null)};
  const eb=document.getElementById('customBoardEditBtn');
  if(eb)eb.onclick=function(){
    const a=getActiveCustomBoard();
    if(!a){openBoardEditor(null);return;}
    openBoardEditor(a.id);
  };
  const db=document.getElementById('customBoardDelBtn');
  if(db)db.onclick=function(){
    const a=getActiveCustomBoard();
    if(!a){alert('还没有可删除的棋盘');return;}
    if(!confirm('删除「'+a.name+'」？'))return;
    deleteCustomBoard(a.id);
    renderCustomBoardList();
    setupLobbySync();
  };
  const g=document.getElementById('shapeModeGroup');
  if(g){
    g.querySelectorAll('.tg-btn').forEach(function(b){
      b.onclick=function(){
        g.querySelectorAll('.tg-btn').forEach(function(x){x.classList.remove('selected')});
        this.classList.add('selected');
        applyShapeMode(true);
      };
    });
  }
  applyShapeMode(false);
}

function setupLobbySync(){
  const cnt=getSel('setupPlayersGroup')||2;
  const bd=readSetupBoard();
  // 可用格数才是真容量：异形棋盘挖掉的洞不算，否则会允许比实际能落子的更多玩家
  const openCells=bd.cells?countOpenCells(bd.cells):bd.rows*bd.cols;
  const maxP=getMaxPlayersByArea(openCells);
  const pg=document.getElementById('setupPlayersGroup');
  if(pg){
    pg.querySelectorAll('.gb').forEach(b=>{b.style.display=parseInt(b.dataset.value)<=maxP?'':'none'});
    const sc=pg.querySelector('.selected');
    if(sc&&parseInt(sc.dataset.value)>maxP){
      const f=pg.querySelector('.gb:not([style*="display: none"])');
      if(f)setSelected(pg,f);
    }
  }
  // 方形尺寸按钮的可用性只在正方形模式下维护（长方形时那一栏是隐藏的）
  const sg=document.getElementById('setupSizeGrid');
  if(sg&&currentShapeMode()!=='rect'){
    sg.querySelectorAll('.size-btn').forEach(b=>{b.style.display=cnt<=getMaxPlayersBySize(parseInt(b.dataset.value))?'':'none'});
    const ss=sg.querySelector('.selected');
    if(ss&&cnt>getMaxPlayersBySize(parseInt(ss.dataset.value))){
      const f=sg.querySelector('.size-btn:not([style*="display: none"])');
      if(f)setSelected(sg,f);
    }
  }
  setTimeout(generatePlayerConfigs,10);
}

function prefersReducedMotion(){
  try{return !!(window.matchMedia&&window.matchMedia('(prefers-reduced-motion: reduce)').matches)}catch(e){return false}
}
function startEntryFx(){
  try{
    if(prefersReducedMotion()){document.body.classList.remove('entry-pending');return;}
    const begin=function(){document.body.classList.remove('entry-pending');playEntryFx();};
    const raf=window.requestAnimationFrame||function(fn){return setTimeout(fn,16)};
    raf(function(){raf(function(){setTimeout(begin,120);});});
  }catch(e){try{document.body.classList.remove('entry-pending')}catch(_e){}}
}
function playEntryFx(){
  try{
    const overlay=document.getElementById('fxOverlay');
    if(overlay){
      overlay.style.setProperty('--fx-x',((window.innerWidth||0)/2)+'px');
      overlay.style.setProperty('--fx-y',((window.innerHeight||0)/2)+'px');
      overlay.classList.remove('run','light');
      void overlay.offsetWidth;
      overlay.classList.add('run');
    }
    document.body.classList.remove('entry-fx');
    void document.body.offsetWidth;
    document.body.classList.add('entry-fx');
    const token=++_fxToken;
    setTimeout(function(){
      try{document.body.classList.remove('entry-fx')}catch(e){}
      if(token!==_fxToken)return;
      if(overlay)overlay.classList.remove('run','light');
    },1800);
  }catch(e){}
}
let _startFxTimer=0;
let _fxToken=0;
function playStartFx(originEl,mode){
  try{
    if(prefersReducedMotion())return;
    const token=++_fxToken;
    const overlay=document.getElementById('fxOverlay');
    const rect=originEl&&originEl.getBoundingClientRect?originEl.getBoundingClientRect():null;
    const x=rect&&rect.width?rect.left+rect.width/2:(window.innerWidth||0)/2;
    const y=rect&&rect.height?rect.top+rect.height/2:(window.innerHeight||0)/2;
    if(overlay){
      overlay.style.setProperty('--fx-x',x+'px');
      overlay.style.setProperty('--fx-y',y+'px');
      overlay.classList.remove('run','light');
      void overlay.offsetWidth;
      if(mode!=='game')overlay.classList.add('light');
      overlay.classList.add('run');
    }
    if(mode==='game'){
      document.body.classList.remove('game-start-fx');
      void document.body.offsetWidth;
      document.body.classList.add('game-start-fx');
    }
    if(_startFxTimer)clearTimeout(_startFxTimer);
    _startFxTimer=setTimeout(function(){
      if(token!==_fxToken)return;
      try{document.body.classList.remove('game-start-fx')}catch(e){}
      if(overlay)overlay.classList.remove('run','light');
    },1100);
  }catch(e){}
}
function startSetupWithFx(btn){
  playStartFx(btn,'setup');
  Router.navigate('gameSetup');
}
function startUnifiedGame(originBtn){
  playStartFx(originBtn,'game');
  const cnt=getSel('setupPlayersGroup')||2;
  // 随机棋盘：点「开始游戏」这一下才真正生成，每次都不一样
  const bd=(currentShapeMode()==='random')?makeRandomShape(cnt,true):readSetupBoard();
  const sz=bd.rows;
  size=bd.rows;cols=bd.cols;boardCells=bd.cells||null;   // 行、列、空洞位图
  // 记住本次开局配置，下次进 setup 页时恢复（appSettings 会持久化）
  appSettings.lastSetup={sz:sz,cnt:cnt};
  saveSettings();
  generatePlayerConfigs();
  gameCount=(gameCount||0)+1;   // 文档里的开局随机衰减按局数走
  let aiCount=0;
  for(let i=0;i<cnt;i++){
    if(playerConfigs[i].type!=='human')aiCount++;
  }
  if(aiCount===0)startLocalFromSetup(sz,cnt);
  else if(aiCount===cnt)startEveFromSetup(sz,cnt);
  else startAIFromSetup(sz,cnt);
}
function startLocalFromSetup(sz,cnt){
  const bdCells=boardCells;   // 本局棋盘形状（随机/自定义时非 null），存进 _lastGameConfig 供「再来一局」
  clearSavedGameState();
  location.hash='#game';
  resetRoundHistory();
  undoStack=[];
  size=sz;maxPlayers=cnt;
  const _gc=readGameConfigFromDom();
  const userBorderMode=_gc.borderMode;
  const userCapMode=_gc.capMode;
  borderMode=userBorderMode;
  capMode=userCapMode;
  capStyle=_gc.capStyle;
  winCondition=_gc.winCondition;
  playerBarMetric=_gc.rankMetric || 'ml';
  cheatEnabled=!!_gc.cheat;   // 作弊开关随本局配置走，联机另算
  _liveRating=null;   // 上一局的评分不能带进新局
  // 2 人局只允许「只剩一人」：其余判定在两人时没有意义
  if(maxPlayers<3)winCondition='last';
  // 随机模式：开局瞬间用时间戳种子确定具体模式，整局不再改变
  if(borderMode==='random')borderMode=resolveRandomBorder();
  if(capMode==='random')capMode=resolveRandomCap();
  board=mkBoard(size,cols,boardCells);curPlayer=0;gameOver=false;isPaused=false;firstMovePos=null;
  document.getElementById('pauseBtn').textContent='暂停';
  gameMode='local';_originPage='gameSetup';
  aiPlayers=new Set();aiConfigs={};aiThinking=false;
  eliminatedPlayers=new Set();eliminationRounds=[];eliminationInfo={};gameHistory=[];chainStats={};explodeStats={};manualStats={};
  maxChainOverall={player:null,length:0};
  _liveRating=null;
  let colorNames={};
  for(let i=0;i<cnt;i++){
    const cfg=playerConfigs[i];
    colorNames[i]=cfg.name||('玩家'+(i+1));
  }
  _colorNames=colorNames;
  _playerColors=normalizePlayerColors(playerConfigs.slice(0,cnt).map(function(cfg,i){return normalizeHexColor(cfg.color)||COLORS[i%COLORS.length]}),cnt);
  syncAiGlobalsFromConfigs();
  resetGameClock();   // 新局：本局用时归零
  recordHistory();
  renderBoard(true);
  show('game');
  document.body.style.background='';
  renderPlayerBar();
  _lastGameConfig={mode:'local',size,cols,maxPlayers,colorNames,colors:_playerColors.slice(),cells:bdCells,borderMode:userBorderMode,capMode:userCapMode,capStyle:capStyle,winCondition:winCondition,rankMetric:playerBarMetric,cheat:cheatEnabled};
}
function startAIFromSetup(sz,cnt){
  const bdCells=boardCells;   // 本局棋盘形状（随机/自定义时非 null），存进 _lastGameConfig 供「再来一局」
  clearSavedGameState();
  location.hash='#game';
  resetRoundHistory();
  undoStack=[];
  size=sz;maxPlayers=cnt;
  const _gc=readGameConfigFromDom();
  const userBorderMode=_gc.borderMode;
  const userCapMode=_gc.capMode;
  borderMode=userBorderMode;
  capMode=userCapMode;
  capStyle=_gc.capStyle;
  winCondition=_gc.winCondition;
  playerBarMetric=_gc.rankMetric || 'ml';
  cheatEnabled=!!_gc.cheat;   // 作弊开关随本局配置走，联机另算
  _liveRating=null;   // 上一局的评分不能带进新局
  // 2 人局只允许「只剩一人」：其余判定在两人时没有意义
  if(maxPlayers<3)winCondition='last';
  // 随机模式：开局瞬间用时间戳种子确定具体模式，整局不再改变
  if(borderMode==='random')borderMode=resolveRandomBorder();
  if(capMode==='random')capMode=resolveRandomCap();
  board=mkBoard(size,cols,boardCells);curPlayer=0;gameOver=false;isPaused=false;firstMovePos=null;
  document.getElementById('pauseBtn').textContent='暂停';
  gameMode='ai';_originPage='gameSetup';
  aiPlayers=new Set();aiConfigs={};aiThinking=false;
  eliminatedPlayers=new Set();eliminationRounds=[];eliminationInfo={};gameHistory=[];chainStats={};explodeStats={};manualStats={};
  maxChainOverall={player:null,length:0};
  _liveRating=null;
  let colorNames={},humanIdx=-1;
  for(let i=0;i<cnt;i++){
    const cfg=playerConfigs[i];
    colorNames[i]=cfg.name||('玩家'+(i+1));
    if(cfg.type==='human'){
      if(humanIdx<0)humanIdx=i;
    }else{
      aiPlayers.add(i);
      aiConfigs[i]={algorithm:cfg.type,depth:cfg.depth,randomScale:cfg.randomScale??10,evalKind:evalKindOf(cfg),useMlEval:evalKindOf(cfg)==='ml'};
    }
  }
  syncAiGlobalsFromConfigs();
  if(humanIdx<0)humanIdx=0;
  _colorNames=colorNames;
  _playerColors=normalizePlayerColors(playerConfigs.slice(0,cnt).map(function(cfg,i){return normalizeHexColor(cfg.color)||COLORS[i%COLORS.length]}),cnt);
  selectedPlayerColor=humanIdx;
  resetGameClock();   // 新局：本局用时归零
  recordHistory();
  renderBoard(true);
  show('game');
  document.body.style.background='';
  renderPlayerBar();
  updateFastFinishBtn();
  if(aiPlayers.has(0))setTimeout(()=>triggerAI(),400);
  _lastGameConfig={mode:'ai',size,cols,aiCount:cnt-1,humanIdx,aiConfigs:JSON.parse(JSON.stringify(aiConfigs)),colorNames,colors:_playerColors.slice(),cells:bdCells,borderMode:userBorderMode,capMode:userCapMode,capStyle:capStyle,winCondition:winCondition,rankMetric:playerBarMetric,cheat:cheatEnabled};
}
function startEveFromSetup(sz,cnt){
  const bdCells=boardCells;   // 本局棋盘形状（随机/自定义时非 null），存进 _lastGameConfig 供「再来一局」
  clearSavedGameState();
  location.hash='#game';
  resetRoundHistory();
  undoStack=[];
  size=sz;maxPlayers=cnt;
  const _gc=readGameConfigFromDom();
  const userBorderMode=_gc.borderMode;
  const userCapMode=_gc.capMode;
  borderMode=userBorderMode;
  capMode=userCapMode;
  capStyle=_gc.capStyle;
  winCondition=_gc.winCondition;
  playerBarMetric=_gc.rankMetric || 'ml';
  cheatEnabled=!!_gc.cheat;   // 作弊开关随本局配置走，联机另算
  _liveRating=null;   // 上一局的评分不能带进新局
  // 2 人局只允许「只剩一人」：其余判定在两人时没有意义
  if(maxPlayers<3)winCondition='last';
  // 随机模式：开局瞬间用时间戳种子确定具体模式，整局不再改变
  if(borderMode==='random')borderMode=resolveRandomBorder();
  if(capMode==='random')capMode=resolveRandomCap();
  board=mkBoard(size,cols,boardCells);curPlayer=0;gameOver=false;isPaused=false;firstMovePos=null;
  document.getElementById('pauseBtn').textContent='暂停';
  gameMode='eve';_originPage='gameSetup';
  aiPlayers=new Set();aiConfigs={};aiThinking=false;
  eliminatedPlayers=new Set();eliminationRounds=[];eliminationInfo={};gameHistory=[];chainStats={};explodeStats={};manualStats={};
  maxChainOverall={player:null,length:0};
  _liveRating=null;
  let colorNames={};
  for(let i=0;i<cnt;i++){
    const cfg=playerConfigs[i];
    colorNames[i]=cfg.name||('AI '+(i+1));
    aiPlayers.add(i);
    aiConfigs[i]={algorithm:cfg.type,depth:cfg.depth,randomScale:cfg.randomScale??10,evalKind:evalKindOf(cfg),useMlEval:evalKindOf(cfg)==='ml'};
  }
  syncAiGlobalsFromConfigs();
  _colorNames=colorNames;
  _playerColors=normalizePlayerColors(playerConfigs.slice(0,cnt).map(function(cfg,i){return normalizeHexColor(cfg.color)||COLORS[i%COLORS.length]}),cnt);
  resetGameClock();   // 新局：本局用时归零
  recordHistory();
  renderBoard(true);
  show('game');
  document.body.style.background='';
  renderPlayerBar();
  updateFastFinishBtn();
  if(aiPlayers.has(0))setTimeout(()=>triggerAI(),400);
  _lastGameConfig={mode:'eve',size,cols,maxPlayers:cnt,aiConfigs:JSON.parse(JSON.stringify(aiConfigs)),colorNames,colors:_playerColors.slice(),cells:bdCells,borderMode:userBorderMode,capMode:userCapMode,capStyle:capStyle,winCondition:winCondition,rankMetric:playerBarMetric,cheat:cheatEnabled};
}
window.addEventListener('popstate',()=>{
  const cur = Router._current;
  let handled = false;  // 标记是否处理了图层/模态（未切换页面）

  if(!handled && _tutorialActive){
    if(typeof stopTutorial==='function')stopTutorial();
    handled = true;
  }

  // ── 手动关闭图表预览的 popstate 回弹 ──
  if(window._chartFsManualClose){
    window._chartFsManualClose=0;
    handled = true;
  }

  // ── 图层/模态优先检查 ──
  if(!handled){
    // 1) 全屏图表覆盖层 (ChartPreview · 12) — 关闭预览
    var fsOverlay=document.querySelector('[data-fschart="1"]');
    if(fsOverlay){
      window._chartFsState=0;
      fsOverlay.remove();
      handled = true;
    }
  }

  if(!handled){
    // 1.2) 对局回放覆盖层 — 关闭回放，不切页面
    var rpOverlay=document.getElementById('replayOverlay');
    if(rpOverlay && rpOverlay.style.display==='flex'){
      if(typeof closeReplay==='function') closeReplay();
      handled = true;
    }
  }

  if(!handled){
    // 1.5) 玩家详情弹窗 (RankModal) — 关闭弹窗，不切页面
    var rankModal=document.querySelector('.rank-modal');
    if(rankModal){
      rankModal.remove();
      handled = true;
    }
  }

  if(!handled){
    // 2) 暂停覆盖层 (PausePage · 9) — 回到游戏 (13)
    var pauseLayer=document.getElementById('pauseOverlay');
    if(pauseLayer && pauseLayer.style.display==='flex'){
      if(typeof resumeGame==='function') resumeGame();
      handled = true;
    }
  }

  if(!handled){
    // 3) 任意标准弹窗（退出应用 / 退出局域网对局 / 提示等）— 侧滑返回先取消它
    var shownModals=document.querySelectorAll('.modal.show');
    if(shownModals.length){
      var topModal=shownModals[shownModals.length-1];
      if(topModal.id) closeModal(topModal.id);
      else topModal.classList.remove('show');
      handled = true;
    }
  }

  // ── 页面导航（查表跳转） ──
  if(!handled){
    // 侧滑返回：只有「需要做动作而不只是换页」的场景才单列，
    // 其余一律走 Router 的 back 声明（支持函数，能原路返回）。
    //
    // 以前这里是一张写死的表，把 about-ai 目标钉成
    // 'about'。这两个页面后来挪到了「更多」下，从那里进去再侧滑，
    // 就莫名其妙回到「关于」——正是这张表造成的。
    const SWIPE_SPECIAL = {
      'welcome':  () => showExitConfirm(),                          // 首页 => 退出确认
      'lan':      () => Router.switchPage('welcome'),               // 联机页 => 首页（离开会断网）
      'checkout': () => {                                           // 结算 => 来的大厅
        const prev = Router._checkoutPrev;
        Router.switchPage(prev || 'welcome');
      },
      'game':     () => {                                           // 对局 => 暂停/退出
        if(gameMode === 'lan') { openModal('lanExitConfirm'); return; }
        if(gameOver) exitGame(true);
        else if(isPaused) resumeGame();
        else togglePause();
      },
    };
    const special = SWIPE_SPECIAL[cur];
    if(special){
      special();
    }else{
      const target = Router._resolveBack(cur, 'welcome');
      if(target && target !== cur) Router.switchPage(target);
    }
  }

  // ── 历史栈永不枯竭 ──
  // 每次触发侧滑，不论是否切换页面，都压入两条历史状态。
  // 消耗一条补充两条，确保栈始终有足够条目，安卓不会因无历史记录而退出应用。
  history.pushState(null, '');
  history.pushState(null, '');
});


/* ═══════════════════ 对局回放 ═══════════════════ */
// 回放状态（覆盖层模式，不占用路由）
let _rp=null;

/// 兜底终局（步数上限 / 全员无子可落）会清掉非赢家棋子，回放必须执行同一操作。
function applyFinalClearToBoard(b,winner){
  if(!b||winner===undefined||winner===null)return;
  for(const row of b)for(const c of row){
    if(c.owner!==null&&c.owner!==winner){c.owner=null;c.count=0}
  }
}

/** history 中是否存在可回放的落子数据（mv） */
function hasReplayMoves(history){
  if(!Array.isArray(history)||history.length<2)return false;
  // 纯作弊局没有 mv，但同样可以回放：cheat 记录本身就够重建
  return history.some(h=>h&&(h.cheat||(h.mv&&((h.mv.x!==undefined&&h.mv.y!==undefined)||(Array.isArray(h.mv)&&h.mv.length>=3)))));
}

/**
 * 打开回放覆盖层
 * cfg: {size, maxPlayers, borderMode, colorNames, history}
 * history: [{turn, snapshot, mv:{x,y,player}}]，第 0 条为初始状态（mv=null）
 */
function openReplay(cfg){
  const history=cfg&&cfg.history;
  if(!hasReplayMoves(history)){
    try{showToast('该记录无棋谱数据，无法回放')}catch(e){alert('该记录无棋谱数据，无法回放')}
    return;
  }
  const size=cfg.size||7;
  const cols=cfg.cols||size;   // 长方形回放：列数可能不等于行数
  const maxPlayers=cfg.maxPlayers||2;
  const ov=document.getElementById('replayOverlay');
  _rp={
    size,
    cols,
    shapeCells: cfg.cells || null,   // 不规则形状的空洞位图，回放靠它还原
    maxPlayers,
    borderMode:cfg.borderMode||'default',
    capStyle:cfg.capStyle||'one-two',
    winCondition:cfg.winCondition||'last',
    capMode:normalizeCapMode(cfg.capMode||'4'),
    gameCount:cfg.gameCount||0,
    colorNames:cfg.colorNames||null,
    colors:normalizePlayerColors(cfg.colors,maxPlayers),
    history,
    total:history.length-1,        // 落子步数（第 0 条为初始状态）
    step:0,
    board:mkBoard(size,cols,cfg.cells||null),
    cells:null,
    curPlayer:0,
    playing:false,
    dragging:false,
    seeking:false,
    seekTarget:null,
    token:0,
    speed:1,
    ck:new Map(),                  // checkpoint: step -> board 克隆（每 100 步）
  };
  // 构建回放棋盘 DOM
  const bd=document.getElementById('rpBoard');
  bd.replaceChildren();
  bd.style.gridTemplateColumns=`repeat(${_rp.cols},1fr)`;
  applyBoardAspect(bd.parentElement, _rp.size, _rp.cols, 400);
  _rp.cells=[];
  for(let i=0;i<_rp.size;i++){
    const row=[];
    for(let j=0;j<_rp.cols;j++){
      const el=document.createElement('div');el.className='cell';
      bd.appendChild(el);row.push(el);
    }
    _rp.cells.push(row);
  }
  // 标题带上尺寸：长方形回放时一眼能看出拿到的是几行几列
  const rtitle=document.querySelector('#replayOverlay .replay-title');
  if(rtitle)rtitle.textContent='对局回放 · '+size+'×'+cols;
  // 重置控件
  const slider=document.getElementById('rpSlider');
  slider.min=0;slider.max=_rp.total;slider.value=0;
  // 进度条：拖动中预览步数并立即暂停播放；点击/松开才真正跳转（避免逐帧触发重放）
  // 注意：拖动中不能调用 rpUpdateUI()——它会按 _rp.step 把 slider.value 拉回当前步，覆盖拖动目标
  slider.oninput=function(){
    if(!_rp)return;
    // 拖动/键盘调整期间，任何旧 seek 都必须作废；否则长记录里旧 seek 算完会把
    // 滑块拉回它自己的目标，手指下的滑块就突然“跳”走了。
    if(_rp.playing||_rp.seeking){
      const wasPlaying=_rp.playing;
      _rp.playing=false;
      rpCancel();
      if(wasPlaying){
        const playBtn=document.getElementById('rpPlayBtn');
        if(playBtn){playBtn.textContent='▶';playBtn.classList.remove('playing');}
      }
    }
    const label=document.getElementById('rpStepLabel');
    if(label)label.textContent=this.value+' / '+_rp.total;
  };
  // 拖动中只预览步数，松开后一次性跳转：部分 WebView 会在拖动过程中反复触发
  // change，每次 seek 都把滑块拉回中间值，看起来就是「回闪」。
  const endDrag=function(){
    if(!_rp||!_rp.dragging)return;
    _rp.dragging=false;
    const s=document.getElementById('rpSlider');
    if(s)rpSeek(s.value);
  };
  // 一按下就停止播放并作废正在进行的 seek，不能等到第一个 input 事件：
  // 长记录 seek 很慢，期间旧 seek 完成时更新 UI 会覆盖拖动位置。
  slider.onpointerdown=rpBeginScrub;
  slider.ontouchstart=rpBeginScrub;
  slider.onpointerup=endDrag;
  slider.ontouchend=endDrag;
  slider.onpointercancel=endDrag;
  slider.ontouchcancel=endDrag;
  slider.onchange=function(){if(_rp&&_rp.dragging)return;rpSeek(this.value)};
  rpBuildTicks();
  rpRenderPlayers();
  rpRenderBoard(true);
  rpUpdateUI();
  ov.style.display='flex';
}
function closeReplay(){
  if(_rp){_rp.playing=false;_rp.token++;}
  _rp=null;
  const ov=document.getElementById('replayOverlay');
  if(ov)ov.style.display='none';
  const bd=document.getElementById('rpBoard');
  if(bd)bd.replaceChildren();
  const pp=document.getElementById('rpPlayers');
  if(pp)pp.innerHTML='';
  const ticks=document.getElementById('rpTicks');
  if(ticks)ticks.innerHTML='';
}
/** 渲染回放棋盘（popX/popY 为落子格，加 pop 动画） */
function rpRenderBoard(force,popX,popY){
  if(!_rp)return;
  const bd=_rp.board;
  for(let i=0;i<_rp.size;i++)for(let j=0;j<_rp.cols;j++){
    const el=_rp.cells[i][j],d=bd[i][j];
    el.innerHTML='';
    el.className='cell'+(d.blocked?' blocked':'');   // 空洞画成空白格
    if(!d.blocked&&d.owner!==null){
      const pc=playerColor(d.owner,_rp.colors);
      if(d.owner===_rp.curPlayer){
        const bg=document.createElement('div');bg.className='bg p'+d.owner;
        bg.style.background=pc;
        el.appendChild(bg);
      }
      const p=document.createElement('div');p.className='piece p'+d.owner;
      p.style.background=pc;
      el.appendChild(p);
      drawDots(p,d.count);
      if(popX!==undefined&&i===popX&&j===popY)p.classList.add('pop');
    }
  }
}
/** 渲染回放玩家条 */
function rpRenderPlayers(){
  const el=document.getElementById('rpPlayers');
  if(!el||!_rp)return;
  el.innerHTML='';
  const cnt={};
  for(let p=0;p<_rp.maxPlayers;p++)cnt[p]=0;
  for(const row of _rp.board)for(const c of row)if(c.owner!==null)cnt[c.owner]++;
  for(let p=0;p<_rp.maxPlayers;p++){
    const t=document.createElement('span');t.className='player-tag';
    if(p===_rp.curPlayer)t.classList.add('active');
    if(cnt[p]===0&&_rp.total>0)t.classList.add('elim');
    t.style.background=playerSoftColor(p,_rp.colors);
    t.style.color=playerColor(p,_rp.colors);
    const label=(_rp.colorNames&&_rp.colorNames[p])||('玩家 '+(p+1));
    t.textContent=`${label} ${cnt[p]}`;
    el.appendChild(t);
  }
}
/** 构建进度条步数刻度：步数少时逐格显示，多时等分取关键点 */
function rpBuildTicks(){
  const ticks=document.getElementById('rpTicks');
  if(!ticks||!_rp)return;
  ticks.innerHTML='';
  const total=_rp.total;
  let marks;
  if(total<=10){
    marks=[];
    for(let i=0;i<=total;i++)marks.push(i);
  }else{
    marks=[];
    for(let i=0;i<=4;i++)marks.push(Math.round(total*i/4));
  }
  marks=[...new Set(marks)];
  // 作弊步一定要出现在刻度上：等分刻度会漏掉非关键点
  if(_rp.history.some(function(h){return h&&h.cheat})){
    for(let i=0;i<=total;i++){if(_rp.history[i]&&_rp.history[i].cheat)marks.push(i)}
  }
  marks=[...new Set(marks)].sort((a,b)=>a-b);
  for(const m of marks){
    const d=document.createElement('div');
    d.className='rp-tick';
    d.textContent=m;
    const rec=_rp.history[m];
    if(rec&&rec.cheat){
      d.classList.add('cheat');
      d.title=cheatLabel(rec.cheat,_rp.colorNames);
    }
    ticks.appendChild(d);
  }
}
/** 更新进度条/步数标签/播放按钮 */
function rpUpdateUI(){
  if(!_rp)return;
  const label=document.getElementById('rpStepLabel');
  if(label)label.textContent=`${_rp.step} / ${_rp.total}`;
  const slider=document.getElementById('rpSlider');
  if(slider&&!_rp.dragging&&!_rp.seeking&&Number(slider.value)!==_rp.step)slider.value=_rp.step;
  const playBtn=document.getElementById('rpPlayBtn');
  if(playBtn){
    playBtn.textContent=_rp.playing?'⏸':'▶';
    playBtn.classList.toggle('playing',_rp.playing);
  }
  const prevBtn=document.getElementById('rpPrevBtn');
  if(prevBtn)prevBtn.disabled=_rp.step<=0;
  const nextBtn=document.getElementById('rpNextBtn');
  if(nextBtn)nextBtn.disabled=_rp.step>=_rp.total;
  // 当前步是作弊时明确标出来，避免用户以为曲线/棋盘是自己记错了
  const note=document.getElementById('rpCheatNote');
  if(note){
    const rec=_rp.history[_rp.step];
    if(rec&&rec.cheat){
      note.textContent='本步为作弊：'+cheatLabel(rec.cheat,_rp.colorNames);
      note.style.display='block';
    }else{
      note.style.display='none';
    }
  }
}
/** 上一步/下一步：先暂停，再跳到相邻步 */
async function rpStepBy(delta){
  if(!_rp)return;
  const target=Math.max(0,Math.min(_rp.total,_rp.step+delta));
  if(target===_rp.step)return;
  await rpSeek(target);
}
function rpReadSpeed(){
  const s=document.querySelector('#rpSpeedGroup .gb.selected');
  return s?parseFloat(s.dataset.value)||1:1;
}
function rpSleep(ms){return new Promise(r=>setTimeout(r,ms))}
/// 手指按下进度条：锁定为拖动中，并立即作废正在跑的播放/seek。
function rpBeginScrub(){
  if(!_rp)return;
  _rp.dragging=true;
  if(_rp.playing||_rp.seeking){
    _rp.playing=false;
    rpCancel();
    const playBtn=document.getElementById('rpPlayBtn');
    if(playBtn){playBtn.textContent='▶';playBtn.classList.remove('playing');}
  }
}
function rpCancel(){
  if(!_rp)return;
  _rp.token++;
  _rp.seeking=false;
  _rp.seekTarget=null;
}

/// 收集一段可以批量应用的纯落子（遇到作弊、兜底清盘或空步就停在边界）。
function rpCollectReplayMoves(hist,startStep,target,limit){
  const moves=[];
  let lastPlayer=0;
  for(let k=startStep+1;k<=target&&moves.length<limit;k++){
    const rec=hist[k];
    if(!rec||rec.cheat)break;
    if(rec.finalClear!==undefined&&rec.finalClear!==null)break;
    const mv=normalizeMv(rec.mv);
    if(!mv||mv.x<0||mv.y<0||mv.player<0||mv.x>=_rp.size||mv.y>=_rp.cols||mv.player>=_rp.maxPlayers)break;
    moves.push([mv.x,mv.y,mv.player,mv.seed||0]);
    lastPlayer=mv.player;
  }
  return {moves,lastPlayer};
}

/** 从最近 checkpoint（或开头）重建到目标步之前的棋盘，再逐步推进到 target */
async function rpGoTo(target, animate){
  if(!_rp)return;
  const token=_rp.token;
  const hist=_rp.history;
  if(target>_rp.total)target=_rp.total;
  if(target<0)target=0;
  if(target===_rp.step)return;   // 已在目标步：无需操作
  // 后退，或非动画的远跳：从最近 checkpoint 重建（不渲染，待推进到目标后一次渲染）。
  // 前进也利用 checkpoint，长局拖到后半段时不用从当前步一路重放。
  let from=0;
  for(const[k]of _rp.ck){if(k<=target&&k>from)from=k;}
  if(target<_rp.step||(!animate&&from>_rp.step)){
    if(from===0){
      _rp.board=mkBoard(_rp.size,_rp.cols||_rp.size,_rp.shapeCells);
      _rp.curPlayer=0;
    }else{
      // checkpoint 连 curPlayer 一起存：作弊可以强行换人，只靠上一步的
      // mv.player 推不出来（而且落子后该轮到的是下一位，原本就是近似值）。
      const cp=_rp.ck.get(from);
      _rp.board=cloneBoard(cp.board);
      _rp.curPlayer=cp.curPlayer;
    }
    _rp.step=from;
    if(token!==_rp.token)return;
  }
  let allowBatch=true;
  while(_rp.step<target){
    if(token!==_rp.token)return;
    if(!animate&&allowBatch){
      const batch=rpCollectReplayMoves(hist,_rp.step,target,50);
      if(batch.moves.length>0){
        let res=null;
        try{
          res=await tauriInvoke('replay_moves',{
            board:_rp.board,size:_rp.size,maxPlayers:_rp.maxPlayers,
            borderMode:_rp.borderMode,capMode:_rp.capMode,capStyle:_rp.capStyle,
            moves:batch.moves
          });
        }catch(e){
          logWarn('Replay batch failed, fall back to single steps:',e);
          allowBatch=false;
        }
        if(token!==_rp.token)return;
        if(res&&res.board&&res.applied>0){
          _rp.board=res.board;
          _rp.step+=res.applied;
          _rp.curPlayer=batch.moves[res.applied-1][2];
          if(_rp.step%25===0||_rp.step===target)_rp.ck.set(_rp.step,{board:cloneBoard(_rp.board),curPlayer:_rp.curPlayer});
          if(res.applied<batch.moves.length)allowBatch=false;
          continue;
        }
        if(res&&res.applied===0)allowBatch=false;
      }
    }
    const k=_rp.step+1;
    const rec=hist[k];
    const ch=rec&&rec.cheat;
    if(ch){
      // 作弊步不是落子：按记录直接改棋盘/回合，回放与当时局面一致
      if(ch.kind==='turn')_rp.curPlayer=ch.player;
      else{
        applyCheatToBoard(_rp.board,ch);
        // 与局内一致：只有「像落子」的 place / 带补子的 revive 才把当前玩家切过去，
        // 转化和清空不改回合
        if((ch.kind==='place'||ch.kind==='revive')&&ch.x!==undefined)_rp.curPlayer=ch.player;
      }
      _rp.step=k;
      if(rec.finalClear!==undefined&&rec.finalClear!==null)applyFinalClearToBoard(_rp.board,rec.finalClear);
      if(k%25===0)_rp.ck.set(k,{board:cloneBoard(_rp.board),curPlayer:_rp.curPlayer});
      if(animate){rpRenderBoard(true);rpRenderPlayers();rpUpdateUI();}
      continue;
    }
    const rawMv=rec&&rec.mv;
    if(!rawMv){
      _rp.step=k;
      if(rec&&rec.finalClear!==undefined&&rec.finalClear!==null)applyFinalClearToBoard(_rp.board,rec.finalClear);
      if(animate){rpRenderBoard();rpRenderPlayers();rpUpdateUI();}
      continue;
    }
    const mv=Array.isArray(rawMv)?{x:rawMv[0],y:rawMv[1],player:rawMv[2],seed:rawMv[3]||0}:rawMv;
    try{
      const r=await tauriInvoke('process_move',{
        board:_rp.board,size:_rp.size,x:mv.x,y:mv.y,
        player:mv.player,maxPlayers:_rp.maxPlayers,
        borderMode:_rp.borderMode,
        capMode:_rp.capMode,
        capStyle:_rp.capStyle,
        winCondition:_rp.winCondition,
        movesPlayed:k,   // 与正常落子一样，传“落完这一手后的手数”
        seed:(mv.seed!==undefined&&mv.seed!==null)?mv.seed:undefined
      });
      if(token!==_rp.token)return;
      _rp.board=r.board;
      _rp.curPlayer=mv.player;
      _rp.step=k;
      if(rec&&rec.finalClear!==undefined&&rec.finalClear!==null)applyFinalClearToBoard(_rp.board,rec.finalClear);
      if(k%25===0)_rp.ck.set(k,{board:cloneBoard(_rp.board),curPlayer:_rp.curPlayer});
      if(animate){
        // 恒定无落子动画：逐步渲染棋盘，让播放有过程感
        rpRenderBoard(true);
        rpRenderPlayers();
        rpUpdateUI();
      }
    }catch(e){
      logWarn('Replay move failed at step',k,e);
      break;
    }
    if(animate){
      // 实时读取当前倍速：播放中点击倍速按钮立即生效（按钮只改 DOM 选中态，
      // 不能依赖 rpPlayLoop 启动时快照的 _rp.speed）
      const delay=500/rpReadSpeed();  // 每步停顿：0.5x=1s / 1x=500ms / 2x=250ms / 4x=125ms
      if(delay>0)await rpSleep(delay);
    }
  }
  // 拖动/新的 seek 已经把这个 token 作废时，不能再用旧结果渲染最后一面棋盘
  if(!_rp||token!==_rp.token)return;
  // 非动画模式（单步/拖动/跳转）：一次渲染最终状态，避免后退时“先跳回 checkpoint 再快速重放”
  if(!animate){
    rpRenderBoard(true);
    rpRenderPlayers();
    rpUpdateUI();
  }
}
/** 重置到 step（先回到开头再推进） */
async function rpResetTo(step, animate){
  if(!_rp)return;
  rpCancel();
  const token=_rp.token;
  _rp.board=mkBoard(_rp.size,_rp.cols||_rp.size,_rp.shapeCells);
  _rp.curPlayer=0;
  _rp.step=0;
  _rp.ck.clear();
  rpRenderBoard(true);
  rpRenderPlayers();
  rpUpdateUI();
  if(step>0)await rpGoTo(step,animate);
}
/** 播放主循环 */
async function rpPlayLoop(){
  if(!_rp)return;
  const token=_rp.token;
  _rp.speed=rpReadSpeed();
  while(_rp&&_rp.playing&&_rp.step<_rp.total){
    if(_rp.token!==token)return;
    await rpGoTo(_rp.step+1,true);
    if(_rp.token!==token)return;
  }
  if(_rp&&_rp.step>=_rp.total){_rp.playing=false;rpUpdateUI();}
}
/** 播放/暂停切换 */
function rpTogglePlay(){
  // seek 还在跑时别启动播放：同一 token 下两个 rpGoTo 会同时改棋盘/步数
  if(!_rp||_rp.seeking)return;
  if(_rp.playing){
    _rp.playing=false;
    rpCancel();
    rpUpdateUI();
    return;
  }
  if(_rp.step>=_rp.total){
    // 已到末尾：从开头重播（同步回开始 + 直接播放，避免异步竞态导致棋盘状态错乱）
    _rp.playing=true;
    rpUpdateUI();
    rpCancel();
    rpResetTo(0,false);
    rpPlayLoop();
    return;
  }
  _rp.playing=true;
  rpUpdateUI();
  rpPlayLoop();
}
/** 进度条跳转（拖动松手、键盘、点击轨道都走这里） */
async function rpSeek(val){
  if(!_rp)return;
  const target=parseInt(val,10)||0;
  // pointerup 与 change 可能连续触发同一个目标；正在算它时不要重开一遍
  if(_rp.seeking&&_rp.seekTarget===target)return;
  _rp.playing=false;
  rpCancel();
  const token=_rp.token;
  _rp.seeking=true;
  _rp.seekTarget=target;
  // 前进/后退统一走 rpGoTo（内部按需从 checkpoint 重建，非动画模式只渲染最终状态）
  // 必须 await 完成后再更新 UI：rpGoTo 会先把 _rp.step 设为 checkpoint/0 再逐步推进，
  // 若提前调用 rpUpdateUI()，进度条会被拉到中间值（先跳回先前位置再跳向目标）
  await rpGoTo(target,false);
  // 期间又拖了一次或关掉了回放：旧结果不能再写回 UI，否则就是「回闪」
  if(!_rp||_rp.token!==token)return;
  _rp.seeking=false;
  _rp.seekTarget=null;
  rpUpdateUI();
}

// ═══════════════════════════════════════════════════════════════
// 设备性能检测（device-bench）
//   WebView 性能：WebGL 体积着色器压力测试（cznull volumeshader_bm 内核）
//   AI 计算性能：逐局调用 Rust 引擎 bench_ai_game，每局刷新进度
// ═══════════════════════════════════════════════════════════════

let dbWv = null;   // WebView 检测运行状态
let dbAi = null;   // AI 检测运行状态

function dbEl(id){ return document.getElementById(id); }

function showDeviceBenchView(v){
  const map = { main:'dbMain', wvRun:'dbWvRun', wvReport:'dbWvReport', aiRun:'dbAiRun', aiReport:'dbAiReport' };
  for(const k in map){
    const el = dbEl(map[k]);
    if(el) el.style.display = (k === v) ? '' : 'none';
  }
}


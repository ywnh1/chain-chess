/* ==================== RENDER ==================== */
// 棋盘状态缓存，用于增量更新
let _boardCache=null;
let _lastRenderPlayer=-1;

function clearBoardDOM(){
  // 强制清空棋盘 DOM（用于游戏结束/重开时确保画面刷新）
  const bd=document.getElementById('board');
  if(bd){
    bd.replaceChildren();
    void bd.offsetHeight;
    void document.body.offsetHeight;
  }
  cells=[];
  _boardCache=null;
}

/* ═══ 视觉特效辅助函数 ═══ */
// 特效挂到独立 fixed 层，避免棋盘格子重绘（innerHTML='' / DOM 重建）清掉动画
function getFxLayer(){
  let l=document.getElementById('fxLayer');
  if(!l){
    l=document.createElement('div');l.id='fxLayer';
    l.style.cssText='position:fixed;inset:0;pointer-events:none;z-index:60;overflow:hidden';
    document.body.appendChild(l);
  }
  return l;
}
function addRipple(el){
  if(!el)return;
  const rect=el.getBoundingClientRect();
  const rip=document.createElement('div');rip.className='ripple';
  rip.style.cssText=`position:absolute;left:${rect.left}px;top:${rect.top}px;width:${rect.width}px;height:${rect.height}px`;
  getFxLayer().appendChild(rip);
  setTimeout(()=>rip.remove(),600);
}
function addShockwave(el,color){
  if(!el)return;
  const rect=el.getBoundingClientRect();
  const sw=document.createElement('div');sw.className='shockwave';
  sw.style.borderColor=color||'rgba(255,255,255,.5)';
  sw.style.cssText=`position:absolute;left:${rect.left-8}px;top:${rect.top-8}px;width:${rect.width+16}px;height:${rect.height+16}px;border:2px solid ${color||'rgba(255,255,255,.5)'}`;
  getFxLayer().appendChild(sw);
  setTimeout(()=>sw.remove(),600);
}
function addParticles(el,color,count){
  if(!el)return;
  const rect=el.getBoundingClientRect();
  const fx=getFxLayer();
  const cx=rect.left+rect.width/2,cy=rect.top+rect.height/2;
  for(let i=0;i<(count||6);i++){
    const p=document.createElement('div');p.className='particle';
    const angle=Math.random()*Math.PI*2;
    const dist=30+Math.random()*50;
    p.style.cssText=`position:absolute;left:${cx}px;top:${cy}px;background:${color||'rgba(255,255,255,.7)'};--dx:${Math.cos(angle)*dist}px;--dy:${Math.sin(angle)*dist}px`;
    fx.appendChild(p);
    setTimeout(()=>p.remove(),700);
  }
}
// ── 键盘棋盘导航（roving tabindex）──
// 只有键盘焦点所在格 tabindex=0，其余 -1；方向键移动焦点，Enter/Space 落子。
// 落子复用 handleClick 的守卫（AI 思考 / 暂停 / 动画中不响应）。
let _kbPos={i:0,j:0};
let _kbBound=false;

function ensureBoardKeyboard(){
  const bd=document.getElementById('board');
  if(!bd||_kbBound)return;
  _kbBound=true;
  bd.addEventListener('keydown',e=>{
    const dirs={ArrowUp:[-1,0],ArrowDown:[1,0],ArrowLeft:[0,-1],ArrowRight:[0,1]};
    const d=dirs[e.key];
    if(d){
      e.preventDefault();
      kbMoveFocus(_kbPos.i+d[0],_kbPos.j+d[1]);
      return;
    }
    if(e.key==='Enter'||e.key===' '||e.key==='Spacebar'){
      e.preventDefault();
      handleClick(_kbPos.i,_kbPos.j);
    }
  });
  // 鼠标/触摸点选后同步键盘位置，避免下一次方向键从旧位置跳走
  bd.addEventListener('focusin',e=>{
    const t=e.target;
    if(t&&t.dataset&&t.dataset.i!==undefined)_kbPos={i:+t.dataset.i,j:+t.dataset.j};
  });
}

function kbMoveFocus(i,j){
  i=Math.max(0,Math.min(size-1,i));
  j=Math.max(0,Math.min(cols-1,j));
  if(i===_kbPos.i&&j===_kbPos.j)return;
  const prev=cells[_kbPos.i]&&cells[_kbPos.i][_kbPos.j];
  if(prev)prev.setAttribute('tabindex','-1');
  _kbPos={i,j};
  const el=cells[i]&&cells[i][j];
  if(el){el.setAttribute('tabindex','0');el.focus();}
}

// 棋盘容器（.board-wrap）在 CSS 里是正方形固定尺寸，长方形棋盘会把格子拉长。
// 按行列比算出真实宽高，在可用区域内取最大；竖长方形也不会撑出屏幕。
function applyBoardAspect(wrap,rows,cols,maxSide){
  if(!wrap||!rows||!cols)return;
  const maxW=Math.min(window.innerWidth*0.88,maxSide);
  const maxH=Math.min(window.innerHeight*0.62,maxSide);
  const ar=cols/rows;
  let w=maxW,h=w/ar;
  if(h>maxH){h=maxH;w=h*ar;}
  wrap.style.width=w+'px';
  wrap.style.height=h+'px';
  wrap.style.aspectRatio=cols+' / '+rows;
}

function renderBoard(force,popX,popY){
  let bd=document.getElementById('board');
  bd.setAttribute('role','grid');
  bd.setAttribute('aria-label','棋盘');
  ensureBoardKeyboard();
  if(force||cells.length!==size||(cells.length&&cells[0].length!==cols)){
    bd.replaceChildren();
    void bd.offsetHeight;
    bd.style.gridTemplateColumns=`repeat(${cols},1fr)`;
    applyBoardAspect(bd.parentElement, size, cols, 440);
    // 棋盘尺寸可能变了，先把键盘焦点钳到新范围内
    _kbPos.i=Math.min(_kbPos.i,size-1);
    _kbPos.j=Math.min(_kbPos.j,cols-1);
    cells=[];
    for(let i=0;i<size;i++){
      let row=[];
      for(let j=0;j<cols;j++){
        let el=document.createElement('div');
        const blocked=board[i]&&board[i][j]&&board[i][j].blocked;
        el.className='cell'+(blocked?' blocked':'');
        el.setAttribute('role','gridcell');
        el.dataset.i=i;el.dataset.j=j;
        el.setAttribute('tabindex',(_kbPos.i===i&&_kbPos.j===j)?'0':'-1');
        const posLabel = `第${i+1}行第${j+1}列`;
        el.setAttribute('aria-label', `${posLabel}，空位`);
        el.onclick=()=>handleClick(i,j);
        bd.appendChild(el);row.push(el);
      }
      cells.push(row);
    }
    void bd.offsetHeight;
    void document.body.offsetHeight;
    _boardCache=null;
  }
  for(let i=0;i<size;i++)for(let j=0;j<cols;j++){
    let el=cells[i][j],d=board[i][j];
    if(d.blocked){   // 空洞：不画棋子，也不参与状态对比
      el.className='cell blocked';
      el.innerHTML='';
      el.setAttribute('aria-label','不可用');
      continue;
    }
    let prev=_boardCache?.[i]?.[j];
    // 更新 aria-label（仅当格子状态变化时）
    const posLabel = `第${i+1}行第${j+1}列`;
    if(force||!prev||prev.owner!==d.owner||prev.count!==d.count){
      if(d.owner!==null){
        el.setAttribute('aria-label', `${posLabel}，玩家${d.owner+1}的${d.count}级棋子`);
      }else{
        el.setAttribute('aria-label', `${posLabel}，空位`);
      }
    }
    // 只有变化或有动画时才更新
    if(force||!prev||prev.owner!==d.owner||prev.count!==d.count||_lastRenderPlayer!==curPlayer){
      el.innerHTML='';
      if(d.owner!==null){
        const pc=playerColor(d.owner);
        if(d.owner===curPlayer){
          let bg=document.createElement('div');bg.className='bg p'+d.owner;
          bg.style.background=pc;
          el.appendChild(bg);
        }
        let p=document.createElement('div');p.className='piece p'+d.owner;
        p.style.background=pc;
        el.appendChild(p);
        drawDots(p,d.count);
        if(popX!==undefined&&i===popX&&j===popY)p.classList.add('pop');
      }
    }
  }
  // 缓存当前状态（curPlayer 全局一致，不逐格存储以节省内存）
  _boardCache=board.map(row=>row.map(c=>({owner:c.owner,count:c.count})));
  _lastRenderPlayer=curPlayer;
}
function drawDots(p,n){
  let cx=50,cy=50,r=30;
  if(n===1)addDot(p,cx,cy);
  else if(n===2){addDot(p,cx-20,cy);addDot(p,cx+20,cy)}
  else if(n===3){let h=Math.sqrt(3)/2;addDot(p,cx,cy-r*h/2);addDot(p,cx-r/2,cy+r*h/2);addDot(p,cx+r/2,cy+r*h/2)}
  else{addDot(p,34,34);addDot(p,66,34);addDot(p,34,66);addDot(p,66,66)}
}
function addDot(p,x,y){let d=document.createElement('div');d.className='dot';d.style.left=x+'%';d.style.top=y+'%';p.appendChild(d)}
// 当前是否为亮色主题（手动亮色，或跟随系统且系统为亮色）
function isLightTheme(){
  const t=(appSettings&&appSettings.theme)||'system';
  return t==='light'||(t==='system'&&window.matchMedia('(prefers-color-scheme: light)').matches);
}
function setBg(pl){
  // 外观设置：关闭「游戏内背景跟随玩家色」时清掉内联背景，回到主题背景
  if(appSettings&&appSettings.bgFollow===false){document.body.style.background='';return;}
  let h=playerColor(pl);
  if(!h||typeof h!=='string'||h.length!==7)return;  // 防御无效玩家索引：不设置背景，避免残留旧色
  let r=parseInt(h.substr(1,2),16),g=parseInt(h.substr(3,2),16),b=parseInt(h.substr(5,2),16);
  if(isLightTheme()){
    // 亮色主题：向白色混合出浅色氛围背景（避免内联深色背景锁死主题切换）
    const m=0.72;
    r=Math.round(r+(255-r)*m);g=Math.round(g+(255-g)*m);b=Math.round(b+(255-b)*m);
    document.body.style.background=`radial-gradient(ellipse 80% 50% at 50% -20%, rgba(240,179,75,.10) 0%, transparent 70%),radial-gradient(ellipse 60% 40% at 80% 100%, rgba(95,195,195,.08) 0%, transparent 70%),rgb(${r},${g},${b})`;
  }else{
    r=Math.round(r*.85);g=Math.round(g*.85);b=Math.round(b*.85);
    document.body.style.background=`radial-gradient(ellipse 80% 50% at 50% -20%, rgba(240,179,75,.04) 0%, transparent 70%),radial-gradient(ellipse 60% 40% at 80% 100%, rgba(95,195,195,.03) 0%, transparent 70%),rgb(${r},${g},${b})`;
  }
}
/// 玩家条上每位玩家当前的显示值，以及据此排序后的玩家顺序。
///
/// 指标可选 ML 评分 / 棋子数 / 点数（游戏配置里选，默认 ML）。
/// 排序是「每轮都按当前值重排」的 —— 局面变了名次就该跟着变，
/// 固定按玩家编号排看不出谁在领先。
function playerBarRanking(){
  const pieces={}, points={}, pointsFor={};
  for(let p=0;p<maxPlayers;p++){ pieces[p]=0; points[p]=0; }
  for(let row of board)for(let c of row){
    if(c.owner!==null){ pieces[c.owner]++; points[c.owner]+=c.count; }
  }
  const hasAny=board.some(r=>r.some(c=>c.owner!==null));
  const metric=playerBarMetric||'ml';
  // ML 评分可能是异步算的、也可能还没到 —— 缺就整体退回棋子数。
  // 不能只对个别玩家退回：评分量级（±几十）和棋子数（0~361）混在一起排，
  // 会让「评分缺失的那个人」被判成遥遥领先。
  const ml=Array.isArray(_liveRating)?_liveRating:null;
  const mlReady=!!(ml&&ml.length>=maxPlayers&&
    Array.prototype.every.call(ml.slice(0,maxPlayers),v=>typeof v==='number'&&isFinite(v)));
  const useMl=(metric==='ml'&&mlReady);
  const valueOf=(p)=>{
    if(useMl) return ml[p];
    if(metric==='points') return points[p];
    return pieces[p];
  };
  const order=[];
  for(let p=0;p<maxPlayers;p++)order.push(p);
  order.sort(function(a,b){
    const ea=hasAny&&pieces[a]===0, eb=hasAny&&pieces[b]===0;
    // 已淘汰的沉底，且彼此之间保持原编号顺序
    if(ea!==eb) return ea?1:-1;
    if(ea&&eb) return a-b;
    const va=valueOf(a), vb=valueOf(b);
    if(va!==vb) return vb-va;
    return a-b;
  });
  return {order, pieces, points, valueOf, useMl, metric, hasAny};
}

/// 轮到 AI（或对局已结束）时隐藏「💡 建议」——那个按钮只对人类回合有意义
function updateAiHelpBtn(){
  const btn=document.getElementById('aiHelpBtn');
  if(!btn)return;
  const show=typeof board!=='undefined'&&!!board&&board.length>0&&!gameOver&&!aiPlayers.has(curPlayer);
  btn.style.display=show?'inline-block':'none';
}

function renderPlayerBar(){
  let el=document.getElementById('playerBar');el.innerHTML='';
  const rk=playerBarRanking();
  const cnt=rk.pieces;
  for(const p of rk.order){
    let t=document.createElement('span');t.className='player-tag';
    if(p===curPlayer)t.classList.add('active');
    let alive=cnt[p]>0;
    if(!alive&&rk.hasAny)t.classList.add('elim');
    t.style.background=playerSoftColor(p);
    t.style.color=playerColor(p);
    let label=(_colorNames&&_colorNames[p])||(aiPlayers.has(p)?`AI ${p+1}`:`玩家 ${p+1}`);
    // 名字可能来自局域网对端，只用 textContent 插入
    t.textContent=label+' ';
    let cntEl=document.createElement('span');
    cntEl.className='cnt';
    const v=rk.valueOf(p);
    // ML 评分带正负，直接显示原值；棋子/点数本来就是非负计数
    cntEl.textContent=(rk.metric==='ml'&&rk.useMl&&v>0)?('+'+v):String(v);
    t.appendChild(cntEl);
    t.title=rk.metric==='ml'?(rk.useMl?'ML 场面分':'棋子数（评分未就绪）')
      :(rk.metric==='points'?'点数':'棋子数');
    t.style.cursor=gameMode==='lan'?'default':'pointer';
    if(gameMode!=='lan')t.onclick=function(e){e.stopPropagation();openInGamePlayerConfig(p)};
    el.appendChild(t);
  }
  // 回合计数：historyRecordTotal 不受溢出裁剪影响；初始快照不算一步。
  let tc=document.createElement('span');
  tc.className='player-tag turn-tag';
  tc.textContent='第 '+Math.max(0,historyRecordTotal-1)+' 步';
  el.appendChild(tc);
  updateAiHelpBtn();
  updateCheatBtn();
}
function cloneBoard(b){
  // blocked 必须一起拷：不规则棋盘悔棋后要是丢了，洞就没了
  return b.map(row=>row.map(c=>({owner:c.owner,count:c.count,blocked:c.blocked})));
}


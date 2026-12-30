/* ==================== UTILS ==================== */
let _modalReturnFocus=null;
function openModal(id){
  const el=document.getElementById(id);
  if(!el)return;
  if(!el.classList.contains('show'))_modalReturnFocus=document.activeElement;
  el.classList.add('show');
  // 焦点移入弹窗，键盘用户不会还留在背后的页面上
  if(!el.contains(document.activeElement)){
    const f=el.querySelector('button:not([disabled]),[href],input:not([disabled]),select:not([disabled]),textarea:not([disabled])');
    if(f){try{f.focus()}catch(e){}}
  }
}
function closeModal(id){
  const el=document.getElementById(id);
  if(!el)return;
  el.classList.remove('show');
  // 归还焦点，避免关闭后焦点“走失”到 body
  if(_modalReturnFocus&&document.contains(_modalReturnFocus)){
    try{_modalReturnFocus.focus()}catch(e){}
  }
  _modalReturnFocus=null;
}

// ── 弹窗键盘可用性：Esc 关闭最上层，Tab 在弹窗内循环 ──
// 注：.modal 用 visibility 而非 display 隐藏，所以不能用 offsetParent 判断可见性；
//     浏览器本身会跳过 display:none 的元素，无需额外过滤。
function ensureModalKeyboard(){
  const SEL='button:not([disabled]),[href],input:not([disabled]),select:not([disabled]),textarea:not([disabled])';
  document.addEventListener('keydown',e=>{
    const shown=document.querySelectorAll('.modal.show');
    if(!shown.length)return;
    const top=shown[shown.length-1];
    if(e.key==='Escape'){
      e.preventDefault();
      // playerConfigModal 有专属关闭函数（要复位 _inGameSettingsMode），不能直接 closeModal
      if(top.id==='playerConfigModal'&&typeof closePlayerModal==='function')closePlayerModal();
      else closeModal(top.id);
      return;
    }
    if(e.key!=='Tab')return;
    // 焦点圈闭：Tab 只在弹窗内的可聚焦元素之间循环
    const list=top.querySelectorAll(SEL);
    if(!list.length){e.preventDefault();return;}
    const first=list[0],last=list[list.length-1];
    const inside=top.contains(document.activeElement);
    if(e.shiftKey&&(!inside||document.activeElement===first)){e.preventDefault();last.focus();}
    else if(!e.shiftKey&&(!inside||document.activeElement===last)){e.preventDefault();first.focus();}
  });
}
ensureModalKeyboard();

/* ═══════ 界面帮助：界面各处「!」按钮共用同一个说明弹窗 ═══════ */

/* ═══ 兵家必争之地：每格自身爆炸 / 手动加点的次数统计 ═══ */
function bumpExplodeStat(x,y){
  const k=x+','+y;
  explodeStats[k]=(explodeStats[k]||0)+1;
}
function bumpManualStat(x,y){
  const k=x+','+y;
  manualStats[k]=(manualStats[k]||0)+1;
}
/// 从当前棋盘反推出形状位图（有空洞才返回；全盘可用返回 null）。
/// 历史记录 / 回放直接以真实棋盘为准，不再依赖调用时全局 boardCells 是否还在。
function boardToCells(b){
  if(!Array.isArray(b)||!b.length)return null;
  let hasBlocked=false;
  const rows=b.map(function(row){
    return row.map(function(c){
      if(c&&c.blocked)hasBlocked=true;
      return c&&c.blocked?'0':'1';
    }).join('');
  });
  return hasBlocked?rows:null;
}
/// 取次数最多的前 N 格与最少的后 N 格（只看可用格；次数相同按行列稳定排序）
function explodeHotspotRows(stats, rows, cols, boardCells, n){
  const list=[];
  for(let i=0;i<rows;i++)for(let j=0;j<cols;j++){
    if(boardCells&&boardCells[i]&&boardCells[i][j]==='0')continue;
    list.push({i:i,j:j,n:Number((stats||{})[i+','+j])||0});
  }
  if(!list.length)return {hot:[],cold:[],total:0};
  const total=list.reduce(function(s,c){return s+c.n},0);
  const hot=list.slice().sort(function(a,b){return b.n-a.n||a.i-b.i||a.j-b.j}).slice(0,n||3);
  const cold=list.slice().sort(function(a,b){return a.n-b.n||a.i-b.i||a.j-b.j}).slice(0,n||3);
  return {hot:hot,cold:cold,total:total};
}

/* ═══ 兵家必争之地：外层文字卡 + 点击进入热力图二级页 ═══ */
let _hotspotData=null;
let _hotspotMode='manual';

function renderExplodeHotspots(container, explodeStats, rows, cols, boardCells, manualStats){
  if(!container||!rows||!cols)return;
  const ex=explodeHotspotRows(explodeStats, rows, cols, boardCells, 3);
  const mn=explodeHotspotRows(manualStats, rows, cols, boardCells, 3);
  if(!ex.total && !mn.total)return;   // 还没有数据（或老记录没有这项统计）就不占地方
  const box=document.createElement('div');
  box.className='explode-hotspots';
  box.setAttribute('role','button');
  box.tabIndex=0;
  box.setAttribute('aria-label','兵家必争之地，点我查看热力图');
  const head=document.createElement('div');
  head.className='ex-head';
  const title=document.createElement('h4');
  title.className='ex-title';
  title.textContent='兵家必争之地';
  head.appendChild(title);
  const hint=document.createElement('span');
  hint.className='ex-hint';
  hint.textContent='点我查看热力图 →';
  head.appendChild(hint);
  box.appendChild(head);
  const makeRow=function(tag,items){
    const row=document.createElement('div');
    row.className='ex-row';
    const label=document.createElement('span');
    label.className='ex-tag';
    label.textContent=tag;
    row.appendChild(label);
    const list=document.createElement('span');
    list.className='ex-list';
    list.textContent=items.map(function(c){return (c.i+1)+'行'+(c.j+1)+'列 ×'+c.n}).join(' · ')||'—';
    row.appendChild(list);
    return row;
  };
  if(mn.total){
    box.appendChild(makeRow('加点最多',mn.hot));
    box.appendChild(makeRow('加点最少',mn.cold));
  }
  if(ex.total){
    box.appendChild(makeRow('爆炸最多',ex.hot));
    box.appendChild(makeRow('爆炸最少',ex.cold));
  }
  const payload={
    explodeStats:Object.assign({},explodeStats||{}),
    manualStats:Object.assign({},manualStats||{}),
    rows:rows, cols:cols,
    boardCells:boardCells||null,
  };
  const show=function(){ openHotspot(payload); };
  box.onclick=show;
  box.onkeydown=function(e){
    if(e.key==='Enter'||e.key===' '){ e.preventDefault(); show(); }
  };
  container.appendChild(box);
}

function openHotspot(data){
  if(!data||!data.rows||!data.cols)return;
  _hotspotData={
    explodeStats:Object.assign({},data.explodeStats||{}),
    manualStats:Object.assign({},data.manualStats||{}),
    rows:data.rows, cols:data.cols,
    boardCells:data.boardCells||null,
  };
  // 默认先看手动加点；只有旧记录没有加点数据时才落到中心爆炸
  const hasManual=explodeHotspotRows(_hotspotData.manualStats,_hotspotData.rows,_hotspotData.cols,_hotspotData.boardCells,1).total>0;
  _hotspotMode=hasManual?'manual':'explode';
  hotspotRender();
  openModal('hotspotModal');
}

function hotspotSetMode(mode){
  if(mode!=='manual'&&mode!=='explode')return;
  _hotspotMode=mode;
  hotspotRender();
}

function hotspotRender(){
  if(!_hotspotData)return;
  const rows=_hotspotData.rows, cols=_hotspotData.cols;
  const shape=_hotspotData.boardCells;
  const stats=_hotspotMode==='manual'?_hotspotData.manualStats:_hotspotData.explodeStats;
  const tm=document.getElementById('hotspotTabManual');
  const te=document.getElementById('hotspotTabExplode');
  if(tm){tm.classList.toggle('selected',_hotspotMode==='manual');tm.setAttribute('aria-selected',_hotspotMode==='manual'?'true':'false');}
  if(te){te.classList.toggle('selected',_hotspotMode==='explode');te.setAttribute('aria-selected',_hotspotMode==='explode'?'true':'false');}
  const grid=document.getElementById('hotspotGrid');
  if(!grid)return;
  let max=0;
  for(let i=0;i<rows;i++)for(let j=0;j<cols;j++){
    if(shape&&shape[i]&&shape[i][j]==='0')continue;
    const n=Number(stats[i+','+j])||0;
    if(n>max)max=n;
  }
  grid.style.gridTemplateColumns='repeat('+cols+',1fr)';
  grid.replaceChildren();
  const frag=document.createDocumentFragment();
  for(let i=0;i<rows;i++)for(let j=0;j<cols;j++){
    const el=document.createElement('div');
    const blocked=!!(shape&&shape[i]&&shape[i][j]==='0');
    el.className='hotspot-cell'+(blocked?' blocked':'');
    if(!blocked){
      const n=Number(stats[i+','+j])||0;
      const t=max?n/max:0;
      if(n>0){
        el.style.background='hsla(38,92%,55%,'+(0.14+0.76*t).toFixed(3)+')';
        el.style.borderColor='hsla(38,92%,68%,'+(0.22+0.5*t).toFixed(3)+')';
      }
      const text=(i+1)+'行'+(j+1)+'列：'+n+' 次';
      el.title=text;
      el.setAttribute('aria-label',text);
      el.setAttribute('role','img');
    }
    frag.appendChild(el);
  }
  grid.appendChild(frag);
  const sum=document.getElementById('hotspotSummary');
  if(sum){
    const top=explodeHotspotRows(stats,rows,cols,shape,3).hot.filter(function(c){return c.n>0});
    sum.textContent=top.length
      ? '热力最高：'+top.map(function(c){return (c.i+1)+'行'+(c.j+1)+'列 ×'+c.n}).join(' · ')
      : '本局暂无数据';
  }
}


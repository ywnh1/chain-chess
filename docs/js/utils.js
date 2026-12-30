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

/* ═══ 兵家必争之地：每格自身发生爆炸的次数统计 ═══ */
function bumpExplodeStat(x,y){
  const k=x+','+y;
  explodeStats[k]=(explodeStats[k]||0)+1;
}
/// 取爆炸最多的前 N 格与最少的后 N 格（只看可用格；次数相同按行列稳定排序）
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
function renderExplodeHotspots(container, stats, rows, cols, boardCells){
  if(!container||!rows||!cols)return;
  const data=explodeHotspotRows(stats, rows, cols, boardCells, 3);
  if(!data.total)return;   // 还没有爆炸数据（或老记录没有这项统计）就不占地方
  const box=document.createElement('div');
  box.className='explode-hotspots';
  const title=document.createElement('h4');
  title.className='ex-title';
  title.textContent='兵家必争之地';
  box.appendChild(title);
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
  box.appendChild(makeRow('最常被炸',data.hot));
  box.appendChild(makeRow('最少被炸',data.cold));
  container.appendChild(box);
}

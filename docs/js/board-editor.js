// ─── 自定义棋盘形状编辑器（开始 → 棋盘形状 → 自定义） ───
const BE_N=20;          // 工作区 20×20
const BE_PRESET_N=9;    // 预设形状的边长（居中放在工作区里，不至于一上来就是 20×20 那么挤）
let beGrid=[];          // 20×20 布尔矩阵：true = 可用格

function beBlankGrid(fill){
  const g=[];
  for(let i=0;i<BE_N;i++)g.push(new Array(BE_N).fill(!!fill));
  return g;
}
function applyBePreset(name){
  const g=beBlankGrid(false);
  const off=Math.floor((BE_N-BE_PRESET_N)/2);
  const n=BE_PRESET_N, m=Math.floor(n/3);   // 边宽取 1/3
  for(let li=0;li<n;li++)for(let lj=0;lj<n;lj++){
    let on=false;
    if(name==='all')on=true;
    else if(name==='cross')on=(li>=m&&li<n-m)||(lj>=m&&lj<n-m);
    else if(name==='ring')on=(li<m||li>=n-m||lj<m||lj>=n-m);
    else if(name==='lshape')on=(lj<m||li>=n-m);
    else if(name==='ushape')on=(lj<m||lj>=n-m||li>=n-m);
    if(on)g[off+li][off+lj]=true;
  }
  return g;
}
function beUsableCount(){
  let n=0;
  for(let i=0;i<BE_N;i++)for(let j=0;j<BE_N;j++)if(beGrid[i][j])n++;
  return n;
}
/* ── 自定义棋盘库 ──
 * appSettings.customBoards: [{id,name,rows,cols,cells,savedAt}]
 * appSettings.activeCustomBoard: 当前选中的 id
 * 旧版只有一个 customShape；读取时若还没有列表就把它迁移成第一条记录，
 * 迁移后立刻写成数组，之后再删空也不会被反复迁移回来。 */
const CUSTOM_BOARDS_MAX = 30;

function shapeCellCount(shape){
  let n=0;
  for(let i=0;i<shape.rows;i++)for(let j=0;j<shape.cols;j++)if(shape.cells[i][j]==='1')n++;
  return n;
}

function getCustomBoards(){
  let list=appSettings.customBoards;
  if(!Array.isArray(list)){
    list=[];
    const legacy=appSettings.customShape?validateBeShape(appSettings.customShape):null;
    if(legacy){
      list.push({id:'legacy',name:'我的棋盘',rows:legacy.rows,cols:legacy.cols,
        cells:legacy.cells,savedAt:Date.now()});
      appSettings.activeCustomBoard='legacy';
    }
    appSettings.customBoards=list;
  }
  // 逐项校验：旧存档、手改的 JSON 都可能不合法，坏数据直接跳过
  const out=[];
  for(let bi=0;bi<list.length;bi++){
    const b=list[bi];
    if(!b)continue;
    const v=validateBeShape(b);
    if(!v)continue;
    // 老数据可能没有 id：补一个并写回原对象，否则每次读取都换新 id，
    // 点选第二块棋盘后 activeCustomBoard 对不上、开局又退回第一块。
    if(!b.id){
      b.id='b'+Date.now().toString(36)+'_'+bi+Math.random().toString(36).slice(2,6);
    }
    out.push({
      id:b.id,
      name:String(b.name||'自定义棋盘').slice(0,12),
      rows:v.rows,cols:v.cols,cells:v.cells,
      savedAt:b.savedAt||0,
    });
  }
  return out;
}

function saveCustomBoards(list){
  appSettings.customBoards=list.slice(0,CUSTOM_BOARDS_MAX);
  saveSettings();
}

function getActiveCustomBoard(){
  const list=getCustomBoards();
  if(!list.length)return null;
  const id=appSettings.activeCustomBoard;
  return list.find(function(b){return b.id===id})||list[0];
}

function upsertCustomBoard(shape,name,id){
  const list=getCustomBoards();
  const rec={
    id:id||('b'+Date.now().toString(36)+Math.random().toString(36).slice(2,5)),
    name:(name||'自定义棋盘').slice(0,12),
    rows:shape.rows,cols:shape.cols,cells:shape.cells.slice(),
    savedAt:Date.now(),
  };
  const i=list.findIndex(function(b){return b.id===rec.id});
  if(i>=0)list[i]=rec; else list.unshift(rec);
  saveCustomBoards(list);
  appSettings.activeCustomBoard=rec.id;
  saveSettings();
  return rec;
}

function deleteCustomBoard(id){
  const before=getCustomBoards();
  const list=before.filter(function(b){return b.id!==id});
  saveCustomBoards(list);
  if(appSettings.activeCustomBoard===id){
    appSettings.activeCustomBoard=list.length?list[0].id:null;
    saveSettings();
  }
  return list.length!==before.length;
}

// 开局页的列表：点一项即切换使用中的棋盘
function renderCustomBoardList(){
  const box=document.getElementById('customBoardList');
  if(!box)return;
  const list=getCustomBoards();
  const active=getActiveCustomBoard();
  box.replaceChildren();
  if(!list.length){
    const p=document.createElement('p');
    p.className='cs-note';
    p.textContent='还没有自定义棋盘。点「新建」去画一个。';
    box.appendChild(p);
    return;
  }
  list.forEach(function(b){
    const btn=document.createElement('button');
    btn.type='button';
    btn.className='custom-board-item'+(active&&active.id===b.id?' selected':'');
    const n=shapeCellCount(b);
    btn.innerHTML='';
    const nm=document.createElement('span');nm.className='cb-name';nm.textContent=b.name;
    const meta=document.createElement('span');meta.className='cb-meta';
    meta.textContent=b.rows+'×'+b.cols+' · 可用 '+n+' 格 · 最多 '+getMaxPlayersByArea(n)+' 人';
    btn.appendChild(nm);btn.appendChild(meta);
    btn.onclick=function(){
      appSettings.activeCustomBoard=b.id;
      saveSettings();
      renderCustomBoardList();
      if(typeof setupLobbySync==='function')setupLobbySync();
    };
    box.appendChild(btn);
  });
}

// 进入编辑器：id 为空表示新建
let _beTargetId=null;
let beEditingId=null;
function openBoardEditor(id){
  _beTargetId=id||null;
  Router.navigate('board-editor');
}

function updateBeInfo(){
  const el=document.getElementById('beInfo');
  if(!el)return;
  const n=beUsableCount();
  el.textContent='可用格子 '+n+' 个，最多 '+getMaxPlayersByArea(n)+' 人。点格子切换，保存时会自动裁到最小范围。';
}
function renderBeGrid(){
  const box=document.getElementById('beGrid');
  if(!box)return;
  box.style.gridTemplateColumns='repeat('+BE_N+',1fr)';
  box.replaceChildren();
  const frag=document.createDocumentFragment();
  for(let i=0;i<BE_N;i++)for(let j=0;j<BE_N;j++){
    const el=document.createElement('div');
    el.className='be-cell'+(beGrid[i][j]?' on':'');
    el.dataset.i=i;el.dataset.j=j;
    el.setAttribute('role','gridcell');
    el.setAttribute('aria-label',(beGrid[i][j]?'可用':'空洞')+' 第'+(i+1)+'行第'+(j+1)+'列');
    frag.appendChild(el);
  }
  box.appendChild(frag);

  // 一笔涂抹：按下时决定这一笔是「涂上」还是「擦掉」（取起点格的反），
  // 之后滑过多少格都保持同一状态 —— 否则滑过已选格会来回翻转。
  let paintState=null;
  // 返回是否真的改了格子：滑动时只有变化才刷新计数，
  // 否则每挪一格都要重扫 400 格，手机上会掉帧
  const paintCell=function(el){
    if(paintState===null||!el)return false;
    const a=+el.dataset.i,b=+el.dataset.j;
    if(isNaN(a)||isNaN(b))return false;
    if(beGrid[a][b]===paintState)return false;
    beGrid[a][b]=paintState;
    el.classList.toggle('on',paintState);
    return true;
  };
  box.onpointerdown=function(ev){
    if(ev.button!==undefined&&ev.button!==0)return;   // 只响应左键 / 单指
    const t=ev.target.closest?ev.target.closest('.be-cell'):null;
    if(!t||!box.contains(t))return;
    const a=+t.dataset.i,b=+t.dataset.j;
    paintState=!beGrid[a][b];
    paintCell(t);
    updateBeInfo();
    try{box.setPointerCapture(ev.pointerId)}catch(e){}
    ev.preventDefault();
  };
  box.onpointermove=function(ev){
    if(paintState===null)return;
    // 指针捕获后事件目标固定为 box，靠坐标反查实际格子
    const el=document.elementFromPoint(ev.clientX,ev.clientY);
    const t=el&&el.closest?el.closest('.be-cell'):null;
    if(t&&box.contains(t)&&paintCell(t))updateBeInfo();
    ev.preventDefault();
  };
  const endPaint=function(ev){
    if(paintState===null)return;
    paintState=null;
    try{box.releasePointerCapture(ev.pointerId)}catch(e){}
  };
  box.onpointerup=endPaint;
  box.onpointercancel=endPaint;
  // 指针离开页面后再回来时状态可能残留，统一兜底
  box.onpointerleave=function(ev){ if(ev.buttons===0)endPaint(ev); };

  updateBeInfo();
}
// 裁到最小外接矩形，产出 {rows, cols, cells}（cells 每行一个 0/1 串）
function cropBeShape(){
  let i0=BE_N,i1=-1,j0=BE_N,j1=-1;
  for(let i=0;i<BE_N;i++)for(let j=0;j<BE_N;j++)if(beGrid[i][j]){
    if(i<i0)i0=i; if(i>i1)i1=i; if(j<j0)j0=j; if(j>j1)j1=j;
  }
  if(i1<0)return null;
  const cells=[];
  for(let i=i0;i<=i1;i++){
    let row='';
    for(let j=j0;j<=j1;j++)row+=beGrid[i][j]?'1':'0';
    cells.push(row);
  }
  return {rows:i1-i0+1,cols:j1-j0+1,cells};
}
// 校验外部导入的形状：行列范围、位图行数、每行长度、字符集都要对
function validateBeShape(o){
  if(!o||typeof o!=='object')return null;
  const rows=parseInt(o.rows,10), cols=parseInt(o.cols,10);
  if(!(rows>0&&cols>0)||rows>BE_N||cols>BE_N)return null;
  if(!Array.isArray(o.cells)||o.cells.length!==rows)return null;
  for(let i=0;i<rows;i++){
    const r=o.cells[i];
    if(typeof r!=='string'||r.length!==cols||!/^[01]+$/.test(r))return null;
  }
  return {rows,cols,cells:o.cells.slice()};
}
function loadBeShape(shape){
  beGrid=beBlankGrid(false);
  const offI=Math.floor((BE_N-shape.rows)/2), offJ=Math.floor((BE_N-shape.cols)/2);
  for(let i=0;i<shape.rows;i++)for(let j=0;j<shape.cols;j++){
    const gi=offI+i, gj=offJ+j;
    if(gi>=0&&gi<BE_N&&gj>=0&&gj<BE_N)beGrid[gi][gj]=shape.cells[i][j]==='1';
  }
  renderBeGrid();
}
function initBoardEditor(){
  // _beTargetId 由 openBoardEditor 传入：有 id = 编辑那块，没有 = 新建
  const targetId=_beTargetId;
  _beTargetId=null;
  beEditingId=targetId||null;

  let shape=null;
  if(targetId){
    const rec=getCustomBoards().find(function(b){return b.id===targetId});
    if(rec)shape={rows:rec.rows,cols:rec.cols,cells:rec.cells};
    // 目标已被删掉：当作新建，别把失效 id 带进保存流程
    else beEditingId=null;
  }
  if(!shape){
    // 新建时以当前使用中的棋盘为起点，省得每次从空白画起
    const a=getActiveCustomBoard();
    if(a)shape={rows:a.rows,cols:a.cols,cells:a.cells};
  }
  if(shape){
    loadBeShape(shape);
  }else{
    beGrid=applyBePreset('all');
    renderBeGrid();
  }

  const ni=document.getElementById('beNameInput');
  if(ni){
    if(beEditingId){
      const rec=getCustomBoards().find(function(b){return b.id===beEditingId});
      ni.value=rec?rec.name:'';
    }else{
      ni.value='自定义 '+(getCustomBoards().length+1);
    }
  }
  const box=document.getElementById('bePresets');
  if(box){
    box.querySelectorAll('.tg-btn').forEach(function(b){
      b.onclick=function(){
        box.querySelectorAll('.tg-btn').forEach(function(x){x.classList.remove('selected')});
        this.classList.add('selected');
        beGrid=applyBePreset(this.dataset.value);
        renderBeGrid();
      };
    });
  }
  const sb=document.getElementById('beSaveBtn');
  if(sb)sb.onclick=beSaveShape;
  const eb=document.getElementById('beExportBtn');
  if(eb)eb.onclick=beExportShape;
  const ib=document.getElementById('beImportBtn');
  if(ib)ib.onclick=beImportShape;
}
function beSaveShape(){
  const shape=cropBeShape();
  if(!shape){alert('至少要留一个可用格子');return;}
  const n=shapeCellCount(shape);
  if(n<9){alert('可用格子只有 '+n+' 个，太少了，填不下几个人');return;}
  const nameEl=document.getElementById('beNameInput');
  const name=(nameEl&&nameEl.value.trim())||('自定义 '+(getCustomBoards().length+1));
  const rec=upsertCustomBoard(shape,name,beEditingId);
  beEditingId=rec.id;
  appSettings.customShape=shape;   // 旧字段同步一份，回滚到旧版本时还能用
  saveSettings();
  const g=document.getElementById('shapeModeGroup');
  if(g)g.querySelectorAll('.tg-btn').forEach(function(b){b.classList.toggle('selected',b.dataset.value==='custom')});
  alert('已保存「'+rec.name+'」：'+shape.rows+'×'+shape.cols+'，可用 '+n+' 格');
  Router.navigate('gameSetup');
}
function beExportShape(){
  const shape=cropBeShape();
  if(!shape){alert('形状是空的，先点几个格子');return;}
  const row=document.getElementById('beExportRow');
  const ta=document.getElementById('beExportArea');
  if(!ta)return;
  ta.value=JSON.stringify({v:1,rows:shape.rows,cols:shape.cols,cells:shape.cells});
  if(row)row.style.display='';
  ta.select();
}
function beImportShape(){
  const inp=document.getElementById('beFileInput');
  if(!inp)return;
  inp.value='';
  inp.click();
}
function onBeFileChosen(ev){
  const f=ev.target.files&&ev.target.files[0];
  ev.target.value='';
  if(!f)return;
  const rd=new FileReader();
  rd.onload=function(e){
    let shape=null;
    try{ shape=validateBeShape(JSON.parse(e.target.result)); }catch(err){ shape=null; }
    if(!shape){alert('这个文件不是有效的形状（需要 rows / cols / cells 三个字段）');return;}
    loadBeShape(shape);
    alert('已载入：'+shape.rows+'×'+shape.cols);
  };
  rd.readAsText(f);
}


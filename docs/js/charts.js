function drawLineChart(canvas,history,colorNames,colors,valueKey){
  if(!canvas||history.length<1)return;
  let dpr=window.devicePixelRatio||1;
  // 同上：布局尺寸不受页面入场动画的 scale 影响
  let w0=canvas.clientWidth||0,h0=canvas.clientHeight||0;
  if(w0<=0||h0<=0)return;
  canvas.width=w0*dpr;
  canvas.height=h0*dpr;
  let ctx=canvas.getContext('2d');
  ctx.scale(dpr,dpr);
  let w=w0,h=h0;
  let pad={top:18,right:8,bottom:22,left:32};
  let cw=w-pad.left-pad.right,ch=h-pad.top-pad.bottom;
  let players=new Set();
  let maxVal=0;
  for(let turn of history){
    for(let pidStr in turn.snapshot){
      let pid=parseInt(pidStr);
      players.add(pid);
      let v=turn.snapshot[pidStr][valueKey];
      if(v>maxVal)maxVal=v;
    }
  }
  // 总数计算
  let totalByTurn=[];
  for(let turn of history){
    let total=0;
    for(let pidStr in turn.snapshot)total+=turn.snapshot[pidStr][valueKey];
    totalByTurn.push(total);
    if(total>maxVal)maxVal=total;
  }
  if(maxVal===0)maxVal=1;
  let sortedPlayers=[...players].sort((a,b)=>a-b);
  ctx.strokeStyle='rgba(128,128,128,.25)';
  ctx.lineWidth=1;
  for(let i=0;i<=4;i++){
    let y=pad.top+(ch*i)/4;
    ctx.beginPath();ctx.moveTo(pad.left,y);ctx.lineTo(w-pad.right,y);ctx.stroke();
  }
  ctx.fillStyle='rgba(128,128,128,.55)';
  ctx.font='9px sans-serif';
  ctx.textAlign='right';
  for(let i=0;i<=4;i++){
    let y=pad.top+(ch*i)/4;
    let val=Math.round(maxVal*(1-i/4));
    ctx.fillText(val,pad.left-4,y+3);
  }
  ctx.textAlign='center';
  let turnCount=history.length;
  for(let i=0;i<turnCount;i++){
    if(turnCount>15&&i%Math.ceil(turnCount/10)!==0)continue;
    let x=pad.left+(cw*i)/(turnCount-1||1);
    ctx.fillText(i,x,h-4);
  }
  // 总数灰线
  ctx.strokeStyle='rgba(128,128,128,.55)';
  ctx.lineWidth=2;ctx.setLineDash([4,3]);
  ctx.beginPath();
  let startedLine=false;
  for(let i=0;i<history.length;i++){
    let total=totalByTurn[i];
    let x=pad.left+(cw*i)/(history.length-1||1);
    let y=pad.top+ch*(1-total/maxVal);
    if(!startedLine){ctx.moveTo(x,y);startedLine=true;}
    else ctx.lineTo(x,y);
  }
  ctx.stroke();ctx.setLineDash([]);
  for(let pid of sortedPlayers){
    let color=colors[pid]||'#888';
    ctx.strokeStyle=color;
    ctx.lineWidth=2;
    ctx.beginPath();
    let started=false;
    for(let i=0;i<history.length;i++){
      let v=history[i].snapshot[String(pid)]?.[valueKey]||0;
      let x=pad.left+(cw*i)/(history.length-1||1);
      let y=pad.top+ch*(1-v/maxVal);
      if(!started){ctx.moveTo(x,y);started=true;}
      else ctx.lineTo(x,y);
    }
    ctx.stroke();
  }
  // 保存图表上下文供全屏使用
  if(canvas.id){
    _chartCtx[canvas.id]={history,colorNames:colorNames||colors,colors,valueKey};
  }
}

/// 场面评分折线：每人不一条线，y 轴可正可负（评分是相对值）。
/// 不和 drawLineChart 合并 —— 那个按「非负累加量」画，负分会被截到 0。
/// 把历史里每一步的评分数组取出来；玩家被淘汰（棋子归 0）后不再给点，
/// 曲线停在出局那一步，而不是掉到 0 拉出一条假谷底。
/// 只在「曾经有子、随后变 0」时判定淘汰，避免初始局面（所有人 0 子）被误判。
function ratingPointsUntilElimination(history){
  const out=[];
  const seen=new Set();
  const dead=new Set();
  for(let i=0;i<history.length;i++){
    const r=history[i]&&history[i].rating;
    const snap=history[i]&&history[i].snapshot;
    if(snap){
      for(const pidStr in snap){
        const d=snap[pidStr];
        if(!d||typeof d.pieces!=='number')continue;
        const pid=parseInt(pidStr,10);
        if(d.pieces>0)seen.add(pid);
        else if(seen.has(pid))dead.add(pid);
      }
    }
    out.push(Array.isArray(r)?r.map(function(v,p){
      return dead.has(p)?null:v;
    }):null);
  }
  return out;
}
function drawRatingChart(canvas, history, colorNames, colors){
  if(!canvas) return;
  const pts = ratingPointsUntilElimination(history);
  // 只统计真实数字：缺失步的 null 不能当成 0 参与坐标轴（否则曲线被压扁）
  const valid = pts.filter(function(a){ return Array.isArray(a) && a.some(function(v){ return typeof v === 'number'; }); });
  if(valid.length < 2) return;

  let minV = 0, maxV = 0;
  for(const arr of valid) for(const v of arr){
    if(typeof v !== 'number') continue;
    if(v < minV) minV = v;
    if(v > maxV) maxV = v;
  }
  if(maxV === minV) maxV = minV + 1;

  // 用布局尺寸（clientWidth/Height）而不是 getBoundingClientRect：
  // 页面入场动画带 scale(.97)，rect 会返回缩放后的宽度，画出来就只占卡片的一大半。
  const dpr = window.devicePixelRatio || 1;
  const w = canvas.clientWidth || 0, h = canvas.clientHeight || 0;
  if(w <= 0 || h <= 0) return;
  canvas.width = w * dpr;
  canvas.height = h * dpr;
  const ctx = canvas.getContext('2d');
  ctx.scale(dpr, dpr);
  const pad = {top:16,right:8,bottom:20,left:40};
  const cw = w - pad.left - pad.right, ch = h - pad.top - pad.bottom;

  const yOf = function(v){ return pad.top + ch * (1 - (v - minV) / (maxV - minV)); };
  const xOf = function(i){ return pad.left + (cw * i) / Math.max(1, history.length - 1); };

  // 网格 + y 轴刻度
  ctx.strokeStyle = 'rgba(128,128,128,.22)';
  ctx.lineWidth = 1;
  ctx.fillStyle = 'rgba(128,128,128,.55)';
  ctx.font = '9px sans-serif';
  ctx.textAlign = 'right';
  for(let i=0;i<=4;i++){
    const v = maxV - (maxV - minV) * i / 4;
    const y = yOf(v);
    ctx.beginPath(); ctx.moveTo(pad.left, y); ctx.lineTo(w - pad.right, y); ctx.stroke();
    ctx.fillText(Math.round(v), pad.left - 4, y + 3);
  }
  // 零线加重：正负分界线，一眼能看出谁在被压制
  if(minV < 0 && maxV > 0){
    ctx.strokeStyle = 'rgba(160,160,160,.5)';
    ctx.beginPath(); ctx.moveTo(pad.left, yOf(0)); ctx.lineTo(w - pad.right, yOf(0)); ctx.stroke();
  }

  const playerCount = Math.max.apply(null, valid.map(function(a){ return a.length; }));
  for(let p = 0; p < playerCount; p++){
    ctx.strokeStyle = colors[p] || '#888';
    ctx.lineWidth = 2;
    ctx.beginPath();
    let started = false;
    for(let i = 0; i < pts.length; i++){
      const arr = pts[i];
      if(!arr || typeof arr[p] !== 'number') continue;
      const x = xOf(i), y = yOf(arr[p]);
      if(!started){ ctx.moveTo(x, y); started = true; }
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
  }

  // x 轴首尾
  ctx.fillStyle = 'rgba(128,128,128,.55)';
  ctx.textAlign = 'center';
  ctx.fillText('0', xOf(0), h - 6);
  ctx.fillText(String(history.length - 1), xOf(history.length - 1), h - 6);
}

// ─── 统一图表渲染（暂停/结算/checkout 共用） ───
function renderGameCharts(container, history, opts){
  const {winner,colorNames,colors,eliminated,chainStats,maxChain,showTitle,onReplay,_noBack}=opts||{};
  const cNames=colorNames||colors||[];
  const lastSnap=history.length>0?history[history.length-1].snapshot:{};
  if(showTitle&&winner!==null&&winner!==undefined){
    let t=document.createElement('h2');
    // 名字可能来自局域网对端 / 历史记录：只用 textContent 插入
    const dot=document.createElement('span');
    dot.className='winner-color';
    dot.style.background=colors[winner]||'#888';
    t.appendChild(dot);
    t.appendChild(document.createTextNode((cNames[winner]||getPlayerLabel(winner))+' 获胜'));
    container.appendChild(t);
  }else if(showTitle&&winner===undefined){
    let t=document.createElement('h2');t.textContent='对局统计';container.appendChild(t);
  }
  if(!opts._noGrid){
    let grid=document.createElement('div');grid.className='stats-grid';
    let active=[];
    for(let p=0;p<maxPlayers;p++){
      if(eliminated&&eliminated.has(p))continue;
      let snap=lastSnap[String(p)];
      if(snap&&snap.pieces>0)active.push(p);
    }
    if(active.length===0&&winner!==null&&winner!==undefined)active=[winner];
    for(let pid of active){
      let snap=lastSnap[String(pid)],pieces=snap?snap.pieces:0,points=snap?snap.points:0;
      let card=document.createElement('div');card.className='stat-card';
      if(pid===winner)card.style.border=`1px solid ${colors[pid]||'#888'}`;
      let cs=chainStats&&chainStats[pid];
      let csStr=cs&&cs.triggered>0?`<div class="lbl" style="margin-top:4px">连爆 ${cs.triggered} 次 · 最高 ${cs.maxChain} 连</div>`:'';
      card.innerHTML=`<div class="name"></div>
        <div class="num" style="color:${colors[pid]||'#888'}">${pieces}</div><div class="lbl">棋子</div>
        <div class="num" style="color:${colors[pid]||'#888'}">${points}</div><div class="lbl">点数</div>${csStr}`;
      // 名字单独用 DOM 插入（其余字段都是本机数字/常量）
      const nameEl=card.querySelector('.name');
      if(nameEl){
        const dotEl=document.createElement('span');
        dotEl.className='color-dot';
        dotEl.style.background=colors[pid]||'#888';
        nameEl.appendChild(dotEl);
        nameEl.appendChild(document.createTextNode((cNames[pid]||getPlayerLabel(pid))+(pid===winner?' ★':'')));
      }
      grid.appendChild(card);
    }
    container.appendChild(grid);
  }
  if(maxChain&&maxChain.player!==null&&maxChain.length>0){
    let ci=document.createElement('p');
    ci.style.cssText='font-size:.75rem;color:var(--dim);margin:4px 0;text-align:center;';
    // 使用 DOM 方法避免 XSS
    ci.innerHTML='最高连爆：<span id="maxChainColor"></span> 触发 <strong></strong> 连爆';
    const colorSpan=ci.querySelector('span');
    if(colorSpan)colorSpan.style.color=colors[maxChain.player]||'#888';
    const strongEl=ci.querySelector('strong');
    if(strongEl)strongEl.textContent=String(maxChain.length);
    const nameText=document.createTextNode(cNames[maxChain.player]||getPlayerLabel(maxChain.player));
    if(colorSpan)colorSpan.appendChild(nameText);
    container.appendChild(ci);
  }
  if(history&&history.length>=2){
    let id1='cP_'+Date.now()+'_'+Math.random().toString(36).slice(2,6);
    let id2='cPt_'+Date.now()+'_'+Math.random().toString(36).slice(2,6);
    let b1=document.createElement('div');b1.className='chart-box';
    b1.innerHTML=`<h4 style="cursor:pointer" onclick="showFullscreenChart('${id1}')">棋子数变化</h4><canvas id="${id1}" onclick="showFullscreenChart('${id1}')" style="cursor:pointer"></canvas>`;
    container.appendChild(b1);
    let b2=document.createElement('div');b2.className='chart-box';
    b2.innerHTML=`<h4 style="cursor:pointer" onclick="showFullscreenChart('${id2}')">点数变化</h4><canvas id="${id2}" onclick="showFullscreenChart('${id2}')" style="cursor:pointer"></canvas>`;
    container.appendChild(b2);
    // 等待 Canvas 可见后再绘制（兼容 Router 页面过渡延迟）
    function drawWhenReady(cid,h,cn,co,k){
      const el=document.getElementById(cid);
      if(!el)return;
      (function poll(){
        const r=el.getBoundingClientRect();
        if(r.width>0&&r.height>0)drawLineChart(el,h,cn,co,k);
        else requestAnimationFrame(poll);
      })();
    }
    drawWhenReady(id1,history,cNames,colors,'pieces');
    drawWhenReady(id2,history,cNames,colors,'points');

    /* ─── 场面评分（ML）───
     * 评分是每步落子后异步算出来的；早期步可能缺数据，曲线从有数据处开始。
     * 没有评分（PWA 引擎未实现 rate_board）时整块不显示，不留空图。 */
    if(history.some(function(h){ return Array.isArray(h && h.rating); })){
      const id3 = 'cR_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6);
      const b3 = document.createElement('div');
      b3.className = 'chart-box';
      // 评分图暂不支持全屏（负值坐标系与全屏重绘逻辑不同），所以不给点击态，
      // 免得用户点了没反应。
      // 用户要求：标题不带括号解释，就叫「场面评分」
      b3.innerHTML = '<h4>场面评分</h4><canvas id="' + id3 + '"></canvas>';
      container.appendChild(b3);
      (function poll(){
        const el = document.getElementById(id3);
        if(!el) return;
        const r = el.getBoundingClientRect();
        if(r.width > 0 && r.height > 0) drawRatingChart(el, history, cNames, colors);
        else requestAnimationFrame(poll);
      })();

    }
  }
  if(onReplay){let btn=document.createElement('button');btn.className='glass-btn primary';btn.textContent='再来一局';btn.onclick=onReplay;container.appendChild(btn)}
  if(!_noBack){
    let bh=document.createElement('button');bh.className='glass-btn primary';bh.textContent='返回主界面';bh.style.marginTop='6px';bh.onclick=()=>Router.navigate('welcome');container.appendChild(bh);
  }
}

// 根据保存的配置直接重开游戏（不再读 DOM，确保与上次配置完全一致）

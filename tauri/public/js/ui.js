// ─── 兼容旧函数（逐步迁移） ───
function show(s) { Router.navigate(s); }
function goHome() {
  document.querySelectorAll('.settlement').forEach(e => { if (e.id !== 'pauseOverlay') e.remove() });
  document.getElementById('pauseOverlay').style.display = 'none';
  Router.navigate('welcome');
}
function exitApp(){
  // 先交给原生退出。exit_app 成功时进程会结束，不要在这之前把当前页重置回首页；
  // 只有在命令不可用或调用失败时才退回「回到首页」的兜底行为。
  const finish = function(){ exitGame(); };
  try {
    if (window.__TAURI_INTERNALS__ && window.__TAURI_INTERNALS__.invoke) {
      window.__TAURI_INTERNALS__.invoke('exit_app').catch(function(e){
        logWarn('Exit app failed:', e);
        finish();
      });
    } else {
      finish();
    }
  } catch(e) {
    logWarn('Exit app error:', e);
    finish();
  }
}
function showExitConfirm(){
  openModal('exitConfirm');
}
function confirmExitApp(){
  closeModal('exitConfirm');
  exitApp();
}


function showHistory(){ Router.navigate('history'); }
// Tauri invoke helper
/* debug: set DEBUG=false to silence all console */
const DEBUG = true;
function logWarn(){if(DEBUG)console.warn.apply(console,arguments)}

function tauriInvoke(cmd, args){
  return window.__TAURI_INTERNALS__ && window.__TAURI_INTERNALS__.invoke 
    ? window.__TAURI_INTERNALS__.invoke(cmd, args || {})
    : Promise.reject(new Error('Not in Tauri'));
}
/// 打开外部链接。
///
/// WebView 里 `<a target="_blank">` 点了没反应（没有新窗口），所以一律走这里：
/// Tauri 环境交给 Rust 侧的 open_external（系统浏览器），浏览器 PWA 用 window.open。
function openExternal(url){
  if(!url) return;
  if(window.__TAURI_INTERNALS__ && window.__TAURI_INTERNALS__.invoke){
    return window.__TAURI_INTERNALS__.invoke('open_external', {url}).catch(function(){
      // 命令不可用（旧版本 / 未注册）时回退
      try{ window.open(url, '_blank', 'noopener'); }catch(e){}
    });
  }
  try{ window.open(url, '_blank', 'noopener'); }catch(e){}
  return Promise.resolve();
}

// ── 跨对局战绩统计 ──
// 字段缺失的老记录按能确认的部分统计，不假设也不丢数据。
function computeStats(records){
  const s={total:0,finished:0,inProgress:0,longestChain:0,longestChainPlayer:null,modes:{}};
  if(!Array.isArray(records))return s;
  for(const r of records){
    if(!r||typeof r!=='object')continue;
    s.total++;
    const md=r.mode||'local';
    s.modes[md]=(s.modes[md]||0)+1;
    if(r.finished!==false){
      s.finished++;
      // maxChain: {player, length}；老记录可能缺字段。未完成局的连锁还在变化，不参与“最长连锁”。
      const lc=r.maxChain&&typeof r.maxChain.length==='number'?r.maxChain.length:0;
      if(lc>s.longestChain){s.longestChain=lc;s.longestChainPlayer=r.maxChain.player;}
    }
  }
  s.inProgress=s.total-s.finished;
  return s;
}

const _MODE_LABEL={local:'本地',ai:'AI对战',eve:'斗蛐蛐',lan:'局域网'};
const _MODE_LABEL_UI={all:'全部',local:'本地',ai:'AI 对战',eve:'斗蛐蛐',lan:'局域网'};
const _AI_LABEL={strategy:'策略',alphabeta:'A-B',pvs:'PVS'};

function escapeHtml(s){
  return String(s==null?'':s).replace(/[&<>"']/g,function(c){
    return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c];
  });
}

/// 每个 AI 座位的算法/深度来自 playerTypes + aiConfigs；没有这些字段时返回空数组。
function historyAiSeats(r){
  if(!r||typeof r!=='object')return [];
  const types=Array.isArray(r.playerTypes)?r.playerTypes:[];
  const cfgs=(r.aiConfigs&&typeof r.aiConfigs==='object'&&!Array.isArray(r.aiConfigs))?r.aiConfigs:{};
  let n=Number(r.playerCount)||0;
  if(types.length>n)n=types.length;
  for(const k in cfgs){
    const idx=Number(k);
    if(Number.isInteger(idx)&&idx>=0&&idx+1>n)n=idx+1;
  }
  const out=[];
  for(let p=0;p<n;p++){
    const cfg=cfgs[p]||cfgs[String(p)]||null;
    let type=types[p]||'';
    if(!type&&cfg&&typeof cfg.algorithm==='string')type=cfg.algorithm;
    if(!type||type==='human')continue;
    let depth=null;
    if(cfg&&cfg.depth!=null){
      const d=Number(cfg.depth);
      if(Number.isFinite(d))depth=d;
    }
    out.push({player:p,algorithm:type,depth:depth});
  }
  return out;
}

function historyAiSummary(r){
  const seats=historyAiSeats(r);
  if(!seats.length)return Number(r.aiCount)>0?'AI 算法未记录':'';
  const counts={};
  for(const s of seats){
    const k=_AI_LABEL[s.algorithm]||s.algorithm;
    counts[k]=(counts[k]||0)+1;
  }
  const parts=Object.keys(counts).map(function(k){return counts[k]>1?k+'×'+counts[k]:k});
  const depths=[];
  for(const s of seats){if(s.depth!=null&&!depths.includes(s.depth))depths.push(s.depth)}
  if(depths.length===1)parts.push('深度 '+depths[0]);
  else if(depths.length>1)parts.push('深度 '+depths.join('/'));
  return parts.join(' · ');
}

function historyAiSearchText(r){
  const seats=historyAiSeats(r);
  const parts=[];
  for(const s of seats){
    parts.push(s.algorithm,_AI_LABEL[s.algorithm]||'');
  }
  if(!seats.length&&Number(r.aiCount)>0)parts.push('算法未记录');
  return parts.join(' ');
}

function aiSeatsAlgorithmSummary(seats){
  const uniq=[];
  for(const s of seats)if(!uniq.includes(s.algorithm))uniq.push(s.algorithm);
  return uniq.join(' / ');
}

function aiSeatsDepthSummary(seats){
  const ds=[];
  for(const s of seats)if(s.depth!=null&&!ds.includes(s.depth))ds.push(s.depth);
  return ds.length===1?ds[0]:0;
}

/// 兼容旧的全局 aiAlgorithm/aiDepth：真正的权威数据是每座位 aiConfigs。
function syncAiGlobalsFromConfigs(){
  const seats=historyAiSeats({
    playerCount:maxPlayers,
    playerTypes:getPlayerTypesArray(),
    aiConfigs:aiConfigs||{},
    aiCount:aiPlayers.size,
  });
  aiAlgorithm=aiSeatsAlgorithmSummary(seats);
  aiDepth=aiSeatsDepthSummary(seats);
}

function renderHistoryStats(list){
  const box=document.getElementById('historyStats');
  if(!box)return;
  const s=computeStats(list);
  if(!s.total){box.style.display='none';box.innerHTML='';return;}
  const parts=['ai','eve','local'].map(function(k){
    return _MODE_LABEL_UI[k]+' '+(s.modes[k]||0);
  });
  if(s.modes.lan)parts.push(_MODE_LABEL_UI.lan+' '+s.modes.lan);
  box.innerHTML=
    '<div class="ho-metrics">'+
      '<div class="ho-metric"><span class="ho-num">'+s.total+'</span><span class="ho-label">局数</span></div>'+
      '<div class="ho-metric"><span class="ho-num">'+s.finished+'</span><span class="ho-label">已完成</span></div>'+
      '<div class="ho-metric"><span class="ho-num">'+s.longestChain+'</span><span class="ho-label">最长连锁</span></div>'+
    '</div>'+
    '<div class="ho-modes">'+parts.join(' · ')+'</div>'+
    '<div class="ho-foot"><button type="button" class="ho-link" onclick="Router.navigate(\'history-rank\')">统计与排名 →</button></div>';
  box.style.display='block';
}

// ── 统计与排名二级页 ──
let _historyRankAll=[];
let _historyRankMode='all';

function historyAiRanking(records){
  const groups=new Map();
  let unknownGames=0;
  for(const r of records){
    if(!r||r.finished===false)continue;
    const seats=historyAiSeats(r);
    const hasAi=seats.length>0||Number(r.aiCount)>0;
    if(!hasAi)continue;
    if(!seats.length){unknownGames++;continue}
    const keys=new Set();
    for(const s of seats){
      const key=(s.algorithm||'?')+'|'+(s.depth==null?'?':s.depth);
      if(keys.has(key))continue;
      keys.add(key);
      if(!groups.has(key))groups.set(key,{algorithm:s.algorithm,depth:s.depth,games:0,wins:0,losses:0,unknown:false});
      groups.get(key).games++;
    }
    const winner=r.winner;
    let winKey=null;
    if(winner!==null&&winner!==undefined){
      const ws=seats.find(function(s){return s.player===winner});
      if(ws)winKey=(ws.algorithm||'?')+'|'+(ws.depth==null?'?':ws.depth);
    }
    for(const key of keys){
      const g=groups.get(key);
      if(winKey===key)g.wins++; else g.losses++;
    }
  }
  const rows=Array.from(groups.values());
  rows.sort(function(a,b){
    return (b.wins-a.wins)||(b.games-a.games)||String(a.algorithm).localeCompare(String(b.algorithm));
  });
  if(unknownGames>0)rows.push({algorithm:null,depth:null,games:unknownGames,wins:null,losses:null,unknown:true});
  return rows;
}

function historyLongestChain(records){
  return records.filter(function(r){
    return r&&r.finished!==false&&r.maxChain&&typeof r.maxChain.length==='number'&&r.maxChain.length>0;
  }).sort(function(a,b){
    return (b.maxChain.length-a.maxChain.length)||String(b.time||'').localeCompare(String(a.time||''));
  }).slice(0,10);
}

function historyAiRankingHtml(rows){
  if(!rows.length)return '<div class="empty">当前筛选下没有 AI 对局记录</div>';
  let html='<div class="hr-table">'+
    '<div class="hr-row head"><span>#</span><span>算法 / 深度</span><span class="hr-num">场次</span><span class="hr-num">胜</span><span class="hr-num">负</span><span class="hr-num">胜率</span></div>';
  rows.forEach(function(row,i){
    const name=row.unknown?'未记录':( _AI_LABEL[row.algorithm]||row.algorithm||'未记录' );
    const depth=row.unknown?'—':(row.depth==null?'深度未记录':'深度 '+row.depth);
    const total=row.unknown?0:(row.wins+row.losses);
    const rate=total>0?((row.wins*100/total).toFixed(1)+'%'):'—';
    html+='<div class="hr-row'+(row.unknown?' hr-unknown':'')+'">'+
      '<span class="hr-rank">'+(row.unknown?'—':(i+1))+'</span>'+
      '<span class="hr-alg"><span class="hr-alg-name">'+escapeHtml(name)+'</span><span class="hr-alg-depth">'+escapeHtml(depth)+'</span></span>'+
      '<span class="hr-num">'+row.games+'</span>'+
      '<span class="hr-num hr-win">'+(row.unknown?'—':row.wins)+'</span>'+
      '<span class="hr-num hr-loss">'+(row.unknown?'—':row.losses)+'</span>'+
      '<span class="hr-num hr-rate">'+rate+'</span>'+
    '</div>';
  });
  return html+'</div>';
}

function historyChainRankingHtml(rows){
  if(!rows.length)return '<div class="empty">当前筛选下没有连锁记录</div>';
  let html='<div class="hr-chain-list">';
  rows.forEach(function(r,i){
    const p=r.maxChain&&Number.isInteger(r.maxChain.player)?r.maxChain.player:null;
    const name=p!=null?((r.colorNames&&r.colorNames[p])||('玩家 '+(p+1))):'—';
    const color=p!=null?playerColor(p,colorsOfRecord(r,r.playerCount||2)):'#888';
    const mode=_MODE_LABEL_UI[r.mode||'local']||_MODE_LABEL[r.mode||'local']||'未知';
    html+='<div class="hr-chain-row">'+
      '<span class="hr-rank">'+(i+1)+'</span>'+
      '<span class="hr-chain-main"><span class="hr-chain-player"><span class="hr-chain-dot" style="background:'+color+'"></span><span class="hr-chain-name">'+escapeHtml(name)+'</span></span><span class="hr-chain-sub">'+escapeHtml(mode)+' · '+escapeHtml(r.time||'')+'</span></span>'+
      '<span class="hr-chain-len">'+r.maxChain.length+' 连</span>'+
    '</div>';
  });
  return html+'</div>';
}

function historyRankModeChipsHtml(){
  return ['all','ai','eve','local','lan'].map(function(k){
    return '<button type="button" class="hf-chip'+(_historyRankMode===k?' selected':'')+'" onclick="historyRankSetMode(\''+k+'\')">'+_MODE_LABEL_UI[k]+'</button>';
  }).join('');
}

function historyRankModeRows(allStats){
  return ['ai','eve','local','lan'].map(function(k){
    const count=allStats.modes[k]||0;
    const pct=allStats.total?Math.round(count*100/allStats.total):0;
    return '<div class="hr-mode-row'+(_historyRankMode===k?' active':'')+'">'+
      '<span class="hr-mode-name">'+_MODE_LABEL_UI[k]+'</span>'+
      '<span class="hr-mode-bar"><span style="width:'+pct+'%"></span></span>'+
      '<span class="hr-mode-count">'+count+'</span>'+
    '</div>';
  }).join('');
}

function historyRankSetMode(mode){
  _historyRankMode=mode;
  renderHistoryRankContent();
}

function renderHistoryRankContent(){
  const body=document.getElementById('historyRankBody');
  if(!body)return;
  const all=_historyRankAll;
  if(!all.length){
    body.innerHTML='<div class="empty">暂无历史记录</div>';
    return;
  }
  const filtered=_historyRankMode==='all'?all:all.filter(function(r){return (r.mode||'local')===_historyRankMode});
  const stats=computeStats(filtered);
  const allStats=computeStats(all);
  const aiRows=historyAiRanking(filtered);
  const chainRows=historyLongestChain(filtered);
  body.innerHTML=
    '<div class="hr-mode-chips" role="group" aria-label="按模式筛选历史统计">'+historyRankModeChipsHtml()+'</div>'+
    '<section class="hr-card"><h4>总体统计</h4>'+
      '<div class="hr-summary">'+
        '<div class="hr-metric"><span class="hr-num">'+stats.total+'</span><span class="hr-label">局数</span></div>'+
        '<div class="hr-metric"><span class="hr-num">'+stats.finished+'</span><span class="hr-label">已完成</span></div>'+
        '<div class="hr-metric"><span class="hr-num">'+stats.inProgress+'</span><span class="hr-label">进行中</span></div>'+
      '</div>'+
      '<div class="hr-mode-dist-title">模式分布（全部历史）</div>'+
      '<div class="hr-mode-dist">'+historyRankModeRows(allStats)+'</div>'+
    '</section>'+
    '<section class="hr-card"><h4>AI 算法战绩榜</h4>'+historyAiRankingHtml(aiRows)+
      '<p class="hr-note">仅统计已完成对局；同一局里同一算法/深度的多个座位只计一场。旧记录缺少每座位算法信息时归入“未记录”。</p>'+
    '</section>'+
    '<section class="hr-card"><h4>最长连锁榜</h4>'+historyChainRankingHtml(chainRows)+
      '<p class="hr-note">仅统计已完成对局，按最长连锁排序，最多显示前 10 局。</p>'+
    '</section>';
}

function renderHistoryRankPage(){
  const body=document.getElementById('historyRankBody');
  if(!body)return;
  body.innerHTML='<div class="empty">加载中...</div>';
  tauriInvoke('load_game_history').then(function(raw){
    _historyRankAll=Array.isArray(raw)?raw:[];
    renderHistoryRankContent();
  }).catch(function(){
    body.innerHTML='<div class="empty">历史记录加载失败</div>';
  });
}

// ── 历史记录搜索/筛选 ──
let _historyQuery='',_historyMode='all',_historySearchTimer=null;

function filterHistory(list){
  if(!Array.isArray(list))return [];
  // 忽略空格差异，让「AI 对战」也能匹配「AI对战」
  const q=_historyQuery.trim().toLowerCase().replace(/\s+/g,'');
  return list.filter(r=>{
    if(!r)return false;
    if(_historyMode!=='all'&&(r.mode||'local')!==_historyMode)return false;
    if(!q)return true;
    const hay=[(_MODE_LABEL[r.mode||'local']||''),(r.colorNames||[]).join(' '),historyAiSearchText(r)].join(' ').toLowerCase().replace(/\s+/g,'');
    return hay.indexOf(q)>=0;
  });
}
function onHistorySearchInput(){
  clearTimeout(_historySearchTimer);
  _historySearchTimer=setTimeout(()=>{
    const inp=document.getElementById('historySearch');
    _historyQuery=inp?inp.value:'';
    loadHistoryList();
  },150);
}
function setHistoryMode(btn){
  _historyMode=(btn&&btn.dataset.mode)||'all';
  const box=document.getElementById('historyModeChips');
  if(box)box.querySelectorAll('.hf-chip').forEach(b=>b.classList.toggle('selected',b===btn));
  loadHistoryList();
}

function loadHistoryList(){
  let el=document.getElementById('historyList');
  // 列表要重建：先退出多选，否则选中集合会指向已经不存在的行
  if(_multiSelectActive)exitMultiSelect();
  _historyRecords={};   // 列表重建后旧记录不再被引用，避免清空/批量删除后占内存
  el.innerHTML='<div class="empty">加载中...</div>';
  tauriInvoke('load_game_history').then(raw=>{
    const all=Array.isArray(raw)?raw:[];
    renderHistoryStats(all);
    const list=filterHistory(all);
    if(!list.length){
      el.innerHTML='<div class="empty">'+(all.length?'没有匹配的记录':'暂无历史记录')+'</div>';
      return;
    }
    el.innerHTML='';
    const frag=document.createDocumentFragment();
    // 倒序显示（最新的在前），未完成的排在前面
    let unfinishedRecords = [];
    let finishedRecords = [];
    for(let i=list.length-1;i>=0;i--){
      if(list[i].finished === false){
        unfinishedRecords.push(list[i]);
      }else{
        finishedRecords.push(list[i]);
      }
    }
    // 先渲染未完成的（可继续）
    for(let r of unfinishedRecords){
      _historyRecords[r.id]=r;
      let div=document.createElement('div');div.className='history-item';
      div.dataset.recordId=r.id;
      div.style.cssText = 'border-color:var(--accent2);cursor:default';
      let modeLabel=r.mode==='ai'?'AI对战':(r.mode==='eve'?'AI斗蛐蛐':'本地对战');
      const aiText=historyAiSummary(r);
      let innerHtml=`
        <span class="sel-chk"></span>
        <div class="h-time" style="color:var(--accent2)">进行中</div>
        <div class="h-info">${modeLabel} · ${r.boardSize}×${r.boardCols||r.boardSize} · ${r.playerCount}人${r.aiCount>0?(' · AI×'+r.aiCount):''}</div>
        <div class="h-winner" style="color:var(--accent2)">进行中 · ${r.playerCount} 人模式</div>
        ${aiText?'<div class="h-details">AI: '+escapeHtml(aiText)+'</div>':''}
        <div style="margin-top:4px;display:flex;gap:6px">
          <button class="glass-btn primary" id="continueFromHistoryBtn" style="flex:1;padding:6px 8px;font-size:.78rem">▶ 继续游戏</button>
          <button class="glass-btn" id="forkHistoryBtn" style="padding:6px 10px;font-size:.78rem">⑂ Fork</button>
          <button class="glass-btn danger" id="discardHistoryBtn" style="padding:6px 10px;font-size:.78rem">放弃</button>
        </div>
      `;
      div.innerHTML = innerHtml;
      let btn = div.querySelector('#continueFromHistoryBtn');
      if(btn){
        btn.id = '';
        btn.onclick = function(e){e.stopPropagation(); continueFromHistory(r); };
      }
      let dbtn = div.querySelector('#discardHistoryBtn');
      if(dbtn){
        dbtn.id = '';
        dbtn.onclick = function(e){e.stopPropagation(); discardHistoryRecord(r); };
      }
      let fbtn = div.querySelector('#forkHistoryBtn');
      if(fbtn){
        fbtn.id = '';
        fbtn.onclick = function(e){e.stopPropagation(); forkHistoryRecord(r); };
      }
      // 复选框点击
      const chk=div.querySelector('.sel-chk');
      if(chk)chk.onclick=function(e){e.stopPropagation();if(!_multiSelectActive)enterMultiSelect();toggleSelection(r.id)};
      initLongPress(div,r.id);
      frag.appendChild(div);
    }
    // 已完成的历史记录
    for(let r of finishedRecords){
      _historyRecords[r.id]=r;
      let div=document.createElement('div');div.className='history-item';
      div.dataset.recordId=r.id;
      let modeLabel=r.mode==='ai'?'AI对战':(r.mode==='eve'?'AI斗蛐蛐':'本地对战');
      let winnerName=(r.colorNames&&r.colorNames[r.winner])||(r.winner!==null&&r.winner!==undefined?`玩家 ${r.winner+1}`:'平局');
      let winnerColor=r.winner!==null&&r.winner!==undefined?playerColor(r.winner,colorsOfRecord(r,r.playerCount||maxPlayers)):'#888';
      div.style.cursor='pointer';
      div.onclick=function(){const rid=parseInt(this.dataset.recordId);const r=_historyRecords[rid];if(r)showHistoryDetail(r)};
      const aiText=historyAiSummary(r);
      div.innerHTML=`
        <span class="sel-chk"></span>
        <div class="h-time">${r.time}</div>
        <div class="h-info">${modeLabel} · ${r.boardSize}×${r.boardCols||r.boardSize} · ${r.playerCount}人${r.aiCount>0?(' · AI×'+r.aiCount):''}${historyHasCheat(r.history)?'<span class="h-cheat">含作弊</span>':''}</div>
        <div class="h-winner" style="color:${winnerColor}">${winnerName}</div>
        ${aiText?'<div class="h-details">AI: '+escapeHtml(aiText)+'</div>':''}
        <div style="margin-top:6px"><button class="glass-btn primary" id="replayFromListBtn" style="padding:5px 12px;font-size:.75rem">▶ 回放</button></div>
      `;
      // 回放按钮（不触发条目详情跳转）
      const rbtn=div.querySelector('#replayFromListBtn');
      if(rbtn){
        rbtn.id='';
        rbtn.onclick=function(e){
          e.stopPropagation();
          const rid=parseInt(div.dataset.recordId);
          const rec=_historyRecords[rid];
          if(!rec)return;
          const historyData=expandHistory(rec.history, rec.playerCount||maxPlayers);
          openReplay({
            size: rec.boardSize || 7,
            cols: rec.boardCols || rec.boardSize || 7,
            cells: rec.boardCells || null,
            maxPlayers: rec.playerCount || 2,
            borderMode: rec.borderMode || 'default',
            capMode: rec.capMode || '4',
            gameCount: rec.gameCount || 0,
            colorNames: rec.colorNames,
            colors: colorsOfRecord(rec,rec.playerCount||maxPlayers),
            history: historyData,
          });
        };
      }
      // 复选框点击
      const chk=div.querySelector('.sel-chk');
      if(chk)chk.onclick=function(e){e.stopPropagation();if(!_multiSelectActive)enterMultiSelect();toggleSelection(r.id)};
      initLongPress(div,r.id);
      frag.appendChild(div);
    }
    el.appendChild(frag);
  }).catch(()=>{
    el.innerHTML='<div class="empty">暂无历史记录</div>';
  }).finally(() => {
    // 检查是否有已保存的未完成游戏（可继续）
    // 优先读取同步 localStorage（可靠，不依赖异步 IPC）
    let backupState = null;
    try {
      const raw = localStorage.getItem('unfinishedGameState');
      if(raw) backupState = JSON.parse(raw);
    } catch(e) {}
    // 尝试从 Tauri 后端加载
    loadSavedGameState().then(saved => {
      const effectiveState = saved || backupState;
      if(!effectiveState) return;
      const el = document.getElementById('historyList');
      if(!el) return;
      const sep = document.createElement('div');
      sep.style.cssText = 'border-top:1px solid var(--glass-w-08);margin:12px 0 8px;width:100%';
      el.appendChild(sep);
      const div = document.createElement('div');
      div.className = 'history-item';
      div.style.cssText = 'border-color:var(--accent2);cursor:default';
      const modeLabel = effectiveState.gameMode === 'ai' ? 'AI对战'
        : effectiveState.gameMode === 'eve' ? 'AI斗蛐蛐'
        : effectiveState.gameMode === 'lan' ? '局域网' : '本地对战';
      const elimArr = effectiveState.eliminatedPlayers;
      const liveCount = effectiveState.maxPlayers - (elimArr ? (Array.isArray(elimArr) ? elimArr.length : (elimArr.size || 0)) : 0);
      div.innerHTML = `
        <div class="h-time" style="color:var(--accent2)">进行中</div>
        <div class="h-info">${modeLabel} · ${effectiveState.size}×${effectiveState.cols||effectiveState.size} · ${effectiveState.maxPlayers}人${(effectiveState.aiCount||0)>0?(' · AI×'+effectiveState.aiCount):''}</div>
        <div class="h-winner" style="color:var(--accent2)">存活 ${liveCount} 人 · 轮到 ${(effectiveState.colorNames&&effectiveState.colorNames[effectiveState.curPlayer])||'玩家 '+(effectiveState.curPlayer+1)}</div>
        <div style="margin-top:4px;display:flex;gap:6px">
          <button class="glass-btn primary" onclick="continueGame()" style="flex:1;padding:6px 8px;font-size:.78rem">▶ 继续游戏</button>
          <button class="glass-btn danger" onclick="discardSavedGame(event)" style="padding:6px 10px;font-size:.78rem">放弃</button>
        </div>
      `;
      el.appendChild(div);
    }).catch(() => {
      if(!backupState) return;
      const el = document.getElementById('historyList');
      if(!el) return;
      const sep = document.createElement('div');
      sep.style.cssText = 'border-top:1px solid var(--glass-w-08);margin:12px 0 8px;width:100%';
      el.appendChild(sep);
      const div = document.createElement('div');
      div.className = 'history-item';
      div.style.cssText = 'border-color:var(--accent2);cursor:default';
      const modeLabel = backupState.gameMode === 'ai' ? 'AI对战'
        : backupState.gameMode === 'eve' ? 'AI斗蛐蛐'
        : backupState.gameMode === 'lan' ? '局域网' : '本地对战';
      const elimArr = backupState.eliminatedPlayers;
      const liveCount = backupState.maxPlayers - (elimArr ? (Array.isArray(elimArr) ? elimArr.length : (elimArr.size || 0)) : 0);
      div.innerHTML = `
        <div class="h-time" style="color:var(--accent2)">进行中</div>
        <div class="h-info">${modeLabel} · ${backupState.size}×${backupState.cols||backupState.size} · ${backupState.maxPlayers}人${(backupState.aiCount||0)>0?(' · AI×'+backupState.aiCount):''}</div>
        <div class="h-winner" style="color:var(--accent2)">存活 ${liveCount} 人 · 轮到 ${(backupState.colorNames&&backupState.colorNames[backupState.curPlayer])||'玩家 '+(backupState.curPlayer+1)}</div>
        <div style="margin-top:4px;display:flex;gap:6px">
          <button class="glass-btn primary" onclick="continueGame()" style="flex:1;padding:6px 8px;font-size:.78rem">▶ 继续游戏</button>
          <button class="glass-btn danger" onclick="discardSavedGame(event)" style="padding:6px 10px;font-size:.78rem">放弃</button>
        </div>
      `;
      el.appendChild(div);
    });
  });
}
function discardSavedGame(e){
  if(e)e.stopPropagation();
  if(!confirm('确定要放弃这个未完成的游戏吗？'))return;
  clearSavedGameState();
  loadHistoryList();
}
function discardHistoryRecord(record){
  if(!confirm('确定要放弃这个进行中的游戏记录吗？'))return;
  if(record.id){
    tauriInvoke("delete_game_history_record", {recordId: record.id})
      .then(() => loadHistoryList())
      .catch(e => logWarn("Delete history record failed:", e));
  }
  delete _historyRecords[record.id];
}
function exportHistory(){
  tauriInvoke('load_game_history').then(list=>{
    if(!list||list.length===0){
      alert('暂无历史记录可导出');
      return;
    }
    // 紧凑格式（无缩进）：导出用于备份/迁移，体积比缩进版小约四分之一
    const jsonData = JSON.stringify(list);
    return tauriInvoke('export_game_history_dialog', {jsonData}).then(res=>{
      if(res){
        const isFallback = res.startsWith('fallback:');
        const bytes = isFallback ? res.slice(9) : res;
        const info = document.createElement('div');
        info.className = 'history-item';
        info.style.borderColor = 'var(--accent2)';
        info.style.animation = 'fadeIn .3s';
        info.innerHTML = '<div class="h-time">导出成功</div><div class="h-info"></div>';
        info.querySelector('.h-info').textContent = bytes + ' 字节';
        document.getElementById('historyList').insertAdjacentElement('afterbegin', info);
      }
    });
  }).catch(e=>{
    logWarn('Export failed:', e);
    alert('导出失败: ' + (e||'未知错误'));
  });
}
function importHistory(event){
  const file = event.target.files[0];
  if(!file) return;
  const reader = new FileReader();
  reader.onload = function(e){
    try{
      const jsonData = e.target.result;
      // 先验证 JSON 格式
      JSON.parse(jsonData);
      tauriInvoke('import_game_history', {jsonData}).then(count=>{
        if(count>0){
          alert(`成功导入 ${count} 条记录`);
          loadHistoryList();
        }else{
          alert('没有新记录需要导入（全部已存在）');
        }
      }).catch(err=>{
        alert('导入失败: ' + (err||'未知错误'));
      });
    }catch(err){
      alert('文件格式错误，请选择有效的 JSON 文件');
    }
  };
  reader.readAsText(file);
  // 重置 input 以便重复选择同一文件
  event.target.value = '';
}
// ─── 多选模式 ───
let _multiSelectActive=false;
let _selectedIds=new Set();
let _historyRecords={}; // id -> record
let _longPressTimer=null;
function enterMultiSelect(){
  if(_multiSelectActive)return;
  // 没有任何记录时进入多选没有意义，直接提示（长按列表项也走不到这里）
  if(!document.querySelector('#historyList .history-item')){
    showMsg('没有可选择的记录','');
    return;
  }
  _multiSelectActive=true;
  const msBtn=document.getElementById('multiSelectBtn');
  if(msBtn)msBtn.style.display='none';
  document.getElementById('selBar').style.display='flex';
  document.getElementById('selInvertBtn').style.display='';
  document.getElementById('selExportBtn').style.display='';
  document.getElementById('selDeleteBtn').style.display='';
  document.getElementById('selCancelBtn').style.display='';
  document.querySelectorAll('#historyList .history-item').forEach(el=>{
    el.classList.add('sel-mode');
    el.onclick=function(e){
      if(e.target.closest('.sel-chk')||e.target.closest('button'))return;
      const id=parseInt(this.dataset.recordId);
      toggleSelection(id);
    };
  });
  updateSelBar();
  // 进入多选 → 禁用所有"继续游戏"按钮，避免误触
  document.querySelectorAll('#historyList .glass-btn.primary').forEach(b=>{
    b.style.pointerEvents='none';b.style.opacity='.35';
  });
}
function exitMultiSelect(){
  _multiSelectActive=false;
  _selectedIds.clear();
  const msBtn=document.getElementById('multiSelectBtn');
  if(msBtn)msBtn.style.display='';
  document.getElementById('selBar').style.display='none';
  document.getElementById('selInvertBtn').style.display='none';
  document.getElementById('selExportBtn').style.display='none';
  document.getElementById('selDeleteBtn').style.display='none';
  document.getElementById('selCancelBtn').style.display='none';
  document.querySelectorAll('#historyList .history-item').forEach(el=>{
    el.classList.remove('sel-mode','sel-selected');
    const chk=el.querySelector('.sel-chk');
    if(chk)chk.classList.remove('checked');
    el.onclick=function(){
      const rid=parseInt(this.dataset.recordId);
      const r=_historyRecords[rid];
      if(r)showHistoryDetail(r);
    };
  });
  updateSelBar();
  // 退出多选 → 恢复继续游戏按钮
  document.querySelectorAll('#historyList .glass-btn.primary').forEach(b=>{
    b.style.pointerEvents='';b.style.opacity='';
  });
}
function toggleSelection(id){
  if(!_multiSelectActive)return;
  vibrate(8);
  if(_selectedIds.has(id))_selectedIds.delete(id);else _selectedIds.add(id);
  const el=document.querySelector(`#historyList .history-item[data-record-id="${id}"]`);
  if(el){
    el.classList.toggle('sel-selected',_selectedIds.has(id));
    const chk=el.querySelector('.sel-chk');
    if(chk)chk.classList.toggle('checked',_selectedIds.has(id));
  }
  updateSelBar();
}
function updateSelBar(){
  const cnt=_selectedIds.size;
  document.getElementById('selCount').textContent=`已选择 ${cnt} 项`;
  document.getElementById('selExportBtn').style.display=cnt>0?'':'none';
  document.getElementById('selDeleteBtn').style.display=cnt>0?'':'none';
}

// 反选：只对当前列表里看得见的条目取反（搜索/筛选后的结果）
// 依据 DOM 而非记录表，这样筛掉的那些不会被误选。
function invertSelection(){
  if(!_multiSelectActive)return;
  vibrate(8);
  const items=document.querySelectorAll('#historyList .history-item');
  const next=new Set();
  items.forEach(el=>{
    const id=parseInt(el.dataset.recordId);
    if(!isNaN(id)&&!_selectedIds.has(id))next.add(id);
  });
  _selectedIds=next;
  items.forEach(el=>{
    const id=parseInt(el.dataset.recordId);
    const on=_selectedIds.has(id);
    el.classList.toggle('sel-selected',on);
    const chk=el.querySelector('.sel-chk');
    if(chk)chk.classList.toggle('checked',on);
  });
  updateSelBar();
}
function initLongPress(el,id){
  let pressed=false;
  el.addEventListener('touchstart',function(){
    _longPressTimer=setTimeout(()=>{
      pressed=true;
      vibrate(15);
      if(!_multiSelectActive)enterMultiSelect();
      toggleSelection(id);
    },500);
  },{passive:true});
  el.addEventListener('touchend',function(){
    clearTimeout(_longPressTimer);
    pressed=false;
  },{passive:true});
  el.addEventListener('touchmove',function(){clearTimeout(_longPressTimer);pressed=false},{passive:true});
  el.addEventListener('mousedown',function(){
    _longPressTimer=setTimeout(()=>{
      vibrate(15);
      if(!_multiSelectActive)enterMultiSelect();
      toggleSelection(id);
    },500);
  });
  el.addEventListener('mouseup',function(){clearTimeout(_longPressTimer)});
  el.addEventListener('mouseleave',function(){clearTimeout(_longPressTimer)});
}
async function exportSelectedRecords(){
  if(_selectedIds.size===0)return;
  const selected=[];
  for(let id of _selectedIds){
    if(_historyRecords[id])selected.push(_historyRecords[id]);
  }
  if(selected.length===0){alert('没有选中的记录');return}
  const jsonData=JSON.stringify(selected,null,2);
  try{
    const res=await tauriInvoke('export_game_history_dialog',{jsonData});
    if(res){
      const bytes=res.startsWith('fallback:')?res.slice(9):res;
      alert(`成功导出 ${selected.length} 条记录（${bytes} 字节）`);
      exitMultiSelect();
    }
  }catch(e){
    logWarn('Export selected failed:',e);
    alert('导出失败: '+(e||'未知错误'));
  }
}
async function deleteSelectedRecords(){
  if(_selectedIds.size===0)return;
  if(!confirm(`确定要删除选中的 ${_selectedIds.size} 条记录吗？此操作不可恢复。`))return;
  const ids=[..._selectedIds];
  try{
    await tauriInvoke('delete_game_history_records',{recordIds:ids});
    alert(`已删除 ${ids.length} 条记录`);
    for(const id of ids) delete _historyRecords[id];
    exitMultiSelect();
    loadHistoryList();
  }catch(e){
    logWarn('Delete selected failed:',e);
    alert('删除失败: '+(e||'未知错误'));
  }
}
function clearHistory(){
  if(!confirm('确定要清空所有历史记录吗？此操作不可恢复。'))return;
  tauriInvoke('clear_game_history').then(()=>{
    _historyRecords={};
    document.getElementById('historyList').innerHTML='<div class="empty">历史记录已清空</div>';
    exitMultiSelect();
  }).catch(e=>{
    logWarn('Clear history failed:', e);
    alert('清空历史失败');
  });
}

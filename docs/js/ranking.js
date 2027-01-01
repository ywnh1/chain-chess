/* ==================== SETTLEMENT ==================== */
function getPlayerLabel(p){
  if(p===undefined||p===null)return '未知';
  if(_colorNames&&_colorNames[p])return _colorNames[p];
  return aiPlayers.has(p)?`AI ${p+1}`:`玩家 ${p+1}`;
}

/// 引擎按 winCondition 判过胜负。棋子数 / 点数碾压时场上还留着别人的棋子，
/// 只看「存活人数 ≤ 1」会让这两条规则永远不生效。返回胜者下标，未结束返回 null。
function winnerFromEngine(result){
  if(!result||!result.gameOver)return null;
  const w=result.winner;
  if(w===null||w===undefined)return null;
  // 旧版 PWA 引擎只把「有棋子的人」算作活人：第一颗子落地，或者还有人没落
  // 首子时，就可能提前判胜。与当前引擎 check_win 的 still_waiting 保持同一
  // 判据：还有未淘汰且没有棋子的玩家时，这个终局不成立。
  if(Array.isArray(result.board)&&Array.isArray(result.eliminated)&&typeof maxPlayers==='number'&&typeof hasPieces==='function'){
    for(let p=0;p<maxPlayers;p++){
      if(p===w)continue;
      if(result.eliminated.indexOf(p)>=0)continue;
      if(typeof eliminatedPlayers!=='undefined'&&eliminatedPlayers&&eliminatedPlayers.has&&eliminatedPlayers.has(p))continue;
      if(!hasPieces(p,result.board))return null;
    }
  }
  return w;
}

// 处理一轮淘汰：记录击败者、播放音效、toast 播报
function handleEliminations(elim, killedBy, curPlayer){
  if(!elim||elim.length===0)return;
  var parts=[];
  for(let e of elim){
    eliminatedPlayers.add(e);
    playElim();
    var killer=null;
    if(killedBy&&killedBy.length){
      for(var i=0;i<killedBy.length;i++){
        if(killedBy[i][0]===e){killer=killedBy[i][1];break}
      }
    }
    if(killer===null||killer===undefined)killer=curPlayer; // 兜底：视为当前落子玩家
    eliminationInfo[e]=killer;
    parts.push(getPlayerLabel(e)+' 被 '+getPlayerLabel(killer)+' 淘汰');
  }
  eliminationRounds.push([...elim]);
  if(parts.length){try{showToast('❌ '+parts.join('；'))}catch(e){logWarn('showToast failed:',e)}}
}

// 获取某玩家被谁击败（返回击败者 pid，无则 null）
function getEliminatorPid(pid){
  if(pid===undefined||pid===null)return null;
  var k=eliminationInfo[pid];
  return (k===undefined||k===null)?null:k;
}
// 获取某玩家被谁击败的名字（无则 null）
function getEliminatorName(pid, colorNames){
  var k=getEliminatorPid(pid);
  if(k===null)return null;
  return (colorNames&&colorNames[k])||getPlayerLabel(k);
}

// 获取玩家类型标签
function getPlayerTypeLabel(p){
  if(!aiPlayers.has(p))return '人类';
  var cfg=aiConfigs[p]||{};
  var alg=cfg.algorithm||'strategy';
  var labels={strategy:'AI 策略',alphabeta:'A-B',pvs:'PVS'};
  return labels[alg]||'AI '+alg;
}

// 绘制排名列表
/// 淘汰顺序表：pid -> 序号（0 = 最早淘汰）。
///
/// rounds 是按时间先后排列的轮次数组，轮次内保持原顺序；不在任何轮次里的
/// 玩家（旧存档、一键终局后只剩一个轮次等）按 eliminatedSet 的插入顺序追加。
///
/// 旧实现把「轮次下标」和「Set 插入位置」当成同一个量来比较 ——
/// 两个索引空间混用，会让先淘汰的人排到后淘汰的人前面。
function buildEliminationSeq(eliminatedSet, rounds){
  var seq=new Map();
  var n=0;
  // rounds 有两种形态，别再只认嵌套的那种：
  //  - 数组的数组：结算页的 eliminationRounds，每轮一组
  //  - 扁平数字数组：历史记录里的 eliminatedOrder（保存时 [].concat 摊平了）
  // 旧实现只处理嵌套形态，扁平数组的每个元素都是数字、过不了
  // Array.isArray(grp) 那道判断，于是整段被跳过，淘汰玩家只好退回
  // 「Set 插入顺序」排序 —— 历史详情页的排名错乱就出在这里。
  // 逐元素判断，顺便容忍两种形态混着出现（老记录可能带 null）。
  function pushId(id){
    if(id===undefined||id===null)return;
    if(seq.has(id))return;   // 同一人重复出现只认第一次
    seq.set(id,n++);
  }
  if(Array.isArray(rounds)){
    for(var r=0;r<rounds.length;r++){
      var item=rounds[r];
      if(Array.isArray(item)){ for(var k=0;k<item.length;k++)pushId(item[k]); }
      else pushId(item);
    }
  }
  if(eliminatedSet&&typeof eliminatedSet.forEach==='function'){
    eliminatedSet.forEach(pushId);
  }
  return seq;
}
function renderRankingList(container, boardState, playerCnt, eliminatedSet, colorNames, aiCfgMap, winnerP, chainStatsMap, fullHistory, playerDataOverride, playerTypesOverride, currentPlayerIdx, killerMap, elimRounds, bestMoves, colors){
  // bestMoves 缺省时从 fullHistory 现算：卡片上的「最佳一步」就是本局该玩家评分涨得最多的那一手
  if(bestMoves===undefined||bestMoves===null){
    bestMoves=(Array.isArray(fullHistory)&&fullHistory.some(function(h){return Array.isArray(h&&h.rating)}))?findBestMoves(fullHistory, playerCnt):null;
  }
  var data=[];
  var maxPieces=0;
  for(var p=0;p<playerCnt;p++){
    var pieces=0,points=0;
    if(playerDataOverride&&playerDataOverride[p]){
      pieces=playerDataOverride[p].pieces||0;
      points=playerDataOverride[p].points||0;
    }else{
      for(var r=0;r<boardState.length;r++)for(var c=0;c<boardState[r].length;c++){
        var cell=boardState[r][c];
        if(cell.owner===p){pieces++;points+=cell.count}
      }
    }
    if(pieces>maxPieces)maxPieces=pieces;
    var typeRaw,typeLabel,typeCss,detailStr='';
    if(playerTypesOverride&&playerTypesOverride[p]){
      typeRaw=playerTypesOverride[p];
      var typeMap={strategy:'AI 策略',alphabeta:'A-B',pvs:'PVS',human:'人类'};
      var cssMap={strategy:'ai-strategy',alphabeta:'ai-alphabeta',pvs:'ai-pvs',human:'human'};
      typeLabel=typeMap[typeRaw]||typeRaw;
      typeCss='rank-type '+cssMap[typeRaw];
      var histCfg=aiCfgMap&&(aiCfgMap[p]||aiCfgMap[String(p)]);
      if(histCfg&&histCfg.depth!=null){
        detailStr='深度: '+histCfg.depth;
        if(histCfg.randomScale!=null)detailStr+='  随机: '+histCfg.randomScale+'%';
        detailStr+=' '+evalKindLabel(histCfg);
      }
    }else if(aiCfgMap&&aiCfgMap[p]){
      var cfg=aiCfgMap[p];
      typeRaw=cfg.algorithm||'strategy';
      var typeMap2={strategy:'AI 策略',alphabeta:'A-B',pvs:'PVS'};
      var cssMap2={strategy:'ai-strategy',alphabeta:'ai-alphabeta',pvs:'ai-pvs'};
      typeLabel=typeMap2[typeRaw]||('AI '+typeRaw);
      typeCss='rank-type '+(cssMap2[typeRaw]||'');
      if(typeRaw==='strategy'){
        detailStr='';
      }else{
        detailStr='深度: '+cfg.depth+'  随机: '+cfg.randomScale+'%';
        detailStr+=' '+evalKindLabel(cfg);
      }
    }else{
      typeRaw='human';
      typeLabel='人类';
      typeCss='rank-type human';
    }
    data.push({index:p,name:(colorNames&&colorNames[p])||getPlayerLabel(p),pieces:pieces,points:points,type:typeLabel,typeCss:typeCss,typeRaw:typeRaw,detail:detailStr,eliminated:(eliminatedSet&&eliminatedSet.has(p)),isWinner:p===winnerP,chain:chainStatsMap&&chainStatsMap[p]});
  }
  // 统一排名：活跃玩家按棋子数降序，同棋子数按点数降序；
  // 淘汰玩家按淘汰先后排——后淘汰的在前，先淘汰的垫底。
  // 顺序取自 buildEliminationSeq，不再把「轮次下标」与「Set 插入位置」混着比。
  var elimSeq=buildEliminationSeq(eliminatedSet,
    elimRounds!==undefined?elimRounds:eliminationRounds);
  data.sort(function(a,b){
    if(a.eliminated&&!b.eliminated)return 1;
    if(!a.eliminated&&b.eliminated)return -1;
    if(a.eliminated&&b.eliminated){
      var sa=elimSeq.has(a.index)?elimSeq.get(a.index):1e9;
      var sb=elimSeq.has(b.index)?elimSeq.get(b.index):1e9;
      return sb-sa; // 序号大 = 淘汰得晚 = 排前面
    }
    if(b.pieces!==a.pieces)return b.pieces-a.pieces;
    return b.points-a.points;
  });
  var leaderPieces=data.length>0?data[0].pieces:0;
  var table=document.createElement('div');table.className='rank-list';
  for(var i=0;i<data.length;i++){
    var d=data[i];
    var item=document.createElement('div');item.className='rank-item';
    if(d.isWinner)item.classList.add('winner');
    if(d.eliminated)item.classList.add('eliminated');
    if(currentPlayerIdx!==undefined&currentPlayerIdx!==null&&d.index===currentPlayerIdx&&!d.isWinner)item.classList.add('current-turn');
    item.style.setProperty('--rank-left-c',playerColor(d.index,colors));
    var barPct=maxPieces>0?Math.round(d.pieces/maxPieces*100):0;
    item.style.setProperty('--rank-bar-w',barPct+'%');
    item.style.setProperty('--rank-bar-c',playerColor(d.index,colors));
    var rankEl=document.createElement('span');rankEl.className='rank-pos';
    if(d.isWinner){rankEl.textContent='🏆';rankEl.classList.add('trophy')}
    else if(d.eliminated){rankEl.textContent='#'+(i+1);}
    else if(i===0){rankEl.textContent='🥇';rankEl.classList.add('medal')}
    else if(i===1){rankEl.textContent='🥈';rankEl.classList.add('medal')}
    else if(i===2){rankEl.textContent='🥉';rankEl.classList.add('medal')}
    else rankEl.textContent='#'+(i+1);
    item.appendChild(rankEl);
    var nameLine=document.createElement('div');nameLine.className='rank-name-line';
    var dot=document.createElement('span');dot.className='rank-dot';dot.style.background=playerColor(d.index,colors);
    var nameEl=document.createElement('span');nameEl.className='rank-name';nameEl.textContent=d.name;
    nameLine.appendChild(dot);nameLine.appendChild(nameEl);
    item.appendChild(nameLine);
    var statsLine=document.createElement('div');statsLine.className='rank-stats-line';
    var piecesStat=document.createElement('span');piecesStat.className='rank-stat';
    piecesStat.innerHTML='<span class="rank-stat-val">'+d.pieces+'</span><span class="rank-stat-lbl">棋</span>';
    statsLine.appendChild(piecesStat);
    var pointsStat=document.createElement('span');pointsStat.className='rank-stat';
    pointsStat.innerHTML='<span class="rank-stat-val">'+d.points+'</span><span class="rank-stat-lbl">点</span>';
    statsLine.appendChild(pointsStat);
    item.appendChild(statsLine);
    var typeLine=document.createElement('div');typeLine.className='rank-type-line';
    if(d.typeCss){
      var typeEl=document.createElement('span');typeEl.className=d.typeCss;typeEl.textContent=d.type;
      typeLine.appendChild(typeEl);
    }
    if(!d.isWinner&&!d.eliminated&&leaderPieces>d.pieces){
      var gapEl=document.createElement('span');gapEl.className='rank-gap';
      gapEl.textContent='-❤~'+d.pieces+'棋';
      typeLine.appendChild(gapEl);
    }
    if(d.chain&&d.chain.triggered>0){
      var chainEl=document.createElement('span');chainEl.className='rank-chain-badge';
      chainEl.textContent='连炸'+d.chain.triggered+'次';
      typeLine.appendChild(chainEl);
    }
    item.appendChild(typeLine);
    if(d.eliminated){
      var elimLine=document.createElement('div');elimLine.className='rank-elim-line';
      var kName=null;
      if(typeof killerMap!=='undefined'&&killerMap&&killerMap[d.index]!==undefined&&killerMap[d.index]!==null){
        kName=(colorNames&&colorNames[killerMap[d.index]])||getPlayerLabel(killerMap[d.index]);
      }else{
        kName=getEliminatorName(d.index,colorNames);
      }
      if(kName){
        elimLine.appendChild(document.createTextNode('⚔ 被 '));
        var kSpan=document.createElement('span');kSpan.className='rank-elim-killer';kSpan.textContent=kName;
        elimLine.appendChild(kSpan);
        elimLine.appendChild(document.createTextNode(' 淘汰'));
      }else{
        elimLine.textContent='✖ 已淘汰';
      }
      item.appendChild(elimLine);
    }
    if(d.detail){
      item.classList.add('has-detail');
      var detailLine=document.createElement('div');detailLine.className='rank-detail-line';
      detailLine.textContent=d.detail;
      item.appendChild(detailLine);
    }
    // 最佳一步：原来在图表下方独立成卡，现在直接放进玩家自己的排名卡
    var bm=bestMoves&&bestMoves[d.index];
    if(bm){
      var bestLine=document.createElement('div');bestLine.className='rank-best-line';
      bestLine.style.borderLeftColor=playerColor(d.index,colors);
      var bmv=normalizeMv(bm.mv);
      var bWhere=bmv?(' · 落子 ('+(bmv.x+1)+', '+(bmv.y+1)+')'):'';
      bestLine.textContent='🌟 最佳一步 · 第 '+bm.turn+' 步'+bWhere+' · +'+bm.delta;
      item.appendChild(bestLine);
    }
    var tipLine=document.createElement('div');tipLine.className='rank-tip';
    tipLine.textContent='点我查看详细信息';
    item.appendChild(tipLine);
    item.onclick=function(idx,pid){return function(e){
      e.stopPropagation();
      showPlayerRankModal(pid, colorNames, playerCnt, eliminatedSet, aiCfgMap, winnerP, chainStatsMap, fullHistory, playerTypesOverride, killerMap, colors);
    }}(i,d.index);
    table.appendChild(item);
  }
  container.appendChild(table);
}

// 玩家详情弹窗
function showPlayerRankModal(pid, colorNames, playerCnt, eliminatedSet, aiCfgMap, winnerP, chainStatsMap, fullHistory, playerTypesOverride, killerMap, colors){
  var pName=(colorNames&&colorNames[pid])||getPlayerLabel(pid);
  var isElim=eliminatedSet&&eliminatedSet.has(pid);
  var isWinner=pid===winnerP;
  var pColor=playerColor(pid,colors);
  // 获取玩家类型
  var typeRaw,typeLabel,typeCss,detailStr='';
  if(playerTypesOverride&&playerTypesOverride[pid]){
    typeRaw=playerTypesOverride[pid];
    var tm={strategy:'AI 策略',alphabeta:'A-B',pvs:'PVS',human:'人类'};
    var tmc={strategy:'ai-strategy',alphabeta:'ai-alphabeta',pvs:'ai-pvs',human:'human'};
    typeLabel=tm[typeRaw]||typeRaw;
    typeCss=tmc[typeRaw]||'';
  }else if(aiCfgMap&&aiCfgMap[pid]){
    var cfg=aiCfgMap[pid];
    typeRaw=cfg.algorithm||'strategy';
    var tm2={strategy:'AI 策略',alphabeta:'A-B',pvs:'PVS'};
    var tmc2={strategy:'ai-strategy',alphabeta:'ai-alphabeta',pvs:'ai-pvs'};
    typeLabel=tm2[typeRaw]||('AI '+typeRaw);
    typeCss=tmc2[typeRaw]||'';
    if(typeRaw==='strategy'){
      detailStr='';
    }else{
      detailStr='深度: '+cfg.depth+' | 随机: '+cfg.randomScale+'%';
      detailStr+=' '+evalKindLabel(cfg);
    }
  }else{
    typeRaw='human';
    typeLabel='人类';
    typeCss='human';
  }
  // 从 fullHistory 提取该玩家的历史
  var playerHistory=[];
  if(fullHistory&&fullHistory.length>0){
    for(var hi=0;hi<fullHistory.length;hi++){
      var snap=fullHistory[hi].snapshot||{};
      var pd=snap[String(pid)];
      if(pd){
        playerHistory.push({turn:fullHistory[hi].turn||hi,snapshot:{}});
        playerHistory[playerHistory.length-1].snapshot[String(pid)]={pieces:pd.pieces||0,points:pd.points||0};
      }
    }
  }
  // 获取最后一幕的数据
  var finalPieces=0,finalPoints=0;
  if(playerHistory.length>0){
    var lastP=playerHistory[playerHistory.length-1].snapshot[String(pid)];
    if(lastP){finalPieces=lastP.pieces;finalPoints=lastP.points}
  }
  // 创建弹窗
  var overlay=document.createElement('div');overlay.className='rank-modal';
  history.pushState(null,'');
  window._rankModalOpen=1;
  var inner=document.createElement('div');inner.className='rank-modal-inner';
  inner.style.setProperty('--rm-color',pColor);
  // 头部
  var header=document.createElement('div');header.className='rank-modal-header';
  var hName=document.createElement('span');hName.className='rank-modal-name';
  hName.textContent=pName;
  var statusEl=document.createElement('span');statusEl.className='rank-modal-status';
  if(isWinner){statusEl.textContent='🏆 获胜';statusEl.classList.add('winner')}
  else if(isElim){
    var kName2=null;
    if(typeof killerMap!=='undefined'&&killerMap&&killerMap[pid]!==undefined&&killerMap[pid]!==null){
      kName2=(colorNames&&colorNames[killerMap[pid]])||getPlayerLabel(killerMap[pid]);
    }else{
      kName2=getEliminatorName(pid,colorNames);
    }
    statusEl.textContent=kName2?('✖ 被 '+kName2+' 淘汰'):'✖ 已淘汰';
    statusEl.classList.add('eliminated')
  }
  else{statusEl.textContent='● 存活';statusEl.classList.add('alive')}
  var closeBtn=document.createElement('button');closeBtn.className='rank-modal-close';
  closeBtn.textContent='✕';
  closeBtn.onclick=function(){document.body.removeChild(overlay);};
  header.appendChild(hName);header.appendChild(statusEl);header.appendChild(closeBtn);
  inner.appendChild(header);
  // 内容体
  var body=document.createElement('div');body.className='rank-modal-body';
  // Hero: 大数字展示棋子数和点数
  var hero=document.createElement('div');hero.className='rank-modal-hero';
  var heroPieces=document.createElement('div');heroPieces.className='rank-modal-hero-item';
  heroPieces.innerHTML='<div class="hero-label">棋子数</div><div class="hero-value pieces-color">'+finalPieces+'</div>';
  var heroPoints=document.createElement('div');heroPoints.className='rank-modal-hero-item';
  heroPoints.innerHTML='<div class="hero-label">点数</div><div class="hero-value">'+finalPoints+'</div>';
  hero.appendChild(heroPieces);hero.appendChild(heroPoints);
  body.appendChild(hero);
  // 类型 + AI 详情
  var typeRow=document.createElement('div');typeRow.className='rank-modal-type-row';
  var typeBadge=document.createElement('span');typeBadge.className='rank-modal-type-badge'+(typeCss?' '+typeCss:'');
  typeBadge.textContent=typeLabel;
  typeRow.appendChild(typeBadge);
  var typeDetail=document.createElement('span');typeDetail.className='rank-modal-type-detail';
  typeDetail.textContent=detailStr||'—';
  typeRow.appendChild(typeDetail);
  body.appendChild(typeRow);
  // 连炸统计
  if(chainStatsMap&&chainStatsMap[pid]&&chainStatsMap[pid].triggered>0){
    var cs=chainStatsMap[pid];
    var chainRow=document.createElement('div');chainRow.className='rank-modal-chain-row';
    chainRow.innerHTML='<span class="rank-modal-chain-item"><span class="chain-icon">💥</span><span>连炸 <strong class="chain-val">'+cs.triggered+'</strong> 次</span></span>'+
      '<span class="rank-modal-chain-item"><span class="chain-icon">🔥</span><span>最高 <strong class="chain-val">'+cs.maxChain+'</strong> 连</span></span>';
    body.appendChild(chainRow);
  }
  // 图表
  if(playerHistory.length>=2){
    var cNames={};cNames[String(pid)]=pName;
    var colors={};colors[String(pid)]=pColor;
    var cId1='rmP_'+Date.now()+'_'+Math.random().toString(36).slice(2,6);
    var cId2='rmPt_'+Date.now()+'_'+Math.random().toString(36).slice(2,6);
    var cb1=document.createElement('div');cb1.className='rank-modal-chart-box';
    cb1.innerHTML='<h4 onclick="showFullscreenChart(\''+cId1+'\')">棋子数变化</h4><canvas id="'+cId1+'" onclick="showFullscreenChart(\''+cId1+'\')" style="cursor:pointer"></canvas>';
    body.appendChild(cb1);
    var cb2=document.createElement('div');cb2.className='rank-modal-chart-box';
    cb2.innerHTML='<h4 onclick="showFullscreenChart(\''+cId2+'\')">点数变化</h4><canvas id="'+cId2+'" onclick="showFullscreenChart(\''+cId2+'\')" style="cursor:pointer"></canvas>';
    body.appendChild(cb2);
    setTimeout(function(){
      var el1=document.getElementById(cId1);if(el1){var r1=el1.getBoundingClientRect();if(r1.width>0&&r1.height>0)drawLineChart(el1,playerHistory,cNames,colors,'pieces');else{var p1=function(){var r=el1.getBoundingClientRect();if(r.width>0&&r.height>0){drawLineChart(el1,playerHistory,cNames,colors,'pieces')}else requestAnimationFrame(p1)};requestAnimationFrame(p1)}}
      var el2=document.getElementById(cId2);if(el2){var r2=el2.getBoundingClientRect();if(r2.width>0&&r2.height>0)drawLineChart(el2,playerHistory,cNames,colors,'points');else{var p2=function(){var r=el2.getBoundingClientRect();if(r.width>0&&r.height>0){drawLineChart(el2,playerHistory,cNames,colors,'points')}else requestAnimationFrame(p2)};requestAnimationFrame(p2)}}
    },50);
  }else{
    body.innerHTML+='<p style="text-align:center;color:var(--dim);font-size:.78rem;margin-top:8px">历史数据不足，无法绘制图表</p>';
  }
  inner.appendChild(body);
  overlay.appendChild(inner);
  overlay.onclick=function(e){if(e.target===overlay){document.body.removeChild(overlay);}};
  document.body.appendChild(overlay);
}


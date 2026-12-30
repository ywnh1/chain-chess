/* ═══ 场面评分（ML）═══
 * 每落一手，异步给每位玩家算一个场面分并存进该步的历史记录。
 * 异步是刻意的：评分只用于展示，绝不能让 XGBoost 推理挡住落子手感，
 * 也不能因为它失败就影响对局。PWA 端若引擎没实现这个命令，静默跳过。
 *
 * 请求必须排队而不是丢弃：AI 对 AI 每步只要几百毫秒，而一次推理可能更慢，
 * 旧实现用 _ratingBusy 直接把并发请求丢掉，于是大批步没有评分 ——
 * 结算页的评分曲线就画到一半断掉。
 */
let _ratingBusy = false;
const _ratingPending = [];   // [{rec, gen, board}]：直接记历史对象，溢出重排后也不会写错步
let _ratingGen = 0;          // 每局代号：换局/刷盘后旧队列的索引就失效了
function scheduleRating(rec){
  // 兼容旧调用：没有传历史对象时，取刚记录的最后一条
  if(!rec) rec = gameHistory[gameHistory.length - 1];
  if(!rec) return;
  // board 每步都被替换成新对象，这里的引用就是该步的定格局面，后端只读
  _ratingPending.push({rec: rec, gen: _ratingGen, board: board});
  // ponytail: 队列只增不裁剪；一局最多几千步，且刷盘会重建历史，内存可控。
  // 升级路径：若需要硬上限，丢最旧的待评项前先记一条日志。
  drainRatingQueue();
}
let _playerBarRaf=0;
/// 评分连胜时不要每条都重建整条玩家条；一帧最多更新一次。
function schedulePlayerBarRender(){
  if(_playerBarRaf)return;
  if(typeof requestAnimationFrame==='function'){
    _playerBarRaf=requestAnimationFrame(function(){
      _playerBarRaf=0;
      renderPlayerBar();
    });
  }else{
    renderPlayerBar();
  }
}
function drainRatingQueue(){
  if(_ratingBusy) return;
  const job = _ratingPending[0];
  if(!job) return;
  _ratingBusy = true;
  tauriInvoke('rate_board', {
    board: job.board, maxPlayers: maxPlayers,
    borderMode: borderMode, capMode: capMode,
  }).then(function(list){
    // 代不匹配说明已经换局（或历史刷盘重建），这份结果属于上一局，丢掉
    if(Array.isArray(list) && job.gen === _ratingGen) job.rec.rating = list;
    // 局内排名要按 ML 分排序：算完存进缓存再重绘一次玩家条。
    // 少了这一步，「局内排名依据 = ML 评分」永远不会生效 ——
    // renderPlayerBar 读到 null 就退回棋子数，用户看到的一直是棋子数。
    if(Array.isArray(list)){
      _liveRating = list;
      try{ schedulePlayerBarRender(); }catch(e){}
    }
  }).catch(function(){
    // 引擎不支持（PWA）/ 计算失败：不补评分，图表里自然跳过这一步
  }).then(function(){
    const at=_ratingPending.indexOf(job);
    if(at>=0)_ratingPending.splice(at,1);
    _ratingBusy = false;
    drainRatingQueue();
  });
}

/// 等指定历史的评分完成。溢出裁剪前只等即将刷盘的那一段，
/// 新落子的评分继续排队，不会把旧评分写到新索引上。
function waitForRatings(records){
  const target=new Set(records);
  return new Promise(function(resolve){
    (function poll(){
      let waiting=false;
      for(const job of _ratingPending){
        if(target.has(job.rec)){waiting=true;break;}
      }
      if(!waiting)resolve();
      else setTimeout(poll,20);
    })();
  });
}

/// 等真实段落的评分队列清空。一键终局马上要 flush 历史；不等的话，
/// 最后几步的 rating 会连同队列一起被清掉，图表就缺一段。
function waitForRatingIdle(){
  return new Promise(function(resolve){
    (function poll(){
      if(!_ratingBusy&&_ratingPending.length===0)resolve();
      else setTimeout(poll,20);
    })();
  });
}

/// 等正在进行的溢出追加结束；结算/退出刷盘时避免同一段内存历史被同时追加两次。
function waitForOverflowIdle(){
  return new Promise(function(resolve){
    (function poll(){
      if(!_overflowFlushBusy)resolve();
      else setTimeout(poll,20);
    })();
  });
}

/** 历史里的 mv 可能是对象 {x,y,player,seed} 或数组 [x,y,player,seed]（磁盘往返后是数组） */
function normalizeMv(mv){
  if(!mv)return null;
  if(Array.isArray(mv))return mv.length>=3?{x:mv[0],y:mv[1],player:mv[2],seed:mv[3]||0}:null;
  if(mv.x===undefined||mv.y===undefined)return null;
  return {x:mv.x,y:mv.y,player:mv.player,seed:mv.seed||0};
}

/// 从历史里找每位玩家评分正变化最大的一步
function findBestMoves(history, playerCount){
  const best = {};
  for(let i = 1; i < history.length; i++){
    const a = history[i-1] && history[i-1].rating;
    const b = history[i] && history[i].rating;
    if(!Array.isArray(a) || !Array.isArray(b)) continue;
    for(let p = 0; p < playerCount; p++){
      // 缺失的评分（null）不参与比较：把 null 当 0 会算出一手虚假的「最佳一步」
      if(typeof a[p] !== 'number' || typeof b[p] !== 'number') continue;
      // 淘汰玩家没有「最佳一步」：老记录里他的分数会从负值往上爬，
      // 那点正增长会被误当成高光时刻。棋盘上没子就跳过。
      const snapB = history[i] && history[i].snapshot;
      const dB = snapB && snapB[String(p)];
      if(dB && dB.pieces === 0) continue;
      const d = b[p] - a[p];
      if(d <= 0) continue;
      if(!best[p] || d > best[p].delta){
        best[p] = {delta: d, turn: i, mv: (history[i] && history[i].mv) || null};
      }
    }
  }
  return best;
}

async function flushOverflowHistory(){
  if(_overflowFlushBusy)return;
  _overflowFlushBusy=true;
  const gen=_ratingGen;
  let failed=false;
  try{
    const overflowCount=gameHistory.length-HISTORY_MEM_KEEP;
    if(overflowCount<=0)return;
    // 只裁剪已经在内存里的这一段；等待它的评分完成后再裁剪，
    // 评分任务持有历史对象，队列就不会再用旧索引写错位置。
    const toTrim=gameHistory.slice(0,overflowCount);
    await waitForRatings(toTrim);
    if(gen!==_ratingGen)return;   // 期间换局/结算清空了历史
    const overflow=gameHistory.slice(0,overflowCount);
    try{
      await tauriInvoke('append_round_history',{data:historyForDisk(overflow)});
    }catch(e){
      failed=true;
      logWarn('Flush overflow history failed:', e);
      return;
    }
    gameHistory.splice(0,overflowCount);
    for(let i=0;i<gameHistory.length;i++)gameHistory[i].turn=i;
  } finally {
    _overflowFlushBusy=false;
    // 等待/写盘期间又长过上限的话，补一次
    if(failed)setTimeout(()=>flushOverflowHistory(),1000);
    else if(gameHistory.length>HISTORY_MEM_MAX)setTimeout(()=>flushOverflowHistory(),0);
  }
}

/** 前端历史对象 → Rust TurnHistory（mv 必须是 [x,y,player,seed] 数组） */
function historyForDisk(list){
  return list.map(function(h,i){
    const m=normalizeMv(h.mv);
    return {...h,turn:i,mv:m?[m.x,m.y,m.player,m.seed||0]:null};
  });
}

/// 把所有内存历史刷到磁盘，返回完整历史（磁盘+内存合并排序）
async function flushAndGetFullHistory(){
  await waitForOverflowIdle();
  let appended=true;
  if(gameHistory.length>0){
    try{
      // 只追加内存中还没落盘的一段；Rust 端按 chunk 追加，不再整份重写。
      await tauriInvoke('append_round_history',{data:historyForDisk(gameHistory)});
      gameHistory=[];
      historyRecordTotal=0;
      // 历史编号重置了，队列里的 idx 全部失效
      _ratingGen++;_ratingPending.length=0;
    }catch(e){
      appended=false;
      logWarn('Append full history failed:', e);
    }
  }
  let disk=[];
  try{disk=await tauriInvoke('load_round_history')}catch(e){}
  if(!appended){
    // 写盘失败时至少把完整历史返回给结算/图表，不丢内存里的最后一段
    disk=[...disk,...historyForDisk(gameHistory)].map(function(h,i){return {...h,turn:i}});
  }
  historyRecordTotal=disk.length;
  return disk;
}

/// 新游戏时清空历史
function resetRoundHistory(){
  gameHistory=[];
  historyRecordTotal=0;
  _ratingGen++;_ratingPending.length=0;
  _aiTurnToken++;   // 新局/读档后，上一局还在跑的 AI 回合不能再改棋盘
  tauriInvoke('clear_round_history').catch(e=>logWarn('Clear round history failed:', e));
}


// 边界模式感知的爆炸阈值
function capForMode(i,j,sz,bm,cell){
  void cell;
  // 必须与引擎的 cell_threshold / explosion_threshold 逐条对齐：
  //   3/4/5 是固定阈值，**只有 4 级 + 降级边界**才按暴露度降级
  //   random 每步在 3~5 里随机
  // 注：6 级已移除 —— 棋子最多画 4 个点，5 点和 6 点视觉上无法区分，
  //     高阈值下玩家看不出哪颗棋子快炸了。
  // 之前这里漏了 6 级、random 也只到 5，导致 JS 侧模拟和引擎各算各的 ——
  // 选了 6 级时前端仍按 4 点判炸，于是「不该炸的时候闪一下爆炸效果，
  // 该炸的时候反而没动画」（引擎结果覆盖回来看着像恢复正常）。
  if(capMode==='random')return 3+Math.floor(Math.random()*3);  // 3/4/5
  if(capMode==='3')return 3;
  if(capMode==='5')return 5;
  // 默认(4)：保留降级边界的位置修正
  if(bm==='degrade'){
    let onCorner=(i===0||i===sz-1)&&(j===0||j===sz-1);
    let onEdge=i===0||i===sz-1||j===0||j===sz-1;
    if(onCorner)return 2;
    if(onEdge)return 3;
  }
  return 4;
}

// 边界模式感知的邻居函数
function nbrsForMode(i,j,sz,bm){
  if(bm==='random'){
    // 随机边界：每次爆炸随机选择一种边界行为（default/wrap/bounce/degrade；degrade 邻居同 default）
    const r=Math.floor(Math.random()*4);
    if(r===0)return nbrsForMode(i,j,sz,'default');
    if(r===1)return nbrsForMode(i,j,sz,'wrap');
    if(r===2)return nbrsForMode(i,j,sz,'bounce');
    return nbrsForMode(i,j,sz,'default');   // degrade：邻居同 default
  }
  if(bm==='wrap'){
    let up=i===0?sz-1:i-1;
    let down=i+1>=sz?0:i+1;
    let left=j===0?sz-1:j-1;
    let right=j+1>=sz?0:j+1;
    return[[up,j],[down,j],[i,left],[i,right]];
  }
  if(bm==='bounce'){
    // 反弹边界：出界方向的能量反弹到正对方向（该方向额外 +1，重复出现表示能量叠加）
    let dirs=[[i-1,j],[i+1,j],[i,j-1],[i,j+1]];
    let opp=[1,0,3,2];
    let out=[];
    for(let k=0;k<4;k++){
      let[nx,ny]=dirs[k];
      if(nx>=0&&nx<sz&&ny>=0&&ny<sz)out.push([nx,ny]);
    }
    for(let k=0;k<4;k++){
      let[nx,ny]=dirs[k];
      if(nx<0||nx>=sz||ny<0||ny>=sz){
        let[ox,oy]=dirs[opp[k]];
        if(ox>=0&&ox<sz&&oy>=0&&oy<sz)out.push([ox,oy]);
      }
    }
    return out;
  }
  let r=[];
  if(i>0)r.push([i-1,j]);
  if(i+1<sz)r.push([i+1,j]);
  if(j>0)r.push([i,j-1]);
  if(j+1<sz)r.push([i,j+1]);
  return r;
}

async function processClick(b,s,x,y,pl,anim,playerColor,rustResult){
  animating=true;
  try{
  // 是否需要跳过连炸动画：autoSkipChain 为持久开关，chainSkipAll 为当前动画内点击「跳过动画」临时置位
  const wantSkip=()=>chainSkipAll||autoSkipChain;
  if(anim&&!wantSkip())showSkipBtn(true);
  let bm=borderMode||'default';   // 必须在使用前定义（首子分支会引用 bm，避免 TDZ 异常）
  let c=b[x][y];
  // 空洞不是棋盘格子，AI 与人类都不该落在这儿。
  // 这一道必须挡在前端：本函数在引擎结果返回之前就会直接改棋盘（见下面的 c.owner=pl），
  // 漏掉的话棋子会先被画进洞里，等 result.board 覆盖回来时已经闪过一瞬。
  if(!c||c.blocked)return [];
  let isFirstMove=false;
  if(c.owner===null){
    let anyPieces=false;
    for(let r of b)for(let cl of r)if(cl.owner!==null)anyPieces=true;
    if(!anyPieces) firstMovePos=[x,y];
    isFirstMove = !hasPieces(pl,b);
    c.owner=pl;
    c.count=isFirstMove?capForMode(x,y,s,bm,c)-1:1;  // 首子等级 = 阈值 n-1（临界态）
  }
  else if(c.owner===pl)c.count++
  else return[];
  bumpManualStat(x,y);

  // 如果有 Rust 结果，先保存最终棋盘用于最后矫正
  let finalBoard = (rustResult && rustResult.board) ? rustResult.board : null;

  let had=new Set();
  for(let row of b)for(let cl of row)if(cl.owner!==null)had.add(cl.owner);
  let chain=isFirstMove?[]:[[x,y]];   // 首子放置不进连锁（临界态，本步仅放置）
  let chainCount=0;
  let animDelay=(anim==='explode')?220:0;

  // ── 引擎快照动画路径 ──
  // Rust 引擎返回连锁逐步快照（steps）与爆炸格坐标（exploded）时，动画按引擎真实结果渲染，
  // 杜绝 JS 模拟与引擎随机不一致导致的 cap3/cap5 特殊格方向跳变；
  // 无动画模式（AI 快速对战等 anim=null）同样以引擎快照为准，避免 JS 模拟中间态
  // 与引擎最终结果不一致造成"炸开一瞬间后回退"
  const snapSteps = (rustResult && Array.isArray(rustResult.steps) && rustResult.steps.length>0) ? rustResult.steps : null;
  const snapExploded = (rustResult && Array.isArray(rustResult.exploded)) ? rustResult.exploded : null;
  if(snapSteps){
    chainCount = (rustResult && rustResult.chainCount) || snapSteps.length;
    for(let k=0;k<snapSteps.length;k++){
      // 应用引擎快照棋盘（每一步爆炸后的真实状态）
      const snap = snapSteps[k];
      for(let i=0;i<size;i++)for(let j=0;j<cols;j++)b[i][j]=snap[i][j];
      // 爆炸特效位置以引擎返回的坐标为准
      let ex=x,ey=y;
      if(snapExploded && snapExploded[k]){
        ex=snapExploded[k][0]; ey=snapExploded[k][1];
        bumpExplodeStat(ex,ey);
      }
      const skipNow=wantSkip();
      if(!anim){
        // 无动画模式：只推进数据，不逐帧渲染（末尾统一渲染引擎最终棋盘）
      }else if(anim&&skipNow){
        // 跳过模式：不播特效、不逐帧渲染、不等待，连锁瞬间完成（末尾统一渲染一次）
      }else if(anim==='explode'){
        playExplosion();
        let el=cells?.[ex]?.[ey];
        renderBoard(false);
        if(el){addShockwave(el,playerColor);addParticles(el,playerColor,8)}
        if(el)el.classList.add('explode');
        await sleep(animDelay);
        if(el)el.classList.remove('explode');
      }else if(anim){
        playExplosion();
        let el=cells?.[ex]?.[ey];if(el)el.classList.add('explode');
        renderBoard(false);
        await sleep(150);
        if(el)el.classList.remove('explode');
      }else{
        renderBoard(false);
      }
    }
    // 矫正到引擎最终棋盘（快照最后一步即最终态，再矫正一次保证一致）
    if(finalBoard){
      for(let i=0;i<size;i++) for(let j=0;j<cols;j++) b[i][j]=finalBoard[i][j];
      renderBoard(true);
    }else if(anim&&chainCount>0&&wantSkip()){
      renderBoard(true);
    }else if(!anim&&chainCount>0){
      // 无动画模式兜底：确保最终棋盘已渲染（引擎结果）
      renderBoard(true);
    }
    // 记录连爆统计
    if(chainCount>0){
      if(!chainStats[pl]) chainStats[pl]={triggered:0,maxChain:0};
      chainStats[pl].triggered++;
      if(chainCount>chainStats[pl].maxChain) chainStats[pl].maxChain=chainCount;
      if(chainCount>maxChainOverall.length) maxChainOverall={player:pl,length:chainCount};
    }
    if(finalBoard&&rustResult&&rustResult.eliminated)return rustResult.eliminated;
    let nowSnap=new Set();
    for(let row of b)for(let cl of row)if(cl.owner!==null)nowSnap.add(cl.owner);
    return[...had].filter(p=>!nowSnap.has(p));
  }

  // ── 引擎已给出结果但没有任何爆炸步骤 ──
  // 这说明这一手引擎算完是「没炸」。此时**绝不能**再跑下面的 JS 模拟：
  // 模拟是前端按自己的阈值重新判一遍，只要和引擎有半点偏差（历史上
  // 6 级阈值、双爆方向都出过），就会凭空播一段爆炸动画，然后被引擎
  // 棋盘覆盖回去 —— 正是用户看到的「闪一下又恢复」。
  // 引擎是权威结果，直接采用它，动画与统计都按「无爆炸」处理。
  if(rustResult && finalBoard){
    for(let i=0;i<size;i++) for(let j=0;j<cols;j++) b[i][j]=finalBoard[i][j];
    renderBoard(false);
    if(rustResult.eliminated && rustResult.eliminated.length){
      return rustResult.eliminated;
    }
    let nowSnap=new Set();
    for(let row of b)for(let cl of row)if(cl.owner!==null)nowSnap.add(cl.owner);
    return[...had].filter(p=>!nowSnap.has(p));
  }

  let chainGuard=0; // 连锁防御上限：防止特定棋盘结构下无限互炸导致动画/点击卡死
  while(chain.length){
    if(++chainGuard>100000)break;
    let[cx,cy]=chain.shift(),cell=b[cx][cy];
    // 随机边界模式：每次爆炸随机一种边界行为（与引擎 gen_range(0..4) 对齐：default/wrap/bounce/degrade）
    let effBm=bm;
    if(bm==='random'){
      const rr=Math.floor(Math.random()*4);
      effBm=rr===0?'default':rr===1?'wrap':rr===2?'bounce':'degrade';
    }
    let capv=capForMode(cx,cy,s,effBm,cell);
    if(cell.count>=capv){
      cell.count=0;cell.owner=null;
      chainCount++;
      bumpExplodeStat(cx,cy);
      const skipNow=wantSkip();
      // 爆炸扩散到邻居（按边界模式）
      let targets=[...nbrsForMode(cx,cy,s,effBm)];
      // 速爆(cap3)：随机一个方向「加 0」（该格完全不变）
      // 重炮(cap5)：随机一个方向按 capStyle 多送能量
      //   one-two：那一格 +2
      //   two-one：那一格 +1，沿同方向再走一格 +1
      let special=-1;
      const isHeavy=(capMode==='5');
      if((capMode==='3'||isHeavy)&&targets.length>0){
        special=Math.floor(Math.random()*targets.length);
      }
      // two-one 的第二格：沿特殊方向从目标格再走一格。
      // 注意这是「兜底模拟」路径（引擎结果不可用时才走），
      // 引擎侧同一逻辑在 process_click_with_killer_inner 里。
      let special2=null;
      if(isHeavy&&capStyle==='two-one'&&special>=0){
        // 方向必须按「真实四方向」推，不能用坐标差反推：
        // wrap 边界下 (0,0) 的左邻是 (0, cols-1)，坐标差算出来是
        // dy = cols-1 这种大跳，sign 得到的方向完全错位。
        // 这里按目标格相对中心在四个方向里的哪一个来判断。
        const t=targets[special];
        let dx=0, dy=0;
        if(t[0]!==cx){ dx=Math.sign(t[0]-cx); }
        else if(t[1]!==cy){ dy=Math.sign(t[1]-cy); }
        if(dx||dy){
          let x2=t[0]+dx, y2=t[1]+dy;
          // 回环模式要按边长绕回去，否则第二格会掉到棋盘外
          if(effBm==='wrap'){
            x2=(x2+s)%s; y2=(y2+cols)%cols;
          }
          if(x2>=0&&x2<s&&y2>=0&&y2<cols&&!(b[x2]&&b[x2][y2]&&b[x2][y2].blocked)){
            special2=[x2,y2];
          }
        }
      }
      for(let ti=0;ti<targets.length;ti++){
        let[nx,ny]=targets[ti];
        let nc=b[nx][ny];
        if(ti===special){
          if(capMode==='3'){
            // 加 0：该格完全不变（空格保持空、有棋子保持原样），不入连锁
            continue;
          }else if(capStyle==='two-one'){
            // 只 +1，第二点由下面的 special2 补
            nc.owner=pl;nc.count=(nc.count||0)+1;
            chain.push([nx,ny]);
            continue;
          }else{
            // one-two：加 2（空格变 2 级，有棋子原等级 +2）
            nc.owner=pl;nc.count=(nc.count||0)+2;
            chain.push([nx,ny]);
            continue;
          }
        }
        nc.owner=pl;nc.count++;
        chain.push([nx,ny]);
      }
      if(special2){
        const nc2=b[special2[0]][special2[1]];
        nc2.owner=pl;nc2.count=(nc2.count||0)+1;
        chain.push(special2);
      }
      if(anim&&skipNow){
        // 跳过模式：不播特效、不逐帧渲染、不等待，连锁瞬间完成（末尾统一渲染一次）
      }else if(anim==='explode'){
        playExplosion();
        let el=cells?.[cx]?.[cy];
        renderBoard(false);
        if(el){addShockwave(el,playerColor);addParticles(el,playerColor,8)}
        if(el)el.classList.add('explode');
        await sleep(animDelay);
        if(el)el.classList.remove('explode');
      }else if(anim){
        playExplosion();
        let el=cells?.[cx]?.[cy];if(el)el.classList.add('explode');
        renderBoard(false);
        await sleep(150);
        if(el)el.classList.remove('explode');
      }else{
        // 无动画模式：不逐帧渲染 JS 模拟中间态（cap3/cap5 随机特殊格下与引擎
        // 最终结果可能不一致，避免"炸开一瞬间后回退"的视觉闪烁）
      }
    }
  }

  // 用 Rust 结果矫正本地棋盘（弥补前端简化模拟 vs 真实边界逻辑的偏差）
  if(finalBoard){
    for(let i=0;i<size;i++) for(let j=0;j<cols;j++){
      b[i][j]=finalBoard[i][j];
    }
    // 矫正后始终渲染引擎真实结果：动画播放路径下此前依赖逐帧渲染 JS 模拟态，
    // 与引擎结果（尤其 cap3/cap5 随机特殊格）可能不一致，导致动画结束后棋盘停留错误状态
    renderBoard(true);
  }else if(anim&&chainCount>0&&wantSkip()){
    // 跳过模式未逐帧渲染，补一次最终棋盘渲染
    renderBoard(true);
  }else if(!anim&&chainCount>0){
    // 无动画模式兜底：确保 JS 模拟结果（引擎调用失败时）已渲染
    renderBoard(true);
  }

  // 记录连爆统计
  if(chainCount>0){
    if(!chainStats[pl]) chainStats[pl]={triggered:0,maxChain:0};
    chainStats[pl].triggered++;
    if(chainCount>chainStats[pl].maxChain) chainStats[pl].maxChain=chainCount;
    if(chainCount>maxChainOverall.length) maxChainOverall={player:pl,length:chainCount};
  }
  let now=new Set();
  for(let row of b)for(let cl of row)if(cl.owner!==null)now.add(cl.owner);
  if(finalBoard&&rustResult&&rustResult.eliminated)return rustResult.eliminated;
  return[...had].filter(p=>!now.has(p));
  }finally{
    animating=false;
    if(anim)showSkipBtn(false);
    chainSkipAll=false; // 手动跳过只作用于当前动画，播完即复位，避免影响后续动画
  }
}

function showSkipBtn(v){
  const el=document.getElementById('skipChainBtn');
  if(el)el.style.display=v?'block':'none';
}

function toggleAutoSkip(){
  autoSkipChain=!autoSkipChain;
  const btn=document.getElementById('autoSkipBtn');
  if(btn)btn.classList.toggle('on',autoSkipChain);
}


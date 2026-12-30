// ─── 历史存储管理（内存+磁盘两层） ───
const HISTORY_MEM_MAX=500;  // 内存上限，超出则刷盘
const HISTORY_MEM_KEEP=100; // 刷盘后保留条数
let _overflowFlushBusy=false;

/// 传给引擎的「已落手数」（前两轮免疫碾压判胜靠它）。
///
/// 别直接写 gameHistory.length 之外的算法：开局/读档时都会先 recordHistory()
/// 写一条 mv=null 的初始快照，于是「落子前的记录数」恰好等于「落子后的实际手数」。
/// check_win 正是在落子之后调的，两边刚好抵消，不存在 off-by-one。
/// 这里用不受溢出裁剪影响的 historyRecordTotal。
function movesPlayedNow(){return historyRecordTotal;}

function recordHistory(mv,cheat){
  let sn={};
  for(let p=0;p<maxPlayers;p++){
    let pieces=0,points=0;
    for(let r of board)for(let c of r)if(c.owner===p){pieces++;points+=c.count}
    sn[p]={pieces,points};
  }
  const rec={turn:gameHistory.length,snapshot:sn,mv:mv||null};
  if(cheat)rec.cheat=cheat;   // 普通落子不带这个字段，保持老记录格式
  gameHistory.push(rec);
  historyRecordTotal++;
  // 超过内存上限→异步溢出到磁盘（不阻塞落子）
  if(gameHistory.length>HISTORY_MEM_MAX){
    setTimeout(()=>flushOverflowHistory(),0);
  }
  // 每步落子后保存游戏状态，确保异常退出时可继续
  saveCurrentGameState();
  scheduleRating(rec);
}


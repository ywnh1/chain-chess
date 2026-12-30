/* ==================== STATE ==================== */
let board=[],curPlayer=0,size=7,cols=7,maxPlayers=2;   // size=行数，cols=列数（长方形时两者不同）
let boardCells=null;   // 当前棋盘的可用格位图（null=全部可用）；不规则形状用它标记空洞
let cells=[];
let gameMode=null; // 'ai'|'local'|'eve'
let _originPage=null; // 游戏从哪个 lobby 页面发起（用于「再来一局」返回）
let gameOver=false;
let aiPlayers=new Set();
let aiThinking=false;
let animating=false; // 连锁动画播放中，期间锁定落子/悔棋
let aiAlgorithm='strategy';
let aiDepth=2;
let aiConfigs={}; // per-AI configs for eve mode
let gameCount=0;
let _aiTurnToken=0;   // 一键终局/重开时递增，让还在等待的旧 AI 回合自行放弃
let _stateSaveBusy=false, _stateSaveDirty=false;   // 连续落子时合并自动存档请求
let eliminatedPlayers=new Set();
var eliminationRounds=[];
var eliminationInfo={}; // pid -> 击败者 pid（被谁淘汰）
let gameHistory=[];
let historyRecordTotal=0;   // 本局历史总条数（含初始快照）；溢出裁剪后仍保持真实步数
let chainStats={};
let explodeStats={}; // 每格自身发生爆炸的次数：键 "x,y" → 次数（兵家必争之地）
let manualStats={}; // 每格被手动加点的次数：键 "x,y" → 次数（兵家必争之地）
let maxChainOverall={player:null,length:0};

// 连炸跳过标志
let chainSkipAll=false;
// 自动跳过连爆动画（持久开关，true=跳过所有连爆动画，false=行为不变）
let autoSkipChain=false;
 
// 棋盘边界模式
let borderMode='default';
// 爆炸阈值模式（独立设置）：3/4/5=对应级数 / random=每步随机3~5
let capMode='4';
// 双爆方式（只在阈值 5/6 时生效）：one-two=相邻一格送2点 / two-one=相邻两格各送1点
let capStyle='one-two';
// 胜负判定：last=只剩一人 / pieces=棋子数碾压 / points=点数碾压
let winCondition='last';
// 玩家条（局内排名）用什么指标排序：ml=ML 场面分（默认）/ pieces=棋子数 / points=点数
let playerBarMetric='ml';
// 是否允许作弊（游戏配置里的开关，默认关）。只对本地对局生效，
// 联机对局一律强制关闭 —— 只改本机棋盘会让两端分叉。
let cheatEnabled=false;
// 最近一次 ML 评分缓存。renderPlayerBar 是同步的，而评分要异步算，
// 所以算完先存这里再重绘；没有缓存时排序退回棋子数。
let _liveRating=null;
let _tutorialActive=false;   // 首次安装的新手指导（交互式真实对局）

// 首子落位（用于限制其他玩家落子）
let firstMovePos=null;

// 暂停状态
let isPaused=false;

// 悔棋状态栈
let undoStack=[];

// 图表上下文缓存（用于全屏重绘）
let _chartCtx={};

// 最后游戏配置（用于「再来一局」直接重开，不再读 DOM）
let _lastGameConfig=null;


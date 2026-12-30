/* ═══════ 页面初始化：确保暂停层隐藏、欢迎页显示 ═══════ */
(function(){
  // 防止 Tauri Android WebView 恢复旧状态导致暂停层误显示
  try{
    var _po=document.getElementById('pauseOverlay');
    if(_po)_po.style.display='none';
  }catch(e){}
  // 确保只有 welcome 页面 active
  try{
    document.querySelectorAll('.screen').forEach(function(s){s.classList.remove('active')});
    var _w=document.getElementById('welcome');
    if(_w)_w.classList.add('active');
  }catch(e){}
})();
/* ═══════ 测试版错误显示：未捕获错误 / 未处理拒绝 / 51.la 统计失败均在 UI 显示 ═══════ */
(function(){
  var lastErr = ''; var lastTs = 0;
  function dbgReport(msg){
    try{
      if(typeof showMsg === 'function'){
        var m = String(msg);
        if(m.length > 120) m = m.slice(0, 117) + '...';
        showMsg(m, 'error');
      }
    }catch(_e){ try{ console.error(msg); }catch(__e){} }
  }
  // 同一错误 3 秒内只显示一次，避免刷屏
  function dedup(msg){
    var now = Date.now();
    if(msg === lastErr && now - lastTs < 3000) return;
    lastErr = msg; lastTs = now;
    dbgReport(msg);
  }
  window.addEventListener('error', function(ev){
    if(!ev || !ev.message) return;   // 资源加载错误（无 message）不显示，避免误报
    dedup('⚠️ 测试版错误: ' + ev.message +
      (ev.filename ? '（' + String(ev.filename).split('/').pop() + ':' + ev.lineno + '）' : ''));
  });
  window.addEventListener('unhandledrejection', function(ev){
    var r = ev && ev.reason;
    var msg = (r && (r.message || r)) || '未处理的 Promise 拒绝';
    dedup('⚠️ 测试版错误: ' + String(msg));
  });
  // 51.la 统计初始化结果（脚本在 head 前执行，此处检查并显示）
  if (window.__LA_STATS__ && !window.__LA_STATS__.ok) {
    dedup('⚠️ 51.la 统计初始化失败: ' + (window.__LA_STATS__.error || '未知原因'));
  }
})();


/* ═══════ 跟随系统颜色模式（仅读取 prefers-color-scheme） ═══════ */
(function(){
  const meta=document.getElementById('metaThemeColor');
  const mq=window.matchMedia('(prefers-color-scheme: light)');
  function sync(){meta.content=mq.matches?'#eae8e0':'#0f0f13'}
  sync();
  mq.addEventListener('change',sync);
})();

/* ═══════ 背景光球随机初始化（大小/方向/速度/位置/颜色随机，更快更明显） ═══════ */
function randOrbGradient(){
  const h=Math.floor(Math.random()*360);
  const h2=(h+40+Math.floor(Math.random()*80))%360;
  const s=85+Math.floor(Math.random()*15);
  const l=55+Math.floor(Math.random()*15);
  return 'radial-gradient(circle, hsla('+h+','+s+'%,'+l+'%,.85) 0%, hsla('+h2+','+s+'%,'+l+'%,.38) 60%, transparent)';
}
function initOrbs(){
  const orbs=document.querySelectorAll('.orb');
  const light=window.matchMedia('(prefers-color-scheme: light)').matches;
  orbs.forEach(function(el){
    const sz=120+Math.random()*300;            // 大小 120~420px
    const dx=(Math.random()*2-1)*160;          // 方向 -160~160
    const dy=(Math.random()*2-1)*160;
    const dur=(4+Math.random()*8).toFixed(2);  // 速度 4~12s（更快）
    const delay=(-Math.random()*dur).toFixed(2); // 负延迟错开相位
    el.style.width=sz+'px';
    el.style.height=sz+'px';
    el.style.top=(Math.random()*120-10)+'%';
    el.style.left=(Math.random()*120-10)+'%';
    el.style.setProperty('--dx',dx+'px');
    el.style.setProperty('--dy',dy+'px');
    el.style.animationDuration=dur+'s';
    el.style.animationDelay=delay+'s';
    el.style.background=randOrbGradient();
    el.style.opacity=light?(0.45+Math.random()*0.15).toFixed(2):(0.75+Math.random()*0.2).toFixed(2);
  });
}
initOrbs();
// 外观设置：背景光球开关。默认不渲染（CSS 隐藏），设置读取后按需加 orbs-on，
// 关闭时整层不显示，10 个模糊层的动画与合成开销一并停掉。
function applyOrbs(){
  document.body.classList.toggle('orbs-on',appSettings.orbs!==false);
}

/* ==================== CONSTANTS ==================== */
const COLORS=['#E74C3C','#F1C40F','#3498DB','#2ECC71','#9B59B6','#E91E63','#1ABC9C','#F39C12','#8B5E3C','#5D6D7E'];
const COLORS_LIGHT=['rgba(231,76,60,.08)','rgba(241,196,15,.08)','rgba(52,152,219,.08)','rgba(46,204,113,.08)','rgba(155,89,182,.08)','rgba(233,30,99,.08)','rgba(26,188,156,.08)','rgba(243,156,18,.08)','rgba(139,94,60,.08)','rgba(93,109,126,.08)'];
const COLOR_NAMES = ['红色','黄色','蓝色','绿色','紫色','粉色','青色','橙色','棕色','深灰色'];
let _playerColors=null;   // 当前对局每位玩家的自定义颜色；null 表示按预设顺序
/// 把用户输入的色号规范成 #RRGGBB。只接受 3/6 位十六进制，其他一律拒绝：
/// 这些值会写进 style，历史记录还可能来自导入文件，必须在入口收口。
function normalizeHexColor(v){
  if(typeof v!=='string')return null;
  var s=v.trim();
  if(!/^#?[0-9a-fA-F]{3}([0-9a-fA-F]{3})?$/.test(s))return null;
  if(s[0]==='#')s=s.slice(1);
  if(s.length===3)s=s[0]+s[0]+s[1]+s[1]+s[2]+s[2];
  return '#'+s.toUpperCase();
}
/// 补齐人数并校验颜色；缺省/非法槽位回到预设顺序，老存档因此照旧可读。
function normalizePlayerColors(src,n){
  var arr=[];
  for(var i=0;i<n;i++){
    var c=Array.isArray(src)?normalizeHexColor(src[i]):null;
    arr.push(c||COLORS[i%COLORS.length]);
  }
  return arr;
}
function playerColor(p,colors){
  var src=colors||_playerColors;
  var c=src&&normalizeHexColor(src[p]);
  return c||COLORS[p%COLORS.length]||'#888';
}
function playerSoftColor(p,colors){
  var m=/^#([0-9A-Fa-f]{2})([0-9A-Fa-f]{2})([0-9A-Fa-f]{2})$/.exec(playerColor(p,colors));
  if(!m)return 'rgba(255,255,255,.06)';
  return 'rgba('+parseInt(m[1],16)+','+parseInt(m[2],16)+','+parseInt(m[3],16)+',.08)';
}
function colorsOfRecord(r,count){
  return normalizePlayerColors(r&&r.colors, count||(r&&r.playerCount)||COLORS.length);
}
// 棋盘边界模式描述
/// 把历史/存档里的阈值规范成当前支持的取值。
///
/// 6 级已移除（棋子最多画 4 个点，5 点和 6 点视觉上无法区分）。
/// 4.1.0 短暂存在过 6 级，旧存档/旧回放里可能还留着 '6'；
/// 直接传给 capForMode 会掉到默认 4 级，行为与当时不符且 UI 对不上，
/// 所以统一降成 5 级 —— 同样是高阈值双爆，语义最接近。
function normalizeCapMode(v){
  const x = String(v == null ? '' : v);
  if(x === '6') return '5';
  return x;
}

const BORDER_MODE_DESC = {
  'default': '默认边界：4 点即爆，飞出棋盘或掉进空洞的棋子直接消失（最直观，新手推荐）',
  'wrap': '回环边界：棋盘像甜甜圈，从右边飞出去的点会从左边回来；遇到空洞会穿过去落到下一格，不丢点',
  'bounce': '反弹边界：飞出去的点弹回相反方向；撞到空洞也算撞墙，同样弹回对面',
  'degrade': '降级边界：中央 4 点才爆，形状边缘 3 点就爆，拐角 2 点就爆，越靠边越危险（与 3/5 级阈值互斥）',
  'random': '随机边界：开局随机抽一种（默认 / 回环 / 反弹 / 降级），整局都按它来',
};
const CAP_MODE_DESC = {
  '3': '速爆：3 点就爆，爆炸时随机一个方向不送点；首子直接放成 2 点（与降级边界互斥）',
  '4': '标准玩法：4 点即爆，向上下左右各送 1 点；首子直接放成 3 点（差一点就爆）',
  '5': '重炮：5 点才爆，某个方向会多送点（具体方式见「双爆方式」）；首子直接放成 4 点（与降级边界互斥）',
  'random': '随机阈值：开局随机抽 3 / 4 / 5 点之一，整局都按它来',
};
// 随机模式解析：开局瞬间用时间戳种子随机确定具体模式，整局不再改变。
// 解析后与直接选中该模式完全一致（随机只发生在开始的一瞬间）。
function resolveRandomBorder(capOverride){
  const cap=capOverride||capMode;
  // 降级边界与 3/5 级爆炸互斥：阈值模式为 3/5（显式选择）时，随机边界排除降级
  const opts=(cap==='3'||cap==='5')
    ?['default','wrap','bounce']
    :['default','wrap','bounce','degrade'];
  let s=Date.now()>>>0; s=(s*1664525+1013904223)>>>0;
  return opts[s%opts.length];
}
function resolveRandomCap(borderOverride){
  const border=borderOverride||borderMode;
  // 降级边界与 3/5 级爆炸互斥：边界为降级时，随机阈值只取 4 级（degrade 仅与 4 级兼容）
  const opts=border==='degrade'?['4']:['3','4','5'];
  let s=Date.now()>>>0; s=(s*1664525+1013904223)>>>0;
  return opts[s%opts.length];
}
// 按可用格数限制人数：长方形与不规则棋盘都按实际格数算
function getMaxPlayersByArea(area){
  if(area<=25)return 5;
  if(area<=36)return 7;
  return 10;
}
// 正方形棋盘按边长折算（5×5→5 人、6×6→7 人、更大→10 人）
function getMaxPlayersBySize(boardSize){
  return getMaxPlayersByArea(boardSize*boardSize);
}
// 双向联动：棋盘大小 ↔ 人数/AI数量，互相扣掉不合法的按钮


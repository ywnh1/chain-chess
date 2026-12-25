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
/* ═══════ 测试版错误显示：未捕获错误 / 未处理拒绝在 UI 显示 ═══════ */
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
startEntryFx();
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
// capOverride / borderOverride 供联机使用：联机的随机项必须在房主端解析一次，
// 再把确定值发给所有人；各端各自调这个函数会抽到不同结果，棋盘直接分叉。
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

/* ═══════ 设置系统（主题 / 震动 / 音效主题） ═══════ */
let appSettings={theme:'system',vibrate:true,soundTheme:'classic',dogBarkMode:'long',orbs:true,bgFollow:true,customSounds:[],ipv6Lan:false};
let settingsLoaded=false;

// 主题切换：system 跟随系统；light/dark 手动覆盖
function applyTheme(theme){
  if(theme==='light'){document.body.classList.add('light-mode');document.documentElement.setAttribute('data-theme','light')}
  else if(theme==='dark'){document.body.classList.remove('light-mode');document.documentElement.setAttribute('data-theme','dark')}
  else{document.body.classList.remove('light-mode');document.documentElement.removeAttribute('data-theme')}
  // 状态栏主题色
  const meta=document.getElementById('metaThemeColor');
  if(meta){
    const lightNow=(theme==='light')||(theme==='system'&&window.matchMedia('(prefers-color-scheme: light)').matches);
    meta.content=lightNow?'#eae8e0':'#0f0f13';
  }
  // 同步光球透明度（浅色下更淡）
  try{
    const lightNow=(theme==='light')||(theme==='system'&&window.matchMedia('(prefers-color-scheme: light)').matches);
    document.querySelectorAll('.orb').forEach(function(el){
      el.style.opacity=lightNow?(0.45+Math.random()*0.15).toFixed(2):(0.75+Math.random()*0.2).toFixed(2);
    });
  }catch(e){}
  // 游戏进行中：setBg 设置的内联背景会覆盖主题背景，切主题时用当前玩家色重新刷新
  try{
    if(gameMode&&!gameOver&&typeof curPlayer==='number'&&curPlayer>=0&&typeof setBg==='function')setBg(curPlayer);
  }catch(e){}
}

async function loadSettings(){
  try{
    const s=await tauriInvoke('load_settings');
    if(s)appSettings={theme:'system',vibrate:true,soundTheme:'classic',dogBarkMode:'long',orbs:true,bgFollow:true,customSounds:[],ipv6Lan:false,...s};
  }catch(e){}
  // 作弊开关改为默认开启。旧版本默认关，草稿/预设里存的 false 是当时的默认值，
  // 不是用户主动关的 —— 一次性抬成 true；之后用户在配置页关掉会保留。
  if(appSettings.cheatDefaultOn!==true){
    if(Array.isArray(appSettings.gameConfigs)){
      appSettings.gameConfigs=appSettings.gameConfigs.map(function(c){
        return Object.assign({},c,{cheat:true});
      });
    }
    if(appSettings.gameConfigDraft&&typeof appSettings.gameConfigDraft==='object'){
      appSettings.gameConfigDraft=Object.assign({},appSettings.gameConfigDraft,{cheat:true});
    }
    appSettings.cheatDefaultOn=true;
    saveSettings();
  }
  window._tutorialFirstRun=!appSettings.introSeenVersion;
  settingsLoaded=true;
  applyTheme(appSettings.theme);
  applyOrbs();
  updateDogBarkRow();
  // 引导等 DOM 完全就绪后再弹，避免过早读不到版本号而静默跳过
  if(document.readyState==='complete')setTimeout(maybeShowIntro,0);
  else window.addEventListener('load',()=>setTimeout(maybeShowIntro,0));
}

// 版本化引导：每个版本首次进入时展示一次（本次更新 + 怎么玩，两段可折叠、默认折叠）。
// 用户可永久关闭；关闭后仍能在首页「怎么玩？」和「关于 → 更新日志」找到。
// 版本化引导：**只要版本变了就一定弹**（不做永久关闭）。
// introSeenVersion === 当前版本时才跳过，所以升级后必然再弹一次。
function maybeShowIntro(){
  try{
    const ver=currentAppVersion();
    if(!ver)return;                                // 读不到版本就不打扰
    if(window._tutorialFirstRun){
      if(_tutorialActive||tutorialSeen()){
        appSettings.introSeenVersion=ver;
        saveSettings();
      }
      return;
    }
    if(_tutorialActive){
      appSettings.introSeenVersion=ver;
      saveSettings();
      return;
    }
    if(appSettings.introSeenVersion===ver)return;  // 本版本已经弹过
    appSettings.introSeenVersion=ver;
    delete appSettings.introNeverShow;             // 旧版的「永不显示」标记一并清掉
    saveSettings();
    showIntroModal(ver);
  }catch(e){
    logWarn('Intro failed:', e);
  }
}

// 从关于页读版本号（index.html 里的这个值由 build.sh 同步）
function currentAppVersion(){
  const rows=document.querySelectorAll('.about-info-row');
  for(let i=0;i<rows.length;i++){
    const k=rows[i].querySelector('.info-key');
    if(k&&k.textContent.trim()==='版本'){
      const v=rows[i].querySelector('.info-val');
      return v?v.textContent.replace(/^\s*v/,'').trim():'';
    }
  }
  return '';
}

// 最新一条更新说明（引导里展示本版更新内容）
function latestChangelogDesc(){
  if(!CHANGELOG_VERSIONS){try{renderChangelogCards()}catch(e){}}
  const first=CHANGELOG_VERSIONS&&CHANGELOG_VERSIONS[0];
  return first&&first.desc?first.desc:'';
}

function showIntroModal(ver){
  const body=document.getElementById('introModalBody');
  const title=document.getElementById('introModalTitle');
  if(!body)return;
  if(title)title.textContent='欢迎使用连锁棋 v'+ver;
  const howto=(typeof HINTS!=='undefined'&&HINTS['howto'])?HINTS['howto'].body:'';
  const latest=latestChangelogDesc();
  // 局域网联机只有桌面 / Android 应用有（浏览器不能监听端口），没有就不显示这一段
  const lanHelp=(typeof lanSupported==='function'&&lanSupported())
    ? '<details class="intro-fold"><summary class="intro-sec">局域网联机</summary>'+
      '<div class="intro-desc">'+
      '<p>同一个 Wi-Fi / 热点下，几台设备直接连起来打，不经过服务器。</p>'+
      '<ol>'+
      '<li><strong>所有人连同一个网络</strong>（最简单的办法：开一台手机的热点）</li>'+
      '<li>一个人点「创建房间」，把显示的 <code>192.168.x.x:端口</code> 念给其他人</li>'+
      '<li>其他人输地址加入，或者点「搜索附近房间」</li>'+
      '<li>加入的人点「准备」，房主点「开始游戏」</li>'+
      '</ol>'+
      '<p style="font-size:.78rem;color:var(--dim)">对局中不能暂停、不能悔棋（会让两边棋盘对不上）；房主掉线则这局结束。</p>'+
      '<button class="glass-btn" style="width:100%;margin-top:8px" '+
      'onclick="closeModal(\'introModal\');Router.navigate(\'about-rules\')">看完整联机教程</button>'+
      '</div></details>'
    : '';
  const feedback=
    '<details class="intro-fold"><summary class="intro-sec">遇到问题 / 反馈</summary>'+
    '<div class="intro-desc">'+
    '<p>联机连不上时，先把这几项记下来再反馈：两台设备各自的 IP、房主界面显示的地址、有没有弹错误提示、设备型号。</p>'+
    '<p style="font-size:.78rem;color:var(--dim)">常见原因：两台设备不在同一个网（2.4G / 5G 被拆开）、路由器开了 AP 隔离、系统防火墙没放行、地址抄错或端口写错。</p>'+
    '<button class="glass-btn primary" style="width:100%;margin-top:8px" '+
    'onclick="window.open(\'https://ywnh1.free.leoi.org/#/contact\',\'_blank\',\'noopener\')">联系作者 / 反馈问题</button>'+
    '</div></details>';
  // 顺序：本版更新在前、然后联机教程、怎么玩、反馈。只展开本版更新，其余默认折叠
  body.innerHTML=
    (latest?'<details class="intro-fold" open><summary class="intro-sec">本版更新</summary><p class="intro-desc">'+latest+'</p></details>':'')+
    lanHelp+
    '<details class="intro-fold"><summary class="intro-sec">怎么玩</summary>'+howto+'</details>'+
    feedback;
  body.scrollTop=0;
  openModal('introModal');
}


async function saveSettings(){
  try{await tauriInvoke('save_settings',{settings:appSettings})}catch(e){}
}

// 大狗叫声模式行：仅在大狗叫主题时显示
function updateDogBarkRow(){
  const row=document.getElementById('dogBarkRow');
  if(row)row.style.display=(appSettings.soundTheme==='dog')?'flex':'none';
}

// 外观开关组：按钮 data-value 为 true/false，选中后回调布尔值
function bindAppearanceGroup(id,on,onChange){
  const g=document.getElementById(id);
  if(!g)return;
  g.querySelectorAll('.tg-btn').forEach(function(b){
    b.classList.toggle('selected',(b.dataset.value==='true')===on);
    b.onclick=function(){
      g.querySelectorAll('.tg-btn').forEach(function(x){x.classList.remove('selected')});
      this.classList.add('selected');
      onChange(this.dataset.value==='true');
    };
  });
}
// 背景跟随开关立即生效：游戏中按当前玩家色刷新，否则清回主题背景
function applyBgFollow(){
  if(gameMode&&!gameOver&&typeof curPlayer==='number'&&curPlayer>=0)setBg(curPlayer);
  else document.body.style.background='';
}

// 渲染设置页（每次进入时同步 UI 状态并绑定事件）
function renderSettingsPage(){
  // 外观
  bindAppearanceGroup('orbsGroup',appSettings.orbs!==false,function(on){
    appSettings.orbs=on;saveSettings();applyOrbs();
  });
  bindAppearanceGroup('bgFollowGroup',appSettings.bgFollow!==false,function(on){
    appSettings.bgFollow=on;saveSettings();applyBgFollow();
  });
  // 音效主题（内置 + 自定义；自定义项由「自定义音效」页增删，所以每次进页重建按钮）
  renderSoundThemeButtons();
  // 大狗叫声模式（仅大狗叫主题显示）
  const dbRow=document.getElementById('dogBarkRow');
  const dbg=document.getElementById('dogBarkGroup');
  if(dbRow&&dbg){
    dbg.querySelectorAll('.tg-btn').forEach(function(b){
      b.classList.toggle('selected',b.dataset.value===appSettings.dogBarkMode);
    });
    dbg.querySelectorAll('.tg-btn').forEach(function(b){
      b.onclick=function(){
        dbg.querySelectorAll('.tg-btn').forEach(function(x){x.classList.remove('selected')});
        this.classList.add('selected');
        appSettings.dogBarkMode=this.dataset.value;
        saveSettings();
      };
    });
  }
  updateDogBarkRow();
  // IPv6 远程联机开关
  const v6g=document.getElementById('ipv6ToggleGroup');
  if(v6g){
    v6g.querySelectorAll('.tg-btn').forEach(function(b){
      b.classList.toggle('selected',(b.dataset.value==='true')===!!appSettings.ipv6Lan);
      b.onclick=function(){
        v6g.querySelectorAll('.tg-btn').forEach(function(x){x.classList.remove('selected')});
        this.classList.add('selected');
        appSettings.ipv6Lan=(this.dataset.value==='true');
        saveSettings();
        syncIpv6Toggle();
        if(appSettings.ipv6Lan) refreshIpv6Status();
      };
    });
  }
  syncIpv6Toggle();
  if(appSettings.ipv6Lan) refreshIpv6Status();
  // 试听按钮
  const pl=document.getElementById('soundPreviewBtn');
  if(pl){
    pl.onclick=function(){
      playClick();setTimeout(()=>playExplosion(),300);
      setTimeout(()=>playElim(),700);setTimeout(()=>playGameOver(),1100);
    };
  }
}

// 音效主题按钮：内置主题固定在前，用户自定义的主题按保存顺序跟在后面
function renderSoundThemeButtons(){
  const st=document.getElementById('soundThemeGroup');
  if(!st)return;
  const items=[];
  Object.keys(SOUND_THEMES).forEach(function(k){items.push({value:k,label:SOUND_THEMES[k].label})});
  (appSettings.customSounds||[]).forEach(function(t){items.push({value:t.id,label:t.label||'自定义'})});
  st.innerHTML=items.map(function(it){
    return '<button class="tg-btn'+(it.value===appSettings.soundTheme?' selected':'')+'" data-value="'+htmlEsc(it.value)+'">'+htmlEsc(it.label)+'</button>';
  }).join('');
  st.querySelectorAll('.tg-btn').forEach(function(b){
    b.onclick=function(){
      st.querySelectorAll('.tg-btn').forEach(function(x){x.classList.remove('selected')});
      this.classList.add('selected');
      appSettings.soundTheme=this.dataset.value;
      saveSettings();
      updateDogBarkRow();
    };
  });
}

// ── PWA：检测 Rust/WASM 后端是否可用 ──
// 引擎负责游戏规则 + AI，WASM 加载失败时整个游戏都跑不起来（不只是 AI）。
// Tauri 版用原生引擎，不涉及。
function checkWebBackend(){
  const ce=window.ChainEngine;
  if(!ce||ce.isTauri)return;
  if(!ce.ready||typeof ce.ready.then!=='function')return;
  ce.ready.catch(err=>showEngineFail(err));
}

function showEngineFail(err){
  const el=document.getElementById('engineFailReason');
  if(el)el.textContent='错误详情：'+((err&&err.message)||'未知原因');
  try{openModal('engineFailModal')}catch(e){}
}

loadSettings();
checkWebBackend();

// ========== 音效 ==========
let audioCtx = null;
function getAudioCtx(){
  if(!audioCtx){
    try{audioCtx=new(window.AudioContext||window.webkitAudioContext)()}catch(e){}
  }
  return audioCtx;
}
function playTone(f,dur,type,vol){
  try{
    let ctx=getAudioCtx();if(!ctx)return;
    let osc=ctx.createOscillator(),gain=ctx.createGain();
    osc.type=type||'sine';
    osc.frequency.setValueAtTime(f,ctx.currentTime);
    gain.gain.setValueAtTime(vol||0.15,ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001,ctx.currentTime+dur);
    osc.connect(gain);gain.connect(ctx.destination);
    osc.start();osc.stop(ctx.currentTime+dur);
  }catch(e){}
}
// ─── 预设音效主题（Web Audio 合成，无需外部文件） ───
// 每套主题定义 4 个音效：click/explosion/elim/gameover
// 值为单个音或音序列（数组，每项 {f,dur,type,vol}，按 120ms 间隔播放）
const SOUND_THEMES={
  classic:{
    label:'经典',
    click:{f:800,dur:0.08,type:'sine',vol:0.12},
    explosion:{f:150,dur:0.25,type:'sawtooth',vol:0.15},
    elim:[{f:400,dur:0.15,type:'square',vol:0.08},{f:300,dur:0.15,type:'square',vol:0.08},{f:200,dur:0.2,type:'square',vol:0.08}],
    gameover:[{f:523,dur:0.15,type:'sine',vol:0.12},{f:659,dur:0.15,type:'sine',vol:0.12},{f:784,dur:0.3,type:'sine',vol:0.15}],
  },
  soft:{
    label:'柔和',
    click:{f:600,dur:0.12,type:'triangle',vol:0.10},
    explosion:{f:110,dur:0.35,type:'sine',vol:0.14},
    elim:[{f:330,dur:0.2,type:'sine',vol:0.08},{f:262,dur:0.2,type:'sine',vol:0.08},{f:196,dur:0.25,type:'sine',vol:0.08}],
    gameover:[{f:392,dur:0.25,type:'sine',vol:0.10},{f:494,dur:0.25,type:'sine',vol:0.10},{f:587,dur:0.4,type:'sine',vol:0.12}],
  },
  crisp:{
    label:'清脆',
    click:{f:1200,dur:0.05,type:'triangle',vol:0.12},
    explosion:{f:220,dur:0.15,type:'square',vol:0.12},
    elim:[{f:600,dur:0.08,type:'triangle',vol:0.10},{f:450,dur:0.08,type:'triangle',vol:0.10},{f:300,dur:0.12,type:'triangle',vol:0.10}],
    gameover:[{f:784,dur:0.10,type:'triangle',vol:0.12},{f:988,dur:0.10,type:'triangle',vol:0.12},{f:1319,dur:0.25,type:'triangle',vol:0.15}],
  },
  electronic:{
    label:'电子',
    click:{f:700,dur:0.06,type:'square',vol:0.10},
    explosion:{f:100,dur:0.3,type:'sawtooth',vol:0.18},
    elim:[{f:500,dur:0.10,type:'sawtooth',vol:0.10},{f:350,dur:0.10,type:'sawtooth',vol:0.10},{f:200,dur:0.15,type:'sawtooth',vol:0.12}],
    gameover:[{f:440,dur:0.12,type:'square',vol:0.10},{f:554,dur:0.12,type:'square',vol:0.10},{f:659,dur:0.2,type:'square',vol:0.12}],
  },
  dog:{
    label:'大狗叫',
    // 使用 public/audio/ 下的真实音频，其余音效静音
    click:'audio/大狗.mp3',
    explosion:'dog-bark', // 特殊标记：按 dogBarkMode 在 3 种叫声间选择
    elim:'audio/复现结果.mp3', // 淘汰音效
    gameover:null,
  },
  mute:{
    label:'静音',
    // 取消全部音效
    click:null,
    explosion:null,
    elim:null,
    gameover:null,
  },
};

// 大狗叫声模式 → 音频文件（中淡出 / 无淡出 / 长淡出）
const DOG_BARK_FILES={
  medium:'audio/叫(中淡出).mp3',
  none:'audio/叫(无淡出).mp3',
  long:'audio/叫(长淡出).mp3',
};
// 叫声模式的中文名，自定义音效的选项标签要用
const DOG_BARK_LABELS={medium:'中淡出',none:'无淡出',long:'长淡出'};

// 播放外部音频文件（相对 public 根目录）
function playSoundFile(src){
  try{
    const a=new Audio(encodeURI(src));
    a.volume=0.9;
    a.play().catch(()=>{});
  }catch(e){}
}

// ─── 自定义音效：数据模型 ───
// appSettings.customSounds 是数组，每项 {id, label, slots:{click,explosion,elim,gameover}}。
// 槽位只有两种取值：{kind:'builtin',theme:'classic'} 借用某个内置主题的同位音色，
// {kind:'file',ref,name,size} 是用户自己传的音频（ref 是下面 IndexedDB 里的键）。
// 音频二进制不进 settings.json（那是每次启动都要解析的配置文件），
// 单独存进 WebView 自带的 IndexedDB：Tauri 和 PWA 同一套代码，不需要后端支持。
const SOUND_DB='chainchess_sound', SOUND_STORE='files';
const SOUND_MAX_SIZE=1024*1024;     // 单个音频文件 1MB
const SOUND_MAX_SECONDS=10;         // 单个音频文件 10 秒
const SOUND_MAX_TOTAL=4*1024*1024;  // 同一个主题内自定义音频合计 4MB
const SOUND_EXTS=['mp3','wav','ogg'];
// 可自定义的四个音效位，key 与内置主题的键一一对应
const CS_SLOTS=[
  {key:'click',label:'落子'},
  {key:'explosion',label:'爆炸'},
  {key:'elim',label:'淘汰'},
  {key:'gameover',label:'胜利'},
];

// HTML 转义：自定义主题名由用户输入，会拼进 innerHTML
function htmlEsc(s){
  return String(s==null?'':s).replace(/[&<>"']/g,function(c){
    return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c];
  });
}

let _soundDb=null;
function soundDb(){
  if(_soundDb)return _soundDb;
  _soundDb=new Promise(function(res,rej){
    try{
      const rq=indexedDB.open(SOUND_DB,1);
      rq.onupgradeneeded=function(){ if(!rq.result.objectStoreNames.contains(SOUND_STORE))rq.result.createObjectStore(SOUND_STORE); };
      rq.onsuccess=function(){res(rq.result)};
      rq.onerror=function(){rej(rq.error)};
    }catch(e){rej(e)}
  });
  return _soundDb;
}
function putSound(ref,blob){
  return soundDb().then(function(db){
    return new Promise(function(res,rej){
      const tx=db.transaction(SOUND_STORE,'readwrite');
      tx.objectStore(SOUND_STORE).put(blob,ref);
      tx.oncomplete=function(){res(true)};
      tx.onerror=function(){rej(tx.error)};
    });
  });
}
function getSound(ref){
  return soundDb().then(function(db){
    return new Promise(function(res,rej){
      const rq=db.transaction(SOUND_STORE,'readonly').objectStore(SOUND_STORE).get(ref);
      rq.onsuccess=function(){res(rq.result||null)};
      rq.onerror=function(){rej(rq.error)};
    });
  });
}
function delSound(ref){
  return soundDb().then(function(db){
    return new Promise(function(res){
      const tx=db.transaction(SOUND_STORE,'readwrite');
      tx.objectStore(SOUND_STORE).delete(ref);
      tx.oncomplete=function(){res(true)};
      tx.onerror=function(){res(false)};
    });
  }).catch(function(){return false});
}
// 播放存在 IndexedDB 里的音频：读出来转 object URL，播完释放（抛异常也要放，否则泄漏）
function playStoredSound(ref){
  getSound(ref).then(function(blob){
    if(!blob)return;
    let url='';
    try{
      url=URL.createObjectURL(blob);
      const a=new Audio(url);
      a.volume=0.9;
      a.play().catch(()=>{});
      a.onended=function(){URL.revokeObjectURL(url)};
      setTimeout(function(){URL.revokeObjectURL(url)},60000);  // 卡住不播的兜底
    }catch(e){ if(url)URL.revokeObjectURL(url); }
  }).catch(()=>{});
}
function getCustomSoundTheme(id){
  const list=appSettings.customSounds||[];
  for(let i=0;i<list.length;i++)if(list[i].id===id)return list[i];
  return null;
}

// 播放某个内置主题里的指定音色（包含大狗的文件音与静音主题的 null 值）。
// bark 只有自定义主题会传：它让「借用大狗叫的爆炸音」自带叫声模式，
// 不必跟着设置页那一个全局值走；内置大狗叫主题不传 bark，仍跟随设置。
function playBuiltinSlot(themeKey,key,bark){
  const theme=SOUND_THEMES[themeKey]||SOUND_THEMES.classic;
  const s=theme[key];
  if(!s)return;
  if(s==='dog-bark'){
    playSoundFile(DOG_BARK_FILES[bark||appSettings.dogBarkMode]||DOG_BARK_FILES.long);
    return;
  }
  if(typeof s==='string'){playSoundFile(s);return;}
  if(Array.isArray(s)){
    s.forEach((x,i)=>setTimeout(()=>playTone(x.f,x.dur,x.type,x.vol),i*120));
    return;
  }
  playTone(s.f,s.dur,s.type,s.vol);
}

// 按当前主题播放指定音效。同一音效 60ms 内只响一次：
// 连锁爆炸会连续触发几十次，叠在一起听不出层次，文件音效还会卡
const _soundAt={};
function playThemeSound(key){
  const now=Date.now();
  if(_soundAt[key]&&now-_soundAt[key]<60)return;
  _soundAt[key]=now;
  if(SOUND_THEMES[appSettings.soundTheme]){playBuiltinSlot(appSettings.soundTheme,key);return;}
  const cs=getCustomSoundTheme(appSettings.soundTheme);
  const slot=cs&&cs.slots?cs.slots[key]:null;
  if(!slot){playBuiltinSlot('classic',key);return;}   // 主题被删或数据缺失 → 退回经典
  if(slot.kind==='file'){playStoredSound(slot.ref);return;}
  playBuiltinSlot(slot.theme||'classic',key,slot.bark);
}
function playClick(){playThemeSound('click');vibrate(12)}
function playExplosion(){playThemeSound('explosion');vibrate(25)}
function playElim(){
  playThemeSound('elim');
  vibrate([40,30,50]);
}
function playGameOver(){
  playThemeSound('gameover');
  vibrate([80,40,80,40,100]);
}

// ─── 自定义音效编辑器（更多 → 游戏音效 → 自定义） ───
let csDraft=null;      // 正在编辑的草稿，保存前的改动都留在这里
let _csPickKey=null;   // 刚点的「选文件」是哪一位

function newCsId(){
  return 'cs_'+Date.now().toString(36)+Math.random().toString(36).slice(2,6);
}
function defaultCsSlots(){
  const s={};
  CS_SLOTS.forEach(function(x){s[x.key]={kind:'builtin',theme:'classic'}});
  return s;
}
function cloneCs(t){ return JSON.parse(JSON.stringify(t)); }

function initCustomSoundPage(){
  csDraft=null;
  const list=appSettings.customSounds||[];
  if(list.length)csDraft=cloneCs(list[0]);
  renderCsThemeList();
  syncCsLabelInput();
  renderCsEditor();
}

function syncCsLabelInput(){
  const lb=document.getElementById('csLabel');
  if(lb)lb.value=csDraft?(csDraft.label||''):'';
}

function renderCsThemeList(){
  const box=document.getElementById('csThemeList');
  if(!box)return;
  const list=appSettings.customSounds||[];
  let html=list.map(function(t){
    const sel=(csDraft&&csDraft.id===t.id)?' selected':'';
    return '<button class="tg-btn'+sel+'" data-id="'+htmlEsc(t.id)+'">'+htmlEsc(t.label||'自定义')+'</button>';
  }).join('');
  html+='<button class="tg-btn" id="csNewBtn">＋ 新建</button>';
  box.innerHTML=html;
  box.querySelectorAll('.tg-btn[data-id]').forEach(function(b){
    b.onclick=function(){
      const t=getCustomSoundTheme(this.dataset.id);
      if(!t)return;
      csDraft=cloneCs(t);
      renderCsThemeList();
      syncCsLabelInput();
      renderCsEditor();
    };
  });
  const nb=document.getElementById('csNewBtn');
  if(nb)nb.onclick=function(){
    csDraft={id:newCsId(),label:'自定义音效 '+((appSettings.customSounds||[]).length+1),slots:defaultCsSlots()};
    renderCsThemeList();
    syncCsLabelInput();
    renderCsEditor();
  };
}

function renderCsEditor(){
  const card=document.getElementById('csEditor');
  if(!card)return;
  if(!csDraft){card.style.display='none';return;}
  card.style.display='';
  const box=document.getElementById('csSlots');
  box.innerHTML=CS_SLOTS.map(function(s){
    const v=csDraft.slots[s.key]||{kind:'builtin',theme:'classic'};
    let opts='';
    Object.keys(SOUND_THEMES).forEach(function(k){
      // 大狗叫的爆炸位是个「跟着设置里叫声模式走」的模糊项，借用过来就没法自己选长短，
      // 所以在这里摊成三个具体选项；没存过 bark 的老数据按当前的全局叫声模式显示
      if(SOUND_THEMES[k][s.key]==='dog-bark'){
        const cur=v.bark||appSettings.dogBarkMode||'long';
        Object.keys(DOG_BARK_FILES).forEach(function(bm){
          opts+='<option value="builtin:'+k+'@'+bm+'"'+((v.kind==='builtin'&&v.theme===k&&cur===bm)?' selected':'')+'>内置 · '+SOUND_THEMES[k].label+'·'+DOG_BARK_LABELS[bm]+'</option>';
        });
        return;
      }
      opts+='<option value="builtin:'+k+'"'+((v.kind==='builtin'&&v.theme===k&&!v.bark)?' selected':'')+'>内置 · '+SOUND_THEMES[k].label+'</option>';
    });
    if(v.kind==='file')opts='<option value="file" selected>文件：'+htmlEsc(v.name||'音频')+'</option>'+opts;
    return '<div class="form-row cs-slot">'
      +'<label>'+s.label+'</label>'
      +'<select class="cs-select" data-key="'+s.key+'">'+opts+'</select>'
      +'<button class="glass-btn cs-pick" data-key="'+s.key+'">选文件</button>'
      +'<button class="glass-btn cs-try" data-key="'+s.key+'">▶</button>'
      +'</div>';
  }).join('');
  box.querySelectorAll('.cs-select').forEach(function(sel){
    sel.onchange=function(){
      if(this.value==='file')return;   // 回选已用的文件，不需要动作
      const m=/^builtin:([^@]+)(?:@(.+))?$/.exec(this.value);
      if(!m)return;
      csDraft.slots[this.dataset.key]=m[2]?{kind:'builtin',theme:m[1],bark:m[2]}:{kind:'builtin',theme:m[1]};
      renderCsEditor();
    };
  });
  box.querySelectorAll('.cs-pick').forEach(function(b){
    b.onclick=function(){ pickCsFile(this.dataset.key) };
  });
  box.querySelectorAll('.cs-try').forEach(function(b){
    b.onclick=function(){ previewCsSlot(this.dataset.key) };
  });
  const sb=document.getElementById('csSaveBtn');
  if(sb)sb.onclick=csSaveDraft;
  const db=document.getElementById('csDeleteBtn');
  if(db){
    db.onclick=csDeleteDraft;
    db.style.display=getCustomSoundTheme(csDraft.id)?'':'none';   // 没保存过的草稿没什么可删
  }
}

function previewCsSlot(key){
  const v=csDraft&&csDraft.slots?csDraft.slots[key]:null;
  if(!v)return;
  if(v.kind==='file'){playStoredSound(v.ref);return;}
  playBuiltinSlot(v.theme||'classic',key,v.bark);
}

function pickCsFile(key){
  const inp=document.getElementById('csFileInput');
  if(!inp)return;
  _csPickKey=key;
  inp.value='';           // 清空，允许连续两次选同一个文件
  inp.click();
}

function onCsFileChosen(ev){
  const key=_csPickKey;
  _csPickKey=null;
  const f=ev.target.files&&ev.target.files[0];
  ev.target.value='';
  if(!key||!f||!csDraft)return;
  validateSoundFile(f,key).then(function(err){
    if(err){alert(err);return;}
    const ref='s_'+Date.now().toString(36)+Math.random().toString(36).slice(2,6);
    putSound(ref,f).then(function(){
      csDraft.slots[key]={kind:'file',ref:ref,name:f.name,size:f.size};
      renderCsEditor();
    }).catch(function(){
      alert('音频没能存进本地存储：这台设备的浏览器存储不可用（无痕模式？）');
    });
  });
}

function soundExt(name){
  const m=/\.([A-Za-z0-9]+)$/.exec(name||'');
  return m?m[1].toLowerCase():'';
}
// 读时长：要等元数据加载完才有值；部分 mp3 先报 Infinity，拖一下播放位置才能逼出真实时长
function probeSoundDuration(file){
  return new Promise(function(res){
    let url='', done=false;
    const finish=function(v){
      if(done)return;
      done=true;
      if(url)URL.revokeObjectURL(url);
      res(v);
    };
    try{
      url=URL.createObjectURL(file);
      const a=new Audio();
      a.preload='metadata';
      a.onerror=function(){finish(-1)};
      a.onloadedmetadata=function(){
        if(a.duration===Infinity||isNaN(a.duration)){
          a.ontimeupdate=function(){a.ontimeupdate=null;finish(a.duration)};
          a.currentTime=1e101;
          return;
        }
        finish(a.duration);
      };
      a.src=url;
      setTimeout(function(){finish(-1)},5000);   // 卡住就当读不出来
    }catch(e){finish(-1)}
  });
}
// 校验用户选的音频：通过返回空串，不通过返回给用户看的理由（格式 + 真能加载双重把关）
function validateSoundFile(file,key){
  const ext=soundExt(file.name);
  if(SOUND_EXTS.indexOf(ext)<0)return Promise.resolve('不支持的格式：只收 mp3 / wav / ogg（现在选的是 .'+(ext||'无扩展名')+'）');
  if(file.size>SOUND_MAX_SIZE)return Promise.resolve('文件太大：单个音效最多 1MB，现在是 '+(file.size/1048576).toFixed(2)+'MB');
  let total=file.size;
  const slots=(csDraft&&csDraft.slots)||{};
  CS_SLOTS.forEach(function(s){
    const v=slots[s.key];
    if(s.key!==key&&v&&v.kind==='file')total+=(v.size||0);
  });
  if(total>SOUND_MAX_TOTAL)return Promise.resolve('这个主题的自定义音效太多了：合计最多 4MB，加进去会到 '+(total/1048576).toFixed(2)+'MB');
  return probeSoundDuration(file).then(function(dur){
    if(dur<0)return '读不出音频信息：文件可能已损坏，或者扩展名和真实格式对不上';
    if(dur>SOUND_MAX_SECONDS)return '时长太长：单个音效最多 10 秒，现在是 '+dur.toFixed(1)+' 秒';
    return '';
  });
}

function csSaveDraft(){
  if(!csDraft)return;
  const lb=document.getElementById('csLabel');
  const label=((lb&&lb.value)||'').trim()||'自定义音效';
  csDraft.label=label;
  if(!appSettings.customSounds)appSettings.customSounds=[];
  const list=appSettings.customSounds;
  const i=list.findIndex(function(t){return t.id===csDraft.id});
  const saved=cloneCs(csDraft);
  if(i>=0)list[i]=saved; else list.push(saved);
  appSettings.soundTheme=csDraft.id;   // 保存即启用，省得再回设置页点一次
  saveSettings();
  renderSoundThemeButtons();
  updateDogBarkRow();
  renderCsThemeList();
  renderCsEditor();
  alert('已保存「'+label+'」并切换到这个主题');
}

function csDeleteDraft(){
  if(!csDraft)return;
  const saved=getCustomSoundTheme(csDraft.id);
  if(!saved){alert('这个主题还没保存');return;}
  if(!confirm('删除「'+(saved.label||'自定义音效')+'」？'))return;
  const list=appSettings.customSounds||[];
  const i=list.findIndex(function(t){return t.id===csDraft.id});
  if(i>=0)list.splice(i,1);
  // 顺带清掉它引用的音频，别在本地存储里留垃圾
  CS_SLOTS.forEach(function(s){
    const v=saved.slots&&saved.slots[s.key];
    if(v&&v.kind==='file'&&v.ref)delSound(v.ref);
  });
  if(appSettings.soundTheme===saved.id)appSettings.soundTheme='classic';
  saveSettings();
  csDraft=list.length?cloneCs(list[0]):null;
  renderSoundThemeButtons();
  updateDogBarkRow();
  renderCsThemeList();
  syncCsLabelInput();
  renderCsEditor();
}

// ─── 震动反馈 ───
// Android WebView 的 navigator.vibrate 不可用（WebView 禁用 Vibration API），
// 因此优先走 Tauri haptics 插件（原生 Vibrator，需 VIBRATE 权限），
// 命令不可用（桌面等）时回退 navigator.vibrate，均失败则静默降级。
async function vibrate(pattern){
  if(appSettings.vibrate===false)return;
  const list=Array.isArray(pattern)?pattern:[pattern];
  const invoke=window.__TAURI_INTERNALS__&&window.__TAURI_INTERNALS__.invoke;
  if(invoke){
    try{
      // pattern 数组语义：[振动, 间隔, 振动, 间隔...]
      for(let i=0;i<list.length;i++){
        const d=list[i];
        if(i%2===0&&d>0)await invoke('plugin:haptics|vibrate',{duration:d});
        if(i<list.length-1&&list[i+1]>0)await new Promise(r=>setTimeout(r,list[i+1]));
      }
      return;
    }catch(e){/* 插件命令不可用（桌面端未注册等）→ 回退 */ }
  }
  try{if(navigator.vibrate)navigator.vibrate(pattern)}catch(e){}
}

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

/* ═══════════════ 自定义控件事件绑定（文档级委托） ═══════════════ */
// 通用：获取自定义控件的选中值
function getSel(containerId){
  const c=document.getElementById(containerId);
  if(!c)return 7;
  const s=c.querySelector('.selected');
  return s?parseInt(s.dataset.value):7;
}
function getSelStr(containerId){
  const c=document.getElementById(containerId);
  if(!c)return 'strategy';
  const s=c.querySelector('.selected');
  return s?s.dataset.value:'strategy';
}
// 降级边界与 3/5 级爆炸互斥：设置界面联动禁用 + 冲突纠正
// 规则：选择降级边界 → 3/5 级不可选；选择 3/5 级 → 降级边界不可选；后点者生效，另一方弹回兼容值
function updateModeConflictUI(caller){
  const borderGroup=document.getElementById('borderModeGroup');
  const capGroup=document.getElementById('capModeGroup');
  if(!borderGroup||!capGroup)return;
  let selB=borderGroup.querySelector('.selected');
  let selC=capGroup.querySelector('.selected');
  let bv=selB?selB.dataset.value:null;
  let cv=selC?selC.dataset.value:null;
  // 纠正已选冲突（degrade + 3/5 并存）
  if(bv==='degrade'&&(cv==='3'||cv==='5')){
    if(caller==='cap'){
      // 用户刚选 3/5：降级边界不可用，弹回默认边界
      const bd=borderGroup.querySelector('.gb[data-value="default"]');
      if(bd)setSelected(borderGroup,bd);
      const d=document.getElementById('borderModeDesc');
      if(d&&BORDER_MODE_DESC['default'])d.textContent=BORDER_MODE_DESC['default'];
    }else{
      // 用户刚选降级边界（或初始化）：阈值弹回 4
      const c4=capGroup.querySelector('.gb[data-value="4"]');
      if(c4)setSelected(capGroup,c4);
      const d=document.getElementById('capModeDesc');
      if(d&&CAP_MODE_DESC['4'])d.textContent=CAP_MODE_DESC['4'];
    }
    // 纠正后重读选中值
    selB=borderGroup.querySelector('.selected'); selC=capGroup.querySelector('.selected');
    bv=selB?selB.dataset.value:null; cv=selC?selC.dataset.value:null;
  }
  // 禁用联动：cap 为 3/5 → degrade 不可选；border 为 degrade → 3/5 不可选。
  // 异形棋盘（带空洞）与普通棋盘一样支持全部边界：洞按形状边界处理，见引擎的 wrap_target / exposure_count。
  const cap35=cv==='3'||cv==='5';
  borderGroup.querySelectorAll('.gb').forEach(function(b){
    b.disabled=(b.dataset.value==='degrade'&&cap35);
  });
  capGroup.querySelectorAll('.gb').forEach(function(b){
    b.disabled=((b.dataset.value==='3'||b.dataset.value==='5')&&bv==='degrade');
  });
}
// 设置选中状态
function setSelected(container, target){
  const sel = target.matches('.size-btn,.gb') ? '.size-btn,.gb' : '.' + target.className.split(' ')[0];
  container.querySelectorAll(sel).forEach(b=>b.classList.remove('selected'));
  target.classList.add('selected');
}
/// 属于「游戏配置」页的规则组。改动这些控件要立即进草稿。
const GC_RULE_GROUPS=['borderModeGroup','capModeGroup','capStyleGroup','winConditionGroup','rankMetricGroup','enableCheatGroup'];
// 文档级委托：处理所有自定义控件点击（兼容 display:none 内的元素）
document.addEventListener('click',function(e){
  const t=e.target.closest('.size-btn,.gb');
  if(!t)return;
  // 查找最近的自定义控件容器
  const container=t.closest('.size-grid,.btn-group');
  if(!container)return;
  setSelected(container, t);
  // 触发副作用
  if(container.id==='setupSizeGrid'||container.id==='setupPlayersGroup'){
    setTimeout(setupLobbySync,10);
  }else if(container.id==='borderModeGroup'){
    const descEl=document.getElementById('borderModeDesc');
    if(descEl&&BORDER_MODE_DESC[t.dataset.value]){descEl.textContent=BORDER_MODE_DESC[t.dataset.value];}
    updateModeConflictUI('border');
  }else if(container.id==='capModeGroup'){
    const descEl=document.getElementById('capModeDesc');
    if(descEl&&CAP_MODE_DESC[t.dataset.value]){descEl.textContent=CAP_MODE_DESC[t.dataset.value];}
    syncCapStyleRow();
    updateModeConflictUI('cap');
  }else if(container.id==='capStyleGroup'){
    syncCapStyleDesc();
  }else if(container.id==='rankMetricGroup'){
    syncRankMetricDesc();
  }else if(container.id==='winConditionGroup'){
    syncWinConditionDesc();
  }else if(t.classList.contains('size-btn')||t.classList.contains('gb'))setTimeout(setupLobbySync,10);
  // 规则类控件一改就落草稿：立刻对当前这一局生效，不必先点「保存」
  if(GC_RULE_GROUPS.indexOf(container.id)>=0) captureGameConfigDraft();
});


/* ==================== ROUTER ==================== */
const Router = {
  _registry: {},
  _current: null,
  _prev: null,
  // 逻辑页面栈：只记真实页面层级（不含为安卓返回键垫的重复历史条目）。
  // 后退时必须从栈里恢复「进入目标页之前的页面」，不能把刚离开的子页当成
  // 新来源，否则「关于 → 许可证 → 返回关于 → 再返回」会反复跳回许可证。
  _stack: [],

  register(id, config) {
    this._registry[id] = config;
  },

  /// 固定页会锁视口，body 不再承担外层滚动/padding；由页面自己的滚动容器负责底部安全区。
  _setBodyFixed(id) {
    try {
      const page = this._registry[id];
      document.body.classList.toggle('fixed-page', !!(page && page.fixed));
    } catch (e) {}
  },

  navigate(id, ...args) {
    const page = this._registry[id];
    if (!page || this._current === id) return;

    const doSwitch = () => {
      // 按钮 active 状态清理
      try{document.activeElement?.blur()}catch(e){}
      // Leave current page
      if (this._current && this._registry[this._current]?.leave) {
        this._registry[this._current].leave();
      }

      // Update state
      const from = this._current || 'welcome';
      if (!this._stack.length) this._stack = [from];
      this._prev = from;
      this._stack.push(id);
      this._current = id;

      // Remove old leaving class, deactivate all, activate new
      document.querySelectorAll('.screen').forEach(e => e.classList.remove('leaving','active'));
      const el = document.getElementById(id);
      if (el) el.classList.add('active');
      this._setBodyFixed(id);

      // Enter new page
      if (page.enter) page.enter(...args);

      // Sync hash（双 pushState 保证侧滑时始终有历史条目可 pop）
      if (location.hash !== '#' + id) {
        history.pushState(null, '', '#' + id);
        history.pushState(null, '', '#' + id);
      }
    };

    // Animate leave → switch
    const currentEl = this._current ? document.getElementById(this._current) : null;
    if (currentEl) {
      currentEl.classList.add('leaving');
      currentEl.addEventListener('animationend', () => { doSwitch(); }, { once: true });
      // 超时保护
      setTimeout(() => { if (currentEl.classList.contains('leaving')) doSwitch(); }, 400);
    } else {
      doSwitch();
    }
  },

  // 侧滑/返回导航专用（使用 replaceState，不会创建新历史条目）
  switchPage(id, ...args) {
    const page = this._registry[id];
    if (!page || this._current === id) return;

    const doSwitch = () => {
      try{document.activeElement?.blur()}catch(e){}
      if (this._current && this._registry[this._current]?.leave) {
        this._registry[this._current].leave();
      }
      // 后退：把逻辑栈弹到目标页，恢复目标页当初的来源页
      if (!this._stack.length) this._stack = [this._current || 'welcome'];
      while (this._stack.length && this._stack[this._stack.length - 1] !== id) {
        this._stack.pop();
      }
      if (!this._stack.length) this._stack = [id];
      this._prev = this._stack.length > 1 ? this._stack[this._stack.length - 2] : null;
      this._current = id;
      document.querySelectorAll('.screen').forEach(e => e.classList.remove('leaving','active'));
      const el = document.getElementById(id);
      if (el) el.classList.add('active');
      this._setBodyFixed(id);
      if (page.enter) page.enter(...args);
      if (location.hash !== '#' + id) {
        history.pushState(null, "", "#" + id);
        history.pushState(null, "", "#" + id);
      }
    };

    const currentEl = this._current ? document.getElementById(this._current) : null;
    if (currentEl) {
      currentEl.classList.add('leaving');
      currentEl.addEventListener('animationend', () => { doSwitch(); }, { once: true });
      setTimeout(() => { if (currentEl.classList.contains('leaving')) doSwitch(); }, 400);
    } else {
      doSwitch();
    }
  },

  back() {
    const page = this._registry[this._current];
    if (page && page.back) {
      const target = typeof page.back === 'function' ? page.back() : page.back;
      if (target && target !== this._current) this.switchPage(target);
    } else {
      if (this._current && this._current !== 'welcome') this.switchPage('welcome');
    }
  },

  /// 解析某个页面的返回目标。
  ///
  /// 优先用注册表里声明的 back —— 它可以是函数，从而做到「从哪进就回哪」。
  /// 二级页（AI 介绍、AI 评测、许可证…）能从多个入口进来，写死一个
  /// 目标必然有一边回错地方。返回 null 表示无处可回。
  _resolveBack(id, fallback) {
    const p = this._registry[id];
    const fb = (fallback === undefined) ? 'welcome' : fallback;
    if (!p || !p.back) return fb;
    const t = (typeof p.back === 'function') ? p.back() : p.back;
    return t || fb;
  },

  getPrev() { return this._prev; }
};

// ─── 页面注册 ───
Router.register('welcome', {
  back: null,
  enter() {
    document.body.style.background='';
  },
  leave() {}
});

Router.register('gameSetup', {
  back: 'welcome',
  enter() {
    document.body.style.background='';
    restoreLastSetup();          // 先恢复上次选择，再由 setupLobbySync 校验兼容性
    // 规则类设置有独立预设（game-config 页），进页面时同步到控件
    // 用草稿而不是已保存的预设：未保存的改动不该被重置
    setTimeout(function(){ applyGameConfigToDom(getGameConfigDraft()); }, 0);
    setTimeout(initShapeMode, 20);
    setTimeout(updateModeConflictUI, 20);
  },
  leave() {}
});

Router.register('history', {
  back: 'welcome',
  fixed: true,
  enter() { document.body.style.background=''; loadHistoryList(); },
  leave() { if(_multiSelectActive)exitMultiSelect(); }
});

Router.register('history-rank', {
  back: 'history',
  fixed: true,
  enter() { document.body.style.background=''; renderHistoryRankPage(); },
  leave() {}
});




Router.register('settings', {
  back: 'welcome',
  fixed: true,
  enter() { document.body.style.background=''; renderSettingsPage(); },
  leave() {}
});

Router.register('game', {
  back: null,
  enter() {},
  leave() { document.body.style.background='' }
});

Router.register('about', {
  back() { return Router.getPrev() || 'settings'; },   // 首页图标 / 更多 都能进
  fixed: true,
  enter() { document.body.style.background=''; },
  leave() {}
});
Router.register('about-ai', {
  back() { return Router.getPrev() || 'about'; },   // 更多 / 关于都能进得来
  fixed: true,

  enter() { document.body.style.background=''; },
  leave() {}
});
// ── 规则页：每一节可折叠，默认全部收起来 ──
// 点标题展开/收起。折叠只隐藏 h3 之后的同级子元素，不动卡片本身。
function initRulesCollapse(){
  document.querySelectorAll('#about-rules .about-card > h3').forEach(h3=>{
    if(h3.dataset.collapsible)return;   // 已初始化过：保持用户当前的展开状态
    h3.dataset.collapsible='1';
    h3.setAttribute('role','button');
    h3.setAttribute('tabindex','0');
    const card=h3.parentElement;
    if(card)card.classList.add('collapsed');   // 默认折叠
    h3.setAttribute('aria-expanded','false');
    const toggle=()=>{
      const c=h3.parentElement;
      if(!c)return;
      const collapsed=c.classList.toggle('collapsed');
      h3.setAttribute('aria-expanded',collapsed?'false':'true');
      vibrate(6);
    };
    h3.addEventListener('click',toggle);
    h3.addEventListener('keydown',e=>{
      if(e.key==='Enter'||e.key===' '){e.preventDefault();toggle();}
    });
  });
}

Router.register('about-rules', {
  back() { return Router.getPrev() || 'settings'; },   // 更多 / 更新弹窗都能进
  fixed: true,

  enter() { document.body.style.background=''; initRulesCollapse(); },
  leave() {}
});
Router.register('about-changelog', {
  back() { return Router.getPrev() || 'about'; },   // 从「更多 → 更新详情」或「关于」进来都能原路返回
  fixed: true,
  enter() { document.body.style.background=''; renderChangelogCards(); },
  leave() { var cc=document.getElementById('changelogContainer');if(cc)cc.querySelectorAll('.cl-card').forEach(function(e){e.remove()}); }
});
Router.register('about-license', {
  back() { return Router.getPrev() || 'about'; },
  fixed: true,

  enter() { document.body.style.background=''; },
  leave() {}
});
Router.register('about-thirdparty', {
  back() { return Router.getPrev() || 'about'; },
  fixed: true,

  enter() { document.body.style.background=''; },
  leave() {}
});

Router.register('device-bench', {
  back: 'settings',
  fixed: true,
  enter() { document.body.style.background=''; initDeviceBenchPage(); },
  leave() { teardownDeviceBenchPage(); }
});

Router.register('custom-sound', {
  back: 'settings',
  fixed: true,
  enter() { document.body.style.background=''; initCustomSoundPage(); },
  leave() { csDraft=null; }   // 没保存的草稿不留到下次进来
});

Router.register('board-editor', {
  back: 'gameSetup',
  fixed: true,
  enter() { document.body.style.background=''; initBoardEditor(); },
  leave() {}
});

Router.register('checkout', {
  back() { return Router._checkoutPrev || 'welcome'; },
  fixed: true,
  enter(prevPage) { document.body.style.background=''; Router._checkoutPrev = prevPage || 'welcome'; },
  leave() { document.getElementById('checkoutContent').innerHTML = ''; document.getElementById('chkOuterTitle').textContent=''; },
  _checkoutPrev: 'welcome'
});

// ════════════════════════════════════════════════════════
// 局域网联机（Rust 传输层 lan.rs：主机 TCP + UDP 广播发现）
//
// 对局只同步「动作」：落子坐标 + 随机种子。双方用同一引擎各自推演，
// 棋盘进度自然一致，流量只有几十字节。主机是唯一的转发点。
// ════════════════════════════════════════════════════════
let lanRole = null;        // 'host' | 'client' | null
let lanMyPid = 0;          // 本机座位号（主机 = 0）
let lanPlayers = [];       // 按 pid 索引：{pid,name,ready,host}
let lanSeats = null;       // 主机：peerId -> pid
let lanRoomAddr = '';
// 房主正在编辑的对局规则。客户端不用它，只存房主广播过来的 lanRemoteCfg。
let lanCfg = {shape:'square', size:7, rows:7, cols:7, customId:null, customName:'',
              borderMode:'default', capMode:'4', aiList:[]};
// 可选的 AI 算法。顺序即下拉里的顺序，第一项是默认。
const LAN_AI_ALGOS = [
  ['strategy', '策略 · 快'],
  ['alphabeta', 'A-B 剪枝 · 中'],
  ['pvs', 'PVS 深搜 · 强'],
];
// 算法 → 搜索深度。策略算法不用深度，其余给一个够用又不至于卡手机的默认值。
function lanDepthForAlgo(alg){
  if(alg === 'pvs') return 3;
  if(alg === 'alphabeta') return 2;
  return 2;
}
let lanRemoteCfg = null;
// 本机 IPv6 情况：{available, addr, raw, reason}。进页面时探测一次。
let lanV6 = null;
// 本机房主监听是否真的覆盖 IPv6（由 lan_host 返回，不是靠探测猜）
let lanHostIpv6 = false;
let lanPollTimer = null;
let lanDrainBusy = false;

function lanSupported(){
  return !!(window.__TAURI_INTERNALS__ && window.__TAURI_INTERNALS__.invoke);
}
function lanNickValue(){
  const el = document.getElementById('lanNick');
  const n = lanCleanName(el && el.value, '玩家' + Math.floor(Math.random() * 900 + 100));
  try{ localStorage.setItem('lanNick', n); }catch(e){}
  return n;
}
/// 远端玩家名进 UI 前先洗一遍：去掉控制字符与 HTML 元字符。
/// 这些名字会被写进玩家条 / 结算标题，虽然现在都用 textContent 插入，
/// 但输入侧不校验就等于把安全性押在「以后没人用 innerHTML」上。
function lanCleanName(raw, fallback){
  const t = String(raw == null ? '' : raw)
    .replace(/[\u0000-\u001f\u007f]/g, '')
    .replace(/[<>&"'`]/g, '')
    .trim()
    .slice(0, 12);
  return t || fallback;
}
function lanRosterData(){
  return lanPlayers.filter(Boolean).map(p => ({pid:p.pid, name:p.name, ready:!!p.ready, host:!!p.host}));
}
function lanSend(msg){
  return tauriInvoke('lan_send', {msg});
}
function lanSendTo(id, msg){
  return tauriInvoke('lan_send_to', {id, msg});
}
function lanBroadcastExcept(exceptPeerId, msg){
  if(!lanSeats) return;
  lanSeats.forEach(function(pid, peerId){
    if(peerId !== exceptPeerId) lanSendTo(peerId, msg).catch(function(){});
  });
}

/* ─── 轮询事件队列 ─── */
function lanStartPolling(){
  if(lanPollTimer) return;
  lanPollTimer = setInterval(lanDrainEvents, 120);
}
function lanStopNet(){
  if(lanPollTimer){ clearInterval(lanPollTimer); lanPollTimer = null; }
  try{ tauriInvoke('lan_stop').catch(function(){}); }catch(e){}
  lanRole = null; lanSeats = null; lanPlayers = []; lanMyPid = 0; lanRoomAddr = '';
  lanInbox = [];
  lanHostIpv6 = false;
}
async function lanDrainEvents(){
  if(lanDrainBusy) return;
  lanDrainBusy = true;
  try{
    let evs = [];
    try{ evs = await tauriInvoke('lan_poll'); }catch(e){ return; }
    for(const ev of (evs || [])) await lanHandleEvent(ev);
  }finally{
    lanDrainBusy = false;
  }
}
async function lanHandleEvent(ev){
  if(!ev || typeof ev !== 'object') return;
  if(ev.type === 'msg'){ await lanHandleMessage(ev.id, ev.data); return; }
  if(ev.type === 'peer'){
    if(ev.event === 'leave') lanHostPeerLeft(ev.id);
    return;
  }
  if(ev.type === 'closed') lanOnConnectionLost();
}
async function lanHandleMessage(peerId, msg){
  if(!msg || typeof msg !== 'object') return;
  if(lanRole === 'host'){
    if(msg.t === 'hello') lanHostHello(peerId, msg.name);
    else if(msg.t === 'ready') lanHostSetReady(peerId, !!msg.ready);
    // 不 await：一手落子的动画有几百毫秒，阻塞在这里会拖住整个事件队列
    //（leave / ready 都排在后面）。落子本身由 lanApplyRemote 串行化。
    else if(msg.t === 'move') lanHostGotMove(peerId, msg).catch(function(e){ logWarn('lan move failed:', e); });
    else if(msg.t === 'leave') lanHostPeerLeft(peerId);
  }else if(lanRole === 'client'){
    if(msg.t === 'welcome'){
      lanMyPid = msg.you | 0;
      lanPlayers = [];
      // 主机发来的名字不可信（对端可能被改过），本地再洗一遍
      (msg.players || []).forEach(function(p){
        const pid = p.pid | 0;
        lanPlayers[pid] = {pid: pid, name: lanCleanName(p.name, '玩家' + (pid + 1)),
                           ready: !!p.ready, host: !!p.host};
      });
      if(msg.cfg) lanRemoteCfg = msg.cfg;
      lanRenderRoom();
    }else if(msg.t === 'roster'){
      lanPlayers = [];
      (msg.players || []).forEach(function(p){
        const pid = p.pid | 0;
        lanPlayers[pid] = {pid: pid, name: lanCleanName(p.name, '玩家' + (pid + 1)),
                           ready: !!p.ready, host: !!p.host};
      });
      if(msg.cfg) lanRemoteCfg = msg.cfg;
      lanRenderRoom();
    }else if(msg.t === 'config'){
      // 房主在对局开始前改规则：客户端只读刷新
      lanRemoteCfg = msg.cfg || null;
      lanRenderRoom();
    }else if(msg.t === 'start'){
      if(msg.you != null) lanMyPid = msg.you | 0;
      const safeNames = {};
      Object.keys(msg.names || {}).forEach(function(k){
        const n = parseInt(k, 10);
        if (isFinite(n) && n >= 0) safeNames[n] = lanCleanName(msg.names[k], '玩家' + (n + 1));
      });
      lanBeginGame({
        size: msg.size | 0, cols: (msg.cols | 0) || (msg.size | 0),
        maxPlayers: msg.maxPlayers | 0, names: safeNames,
        borderMode: msg.borderMode || 'default', capMode: msg.capMode || '4',
        cells: msg.cells || null,
        capStyle: msg.capStyle || 'one-two',
        winCondition: msg.winCondition || 'last',
        rankMetric: msg.rankMetric || 'ml',
        aiSeats: Array.isArray(msg.aiSeats) ? msg.aiSeats : [],
        aiConfigs: (msg.aiConfigs && typeof msg.aiConfigs === 'object') ? msg.aiConfigs : {}
      });
    }else if(msg.t === 'move'){
      const mx = msg.x | 0, my = msg.y | 0;
      // 越界坐标直接丢掉：localClick 会按 board[x][y] 取格子，负下标会抛异常
      if(board[mx] && board[mx][my]) {
        lanApplyRemote({player: msg.player | 0, x: mx, y: my, seed: msg.seed >>> 0});
      }
    }else if(msg.t === 'reject'){
      showMsg('主机没有接受这一手，请重新落子', 'error');
    }else if(msg.t === 'peerGone'){
      gameOver = true;
      showMsg((msg.name || '对手') + ' 已离开，对局结束', 'error');
    }else if(msg.t === 'error'){
      showMsg(msg.msg || '主机报错', 'error');
    }
  }
}

/* ─── 主机侧 ─── */
function lanHostHello(peerId, name){
  if(!lanSeats) lanSeats = new Map();
  if(gameMode === 'lan'){
    lanSendTo(peerId, {t:'error', msg:'对局已开始，请稍后再加入'}).catch(function(){});
    return;
  }
  if(!lanSeats.has(peerId)){
    if(lanSeats.size >= 9){   // 加房主共 10 人
      lanSendTo(peerId, {t:'error', msg:'房间已满'}).catch(function(){});
      return;
    }
    const used = new Set([0].concat(Array.from(lanSeats.values())));
    let pid = 1;
    while(used.has(pid)) pid++;
    lanSeats.set(peerId, pid);
  }
  const pid = lanSeats.get(peerId);
  lanPlayers[pid] = {
    pid: pid,
    name: lanCleanName(name, '玩家' + (pid + 1)),
    ready: false, host: false
  };
  lanSendTo(peerId, {t:'welcome', you:pid, players:lanRosterData(), cfg: lanCfgWire()}).catch(function(){});
  lanSend({t:'roster', players:lanRosterData(), cfg: lanCfgWire()}).catch(function(){});
  lanRenderRoom();
}
function lanHostSetReady(peerId, ready){
  if(!lanSeats) return;
  const pid = lanSeats.get(peerId);
  if(pid === undefined || !lanPlayers[pid]) return;
  lanPlayers[pid].ready = ready;
  lanSend({t:'roster', players:lanRosterData(), cfg: lanCfgWire()}).catch(function(){});
  lanRenderRoom();
}
function lanHostPeerLeft(peerId){
  if(!lanSeats) return;
  const pid = lanSeats.get(peerId);
  if(pid === undefined) return;
  const p = lanPlayers[pid];
  lanSeats.delete(peerId);
  lanPlayers[pid] = null;
  if(gameMode === 'lan'){
    gameOver = true;
    lanBroadcastExcept(peerId, {t:'peerGone', name:(p && p.name) || '对手'});
    showMsg(((p && p.name) || '对手') + ' 已离开，对局结束', 'error');
  }else{
    lanSend({t:'roster', players:lanRosterData(), cfg: lanCfgWire()}).catch(function(){});
    lanRenderRoom();
  }
}
async function lanHostGotMove(peerId, msg){
  if(!lanSeats || gameMode !== 'lan') return;   // 大厅里收到的落子一律不理
  const pid = lanSeats.get(peerId);
  if(pid === undefined) return;
  const x = msg.x | 0, y = msg.y | 0, seed = msg.seed >>> 0;
  // 先做一遍与 localClick 相同的合法性校验：非法落子不往外转发，
  // 否则其他客户端已经应用、主机却拒绝了，两边就分叉了。
  const c = board[x] && board[x][y];
  if(!c || c.blocked) return;
  const mine = hasPieces(pid, board);
  if(mine){
    if(c.owner !== pid) return;
  }else{
    if(c.owner !== null) return;
    if(isInRestrictedZone(x, y, board)) return;
  }
  // 走同一个队列：主机也在播动画时，这一手不能丢，
  // 且必须「先应用成功、再转发」，否则转发出去的和本地棋盘会对不上。
  await lanApplyRemote({player: pid, x: x, y: y, seed: seed, exceptPeerId: peerId});
}

/* ─── 远端落子队列 ───
 * 落子动画期间（animating）不能直接改棋盘，但消息也不能丢：
 * 丢掉一手，两端 curPlayer 就永久错位，只能重开。所以先入队，
 * 等本地空闲了按序应用。每手都带发起者的随机种子，两端推演结果一致。
 */
let lanInbox = [];
let lanInboxBusy = false;

async function lanApplyRemote(entry){
  lanInbox.push(entry);
  if(lanInboxBusy) return;
  lanInboxBusy = true;
  // 动画最多等这么久：真卡住了（异常中断、动画状态没复位）也要放行，
  // 不能因为一个标志位让整局永久卡死。
  const waitStart = Date.now();
  try{
    while(lanInbox.length){
      if(gameOver || !lanRole){ lanInbox = []; break; }
      const m = lanInbox[0];
      if(animating || aiThinking || isPaused){
        if(Date.now() - waitStart > 20000){
          lanInbox.shift();
          showMsg('落子等待超时，这一手被跳过', 'error');
          continue;
        }
        await new Promise(function(r){ setTimeout(r, 60); });
        continue;
      }
      lanInbox.shift();
      if(m.player !== curPlayer){
        // 不是他的回合（重复包 / 越权 / 两端状态已分叉）
        if(lanRole === 'host' && m.exceptPeerId != null){
          lanSendTo(m.exceptPeerId, {t:'reject'}).catch(function(){});
        }else if(lanRole === 'client'){
          showMsg('与主机的状态不同步，建议退出重进','error');
        }
        continue;
      }
      const beforeCur = curPlayer, wasOver = gameOver;
      await localClick(m.x, m.y, m.seed);
      // 主机：应用成功（回合推进或终局）才转发给其他客户端
      if(lanRole === 'host' && m.exceptPeerId != null){
        if(curPlayer !== beforeCur || gameOver !== wasOver){
          lanBroadcastExcept(m.exceptPeerId, {t:'move', player: m.player, x: m.x, y: m.y, seed: m.seed});
        }else{
          lanSendTo(m.exceptPeerId, {t:'reject'}).catch(function(){});
        }
      }
    }
  }finally{
    lanInboxBusy = false;
  }
}

/* ─── 联机对局规则（房主设定，其他人只读展示） ───
 * 覆盖的形状/边界/阈值与单机开局完全同一套语义，但随机项（随机棋盘、
 * 随机边界、随机阈值）必须由房主在开局时解析一次再把确定值发下去 ——
 * 各端各自抽会得到不同结果，棋盘当场分叉。
 */

function lanSelStr(id, dflt){
  const c = document.getElementById(id);
  const sel = c && c.querySelector('.selected');
  return (sel && sel.dataset.value) || dflt;
}
function lanSelNum(id, dflt){
  const c = document.getElementById(id);
  const sel = c && c.querySelector('.selected');
  const v = sel ? parseInt(sel.dataset.value, 10) : NaN;
  return isFinite(v) ? v : dflt;
}
function lanFindCustomBoard(id){
  if(typeof getCustomBoards !== 'function') return null;
  const list = getCustomBoards();
  if(!list.length) return null;
  return list.find(function(b){ return b.id === id; }) || list[0];
}

/// 从页面读房主当前选的规则
function lanReadCfgFromDom(){
  const shape = lanSelStr('lanShapeGroup', 'square');
  const cfg = {
    shape: shape,
    size: 7, rows: 7, cols: 7, customId: null, customName: '',
    borderMode: lanSelStr('lanBorderGroup', 'default'),
    capMode: normalizeCapMode(lanSelStr('lanCapGroup', '4')),
    // 与单机开局页同一套规则项，控件也一一对应（bug：之前只读了
    // 边界和阈值，双爆方式/胜负判定根本没读，一直用全局默认值）
    capStyle: lanSelStr('lanCapStyleGroup', 'one-two'),
    winCondition: lanSelStr('lanWinConditionGroup', 'last'),
    rankMetric: lanSelStr('lanRankMetricGroup', 'ml'),
    aiList: [],
  };
  // 每个 AI 各自的算法，从动态生成的那几行里读
  const rows = document.getElementById('lanAiRows');
  if(rows){
    rows.querySelectorAll('.lan-ai-row').forEach(function(row){
      const sel = row.querySelector('select');
      const alg = (sel && sel.value) || 'strategy';
      cfg.aiList.push({algorithm: alg, depth: lanDepthForAlgo(alg)});
    });
  }
  if(shape === 'square'){
    cfg.size = lanSelNum('lanSizeGrid', 7);
    cfg.rows = cfg.cols = cfg.size;
  }else if(shape === 'rect'){
    const rr = document.getElementById('lanRectRows');
    const cc = document.getElementById('lanRectCols');
    cfg.rows = parseInt(rr && rr.value, 10) || 7;
    cfg.cols = parseInt(cc && cc.value, 10) || 7;
  }else if(shape === 'custom'){
    const sel = document.getElementById('lanCustomBoard');
    const rec = lanFindCustomBoard(sel && sel.value);
    if(rec){ cfg.customId = rec.id; cfg.customName = rec.name; cfg.rows = rec.rows; cfg.cols = rec.cols; }
  }else{
    cfg.rows = cfg.cols = 0;   // 随机棋盘：开局按人数生成
  }
  return cfg;
}

/// 广播给客户端的精简版（不含 cells：那玩意儿只在 start 里发一次）
function lanCfgWire(){
  const c = lanCfg || {};
  return {
    shape: c.shape || 'square',
    size: c.size | 0, rows: c.rows | 0, cols: c.cols | 0,
    customName: c.customName || '',
    borderMode: c.borderMode || 'default',
    capMode: c.capMode || '4',
    capStyle: c.capStyle || 'one-two',
    winCondition: c.winCondition || 'last',
    rankMetric: c.rankMetric || 'ml',
    aiList: Array.isArray(c.aiList) ? c.aiList.map(function(a){
      return {algorithm: a.algorithm || 'strategy', depth: a.depth || 2};
    }) : [],
  };
}

function lanFillCustomBoards(){
  const el = document.getElementById('lanCustomBoard');
  if(!el) return;
  const list = (typeof getCustomBoards === 'function') ? getCustomBoards() : [];
  const prev = el.value;
  el.innerHTML = '';
  if(!list.length){
    const o = document.createElement('option');
    o.value = '';
    o.textContent = '（还没有自定义棋盘：开始游戏 → 棋盘形状 → 自定义 里建一块）';
    el.appendChild(o);
    return;
  }
  for(const b of list){
    const o = document.createElement('option');
    o.value = b.id;
    o.textContent = b.name + ' · ' + b.rows + '×' + b.cols;
    el.appendChild(o);
  }
  if(prev && list.some(function(b){ return b.id === prev; })) el.value = prev;
}

function lanApplyShapeVisibility(){
  const mode = lanSelStr('lanShapeGroup', 'square');
  const sq = document.getElementById('lanSquareRow');
  const rc = document.getElementById('lanRectRow');
  const cu = document.getElementById('lanCustomRow');
  const rh = document.getElementById('lanRandomHint');
  if(sq) sq.style.display = mode === 'square' ? '' : 'none';
  if(rc) rc.style.display = mode === 'rect' ? '' : 'none';
  if(cu) cu.style.display = mode === 'custom' ? '' : 'none';
  if(rh) rh.style.display = mode === 'random' ? '' : 'none';
  if(mode === 'custom') lanFillCustomBoards();
}

/// 按「人机数量」生成对应行数的算法选择器。
/// 已经选过的算法要保留 —— 只是加减一个 AI，不该把前面几个的选择清掉。
function lanRenderAiRows(){
  const box = document.getElementById('lanAiRows');
  const hint = document.getElementById('lanAiHint');
  if(!box) return;
  const n = parseInt((document.getElementById('lanAiCount') || {}).value, 10) || 0;
  if(hint) hint.style.display = n > 0 ? '' : 'none';

  // 先把现有选择读出来，重建后再填回去
  const prev = [];
  box.querySelectorAll('.lan-ai-row').forEach(function(row){
    const sel = row.querySelector('select');
    prev.push((sel && sel.value) || 'strategy');
  });

  box.innerHTML = '';
  for(let k = 0; k < n; k++){
    const row = document.createElement('div');
    row.className = 'lan-ai-row';

    const dot = document.createElement('span');
    dot.className = 'color-dot';
    dot.style.background = COLORS[k] || '#888';
    row.appendChild(dot);

    const label = document.createElement('span');
    label.className = 'lan-ai-label';
    label.textContent = 'AI ' + (k + 1);
    row.appendChild(label);

    const sel = document.createElement('select');
    sel.setAttribute('aria-label', 'AI ' + (k + 1) + ' 的算法');
    for(const [val, text] of LAN_AI_ALGOS){
      const o = document.createElement('option');
      o.value = val;
      o.textContent = text;
      sel.appendChild(o);
    }
    sel.value = prev[k] || 'strategy';
    sel.onchange = function(){ lanOnRuleChange('ai'); };
    row.appendChild(sel);

    box.appendChild(row);
  }
}

function lanSyncRuleDesc(){
  const bd = document.getElementById('lanBorderDesc');
  const cd = document.getElementById('lanCapDesc');
  const b = lanSelStr('lanBorderGroup', 'default');
  const c = lanSelStr('lanCapGroup', '4');
  if(bd && BORDER_MODE_DESC[b]) bd.textContent = BORDER_MODE_DESC[b];
  if(cd && CAP_MODE_DESC[c]) cd.textContent = CAP_MODE_DESC[c];

  // 双爆方式只在阈值 5/6 时有意义，其余时候藏起来（与单机一致）
  const csRow = document.getElementById('lanCapStyleRow');
  if(csRow) csRow.style.display = (c === '5') ? '' : 'none';
  const csd = document.getElementById('lanCapStyleDesc');
  if(csd){
    csd.textContent = (lanSelStr('lanCapStyleGroup', 'one-two') === 'two-one')
      ? '某个方向相邻的「两格」各送 1 点，多推一格出去'
      : '某个方向相邻的「一格」送 2 点，把那一格直接压到临界';
  }
  const wcd = document.getElementById('lanWinConditionDesc');
  if(wcd){
    const wv = lanSelStr('lanWinConditionGroup', 'last');
    wcd.textContent = {
      last: '其他玩家的棋子被全部同化即出局，最后剩下的人赢',
      pieces: '某人棋子数 ≥ 其余所有在场玩家棋子数之和时立刻获胜',
      points: '某人点数 ≥ 其余所有在场玩家点数之和时立刻获胜',
    }[wv] || '';
  }
  const rmd = document.getElementById('lanRankMetricDesc');
  if(rmd){
    const rv = lanSelStr('lanRankMetricGroup', 'ml');
    rmd.textContent = {
      ml: '按 ML 评估出的场面分排名（默认）',
      pieces: '按棋盘上的棋子数排名',
      points: '按棋子点数总和排名',
    }[rv] || '';
  }
}

/// 房主改了规则：互斥纠正 → 刷新描述 → 广播
/// caller: 'shape' | 'size' | 'border' | 'cap'
function lanOnRuleChange(caller){
  // 降级边界与 3/5 级阈值互斥（与单机同一规则）：后点的生效，另一方弹回兼容值
  const bg = document.getElementById('lanBorderGroup');
  const cg = document.getElementById('lanCapGroup');
  if(bg && cg){
    const b = bg.querySelector('.selected');
    const c = cg.querySelector('.selected');
    if(b && c && b.dataset.value === 'degrade' &&
       (c.dataset.value === '3' || c.dataset.value === '5')){
      if(caller === 'cap'){
        const d = bg.querySelector('.gb[data-value="default"]');
        if(d) setSelected(bg, d);
      }else{
        const d = cg.querySelector('.gb[data-value="4"]');
        if(d) setSelected(cg, d);
      }
    }
  }
  if(caller === 'shape') lanApplyShapeVisibility();
  lanRenderAiRows();
  lanSyncRuleDesc();
  lanCfg = lanReadCfgFromDom();
  if(lanRole === 'host'){
    lanSend({t:'config', cfg: lanCfgWire()}).catch(function(){});
    lanRenderRoom();
  }
}

/// 房主开局时解析规则：随机项解析成确定值，随机棋盘按实际人数生成
/// 返回 {rows, cols, cells, borderMode, capMode} 或 {error}
function lanResolveMatch(raw, playerCount){
  let border = raw.borderMode || 'default';
  let cap = raw.capMode || '4';
  // 随机项只在这里抽一次；抽到的值原样发给所有客户端
  if(border === 'random') border = resolveRandomBorder(cap);
  if(cap === 'random') cap = resolveRandomCap(border);
  // 降级边界与 3/5 级阈值互斥（与单机 updateModeConflictUI 同一规则）
  if(border === 'degrade' && (cap === '3' || cap === '5')) cap = '4';
  const capStyle = raw.capStyle || 'one-two';
  let winCondition = raw.winCondition || 'last';
  // 两人局不提供碾压判定（「其余人之和」在两人时没有意义）
  if(playerCount < 3) winCondition = 'last';

  let rows = 7, cols = 7, cells = null;
  if(raw.shape === 'random'){
    const b = makeRandomShape(playerCount, true);   // force：每局重新生成
    rows = b.rows; cols = b.cols; cells = b.cells;
  }else if(raw.shape === 'custom'){
    const rec = lanFindCustomBoard(raw.customId);
    if(!rec) return {error:'自定义棋盘不存在了，请重新选一块'};
    rows = rec.rows; cols = rec.cols; cells = rec.cells;
  }else if(raw.shape === 'rect'){
    rows = raw.rows | 0; cols = raw.cols | 0;
  }else{
    rows = cols = raw.size | 0;
  }
  if(rows < 5 || cols < 5) return {error:'棋盘尺寸不合法（至少要 5×5）'};

  // 容量：不规则棋盘挖掉的洞不算，否则会出现开局就有人没地方落子
  const open = cells ? countOpenCells(cells) : rows * cols;
  const maxP = getMaxPlayersByArea(open);
  if(playerCount > maxP){
    return {error:'现在是 ' + playerCount + ' 人，这块棋盘最多 ' + maxP + ' 人；换个更大的棋盘或减少玩家'};
  }
  return {rows:rows, cols:cols, cells:cells, borderMode:border, capMode:cap,
          capStyle:capStyle, winCondition:winCondition, open:open, maxP:maxP};
}

/// 只读摘要（客户端看的）
function lanConfigSummary(cfg){
  if(!cfg) return '<p style="color:var(--dim);font-size:.8rem;margin:0">等待房主选择规则…</p>';
  const shapeLabel = {square:'正方形', rect:'长方形', random:'随机棋盘', custom:'自定义'}[cfg.shape] || '正方形';
  let where;
  if(cfg.shape === 'random') where = '按人数生成异形盘';
  else if(cfg.shape === 'custom') where = (cfg.customName || '自定义棋盘') + '（' + (cfg.rows||0) + '×' + (cfg.cols||0) + '）';
  else if(cfg.shape === 'rect') where = (cfg.rows||0) + '×' + (cfg.cols||0);
  else where = (cfg.size||7) + '×' + (cfg.size||7);
  const borderLabel = {default:'默认边界', wrap:'回环边界', bounce:'反弹边界',
                       degrade:'降级边界', random:'随机（开局抽一个）'};
  const capLabel = {'3':'3 级速爆', '4':'4 级标准', '5':'5 级重炮', random:'随机（开局抽一个）'};
  const aiLabel = {strategy:'策略', alphabeta:'A-B 剪枝', pvs:'PVS 深搜'};
  const aiList = Array.isArray(cfg.aiList) ? cfg.aiList : [];
  const aiText = aiList.length
    ? aiList.map(function(a, k){
        return 'AI ' + (k + 1) + ' ' + (aiLabel[a.algorithm] || a.algorithm);
      }).join('、')
    : '无（只和真人打）';
  const rows = [
    ['棋盘', shapeLabel + (cfg.shape === 'random' ? '' : ' · ' + where)],
    ['边界', borderLabel[cfg.borderMode] || cfg.borderMode],
    ['阈值', capLabel[cfg.capMode] || cfg.capMode],
    ['人机', aiText],
    ['胜负', {last:'只剩一人', pieces:'棋子数碾压', points:'点数碾压'}[cfg.winCondition] || '只剩一人'],
    ['排名', {ml:'ML 评分', pieces:'棋子数', points:'点数'}[cfg.rankMetric] || 'ML 评分'],
  ];
  return '<div class="lan-cfg-summary">' + rows.map(function(r){
    return '<div class="lan-cfg-row"><span class="lan-cfg-k">' + htmlEsc(r[0]) +
           '</span><span class="lan-cfg-v">' + htmlEsc(r[1]) + '</span></div>';
  }).join('') + '</div>';
}

/// 规则区渲染：房主可编辑，其他人只读
function lanRenderRules(){
  const hostBox = document.getElementById('lanConfigHost');
  const roBox = document.getElementById('lanConfigReadonly');
  const owner = document.getElementById('lanRulesOwner');
  if(!hostBox || !roBox) return;
  const isHost = lanRole === 'host';
  hostBox.style.display = isHost ? '' : 'none';
  roBox.style.display = isHost ? 'none' : '';
  if(owner) owner.textContent = isHost ? '（由你决定）' : '（房主已定）';
  if(!isHost) roBox.innerHTML = lanConfigSummary(lanRemoteCfg);
}

/* ─── 公网 IPv6 与复制 ─── */

/// 复制到剪贴板。WebView 里 navigator.clipboard 通常可用；
/// 老 WebView / 非安全上下文下回退到 execCommand，再不行就让用户长按选中。
function lanCopyText(text, okMsg){
  const done = function(){
    showMsg(okMsg || '已复制', '');
    try{ vibrate(8); }catch(e){}
  };
  const fallback = function(){
    try{
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.cssText = 'position:fixed;top:-1000px;opacity:0';
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand('copy');
      document.body.removeChild(ta);
      if(ok){ done(); return; }
    }catch(e){}
    // 都失败：把文字塞进提示里，让用户手动选中（地址本身可 user-select:all）
    showMsg('复制失败，请长按地址手动选择', 'error');
  };
  if(navigator.clipboard && navigator.clipboard.writeText){
    navigator.clipboard.writeText(text).then(done).catch(fallback);
  }else{
    fallback();
  }
}

/// IPv6 地址拼成可连的 `[addr]:port`。缺任一半都返回空串 ——
/// 拼出 `[2409::1]:` 这种半成品粘给对方只会白折腾。
function lanV6Endpoint(addr, port){
  if(!addr || !port) return '';
  return '[' + addr + ']:' + port;
}

/// 探测本机 IPv6。只在「更多 → 启用 IPv6 远程联机」打开时才会被调用；
/// 关着的时候整个功能不出现，也不对外暗示任何东西。
async function lanCheckIpv6(){
  if(!appSettings.ipv6Lan){
    lanV6 = null;
    return;
  }
  if(!lanSupported()){
    lanV6 = { available:false, code:'unsupported', reason:'网页版不支持局域网 / 远程联机，请用桌面或 Android 应用。' };
    return;
  }
  let info = null;
  let failure = null;
  try{
    info = await tauriInvoke('lan_ipv6');
  }catch(e){
    failure = String((e && (e.message || e)) || e || '');
  }
  if(info && typeof info === 'object'){
    lanV6 = info;
  }else{
    const missing = /not found|unknown command|not allowed|not registered/i.test(failure || '');
    lanV6 = {
      available: false, addr: null, raw: null,
      code: missing ? 'too_old' : 'error',
      reason: missing
        ? '当前版本还没有 IPv6 检测功能，升级到 4.1.0 或更新的版本后再试'
        : ('检测 IPv6 时出错：' + (failure || '未知原因')),
    };
  }
}

/// 「更多」页里的开关状态回显
function syncIpv6Toggle(){
  const g = document.getElementById('ipv6ToggleGroup');
  if(g){
    g.querySelectorAll('.tg-btn').forEach(function(b){
      b.classList.toggle('selected', (b.dataset.value === 'true') === !!appSettings.ipv6Lan);
    });
  }
  const note = document.getElementById('ipv6Note');
  if(note) note.style.display = appSettings.ipv6Lan ? '' : 'none';
  const st = document.getElementById('ipv6Status');
  if(st){
    if(!appSettings.ipv6Lan){ st.style.display = 'none'; st.textContent = ''; }
  }
  if(appSettings.ipv6Lan && !lanSupported() && st){
    st.style.display = '';
    st.textContent = '当前环境不支持：网页版无法监听端口，请用桌面或 Android 应用。';
  }
}

/// 探测一次并把结果写进「更多」页的状态行（只在开关打开时调用）
async function refreshIpv6Status(){
  const st = document.getElementById('ipv6Status');
  if(!st) return;
  if(!appSettings.ipv6Lan){ st.style.display = 'none'; return; }
  if(!lanSupported()){
    st.style.display = '';
    st.textContent = '当前环境不支持：网页版无法监听端口，请用桌面或 Android 应用。';
    return;
  }
  st.style.display = '';
  st.textContent = '正在检测…';
  await lanCheckIpv6();
  const v6 = lanV6 || { available:false };
  if(v6.available){
    // 只说事实：地址是什么。不下「可以远程联机」这种没验证过的结论。
    st.innerHTML = '本机 IPv6 地址：<code style="user-select:all;word-break:break-all">' +
      htmlEsc(v6.addr) + '</code>';
  }else{
    st.textContent = '当前网络没有可用的公网 IPv6：' + (v6.reason || '未知原因');
  }
}

/// 房间地址区：局域网地址总是显示；公网 IPv6 地址只在
/// 「更多 → 启用 IPv6 远程联机」打开、且本机确实有可用地址、且监听覆盖 IPv6 时
/// 才追加一行。开关关着的时候这里不出现任何 IPv6 痕迹 —— 用户要求
/// 「其他处不要暗示或者明示」，所以不做「未启用」之类的说明。
function lanRenderRoomAddr(){
  const box = document.getElementById('lanAddrBox');
  if(!box) return;
  box.querySelectorAll('.lan-v6-row').forEach(function(n){ n.remove(); });

  const lanRow = document.getElementById('lanCopyLan');
  if(lanRow){
    lanRow.onclick = function(){ lanCopyText(lanRoomAddr, '局域网地址已复制'); };
  }

  if(lanRole !== 'host') return;
  if(!appSettings.ipv6Lan) return;
  const v6 = lanV6 || {};
  if(!v6.available || !v6.addr || !lanHostIpv6) return;

  const portMatch = /:(\d+)$/.exec(lanRoomAddr || '');
  const port = portMatch ? portMatch[1] : '';
  if(!port) return;
  const endpoint = lanV6Endpoint(v6.addr, port);

  const row = document.createElement('p');
  row.className = 'lan-v6-row';
  row.style.margin = '8px 0 0';

  const label = document.createTextNode('公网地址：');
  row.appendChild(label);

  const strong = document.createElement('strong');
  strong.style.cssText = 'user-select:all;word-break:break-all';
  strong.textContent = endpoint;
  row.appendChild(strong);

  const btn = document.createElement('button');
  btn.className = 'glass-btn lan-copy-btn';
  btn.textContent = '复制';
  btn.onclick = function(){ lanCopyText(endpoint, '公网地址已复制'); };
  row.appendChild(btn);

  box.appendChild(row);
}

/* ─── 入口与房间 ─── */
async function lanCreateRoom(){
  if(!lanSupported()){ showMsg('局域网联机需要桌面 / Android 应用', 'error'); return; }
  const name = lanNickValue();
  lanStopNet();
  lanCfg = lanReadCfgFromDom();   // 建房时把页面上的默认规则记下来
  let hostInfo = null;
  try{
    hostInfo = await tauriInvoke('lan_host', {port:null, name:name});
  }catch(e){
    showMsg('创建房间失败：' + ((e && e.message) || e), 'error');
    return;
  }
  // 兼容旧返回（裸 u16）与新返回（{port, ipv6}）
  const port = (hostInfo && typeof hostInfo === 'object') ? (hostInfo.port | 0) : (hostInfo | 0);
  // 实际监听是否覆盖 IPv6。为 false 时下面不会给公网地址 ——
  // 否则用户复制出去一个「地址合法但没人监听」的端点，永远连不上。
  lanHostIpv6 = !!(hostInfo && typeof hostInfo === 'object' && hostInfo.ipv6);
  let ip = '127.0.0.1';
  try{ ip = await tauriInvoke('lan_local_ip'); }catch(e){}
  lanRole = 'host';
  lanSeats = new Map();
  lanMyPid = 0;
  lanRoomAddr = ip + ':' + port;
  lanPlayers = [{pid:0, name:name, ready:true, host:true}];
  lanStartPolling();
  lanRenderRoomAddr();
  lanRenderRoom();
}
async function lanJoinRoom(addr){
  if(!lanSupported()){ showMsg('局域网联机需要桌面 / Android 应用', 'error'); return; }
  addr = String(addr || '').trim();
  if(!/^.+:\d+$/.test(addr)){
    showMsg('地址要写成 IP:端口，例如 192.168.1.23:41234 或 [2409:8a02:...:d93f]:41234', 'error');
    return;
  }
  const name = lanNickValue();
  lanStopNet();
  try{
    await tauriInvoke('lan_join', {addr:addr, name:name});
  }catch(e){
    showMsg('加入失败：' + ((e && e.message) || e), 'error');
    return;
  }
  lanRole = 'client';
  lanMyPid = -1;
  lanPlayers = [];
  lanRoomAddr = addr;
  lanStartPolling();
  lanSend({t:'hello', name:name}).catch(function(){});
  lanRenderRoom();
}
function lanToggleReady(){
  if(lanRole !== 'client') return;
  const me = lanPlayers[lanMyPid];
  const next = !(me && me.ready);
  if(me) me.ready = next;
  lanSend({t:'ready', ready:next}).catch(function(){});
  lanRenderRoom();
}
function lanHostStart(){
  if(lanRole !== 'host') return;
  const others = lanPlayers.filter(Boolean).filter(function(p){ return !p.host; });
  if(!others.length){
    showMsg((lanReadCfgFromDom().aiList || []).length > 0
      ? '还需要至少一位真人加入（只想和 AI 打，用首页的「开始游戏」更快）'
      : '至少还需要一位玩家加入', 'error');
    return;
  }
  if(others.some(function(p){ return !p.ready; })){ showMsg('还有玩家没准备', 'error'); return; }
  // 座位可能因为中途有人离开而出现空洞（pid 不连续）。开局前按当前在座的人
  // 重新编号，否则 maxPlayers 和实际 pid 对不上，空位还会把回合推进卡死。
  const alive = lanPlayers.filter(Boolean).slice().sort(function(a, b){ return a.pid - b.pid; });
  const pidMap = new Map();
  const names = {};
  alive.forEach(function(p, idx){ pidMap.set(p.pid, idx); names[idx] = p.name; });
  // 读房主选的规则，随机项（随机棋盘/随机边界/随机阈值）在这里解析一次。
  // 客户端不能自己解析：各端各自抽会得到不同结果，棋盘当场分叉。
  lanCfg = lanReadCfgFromDom();

  // 人机座位接在真人后面。AI 由房主这一台设备计算，其他人只收结果 ——
  // 各端都跑一遍 AI 会各自算出不同的落子，棋盘当场分叉。
  const humanCount = alive.length;
  const wanted = Array.isArray(lanCfg.aiList) ? lanCfg.aiList : [];
  const aiCount = Math.min(wanted.length, Math.max(0, 10 - humanCount));
  const total = humanCount + aiCount;
  const aiSeats = [];
  const aiConfigsOut = {};
  for(let k = 0; k < aiCount; k++){
    const pid = humanCount + k;
    const alg = (wanted[k] && wanted[k].algorithm) || 'strategy';
    aiSeats.push(pid);
    // 每个 AI 用各自的算法与深度；深度按算法取默认（策略算法不看深度）
    aiConfigsOut[pid] = {
      algorithm: alg,
      depth: (wanted[k] && wanted[k].depth) || lanDepthForAlgo(alg),
      randomScale: 10,
      evalKind: 'ml',
      useMlEval: true,
    };
    names[pid] = 'AI ' + (k + 1);
  }

  const m = lanResolveMatch(lanCfg, total);
  if(m.error){ showMsg(m.error, 'error'); return; }
  const cfg = {
    size: m.rows, cols: m.cols, maxPlayers: total,
    names: names, borderMode: m.borderMode, capMode: m.capMode, cells: m.cells,
    capStyle: m.capStyle, winCondition: m.winCondition,
    rankMetric: lanCfg.rankMetric || 'ml',
    aiSeats: aiSeats, aiConfigs: aiConfigsOut
  };
  // 每个客户端单独发，带上它自己的新座位号。
  // lanSeats 必须跟着重编号：主机的落子校验、准备状态、掉线清理都靠它
  // 把 peerId 映射到座位号，只改 lanPlayers 会让高座位客户端再也落不了子。
  if(lanSeats){
    const reseat = new Map();
    lanSeats.forEach(function(oldPid, peerId){
      const newPid = pidMap.get(oldPid);
      if(newPid === undefined) return;
      reseat.set(peerId, newPid);
      lanSendTo(peerId, {t:'start', you:newPid, size:cfg.size, cols:cfg.cols,
        maxPlayers:cfg.maxPlayers, names:cfg.names, borderMode:cfg.borderMode,
        capMode:cfg.capMode, cells:cfg.cells,
        capStyle:cfg.capStyle, winCondition:cfg.winCondition, rankMetric:cfg.rankMetric,
        aiSeats:cfg.aiSeats, aiConfigs:cfg.aiConfigs}).catch(function(){});
    });
    lanSeats = reseat;
  }
  // 本地座位号与玩家表同步重编号
  lanMyPid = pidMap.get(lanMyPid) || 0;
  lanPlayers = [];
  alive.forEach(function(p){ const np = pidMap.get(p.pid); lanPlayers[np] = {pid:np, name:p.name, ready:!!p.ready, host:!!p.host}; });
  lanBeginGame(cfg);
}
function lanBeginGame(cfg){
  if(!cfg || !cfg.maxPlayers) return;
  playStartFx(document.getElementById('lanStartBtn'),'game');
  clearSavedGameState();
  resetRoundHistory();
  undoStack = [];
  size = cfg.size | 0;
  cols = (cfg.cols | 0) || size;
  maxPlayers = cfg.maxPlayers | 0;
  boardCells = cfg.cells || null;
  borderMode = cfg.borderMode || 'default';
  capMode = normalizeCapMode(cfg.capMode || '4');
  capStyle = cfg.capStyle || 'one-two';
  winCondition = cfg.winCondition || 'last';
  board = mkBoard(size, cols, boardCells);
  curPlayer = 0; gameOver = false; isPaused = false; firstMovePos = null;
  // 排名依据由房主决定，随 start 消息同步过来（两端必须一致）
  playerBarMetric = cfg.rankMetric || 'ml';
  cheatEnabled = false;   // 联机不做本地作弊：两端棋盘必须一致
  _liveRating = null;
  const pauseBtn = document.getElementById('pauseBtn');
  if(pauseBtn) pauseBtn.textContent = '退出';   // 联机不能暂停，这个按钮只用于离开对局
  gameMode = 'lan';
  _originPage = 'lan';
  // AI 座位两端都要知道：客户端靠它显示「AI 1」、禁止点别人的回合；
  // 但只有房主会真的驱动它们思考（见 triggerAI 开头）。
  aiPlayers = new Set();
  aiConfigs = {};
  const seats = Array.isArray(cfg.aiSeats) ? cfg.aiSeats : [];
  for(const pid of seats){
    const n = pid | 0;
    if(n >= 0 && n < maxPlayers){
      aiPlayers.add(n);
      const c = (cfg.aiConfigs && cfg.aiConfigs[n]) || {};
      aiConfigs[n] = {
        algorithm: c.algorithm || 'strategy',
        depth: c.depth || 2,
        randomScale: (c.randomScale ?? 10),
        evalKind: evalKindOf(c),
        useMlEval: evalKindOf(c) === 'ml',
      };
    }
  }
  aiThinking = false;
  eliminatedPlayers = new Set(); eliminationRounds = []; eliminationInfo = {};
  gameHistory = []; chainStats = {};
  maxChainOverall = {player:null, length:0};
  _colorNames = {};
  for(let i = 0; i < maxPlayers; i++) _colorNames[i] = (cfg.names && cfg.names[i]) || ('玩家' + (i + 1));
  _playerColors = normalizePlayerColors(cfg.colors, maxPlayers);
  resetGameClock();   // 联机开局：本局用时归零
  recordHistory();
  renderBoard(true);
  show('game');
  document.body.style.background = '';
  renderPlayerBar();
  updateFastFinishBtn();
  lanStartPolling();
  // 房主端：座位 0 若是 AI（极端情况：没人加入但已有 AI），起手交给它
  if(lanRole === 'host' && aiPlayers.has(curPlayer) && !gameOver){
    setTimeout(()=>triggerAI(), 400);
  }
}
/// 对局页的暂停/退出按钮：联机时不能暂停（会挡住远端落子），改为退出确认
function onPauseBtn(){
  // 断线后 lanRole 会先被清掉，但仍在 lan 对局页：也要走退出确认，不能落回「暂停」
  if(gameMode === 'lan'){ openModal('lanExitConfirm'); return; }
  togglePause();
}
function lanSendMove(x, y, seed){
  if(gameMode !== 'lan' || !lanRole) return;
  if(lanRole === 'host') lanSend({t:'move', player:curPlayer, x:x, y:y, seed:seed}).catch(function(){});
  else lanSend({t:'move', x:x, y:y, seed:seed}).catch(function(){});
}
function lanOnConnectionLost(){
  const wasPlaying = gameMode === 'lan';
  lanStopNet();
  if(wasPlaying){
    gameOver = true;
    showMsg('与主机断开连接，对局结束', 'error');
  }else{
    showMsg('与主机断开连接', 'error');
    lanRenderRoom();
  }
}
function lanLeaveRoom(){
  if(lanRole) lanSend({t:'leave'}).catch(function(){});
  lanStopNet();
  if(gameMode === 'lan'){ exitGame(); return; }
  lanRenderRoom();
}

/* ─── 页面渲染 ─── */
function lanRenderRoom(){
  const intro = document.getElementById('lanIntroView');
  const room = document.getElementById('lanRoomView');
  if(!intro || !room) return;
  if(!lanRole){
    intro.style.display = '';
    room.style.display = 'none';
    return;
  }
  intro.style.display = 'none';
  room.style.display = '';
  const addrEl = document.getElementById('lanRoomAddr');
  if(addrEl) addrEl.textContent = lanRoomAddr || '—';
  const tip = document.getElementById('lanRoomTip');
  if(tip){
    if(lanRole === 'host'){
      tip.textContent = lanRoomAddr.indexOf('127.') === 0
        ? '没拿到本机局域网 IP（检查 Wi-Fi 是否已连接），其他人可能连不上。'
        : '让其他设备在同一 Wi-Fi 下输入上面的地址，或点「搜索附近房间」。';
    }else{
      tip.textContent = '已连接到主机，等待房主开始。';
    }
  }
  const readyBtn = document.getElementById('lanReadyBtn');
  const startBtn = document.getElementById('lanStartBtn');
  const hint = document.getElementById('lanRoomHint');
  if(readyBtn){
    readyBtn.style.display = lanRole === 'client' ? '' : 'none';
    const me = lanPlayers[lanMyPid];
    readyBtn.textContent = (me && me.ready) ? '取消准备' : '准备';
  }
  if(startBtn) startBtn.style.display = lanRole === 'host' ? '' : 'none';
  if(hint){
    if(lanRole === 'host'){
      const others = lanPlayers.filter(Boolean).filter(function(p){ return !p.host; });
      const total = others.length + 1;
      // 容量预检：规则里的棋盘放不下现在这么多人时先说清楚，别等点开始才报错
      const capWarn = lanCapacityWarning(total);
      hint.textContent = capWarn ? capWarn
        : (!others.length ? '等待其他玩家加入…'
        : (others.every(function(p){ return p.ready; }) ? '都准备好了，可以开始' : '等待玩家准备'));
      hint.style.color = capWarn ? 'var(--danger, #ff6060)' : '';
    }else{
      const me = lanPlayers[lanMyPid];
      hint.textContent = (me && me.ready) ? '已准备，等待房主开始…' : '点「准备」告诉房主你好了';
      hint.style.color = '';
    }
  }
  lanRenderRules();
  lanRenderRoomAddr();
  lanRenderPlayerList();
}

/// 房主端容量预检：当前规则下这个人数是否放得下。
/// 随机棋盘按人数生成，天然够；只对固定尺寸和自定义棋盘检查。
function lanCapacityWarning(humanCount){
  if(lanRole !== 'host') return '';
  const raw = lanReadCfgFromDom();
  // AI 也占座位，人数上限要把它们算进去
  const aiN = Array.isArray(raw.aiList) ? raw.aiList.length : 0;
  const total = humanCount + aiN;
  if(raw.shape === 'random') return '';
  let open, label;
  if(raw.shape === 'custom'){
    const rec = lanFindCustomBoard(raw.customId);
    if(!rec) return '还没有可用的自定义棋盘';
    open = countOpenCells(rec.cells);
    label = rec.name;
  }else{
    open = raw.rows * raw.cols;
    label = raw.rows + '×' + raw.cols;
  }
  const maxP = getMaxPlayersByArea(open);
  if(total > maxP){
    const aiNote = aiN ? '（含 ' + aiN + ' 个 AI）' : '';
    return '当前 ' + total + ' 人' + aiNote + '，' + label + ' 最多 ' + maxP + ' 人';
  }
  return '';
}
function lanRenderPlayerList(){
  const box = document.getElementById('lanPlayerList');
  if(!box) return;
  box.innerHTML = '';
  // AI 座位不是真人，不占 lanPlayers；但房主选了人机数量就得让人看见会开几个 AI
  const cfgNow = (lanRole === 'host') ? (lanCfg || {}) : (lanRemoteCfg || {});
  const aiListNow = Array.isArray(cfgNow.aiList) ? cfgNow.aiList : [];
  const humans = lanPlayers.filter(Boolean).length;
  if(aiListNow.length > 0){
    for(let k = 0; k < aiListNow.length; k++){
      const pid = humans + k;
      const row = document.createElement('div');
      row.style.cssText = 'display:flex;align-items:center;gap:8px;padding:8px 10px;border-radius:10px;' +
        'background:' + (COLORS_LIGHT[pid] || 'rgba(255,255,255,.06)') + ';color:' + (COLORS[pid] || '#ccc') +
        ';opacity:.85';
      const dot = document.createElement('span');
      dot.style.cssText = 'width:8px;height:8px;border-radius:50%;background:' + (COLORS[pid] || '#888');
      const name = document.createElement('span');
      name.style.flex = '1';
      name.textContent = 'AI ' + (k + 1);
      const tag = document.createElement('span');
      tag.style.cssText = 'font-size:.72rem;color:var(--dim)';
      const algNow = (aiListNow[k] && aiListNow[k].algorithm) || 'strategy';
      const algLabel = {strategy:'策略', alphabeta:'A-B', pvs:'PVS'};
      tag.textContent = algLabel[algNow] || algNow;
      row.appendChild(dot); row.appendChild(name); row.appendChild(tag);
      box.appendChild(row);
    }
  }
  const list = lanPlayers.filter(Boolean).slice().sort(function(a, b){ return a.pid - b.pid; });
  for(const p of list){
    const row = document.createElement('div');
    row.style.cssText = 'display:flex;align-items:center;gap:8px;padding:8px 10px;border-radius:10px;' +
      'background:' + (COLORS_LIGHT[p.pid] || 'rgba(255,255,255,.06)') + ';color:' + (COLORS[p.pid] || '#ccc');
    const dot = document.createElement('span');
    dot.style.cssText = 'width:8px;height:8px;border-radius:50%;background:' + (COLORS[p.pid] || '#888');
    const name = document.createElement('span');
    name.style.flex = '1';
    name.textContent = p.name + (p.pid === lanMyPid ? '（你）' : '');
    const tag = document.createElement('span');
    tag.style.cssText = 'font-size:.72rem;color:var(--dim)';
    tag.textContent = p.host ? '房主' : (p.ready ? '已准备' : '未准备');
    row.appendChild(dot); row.appendChild(name); row.appendChild(tag);
    box.appendChild(row);
  }
}
async function lanDiscoverRooms(){
  const box = document.getElementById('lanFoundBox');
  if(box){ box.textContent = '搜索中…'; box.style.cssText = 'color:var(--dim);font-size:.78rem;margin-top:8px'; }
  let list = [];
  try{ list = await tauriInvoke('lan_discover', {timeoutMs:700}); }catch(e){}
  if(!box) return;
  box.innerHTML = '';
  if(!list || !list.length){
    box.textContent = '没找到房间（确认同一 Wi-Fi，或直接输入地址）';
    return;
  }
  for(const r of list){
    const b = document.createElement('button');
    b.className = 'glass-btn';
    b.textContent = (r.name || '房间') + ' · ' + r.addr;
    b.onclick = function(){ lanJoinRoom(r.addr); };
    box.appendChild(b);
  }
}
function lanInitPage(){
  const nick = document.getElementById('lanNick');
  if(nick && !nick.value){
    try{ nick.value = localStorage.getItem('lanNick') || ''; }catch(e){}
  }
  const hostBtn = document.getElementById('lanHostBtn');
  const joinBtn = document.getElementById('lanJoinBtn');
  const discBtn = document.getElementById('lanDiscoverBtn');
  const readyBtn = document.getElementById('lanReadyBtn');
  const startBtn = document.getElementById('lanStartBtn');
  const leaveBtn = document.getElementById('lanLeaveBtn');
  if(hostBtn) hostBtn.onclick = lanCreateRoom;
  if(joinBtn) joinBtn.onclick = function(){ lanJoinRoom(document.getElementById('lanAddrInput') && document.getElementById('lanAddrInput').value); };
  if(discBtn) discBtn.onclick = lanDiscoverRooms;
  if(readyBtn) readyBtn.onclick = lanToggleReady;
  if(startBtn) startBtn.onclick = lanHostStart;
  if(leaveBtn) leaveBtn.onclick = lanLeaveRoom;

  lanInitRuleControls();
  lanRenderRoom();
}

/// 规则控件的初始化与事件绑定（只在 lan 页进入时跑一次即可，重复绑定无害）
function lanInitRuleControls(){
  // 长方形下拉：5~19（与单机开局页同一范围）
  ['lanRectRows', 'lanRectCols'].forEach(function(id){
    const el = document.getElementById(id);
    if(!el || el.options.length) return;
    for(let v = 5; v <= 19; v++){
      const o = document.createElement('option');
      o.value = String(v); o.textContent = String(v);
      el.appendChild(o);
    }
    el.value = '7';
  });

  // 形状组是 .tg-btn，不在文档级 .size-btn/.gb 委托里，得自己绑。
  const sg = document.getElementById('lanShapeGroup');
  if(sg && !sg.dataset.bound){
    sg.dataset.bound = '1';
    sg.querySelectorAll('.tg-btn').forEach(function(b){
      b.onclick = function(){
        sg.querySelectorAll('.tg-btn').forEach(function(x){ x.classList.remove('selected'); });
        this.classList.add('selected');
        lanOnRuleChange('shape');
      };
    });
  }

  // 尺寸/边界/阈值走文档级委托（自动 setSelected），这里只补后续动作。
  // 用 capture 不行 —— 委托在冒泡阶段改的 selected，所以等一拍再读。
  [['lanSizeGrid','size'], ['lanBorderGroup','border'], ['lanCapGroup','cap'],
   ['lanCapStyleGroup','capStyle'], ['lanWinConditionGroup','win'], ['lanRankMetricGroup','rank']].forEach(function(pair){
    const box = document.getElementById(pair[0]);
    if(!box || box.dataset.bound) return;
    box.dataset.bound = '1';
    box.addEventListener('click', function(){
      setTimeout(function(){ lanOnRuleChange(pair[1]); }, 0);
    });
  });

  // 自定义棋盘下拉
  const cb = document.getElementById('lanCustomBoard');
  if(cb && !cb.dataset.bound){
    cb.dataset.bound = '1';
    cb.onchange = function(){ lanOnRuleChange('shape'); };
  }
  const rr = document.getElementById('lanRectRows');
  const cc = document.getElementById('lanRectCols');
  [rr, cc].forEach(function(el){
    if(el && !el.dataset.boundRect){ el.dataset.boundRect = '1'; el.onchange = function(){ lanOnRuleChange('shape'); }; }
  });

  // 人机数量 / 强度
  const aiN = document.getElementById('lanAiCount');
  if(aiN && !aiN.dataset.boundAi){
    aiN.dataset.boundAi = '1';
    aiN.onchange = function(){ lanRenderAiRows(); lanOnRuleChange('ai'); };
  }

  lanApplyShapeVisibility();
  lanRenderAiRows();
  // 开关关着就完全不探测，页面上也不出现任何 IPv6 内容
  if(appSettings.ipv6Lan) lanCheckIpv6().then(lanRenderRoomAddr);
  lanSyncRuleDesc();
  lanCfg = lanReadCfgFromDom();
}

Router.register('lan', {
  back: 'welcome',
  fixed: true,
  enter() {
    document.body.style.background = '';
    // 还能从别的页回到这里，只有一条路：对局打完后按返回。旧房间已经没用了。
    if(gameMode === 'lan' && gameOver) { gameMode = null; lanStopNet(); }
    lanInitPage();
  },
  // 离开页面就断开，不留幽灵房间。这里只断网、不再调 exitGame：
  // 结算后返回本页时 gameMode 还是 'lan'，exitGame 会再跳一次 welcome 把导航绕死。
  leave() {
    // 关键：开局也是「离开 lan 页」（lanBeginGame 里 show('game')），
    // 那时不能断网，否则一开局就断线。只有还在房间里等开局才拆连接。
    if(!lanRole || gameMode === 'lan') return;
    lanSend({t:'leave'}).catch(function(){});
    lanStopNet();
  }
});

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
/* ═══ 本局用时 ═══
 * 只累计「真正在打」的时间：暂停、退出对局、应用被杀掉期间都不算。
 * 做法是累计活跃毫秒（_clockAccMs）+ 当前段起点（_clockSegStart），
 * 而不是记一个绝对开局时间戳再减去暂停 —— 后者在重启后无法区分
 * 「退出期间」和「游玩期间」。存档只写累计值，读回来重新开始计时，
 * 于是退出那一刻到重新进入之间的墙钟时间天然被排除在外。
 */
let _clockAccMs = 0;        // 已累计的活跃毫秒
let _clockSegStart = null;  // 当前段起点；null 表示停表
function clockNowMs(){ return _clockAccMs + (_clockSegStart ? (Date.now() - _clockSegStart) : 0); }
function resetGameClock(){ _clockAccMs = 0; _clockSegStart = Date.now(); }
function pauseGameClock(){ if(_clockSegStart !== null){ _clockAccMs += Date.now() - _clockSegStart; _clockSegStart = null; } }
function resumeGameClock(){ if(_clockSegStart === null) _clockSegStart = Date.now(); }
/// 冻结并返回本局用时（毫秒）。结算后时钟不再走，避免刷新结算页时数字还在涨。
function freezeGameClock(){ pauseGameClock(); return _clockAccMs; }
/// 从存档恢复：只恢复累计值，从现在重新开始计时
function restoreGameClock(ms){ _clockAccMs = Math.max(0, ms | 0); _clockSegStart = Date.now(); }
/// 毫秒 → 「1 小时 02 分 03 秒」/「12 分 03 秒」/「43 秒」
function formatDuration(ms){
  let total = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(total / 3600); total -= h * 3600;
  const m = Math.floor(total / 60); const sec = total - m * 60;
  const pad = function(n){ return n < 10 ? '0' + n : '' + n; };
  if(h > 0) return h + ' 小时 ' + pad(m) + ' 分 ' + pad(sec) + ' 秒';
  if(m > 0) return m + ' 分 ' + pad(sec) + ' 秒';
  return sec + ' 秒';
}

/// 往结算/暂停面板里插一行「本局用时」。两处外观一致，抽出来避免各写一份。
function appendDurationLine(container, ms){
  if(!container) return;
  const line = document.createElement('div');
  line.className = 'game-duration-line';
  line.style.cssText = 'text-align:center;font-size:.82rem;color:var(--dim);margin:0 0 8px 0';
  line.textContent = '本局用时 ' + formatDuration(ms);
  container.appendChild(line);
}

// 格式化时间为 YYYY/MM/DD HH:mm:ss
function formatTime(d){
  let y=d.getFullYear(),m=d.getMonth()+1,dd=d.getDate();
  let h=d.getHours(),mi=d.getMinutes(),s=d.getSeconds();
  return y+'/'+(m<10?'0'+m:m)+'/'+(dd<10?'0'+dd:dd)+' '+(h<10?'0'+h:h)+':'+(mi<10?'0'+mi:mi)+':'+(s<10?'0'+s:s);
}
/** 历史记录里是否含作弊步（r.history 可能是紧凑格式或旧数组格式） */
function historyHasCheat(h){
  if(!h)return false;
  if(Array.isArray(h))return h.some(function(x){return x&&x.cheat});
  return !!(h.c&&Array.isArray(h.ch)&&h.ch.some(Boolean));
}
// ─── 紧凑历史格式转换 ───
// 将逐回合快照 [{turn,snapshot:{pid:{pieces,points}}}] 压缩为 {c:true,t:回合数,p:[[pieces..],[pieces..]],pt:[[points..],[points..]]}
function compactHistory(history, playerCount){
  if(!history||history.length===0)return null;
  const n=history.length;
  const pieces=Array.from({length:playerCount},()=>new Array(n).fill(0));
  const points=Array.from({length:playerCount},()=>new Array(n).fill(0));
  // 每步落子 (x,y,player)，无落子的初始状态为 null
  const mvList=new Array(n).fill(null);
  // 作弊步也要存：回放靠它重现作弊后的局面。
  // 普通步留 null，不能给每条记录加空字段。
  let cheat=null;
  // 场面评分也要存：结算页和历史详情的评分曲线靠它。
  // 缺失时留 null，展开时该步就没有评分点。
  let rating=null;
  // 兜底终局清掉非赢家棋子的标记；回放靠它重现最终盘面。
  let finalClear=null;
  for(let t=0;t<n;t++){
    const snap=history[t].snapshot||{};
    for(let p=0;p<playerCount;p++){
      const d=snap[String(p)];
      if(d){pieces[p][t]=d.pieces||0;points[p][t]=d.points||0}
    }
    if(Array.isArray(history[t].rating)){
      if(!rating) rating=Array.from({length:playerCount},()=>new Array(n).fill(null));
      for(let p=0;p<playerCount;p++){
        const v=history[t].rating[p];
        if(v!==undefined&&v!==null) rating[p][t]=v;
      }
    }
    if(history[t].cheat){
      if(!cheat)cheat=new Array(n).fill(null);
      cheat[t]=history[t].cheat;
    }
    if(history[t].finalClear!==undefined&&history[t].finalClear!==null){
      if(!finalClear)finalClear=new Array(n).fill(null);
      finalClear[t]=history[t].finalClear;
    }
    const mv=history[t].mv;
    if(mv&&(mv.x!==undefined||Array.isArray(mv))){
      // 兼容对象 {x,y,player,seed} 与数组 [x,y,player,seed]（tauri round_history 存数组）
      mvList[t]=Array.isArray(mv)?[mv[0],mv[1],mv[2],mv[3]||0]:[mv.x,mv.y,mv.player,mv.seed!==undefined?mv.seed:0];
    }
  }
  const out={c:true,t:n,p:pieces,pt:points,m:mvList};
  if(rating) out.r=rating;
  if(cheat) out.ch=cheat;
  if(finalClear) out.fc=finalClear;
  return out;
}
// 将紧凑格式展开为逐回合快照格式（供图表渲染用）
function expandHistory(compact, playerCount){
  if(!compact||!compact.c)return compact; // 已经是旧格式或空
  const n=compact.t||0;
  const history=[];
  for(let t=0;t<n;t++){
    const snapshot={};
    for(let p=0;p<playerCount;p++){
      snapshot[String(p)]={
        pieces:(compact.p&&compact.p[p]?compact.p[p][t]:0),
        points:(compact.pt&&compact.pt[p]?compact.pt[p][t]:0),
      };
    }
    const m=compact.m&&compact.m[t];
    const mv=(m&&m.length>=3)?{x:m[0],y:m[1],player:m[2],seed:(m.length>=4?m[3]:0)}:null;
    const rec={turn:t, snapshot, mv};
    // 展开评分：任一人该步有值才建数组，避免全 null 的空数组干扰判断。
    // 缺失的点保持 null（不能补 0）：补 0 会在曲线上画出一次虚假的暴跌
    if(compact.ch&&compact.ch[t])rec.cheat=compact.ch[t];
    if(compact.fc&&compact.fc[t]!==undefined&&compact.fc[t]!==null)rec.finalClear=compact.fc[t];
    if(compact.r&&compact.r.some(function(arr){return arr&&arr[t]!==null&&arr[t]!==undefined;})){
      rec.rating=[];
      for(let p=0;p<playerCount;p++){
        const v=compact.r[p]?compact.r[p][t]:null;
        rec.rating[p]=(v===null||v===undefined)?null:v;
      }
    }
    history.push(rec);
  }
  return history;
}
// Save game history for Tauri（紧凑存储）
// historyArg 可选：若传入则用其代替 gameHistory（用于 gameHistory 已被清空的场景）
// 将 _colorNames（可能为对象）转为数组，确保 Rust Vec<String> 正确反序列化
function toColorNamesArray(src){
  if(Array.isArray(src))return src;
  if(src&&typeof src==='object'){
    var arr=[];
    for(var i=0;i<maxPlayers;i++){
      arr.push(src[i]||COLOR_NAMES[i]||'玩家 '+(i+1));
    }
    return arr;
  }
  return COLOR_NAMES;
}
function getPlayerTypesArray(){
  var arr=[];
  for(var i=0;i<maxPlayers;i++){
    if(aiPlayers.has(i)){
      var cfg=aiConfigs[i]||{};
      arr.push(cfg.algorithm||'strategy');
    }else{
      arr.push('human');
    }
  }
  return arr;
}
async function saveGameHistory(winner, mode, aiAlg, aiDp, historyArg){
  const src = historyArg || gameHistory;
  const compact = compactHistory(src, maxPlayers);
  const _types = getPlayerTypesArray();
  const _aiCfg = {};
  for(const p of aiPlayers){
    const cfg=(aiConfigs||{})[p];
    if(cfg)_aiCfg[p]=JSON.parse(JSON.stringify(cfg));
  }
  const _aiSeats = historyAiSeats({playerCount:maxPlayers, playerTypes:_types, aiConfigs:_aiCfg, aiCount:aiPlayers.size});
  try {
    await tauriInvoke('save_game_history', {
      record: {
        id: Date.now(),
        time: formatTime(new Date()),
        mode: mode || gameMode || 'local',
        aiAlgorithm: aiAlg || aiSeatsAlgorithmSummary(_aiSeats),
        aiDepth: aiDp || aiSeatsDepthSummary(_aiSeats),
        gameCount: gameCount,
        playerCount: maxPlayers,
        aiCount: aiPlayers.size,
        boardSize: size,
        boardCols: cols,
        boardCells: boardCells,
        borderMode: borderMode || 'default',
        capMode: capMode || '4',
        capStyle: capStyle || 'one-two',
        winCondition: winCondition || 'last',
        rankMetric: playerBarMetric || 'ml',
        winner: winner !== null && winner !== undefined ? winner : null,
        colorNames: toColorNamesArray(window._colorNames || COLOR_NAMES),
        colors: normalizePlayerColors(_playerColors, maxPlayers),
        chainStats: chainStats,
        maxChain: maxChainOverall,
        finished: true,
        history: compact,
        playerTypes: _types,
        aiConfigs: _aiCfg,
        killedBy: {...eliminationInfo},
        // 淘汰先后（轮次展开后的扁平顺序）。没有它，回放只能按玩家编号排，
        // 会让「先淘汰的人」显示在后淘汰的人前面。
        eliminatedOrder: [].concat.apply([], eliminationRounds || []),
      }
    });
    // 保存成功后清理磁盘上的回合数据（不再需要）
    tauriInvoke('clear_round_history').catch(e=>logWarn('Clear round history after save failed:', e));
    return true;
  } catch(e) {
    logWarn('Save history failed:', e);
    // 存储失败必须让用户知道，否则他会以为这局存下了（配额满是最常见原因）
    try{showToast('❌ 历史记录保存失败，存储空间可能已满')}catch(_e){}
    return false;
  }
}// ─── 保存未完成游戏历史记录（用于异常退出后继续游戏） ───
async function saveUnfinishedGameHistory(){
  if(!gameMode||gameOver)return;
  if(_tutorialActive||gameMode==='tutorial')return;
  // 联机对局不存断点：离开后房间就不在了，续不上反而添乱
  if(gameMode==='lan')return;
  // ★ 在 await 之前捕获所有全局变量的快照（避免 exitGame 在 await 期间重置全局变量后读取到空值）
  const _board = board;
  const _size = size;
  const _cols = cols;
  const _boardCells = boardCells;
  const _maxPlayers = maxPlayers;
  const _curPlayer = curPlayer;
  const _firstMovePos = firstMovePos;
  const _gameMode = gameMode;
  const _aiPlayers = Array.from(aiPlayers);
  const _aiConfigs = aiConfigs || {};
  const _eliminatedPlayers = Array.from(eliminatedPlayers);
  const _eliminationInfo = {...eliminationInfo};
  const _chainStats = JSON.parse(JSON.stringify(chainStats || {}));
  const _maxChainOverall = maxChainOverall ? {...maxChainOverall} : {player:null,length:0};
  const _gameCount = gameCount || 0;
  const _aiAlgorithm = aiAlgorithm || "";
  const _aiDepth = aiDepth || 0;
  const _colorNames = window._colorNames || COLOR_NAMES;
  const _playerColorsSnap = _playerColors ? _playerColors.slice() : null;
  // 本局已用时间。此刻就把时钟冻结，退出期间的墙钟一律不算进本局。
  const _elapsedMs = Math.round(freezeGameClock());
  // 先同步保存当前游戏状态（确保 exitGame 等后续清理前已保存）
  saveCurrentGameState();
  // 再检查存活人数（保持与原代码一致的顺序）
  const _liveCount = _maxPlayers - _eliminatedPlayers.length;
  if(_liveCount < 2) return;
  // 再异步合并磁盘历史得到完整历史，专用于 history 记录的 gameState
  let fullHistory = [...gameHistory];
  try {
    const disk = await tauriInvoke('load_round_history');
    if (disk && Array.isArray(disk) && disk.length > 0) {
      const merged = [...disk];
      const offset = merged.length;
      const memAdjusted = fullHistory.map((h, i) => ({...h, turn: offset + i}));
      fullHistory = [...merged, ...memAdjusted];
    }
  } catch(e) {
    logWarn('Load round history for save failed:', e);
  }
  // 用之前捕获的局部快照构建 state（避免 exitGame 重置全局变量后的空值问题）
  const state = {
    board: _board,
    size: _size,
    cols: _cols,
    maxPlayers: _maxPlayers,
    curPlayer: _curPlayer,
    firstMovePos: _firstMovePos,
    gameMode: _gameMode,
    aiPlayers: _aiPlayers,
    aiConfigs: _aiConfigs,
    eliminatedPlayers: _eliminatedPlayers,
    eliminationInfo: _eliminationInfo,
    chainStats: _chainStats,
    maxChainOverall: _maxChainOverall,
    gameCount: _gameCount,
    historyRecordTotal: fullHistory.length,
    boardCells: _boardCells,
    borderMode: borderMode || 'default',
    capMode: capMode || '4',
    capStyle: capStyle || 'one-two',
    winCondition: winCondition || 'last',
    rankMetric: playerBarMetric || 'ml',
    aiAlgorithm: _aiAlgorithm,
    aiDepth: _aiDepth,
    cheatEnabled: !!cheatEnabled,
    colorNames: toColorNamesArray(_colorNames),
    colors: _playerColorsSnap ? normalizePlayerColors(_playerColorsSnap, _maxPlayers) : null,
    aiCount: _aiPlayers.length,
    undoStack: [],
    savedHistory: fullHistory.length > 0 ? compactHistory(fullHistory, _maxPlayers) : null,
    elapsedMs: _elapsedMs,
  };
  const stateJson = JSON.stringify(state);
  const compact = fullHistory.length > 0 ? compactHistory(fullHistory, _maxPlayers) : {};
  // 生成未完成游戏的 playerTypes
  var _playerTypes=[];
  for(var _pi=0;_pi<_maxPlayers;_pi++){
    if(_aiPlayers.indexOf(_pi)>=0){
      var _pcfg=_aiConfigs[_pi]||{};
      _playerTypes.push(_pcfg.algorithm||'strategy');
    }else{
      _playerTypes.push('human');
    }
  }
  const _unfinishedAiSeats=historyAiSeats({playerCount:_maxPlayers, playerTypes:_playerTypes, aiConfigs:_aiConfigs, aiCount:_aiPlayers.length});
  const _aiConfigsSnap={};
  for(const p of _aiPlayers){
    if(_aiConfigs[p])_aiConfigsSnap[p]=JSON.parse(JSON.stringify(_aiConfigs[p]));
  }
  try {
    await tauriInvoke("save_game_history", {
      record: {
        id: Date.now(),
        time: formatTime(new Date()),
        mode: _gameMode,
        aiAlgorithm: aiSeatsAlgorithmSummary(_unfinishedAiSeats),
        aiDepth: aiSeatsDepthSummary(_unfinishedAiSeats),
        gameCount: _gameCount,
        playerCount: _maxPlayers,
        aiCount: _aiPlayers.length,
        boardSize: _size,
        boardCols: _cols,
        boardCells: _boardCells,
        winner: null,
        colorNames: toColorNamesArray(_colorNames),
        colors: _playerColorsSnap ? normalizePlayerColors(_playerColorsSnap, _maxPlayers) : null,
        chainStats: _chainStats,
        maxChain: _maxChainOverall,
        finished: false,
        history: compact,
        gameState: stateJson,
        playerTypes: _playerTypes,
        aiConfigs: _aiConfigsSnap,
      }
    });
  } catch(e) {
    logWarn("Save unfinished history failed:", e);
  }
}

// ─── 从未完成历史记录继续游戏 ───
async function continueFromHistory(record){
  if(!record || !record.gameState){
    showMsg("该记录缺少游戏状态，无法继续","");
    return;
  }
  let saved;
  try { saved = JSON.parse(record.gameState); } catch(e) {
    showMsg("游戏状态解析失败","");
    return;
  }
  if(!saved || !saved.board || !saved.size){
    showMsg("未找到可继续的游戏记录","");
    return;
  }
  // 消耗此历史记录（从磁盘删除，避免重复恢复）
  if(record.id){
    tauriInvoke("delete_game_history_record", {recordId: record.id}).catch(()=>{});
  }
  clearSavedGameState();
  loadGameFromState(saved);
}

// ─── 从状态对象恢复游戏（内部函数，continueGame 和 continueFromHistory 共用） ───
function loadGameFromState(saved){
  if(!saved || !saved.board || !saved.size) return;
  clearBoardDOM();
  location.hash = "#game";
  resetRoundHistory();
  undoStack = [];

  size = saved.size;
  cols = saved.cols || saved.size;   // 老存档没有 cols，按正方形算
  maxPlayers = saved.maxPlayers;
  curPlayer = saved.curPlayer;
  firstMovePos = saved.firstMovePos || null;
  gameMode = saved.gameMode || "local";
  gameOver = false;
  isPaused = false;
  aiThinking = false;
  gameCount = (saved.gameCount || 0) + 1;
  // 本局用时接着上次的累计值走，退出期间的墙钟时间不算进去
  restoreGameClock(saved.elapsedMs || 0);
  aiAlgorithm = saved.aiAlgorithm || "";
  aiDepth = saved.aiDepth || 0;
  borderMode = saved.borderMode || "default";
  capMode = normalizeCapMode(saved.capMode || "4");
  capStyle = saved.capStyle || "one-two";
  winCondition = saved.winCondition || "last";
  playerBarMetric = saved.rankMetric || "ml";
  // 未完成历史里的 gameState 曾经漏写 cheatEnabled；旧记录缺这个字段时
  // 按当前默认值（本地对局开启作弊）恢复，免得从历史继续后按钮消失。
  cheatEnabled = saved.cheatEnabled === undefined ? true : !!saved.cheatEnabled;
  // 降级边界与 3/5 级爆炸互斥：旧存档冲突时降级优先，阈值归 4
  if(borderMode==='degrade'&&(capMode==='3'||capMode==='5'))capMode='4';

  document.getElementById("pauseBtn").textContent = "暂停";
  _originPage = gameMode === "ai" ? "aiLobby" : (gameMode === "eve" ? "eveLobby" : "localLobby");

  board = saved.board;

  aiPlayers = new Set();
  if(saved.aiPlayers && saved.aiPlayers.length > 0){
    saved.aiPlayers.forEach(p => aiPlayers.add(p));
  }

  aiConfigs = saved.aiConfigs || {};
  syncAiGlobalsFromConfigs();

  eliminatedPlayers = new Set();
  eliminationRounds = [];
  eliminationInfo = {};
  if(saved.eliminatedPlayers && saved.eliminatedPlayers.length > 0){
    saved.eliminatedPlayers.forEach(p => eliminatedPlayers.add(p));
    // 重建淘汰轮次
    saved.eliminatedPlayers.forEach(p => eliminationRounds.push([p]));
  }
  if(saved.eliminationInfo)eliminationInfo = saved.eliminationInfo;

  _colorNames = saved.colorNames || COLOR_NAMES;
  _playerColors = normalizePlayerColors(saved.colors, maxPlayers);
  boardCells = saved.boardCells || null;
  chainStats = saved.chainStats || {};
  maxChainOverall = saved.maxChainOverall || {player:null,length:0};

  gameHistory = [];
  if(saved.savedHistory){
    const expanded = expandHistory(saved.savedHistory, maxPlayers);
    if(expanded && expanded.length > 0){
      gameHistory = expanded;
    }
  }
  if(gameHistory.length===0){
    recordHistory();   // 只有完全没有历史时才补初始快照
  }else{
    // 恢复的历史已经包含当前局面；以前这里再 recordHistory() 会凭空多出一步
    historyRecordTotal=Math.max(saved.historyRecordTotal||0, gameHistory.length);
  }

  renderBoard(true);
  show("game");
  document.body.style.background = "";
  renderPlayerBar();
  if(aiPlayers.has(curPlayer) && !gameOver) setTimeout(() => triggerAI(), 400);
}


// ─── 已保存游戏状态管理（用于继续游戏） ───
function saveCurrentGameState(historyOverride){
  if(!gameMode||gameOver)return;
  if(_tutorialActive||gameMode==='tutorial')return;
  if(gameMode==='lan')return;   // 同上：联机对局不做本地断点
  if(_stateSaveBusy){_stateSaveDirty=true;return;}
  _stateSaveBusy=true;_stateSaveDirty=false;
  // historyOverride 可选：外部传入完整历史（解决刷盘后 gameHistory 不全的问题）
  const hist = historyOverride || gameHistory;
  // 构建用于恢复的完整游戏状态
  const state = {
    board: board,
    size: size,
    cols: cols,
    boardCells: boardCells || null,
    maxPlayers: maxPlayers,
    curPlayer: curPlayer,
    firstMovePos: firstMovePos,
    gameMode: gameMode,
    aiPlayers: Array.from(aiPlayers),
    aiConfigs: aiConfigs || {},
    eliminatedPlayers: Array.from(eliminatedPlayers),
    eliminationInfo: {...eliminationInfo},
    chainStats: chainStats || {},
    maxChainOverall: maxChainOverall ? {...maxChainOverall} : {player:null,length:0},
    gameCount: gameCount || 0,
    historyRecordTotal: historyRecordTotal,
    borderMode: borderMode || 'default',
    capMode: capMode || '4',
    aiAlgorithm: aiAlgorithm || '',
    cheatEnabled: !!cheatEnabled,
    aiDepth: aiDepth || 0,
    colorNames: _colorNames || COLOR_NAMES,
    colors: _playerColors ? normalizePlayerColors(_playerColors, maxPlayers) : null,
    aiCount: (aiPlayers && aiPlayers.size) || 0,
    undoStack: [],
    // 保存回合历史（紧凑格式，用于图表渲染）
    savedHistory: hist.length > 0 ? compactHistory(hist, maxPlayers) : null,
    // 本局已用时间（累计活跃毫秒）。恢复时从这里接着走，
    // 而不是记绝对开局时间戳 —— 那样退出期间的墙钟会被算进本局。
    elapsedMs: Math.round(clockNowMs()),
  };
  const json = JSON.stringify(state);
  let req;
  try{ req=tauriInvoke('save_game_state', {stateJson: json}); }
  catch(e){ req=Promise.reject(e); }
  Promise.resolve(req).catch(e=>logWarn('Save game state failed:', e)).then(function(){
    _stateSaveBusy=false;
    if(_stateSaveDirty){
      _stateSaveDirty=false;
      if(gameMode&&!gameOver&&gameMode!=='lan')saveCurrentGameState();
    }
  });
}
function loadSavedGameState(){
  return tauriInvoke('load_game_state').then(json => {
    if(!json) return null;
    try { return JSON.parse(json); } catch(e) { return null; }
  }).catch(() => null);
}
function clearSavedGameState(){
  _unfinishedHistorySaved = false;
  _stateSaveDirty=false;
  // 清除 localStorage 中的未完成游戏备份
  try {
    localStorage.removeItem('unfinishedGameRecord');
    localStorage.removeItem('unfinishedGameState');
  } catch(e) {}
  tauriInvoke('clear_game_state').catch(e => logWarn('Clear game state failed:', e));
}
// 自动保存：页面隐藏/关闭时保存当前游戏状态
// 标记当前游戏是否已经保存过未完成历史（避免重复保存）
let _unfinishedHistorySaved = false;
function setupAutoSave(){
  if(typeof document !== 'undefined'){
    document.addEventListener('visibilitychange', function(){
      if(document.hidden){
        // 切到后台/锁屏：停表。回来时再接着走，这段时间不该算进本局。
        pauseGameClock();
        if(!gameOver && gameMode && gameMode!=='tutorial' && !_tutorialActive && !_unfinishedHistorySaved){
          _unfinishedHistorySaved = true;
          saveUnfinishedGameHistory();
        }
      }else if(!isPaused && !gameOver && gameMode){
        resumeGameClock();
      }
    });
    window.addEventListener('beforeunload', function(){
      if(!gameOver && gameMode && gameMode!=='tutorial' && !_tutorialActive && !_unfinishedHistorySaved){
        _unfinishedHistorySaved = true;
        saveUnfinishedGameHistory();
      }
    });
  }
}
setupAutoSave();


let selectedPlayerColor = 0;
/* ==================== GAME LOGIC ==================== */
function cap(i,j,s){return 4}
function nbrs(i,j,s){
  let r=[];
  if(i>0)r.push([i-1,j]);if(i<s-1)r.push([i+1,j]);
  if(j>0)r.push([i,j-1]);if(j<s-1)r.push([i,j+1]);
  return r;
}
function nbrs8(i,j,rows,cols){
  let r=[];
  for(let di=-1;di<=1;di++)for(let dj=-1;dj<=1;dj++){
    if(di===0&&dj===0)continue;
    let ni=i+di,nj=j+dj;
    if(ni>=0&&ni<rows&&nj>=0&&nj<cols)r.push([ni,nj]);
  }
  return r;
}
// 创建空棋盘（每格 owner=null、count=0；保留 th 字段以兼容旧历史数据，但不再生成阈值）
// 造棋盘：s 是行数，c 是列数（长方形时不同；不传就按正方形），
// cells 是行位图（'1' 可用 / '0' 空洞），不传就全可用
function mkBoard(s,c,cells){
  const w=c||s;
  return Array.from({length:s},(_,i)=>Array.from({length:w},(_,j)=>{
    const blocked=!!(cells&&cells[i]&&cells[i][j]==='0');
    return {owner:null,count:0,th:undefined,blocked};
  }));
}
function hasPieces(p,b){
  for(let r of b)for(let c of r)if(c.owner===p)return true;
  return false;
}
function nearAny(i,j,b){
  for(let[ni,nj]of nbrs8(i,j,b.length,b[0].length)){if(b[ni][nj].owner!==null)return true}
  return false;
}
const sleep=ms=>new Promise(r=>setTimeout(r,ms));

// 判断是否在首子限制区域内（上下各2格、左右各2格、斜角各1格，共12格）
function isInFirstMoveRestricted(x,y,fx,fy){
  let dx=x-fx, dy=y-fy;
  if(dx===2&&dy===0)return true;
  if(dx===-2&&dy===0)return true;
  if(dx===1&&dy>=-1&&dy<=1)return true;
  if(dx===-1&&dy>=-1&&dy<=1)return true;
  if(dx===0&&dy>=-2&&dy<=2&&!(dx===0&&dy===0))return true;
  return false;
}
// 检查 (x,y) 是否在棋盘上任何已有棋子周围的12格限制区内
// 尺寸直接从棋盘推导，长方形也不用改调用方
function isInRestrictedZone(x,y,b){
  for(let i=0;i<b.length;i++)for(let j=0;j<b[i].length;j++){
    if(b[i][j].owner!==null&&isInFirstMoveRestricted(x,y,i,j))return true;
  }
  return false;
}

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
  for(const b of list){
    if(!b)continue;
    const v=validateBeShape(b);
    if(!v)continue;
    out.push({
      id:b.id||('b'+Math.random().toString(36).slice(2,9)),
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

/* ==================== RENDER ==================== */
// 棋盘状态缓存，用于增量更新
let _boardCache=null;
let _lastRenderPlayer=-1;

function clearBoardDOM(){
  // 强制清空棋盘 DOM（用于游戏结束/重开时确保画面刷新）
  const bd=document.getElementById('board');
  if(bd){
    bd.replaceChildren();
    void bd.offsetHeight;
    void document.body.offsetHeight;
  }
  cells=[];
  _boardCache=null;
}

/* ═══ 视觉特效辅助函数 ═══ */
// 特效挂到独立 fixed 层，避免棋盘格子重绘（innerHTML='' / DOM 重建）清掉动画
function getFxLayer(){
  let l=document.getElementById('fxLayer');
  if(!l){
    l=document.createElement('div');l.id='fxLayer';
    l.style.cssText='position:fixed;inset:0;pointer-events:none;z-index:60;overflow:hidden';
    document.body.appendChild(l);
  }
  return l;
}
function addRipple(el){
  if(!el)return;
  const rect=el.getBoundingClientRect();
  const rip=document.createElement('div');rip.className='ripple';
  rip.style.cssText=`position:absolute;left:${rect.left}px;top:${rect.top}px;width:${rect.width}px;height:${rect.height}px`;
  getFxLayer().appendChild(rip);
  setTimeout(()=>rip.remove(),600);
}
function addShockwave(el,color){
  if(!el)return;
  const rect=el.getBoundingClientRect();
  const sw=document.createElement('div');sw.className='shockwave';
  sw.style.borderColor=color||'rgba(255,255,255,.5)';
  sw.style.cssText=`position:absolute;left:${rect.left-8}px;top:${rect.top-8}px;width:${rect.width+16}px;height:${rect.height+16}px;border:2px solid ${color||'rgba(255,255,255,.5)'}`;
  getFxLayer().appendChild(sw);
  setTimeout(()=>sw.remove(),600);
}
function addParticles(el,color,count){
  if(!el)return;
  const rect=el.getBoundingClientRect();
  const fx=getFxLayer();
  const cx=rect.left+rect.width/2,cy=rect.top+rect.height/2;
  for(let i=0;i<(count||6);i++){
    const p=document.createElement('div');p.className='particle';
    const angle=Math.random()*Math.PI*2;
    const dist=30+Math.random()*50;
    p.style.cssText=`position:absolute;left:${cx}px;top:${cy}px;background:${color||'rgba(255,255,255,.7)'};--dx:${Math.cos(angle)*dist}px;--dy:${Math.sin(angle)*dist}px`;
    fx.appendChild(p);
    setTimeout(()=>p.remove(),700);
  }
}
// ── 键盘棋盘导航（roving tabindex）──
// 只有键盘焦点所在格 tabindex=0，其余 -1；方向键移动焦点，Enter/Space 落子。
// 落子复用 handleClick 的守卫（AI 思考 / 暂停 / 动画中不响应）。
let _kbPos={i:0,j:0};
let _kbBound=false;

function ensureBoardKeyboard(){
  const bd=document.getElementById('board');
  if(!bd||_kbBound)return;
  _kbBound=true;
  bd.addEventListener('keydown',e=>{
    const dirs={ArrowUp:[-1,0],ArrowDown:[1,0],ArrowLeft:[0,-1],ArrowRight:[0,1]};
    const d=dirs[e.key];
    if(d){
      e.preventDefault();
      kbMoveFocus(_kbPos.i+d[0],_kbPos.j+d[1]);
      return;
    }
    if(e.key==='Enter'||e.key===' '||e.key==='Spacebar'){
      e.preventDefault();
      handleClick(_kbPos.i,_kbPos.j);
    }
  });
  // 鼠标/触摸点选后同步键盘位置，避免下一次方向键从旧位置跳走
  bd.addEventListener('focusin',e=>{
    const t=e.target;
    if(t&&t.dataset&&t.dataset.i!==undefined)_kbPos={i:+t.dataset.i,j:+t.dataset.j};
  });
}

function kbMoveFocus(i,j){
  i=Math.max(0,Math.min(size-1,i));
  j=Math.max(0,Math.min(cols-1,j));
  if(i===_kbPos.i&&j===_kbPos.j)return;
  const prev=cells[_kbPos.i]&&cells[_kbPos.i][_kbPos.j];
  if(prev)prev.setAttribute('tabindex','-1');
  _kbPos={i,j};
  const el=cells[i]&&cells[i][j];
  if(el){el.setAttribute('tabindex','0');el.focus();}
}

// 棋盘容器（.board-wrap）在 CSS 里是正方形固定尺寸，长方形棋盘会把格子拉长。
// 按行列比算出真实宽高，在可用区域内取最大；竖长方形也不会撑出屏幕。
function applyBoardAspect(wrap,rows,cols,maxSide){
  if(!wrap||!rows||!cols)return;
  const maxW=Math.min(window.innerWidth*0.88,maxSide);
  const maxH=Math.min(window.innerHeight*0.62,maxSide);
  const ar=cols/rows;
  let w=maxW,h=w/ar;
  if(h>maxH){h=maxH;w=h*ar;}
  wrap.style.width=w+'px';
  wrap.style.height=h+'px';
  wrap.style.aspectRatio=cols+' / '+rows;
}

function renderBoard(force,popX,popY){
  let bd=document.getElementById('board');
  bd.setAttribute('role','grid');
  bd.setAttribute('aria-label','棋盘');
  ensureBoardKeyboard();
  if(force||cells.length!==size||(cells.length&&cells[0].length!==cols)){
    bd.replaceChildren();
    void bd.offsetHeight;
    bd.style.gridTemplateColumns=`repeat(${cols},1fr)`;
    applyBoardAspect(bd.parentElement, size, cols, 440);
    // 棋盘尺寸可能变了，先把键盘焦点钳到新范围内
    _kbPos.i=Math.min(_kbPos.i,size-1);
    _kbPos.j=Math.min(_kbPos.j,cols-1);
    cells=[];
    for(let i=0;i<size;i++){
      let row=[];
      for(let j=0;j<cols;j++){
        let el=document.createElement('div');
        const blocked=board[i]&&board[i][j]&&board[i][j].blocked;
        el.className='cell'+(blocked?' blocked':'');
        el.setAttribute('role','gridcell');
        el.dataset.i=i;el.dataset.j=j;
        el.setAttribute('tabindex',(_kbPos.i===i&&_kbPos.j===j)?'0':'-1');
        const posLabel = `第${i+1}行第${j+1}列`;
        el.setAttribute('aria-label', `${posLabel}，空位`);
        el.onclick=()=>handleClick(i,j);
        bd.appendChild(el);row.push(el);
      }
      cells.push(row);
    }
    void bd.offsetHeight;
    void document.body.offsetHeight;
    _boardCache=null;
  }
  for(let i=0;i<size;i++)for(let j=0;j<cols;j++){
    let el=cells[i][j],d=board[i][j];
    if(d.blocked){   // 空洞：不画棋子，也不参与状态对比
      el.className='cell blocked';
      el.innerHTML='';
      el.setAttribute('aria-label','不可用');
      continue;
    }
    let prev=_boardCache?.[i]?.[j];
    // 更新 aria-label（仅当格子状态变化时）
    const posLabel = `第${i+1}行第${j+1}列`;
    if(force||!prev||prev.owner!==d.owner||prev.count!==d.count){
      if(d.owner!==null){
        el.setAttribute('aria-label', `${posLabel}，玩家${d.owner+1}的${d.count}级棋子`);
      }else{
        el.setAttribute('aria-label', `${posLabel}，空位`);
      }
    }
    // 只有变化或有动画时才更新
    if(force||!prev||prev.owner!==d.owner||prev.count!==d.count||_lastRenderPlayer!==curPlayer){
      el.innerHTML='';
      if(d.owner!==null){
        const pc=playerColor(d.owner);
        if(d.owner===curPlayer){
          let bg=document.createElement('div');bg.className='bg p'+d.owner;
          bg.style.background=pc;
          el.appendChild(bg);
        }
        let p=document.createElement('div');p.className='piece p'+d.owner;
        p.style.background=pc;
        el.appendChild(p);
        drawDots(p,d.count);
        if(popX!==undefined&&i===popX&&j===popY)p.classList.add('pop');
      }
    }
  }
  // 缓存当前状态（curPlayer 全局一致，不逐格存储以节省内存）
  _boardCache=board.map(row=>row.map(c=>({owner:c.owner,count:c.count})));
  _lastRenderPlayer=curPlayer;
}
function drawDots(p,n){
  let cx=50,cy=50,r=30;
  if(n===1)addDot(p,cx,cy);
  else if(n===2){addDot(p,cx-20,cy);addDot(p,cx+20,cy)}
  else if(n===3){let h=Math.sqrt(3)/2;addDot(p,cx,cy-r*h/2);addDot(p,cx-r/2,cy+r*h/2);addDot(p,cx+r/2,cy+r*h/2)}
  else{addDot(p,34,34);addDot(p,66,34);addDot(p,34,66);addDot(p,66,66)}
}
function addDot(p,x,y){let d=document.createElement('div');d.className='dot';d.style.left=x+'%';d.style.top=y+'%';p.appendChild(d)}
// 当前是否为亮色主题（手动亮色，或跟随系统且系统为亮色）
function isLightTheme(){
  const t=(appSettings&&appSettings.theme)||'system';
  return t==='light'||(t==='system'&&window.matchMedia('(prefers-color-scheme: light)').matches);
}
function setBg(pl){
  // 外观设置：关闭「游戏内背景跟随玩家色」时清掉内联背景，回到主题背景
  if(appSettings&&appSettings.bgFollow===false){document.body.style.background='';return;}
  let h=playerColor(pl);
  if(!h||typeof h!=='string'||h.length!==7)return;  // 防御无效玩家索引：不设置背景，避免残留旧色
  let r=parseInt(h.substr(1,2),16),g=parseInt(h.substr(3,2),16),b=parseInt(h.substr(5,2),16);
  if(isLightTheme()){
    // 亮色主题：向白色混合出浅色氛围背景（避免内联深色背景锁死主题切换）
    const m=0.72;
    r=Math.round(r+(255-r)*m);g=Math.round(g+(255-g)*m);b=Math.round(b+(255-b)*m);
    document.body.style.background=`radial-gradient(ellipse 80% 50% at 50% -20%, rgba(240,179,75,.10) 0%, transparent 70%),radial-gradient(ellipse 60% 40% at 80% 100%, rgba(95,195,195,.08) 0%, transparent 70%),rgb(${r},${g},${b})`;
  }else{
    r=Math.round(r*.85);g=Math.round(g*.85);b=Math.round(b*.85);
    document.body.style.background=`radial-gradient(ellipse 80% 50% at 50% -20%, rgba(240,179,75,.04) 0%, transparent 70%),radial-gradient(ellipse 60% 40% at 80% 100%, rgba(95,195,195,.03) 0%, transparent 70%),rgb(${r},${g},${b})`;
  }
}
/// 玩家条上每位玩家当前的显示值，以及据此排序后的玩家顺序。
///
/// 指标可选 ML 评分 / 棋子数 / 点数（游戏配置里选，默认 ML）。
/// 排序是「每轮都按当前值重排」的 —— 局面变了名次就该跟着变，
/// 固定按玩家编号排看不出谁在领先。
function playerBarRanking(){
  const pieces={}, points={}, pointsFor={};
  for(let p=0;p<maxPlayers;p++){ pieces[p]=0; points[p]=0; }
  for(let row of board)for(let c of row){
    if(c.owner!==null){ pieces[c.owner]++; points[c.owner]+=c.count; }
  }
  const hasAny=board.some(r=>r.some(c=>c.owner!==null));
  const metric=playerBarMetric||'ml';
  // ML 评分可能是异步算的、也可能还没到 —— 缺就整体退回棋子数。
  // 不能只对个别玩家退回：评分量级（±几十）和棋子数（0~361）混在一起排，
  // 会让「评分缺失的那个人」被判成遥遥领先。
  const ml=Array.isArray(_liveRating)?_liveRating:null;
  const mlReady=!!(ml&&ml.length>=maxPlayers&&
    Array.prototype.every.call(ml.slice(0,maxPlayers),v=>typeof v==='number'&&isFinite(v)));
  const useMl=(metric==='ml'&&mlReady);
  const valueOf=(p)=>{
    if(useMl) return ml[p];
    if(metric==='points') return points[p];
    return pieces[p];
  };
  const order=[];
  for(let p=0;p<maxPlayers;p++)order.push(p);
  order.sort(function(a,b){
    const ea=hasAny&&pieces[a]===0, eb=hasAny&&pieces[b]===0;
    // 已淘汰的沉底，且彼此之间保持原编号顺序
    if(ea!==eb) return ea?1:-1;
    if(ea&&eb) return a-b;
    const va=valueOf(a), vb=valueOf(b);
    if(va!==vb) return vb-va;
    return a-b;
  });
  return {order, pieces, points, valueOf, useMl, metric, hasAny};
}

/// 轮到 AI（或对局已结束）时隐藏「💡 建议」——那个按钮只对人类回合有意义
function updateAiHelpBtn(){
  const btn=document.getElementById('aiHelpBtn');
  if(!btn)return;
  const show=typeof board!=='undefined'&&!!board&&board.length>0&&!gameOver&&!aiPlayers.has(curPlayer);
  btn.style.display=show?'inline-block':'none';
}

function renderPlayerBar(){
  let el=document.getElementById('playerBar');el.innerHTML='';
  const rk=playerBarRanking();
  const cnt=rk.pieces;
  for(const p of rk.order){
    let t=document.createElement('span');t.className='player-tag';
    if(p===curPlayer)t.classList.add('active');
    let alive=cnt[p]>0;
    if(!alive&&rk.hasAny)t.classList.add('elim');
    t.style.background=playerSoftColor(p);
    t.style.color=playerColor(p);
    let label=(_colorNames&&_colorNames[p])||(aiPlayers.has(p)?`AI ${p+1}`:`玩家 ${p+1}`);
    // 名字可能来自局域网对端，只用 textContent 插入
    t.textContent=label+' ';
    let cntEl=document.createElement('span');
    cntEl.className='cnt';
    const v=rk.valueOf(p);
    // ML 评分带正负，直接显示原值；棋子/点数本来就是非负计数
    cntEl.textContent=(rk.metric==='ml'&&rk.useMl&&v>0)?('+'+v):String(v);
    t.appendChild(cntEl);
    t.title=rk.metric==='ml'?(rk.useMl?'ML 场面分':'棋子数（评分未就绪）')
      :(rk.metric==='points'?'点数':'棋子数');
    t.style.cursor=gameMode==='lan'?'default':'pointer';
    if(gameMode!=='lan')t.onclick=function(e){e.stopPropagation();openInGamePlayerConfig(p)};
    el.appendChild(t);
  }
  // 回合计数：historyRecordTotal 不受溢出裁剪影响；初始快照不算一步。
  let tc=document.createElement('span');
  tc.className='player-tag turn-tag';
  tc.textContent='第 '+Math.max(0,historyRecordTotal-1)+' 步';
  el.appendChild(tc);
  updateAiHelpBtn();
  updateCheatBtn();
}
function cloneBoard(b){
  // blocked 必须一起拷：不规则棋盘悔棋后要是丢了，洞就没了
  return b.map(row=>row.map(c=>({owner:c.owner,count:c.count,blocked:c.blocked})));
}

/* ═══════ AI 走法建议（局内手动触发，仅给当前一步） ═══════ */
let fastFinishing=false;    // 一键终局计算中（暂停后台游戏）
function clearAiHint(){
  try{document.querySelectorAll('.ai-hint').forEach(function(el){el.classList.remove('ai-hint')})}catch(e){}
}
// 打开建议弹窗：预填当前玩家 AI 配置（无则用全局默认）
function openAiHelpModal(){
  clearAiHint();
  if(gameOver||isPaused||aiThinking){showMsg('当前状态无法获取建议','error');return;}
  if(!hasPieces(curPlayer,board)){showMsg('当前玩家没有棋子','error');return;}
  const cfg=aiConfigs[curPlayer];
  const alg=(cfg&&cfg.algorithm)||aiAlgorithm||'alphabeta';
  const dep=(cfg&&cfg.depth)||aiDepth||3;
  const curEval=evalKindOf(cfg);
  // 算法按钮
  const btns=document.getElementById('aiHelpAlgBtns');
  if(btns){
    btns.querySelectorAll('.am-btn').forEach(function(b){
      const on=b.dataset.value===alg;
      b.classList.toggle('selected',on);
      b.onclick=function(){
        btns.querySelectorAll('.am-btn').forEach(function(x){x.classList.remove('selected')});
        this.classList.add('selected');
        updateAiHelpRows();
      };
    });
  }
  document.getElementById('aiHelpDepthValue').textContent=String(Math.max(1,Math.min(10,dep)));
  document.getElementById('aiHelpDepthDec').onclick=function(){var e=document.getElementById('aiHelpDepthValue');var v=parseInt(e.textContent)||3;if(v>1){v--;e.textContent=v}};
  document.getElementById('aiHelpDepthInc').onclick=function(){var e=document.getElementById('aiHelpDepthValue');var v=parseInt(e.textContent)||3;if(v<10){v++;e.textContent=v}};
  renderEvalToggle(document.getElementById('aiHelpEvalToggle'),curEval);
  updateAiHelpRows();
  openModal('aiHelpModal');
}
// 根据所选算法显示/隐藏深度与评估函数行（strategy 无需深度与评估）
function updateAiHelpRows(){
  const sel=document.querySelector('#aiHelpAlgBtns .am-btn.selected');
  const val=sel?sel.dataset.value:'alphabeta';
  const needDepth=val==='alphabeta'||val==='pvs';
  const needEval=val==='alphabeta'||val==='pvs';
  const dr=document.getElementById('aiHelpDepthRow');if(dr)dr.style.display=needDepth?'block':'none';
  const er=document.getElementById('aiHelpEvalRow');if(er)er.style.display=needEval?'block':'none';
}
function closeAiHelpModal(){closeModal('aiHelpModal')}
// 获取当前一步走法建议：调用引擎，仅高亮推荐落点
async function requestAiSuggestion(){
  closeAiHelpModal();
  clearAiHint();
  if(gameOver||isPaused||aiThinking)return;
  const pid=curPlayer;
  const sel=document.querySelector('#aiHelpAlgBtns .am-btn.selected');
  const alg=sel?sel.dataset.value:'alphabeta';
  const depth=parseInt(document.getElementById('aiHelpDepthValue').textContent)||3;
  const evalKind=readEvalToggle(document.getElementById('aiHelpEvalToggle'),'ml');
  let cmd;
  if(alg==='pvs'){cmd='ai_move_v2';}
  else if(alg==='alphabeta'){cmd='ai_move';}
  else{cmd='ai_move_strategy';}
  const args={
    board:board,size:size,player:pid,depth:depth,
    eliminated:[...eliminatedPlayers],maxPlayers:maxPlayers,
    borderMode:borderMode,capMode:capMode,gameCount:gameCount,firstMovePos:firstMovePos,
    randomScale:10,evalKind:evalKind,capStyle:capStyle
  };
  if(alg==='pvs')args.algorithm=alg;
  try{
    const result=await tauriInvoke(cmd,args);
    if(!result||result.length!==2)return;
    if(gameOver||isPaused||aiThinking)return;
    if(curPlayer!==pid)return;
    const x=result[0],y=result[1];
    clearAiHint();
    if(cells&&cells[x]&&cells[x][y]){
      cells[x][y].classList.add('ai-hint');
      showMsg(`AI 建议落在 ${x+1},${y+1}`,'');
    }
  }catch(e){}
}

/* ═══════ 一键终局（场上只剩 AI 时快速结算） ═══════ */
function allAliveAreAI(){
  let aliveCnt=0;
  for(let p=0;p<maxPlayers;p++){
    if(eliminatedPlayers.has(p))continue;
    aliveCnt++;
    if(!aiPlayers.has(p))return false;
  }
  return aliveCnt>=2;
}
function updateFastFinishBtn(){
  updateAiHelpBtn();
  const btn=document.getElementById('fastFinishBtn');
  if(!btn)return;
  // 联机禁用「一键终局」：它在本机模拟到终局，对端收不到，会直接分叉
  const show=!gameOver&&!fastFinishing&&!animating&&gameMode!=='lan'&&
    allAliveAreAI()&&typeof board!=='undefined'&&board.length>0;
  btn.style.display=show?'inline-block':'none';
}
function showFastFinishOverlay(show){
  const ov=document.getElementById('fastFinishOverlay');
  if(ov)ov.style.display=show?'flex':'none';
}
function confirmFastFinish(){
  if(animating){showMsg('AI 正在落子，等动画结束再试','');return;}
  openModal('fastFinishConfirm');
}
async function fastFinish(){
  if(gameOver||fastFinishing)return;
  if(animating){showMsg('AI 正在落子，等动画结束再试','');return;}
  // 作废正在等待的 AI 回合：否则它返回后会继续改写 board/gameHistory，
  // 造成模拟段和真实段落交错，回放/图表/结算互相对不上。
  _aiTurnToken++;
  fastFinishing=true;
  aiThinking=true;         // 拦截排队的 setTimeout(triggerAI) 与人类点击
  isPaused=true;           // 暂停游戏状态，后台棋盘不再继续
  clearAiHint();
  showFastFinishOverlay(true);
  updateFastFinishBtn();
  // 配置要给「所有未淘汰的 AI」，不能只给已经有棋子的：
  // 还没落首子的 AI 也在场上，模拟里会轮到它，漏配就会退回默认策略
  const alive=[];
  for(let p=0;p<maxPlayers;p++){if(!eliminatedPlayers.has(p))alive.push(p);}
  const cfgArg={};
  for(const p of alive){
    const ac=aiConfigs[p]||{};
    cfgArg[p]={algorithm:ac.algorithm||aiAlgorithm,depth:ac.depth||aiDepth,randomScale:(ac.randomScale??10),evalKind:evalKindOf(ac)};
  }
  const prevEliminated=new Set(eliminatedPlayers);
  const prevRounds=eliminationRounds.map(function(r){return r.slice()});
  const prevElimInfo={...eliminationInfo};
  const prevChainStats=JSON.parse(JSON.stringify(chainStats||{}));
  const prevMaxChain=maxChainOverall?{...maxChainOverall}:{player:null,length:0};
  try{
    const r=await tauriInvoke('simulate_to_end',{
      board:board,size:size,maxPlayers:maxPlayers,
      curPlayer:curPlayer,
      eliminated:[...eliminatedPlayers],
      borderMode:borderMode,
      capMode:capMode,
      // 规则必须与真实落子一致：漏传这两项时 two-one 会在第一次 5 级爆炸处分叉，
      // 回放重算出来的局面和模拟结果对不上
      capStyle:capStyle,
      winCondition:winCondition,
      firstMovePos:firstMovePos,
      gameCount:gameCount,
      // simulate_to_end 在每步落子后判胜；movesPlayedNow() 含初始快照，
      // 这里减 1 才是“开始模拟前真正落下的手数”，与正常对局口径一致。
      movesPlayed:Math.max(0,movesPlayedNow()-1),
      aiConfigs:cfgArg
    });
    board=r.board;
    const simElim=r.eliminatedOrder||[];
    eliminatedPlayers=new Set(simElim);
    // 保留真实落子步骤，追加模拟步骤（带每步落子 mv，供回放使用）
    // rating 由引擎逐步骤同步补算（结算评分曲线要画满整局），必须原样带过来
    const simHist=(r.history||[]).map(function(h){
      const rec={turn:h.turn,snapshot:h.snapshot,mv:h.mv?{x:h.mv[0],y:h.mv[1],player:h.mv[2],seed:h.mv[3]||0}:null,rating:Array.isArray(h.rating)?h.rating:null};
      if(h.finalClear!==undefined&&h.finalClear!==null)rec.finalClear=h.finalClear;
      return rec;
    });
    const baseTurn=gameHistory.length;
    gameHistory=[...gameHistory,...simHist.map(function(h){return {...h,turn:baseTurn+h.turn}})];
    historyRecordTotal+=simHist.length;
    // 保留真实段落已有的连爆/淘汰信息，再合并模拟段；否则结算/图表只统计后半局。
    const mergedChain=prevChainStats;
    for(const [pid,st] of Object.entries(r.chainStats||{})){
      const cur=mergedChain[pid]||{triggered:0,maxChain:0};
      cur.triggered=(cur.triggered||0)+(st.triggered||0);
      cur.maxChain=Math.max(cur.maxChain||0,st.maxChain||0);
      mergedChain[pid]=cur;
    }
    chainStats=mergedChain;
    const simMax=r.maxChain||{player:null,length:0};
    maxChainOverall=simMax.length>prevMaxChain.length?simMax:prevMaxChain;
    eliminationRounds=prevRounds;
    const newElims=simElim.filter(function(p){return !prevEliminated.has(p)});
    if(newElims.length)eliminationRounds.push(newElims);
    eliminationInfo={...prevElimInfo};
    for(const kb of (r.killedBy||[])){
      if(eliminationInfo[kb[0]]===undefined||eliminationInfo[kb[0]]===null)eliminationInfo[kb[0]]=kb[1];
    }
    // 真实段落最后几步的评分可能还在异步队列里；不等它跑完就 flush，
    // 图表会缺掉真实段落末尾的点，看起来和回放/终局结果对不上。
    await waitForRatingIdle();
    gameOver=true;
    isPaused=false;
    aiThinking=false;
    fastFinishing=false;
    renderBoard(true);
    renderPlayerBar();
    showFastFinishOverlay(false);
    showSettlement(r.winner,_colorNames||COLOR_NAMES,gameHistory);
  }catch(e){
    logWarn('simulate_to_end failed:',e);
    isPaused=false;
    aiThinking=false;
    fastFinishing=false;
    showFastFinishOverlay(false);
    showMsg('终局计算失败：'+e,'error');
    updateFastFinishBtn();
    // 刚才被作废的 AI 回合要接回来，否则失败后轮到 AI 会卡住
    if(!gameOver&&aiPlayers.has(curPlayer))setTimeout(()=>triggerAI(),400);
  }
}

// ── AI 思考计时：长考时让用户知道还要等多久 ──
// 计时器自己检测 aiThinking 归零后停表，不必在每个 aiThinking=false 处插桩。
let _aiTimer=null;
function startAiWaitHint(){
  stopAiWaitHint();
  const el=document.getElementById('msg');
  if(!el)return;
  showMsg('AI 思考中…','');            // 只播报这一次
  el.setAttribute('aria-live','off');   // 计时数字静默更新，否则读屏每秒重复播报
  const t0=Date.now();
  _aiTimer=setInterval(()=>{
    if(!aiThinking){stopAiWaitHint();return;}
    el.textContent='AI 思考中… '+((Date.now()-t0)/1000).toFixed(0)+'s';
  },500);
}
function stopAiWaitHint(){
  if(_aiTimer){clearInterval(_aiTimer);_aiTimer=null;}
}

async function triggerAI(){
  if(gameOver||aiThinking||isPaused||animating||fastFinishing)return;
  if(!aiPlayers.has(curPlayer))return;
  // 联机：AI 只在房主那一台设备上算，落子再广播给其他人。
  // 客户端要是也跑一遍，会各自算出不同的着法，棋盘立刻分叉。
  if(gameMode==='lan' && lanRole!=='host')return;
  // AI 首子由玩家放置：AI 无棋子时，由玩家点击落子
  if(!hasPieces(curPlayer,board)){
    const who=(window._colorNames&&window._colorNames[curPlayer])||('AI '+(curPlayer+1));
    if(gameMode==='lan'){
      showMsg('请为 '+who+' 落下首子（房主点任意空位）', 'hint');
    }else{
      showMsg('请为 '+who+' 落下首子，点击空位置', 'hint');
    }
    return;
  }
  const turnToken=++_aiTurnToken;
  saveUndoState();
  aiThinking=true;
  startAiWaitHint();
  updateFastFinishBtn();
  await sleep(50);
  if(turnToken!==_aiTurnToken)return;
  let move;
  // 获取当前 AI 的配置（eve 模式用 per-AI config，其他模式用全局配置）
  let alg = aiConfigs[curPlayer] ? aiConfigs[curPlayer].algorithm : aiAlgorithm;
  let dep = aiConfigs[curPlayer] ? aiConfigs[curPlayer].depth : aiDepth;
  let randomScale = aiConfigs[curPlayer] ? (aiConfigs[curPlayer].randomScale ?? 10) : 10;
  let evalKind = evalKindOf(aiConfigs[curPlayer]);
  // 所有算法统一走 Rust 引擎
  let cmd;
  if(alg==='pvs'){cmd='ai_move_v2';}
  else if(alg==='alphabeta'){cmd='ai_move';}
  else{cmd='ai_move_strategy';}
  const args = {
    board: board,
    size: size,
    player: curPlayer,
    depth: dep,
    eliminated: [...eliminatedPlayers],
    maxPlayers: maxPlayers,
    borderMode: borderMode,
    capMode: capMode,
    gameCount: gameCount,
    firstMovePos: firstMovePos,
    randomScale: randomScale,
    evalKind: evalKind,
    capStyle: capStyle,
  };
  if(alg==='pvs')args.algorithm=alg;
  try {
    const result = await tauriInvoke(cmd, args);
    if(turnToken!==_aiTurnToken)return;
    if (result && result.length === 2) {
      move = [result[0], result[1]];
    }
  } catch(e) {
    if(turnToken!==_aiTurnToken)return;
    logWarn('AI move failed:', e);
  }
  // 缓存 AI 走法到 undo 栈顶，悔棋时直接重放无需重算
  if(undoStack.length>0)undoStack[undoStack.length-1].aiMove=move;
  if(!move){
    showMsg(`${_colorNames?.[curPlayer]||'AI '+(curPlayer+1)} 无合法落子，跳过`,'error');
    aiThinking=false;
    let alive=[];
    for(let p=0;p<maxPlayers;p++){if(!eliminatedPlayers.has(p))alive.push(p);}
    if(alive.length<=1){
      if(alive.length===1){gameOver=true;playGameOver();showSettlement(alive[0],_colorNames||COLOR_NAMES,gameHistory);}
      return;
    }
    let idx=alive.indexOf(curPlayer);
    if(idx<0)idx=0;
    curPlayer=alive[(idx+1)%alive.length];
    renderPlayerBar();setBg(curPlayer);
    updateFastFinishBtn();
    if(aiPlayers.has(curPlayer)&&!gameOver)setTimeout(()=>triggerAI(),400);
    return;
  }
  let[x,y]=move;
  let el=cells[x][y];
  if(el)el.style.background='rgba(255,255,255,.15)';
  await new Promise(r=>setTimeout(r,350));
  if(el)el.style.background='';
  if(turnToken!==_aiTurnToken)return;
  aiThinking=false;
  updateFastFinishBtn();
  let c=board[x][y];
  if(c.owner!==null&&c.owner!==curPlayer){return}
  // AI 落子也显示波纹
  const aiClickEl=cells?.[x]?.[y];
  if(aiClickEl)addRipple(aiClickEl);
  playClick();
  const rndSeed=(Math.floor(Math.random()*0x7fffffff))>>>0;
  let elim, killedBy, engWinner=null;
  try {
    let result=await tauriInvoke('process_move',{
      board:board,size:size,x:x,y:y,
      player:curPlayer,maxPlayers:maxPlayers,
      borderMode:borderMode,
      capMode:capMode,
      capStyle:capStyle,
      winCondition:winCondition,
      movesPlayed:movesPlayedNow(),
      seed:rndSeed
    });
    elim=await processClick(board,size,x,y,curPlayer,'explode',playerColor(curPlayer),result);
    board=result.board;
    killedBy=result.killedBy;
    elim=result.eliminated||[];
    engWinner=winnerFromEngine(result);
  }catch(e){
    elim=await processClick(board,size,x,y,curPlayer,'explode',playerColor(curPlayer));
  }
  handleEliminations(elim, killedBy, curPlayer);
  recordHistory({x:x,y:y,player:curPlayer,seed:rndSeed});
  // 联机：AI 的落子也要广播，否则其他端的棋盘停在这一步。
  // curPlayer 还没推进，正好是 AI 的座位号；seed 由房主生成后原样下发。
  if(gameMode==='lan'&&lanRole==='host')lanSendMove(x,y,rndSeed);
  renderBoard(true);
  let alive=[];
  for(let p=0;p<maxPlayers;p++){
    if(eliminatedPlayers.has(p))continue;
    alive.push(p);
  }
  // 引擎已按 winCondition 判过：棋子/点数碾压时场上还有别人的棋子
  if(engWinner!==null||alive.length<=1){
    gameOver=true;
    playGameOver();
    showSettlement(engWinner!==null?engWinner:alive[0],_colorNames||COLOR_NAMES,gameHistory);
    return;
  }
  let idx=alive.indexOf(curPlayer);
  if(idx<0)idx=0;
  curPlayer=alive[(idx+1)%alive.length];
  renderPlayerBar();
  setBg(curPlayer);
  updateFastFinishBtn();
  if(aiPlayers.has(curPlayer)&&!gameOver)setTimeout(()=>triggerAI(),400);
}

/* ==================== LOCAL GAME ==================== */




// ─── 评估函数选择 ───
// 三种常驻选项：ML 模型 / 点数 / 棋子数。「手写规则」只在当前配置本来就是
// 手写时作为第 4 项出现 —— 旧存档里的手写 AI 不会被悄悄改成别的评估。
const EVAL_LABELS={ml:'ML 模型',points:'点数',pieces:'棋子数',handcraft:'手写规则'};
const EVAL_BASE=['ml','points','pieces'];
/** 从 AI 配置读评估函数（兼容只有 useMlEval 的旧配置 / 联机对端传来的旧格式） */
function evalKindOf(cfg){
  if(cfg&&typeof cfg.evalKind==='string'&&EVAL_LABELS[cfg.evalKind])return cfg.evalKind;
  return (cfg&&cfg.useMlEval===false)?'handcraft':'ml';
}
/** 写回评估函数：同时维护 useMlEval，旧代码与旧存档继续能用 */
function applyEvalKind(cfg,kind){
  if(!cfg)return;
  cfg.evalKind=kind;
  cfg.useMlEval=(kind==='ml');
}
/** 评估函数按钮组：按当前值渲染（手写只在需要时出现） */
function renderEvalToggle(box,current){
  if(!box)return;
  box.innerHTML='';
  const kinds=EVAL_BASE.slice();
  if(current==='handcraft')kinds.push('handcraft');
  for(const k of kinds){
    const b=document.createElement('button');
    b.type='button';b.className='tg-btn'+(k===current?' selected':'');
    b.dataset.value=k;b.textContent=EVAL_LABELS[k];
    b.onclick=function(){
      box.querySelectorAll('.tg-btn').forEach(function(x){x.classList.remove('selected')});
      this.classList.add('selected');
    };
    box.appendChild(b);
  }
}
/** 读按钮组当前选中的评估函数 */
function readEvalToggle(box,fallback){
  const sel=box?box.querySelector('.tg-btn.selected'):null;
  const v=sel?sel.dataset.value:'';
  return EVAL_LABELS[v]?v:(fallback||'ml');
}
/** 排名卡/详情里显示的评估函数名 */
function evalKindLabel(cfg){
  const k=evalKindOf(cfg);
  return k==='handcraft'?'手写评估':(k==='ml'?'ML评估':(k==='points'?'点数评估':'棋子数评估'));
}



function togglePause(){
  if(gameOver)return;
  if(gameMode==='lan'){showMsg('局域网对局不能暂停','');return;}
  isPaused=!isPaused;
  // 暂停期间不计入本局用时；继续时从此刻接着走
  if(isPaused)pauseGameClock(); else resumeGameClock();
  let btn=document.getElementById('pauseBtn');
  if(isPaused){
    btn.textContent='▶ 继续';
    showPauseOverlay();
  } else {
    btn.textContent='暂停';
    hidePauseOverlay();
    updateUndoBtn();
  }
}
async function showPauseOverlay(){
  let overlay=document.getElementById('pauseOverlay');
  // 先放加载占位，避免面板以空内容（深色背景）闪一下黑，
  // 数据（排名+图表）就绪后再替换
  let ps0=document.getElementById('pauseStats');
  let pc0=document.getElementById('pauseCharts');
  if(ps0)ps0.innerHTML='<div style="text-align:center;color:var(--dim);font-size:.82rem;padding:24px 0">正在加载统计…</div>';
  if(pc0)pc0.innerHTML='';
  overlay.style.display='flex';

  // 追加快照：从板面实时状态
  let liveSnap={};
  for(let p=0;p<maxPlayers;p++){
    let pieces=0,points=0;
    for(let r of board)for(let c of r)if(c.owner===p){pieces++;points+=c.count}
    liveSnap[p]={pieces,points};
  }
  let lastSnap=gameHistory.length>0?gameHistory[gameHistory.length-1].snapshot:{};
  let stale=false;
  for(let p=0;p<maxPlayers;p++){
    let old=lastSnap[String(p)],cur=liveSnap[String(p)];
    if(!old||old.pieces!==cur.pieces||old.points!==cur.points){stale=true;break}
  }
  if(stale||gameHistory.length===0){
    gameHistory.push({turn:gameHistory.length,snapshot:liveSnap});
  }

  // 刷盘获取完整历史
  const fullHistory=await flushAndGetFullHistory();

  // 排名列表
  let statsGrid=document.getElementById('pauseStats');
  statsGrid.innerHTML='';
  // 添加排名标题
  let rankTitle=document.createElement('h4');
  rankTitle.style.cssText='margin:0 0 6px 0;font-size:.85rem;color:var(--text);text-align:center';
  rankTitle.textContent='当前排名';
  // 暂停时用当前累计值（时钟已在此刻停表）
  appendDurationLine(statsGrid, clockNowMs());
  statsGrid.appendChild(rankTitle);
  renderRankingList(statsGrid, board, maxPlayers, eliminatedPlayers, _colorNames||COLOR_NAMES, aiConfigs, null, chainStats, fullHistory, null, null, curPlayer, null, eliminationRounds, null, _playerColors);
  // 图表区域
  let chartArea=document.getElementById('pauseCharts');
  chartArea.innerHTML='';
  renderGameCharts(chartArea,fullHistory,{
    colorNames:_colorNames||COLOR_NAMES,colors:normalizePlayerColors(_playerColors,maxPlayers),eliminated:eliminatedPlayers,
    _noBack:true,_noGrid:true
  });
  // 图表额外放进 chartArea（因为 pauseOverlay 布局分 stats 和 charts 两个容器）
  // 移动图表到 chartArea
  let chartBoxes=statsGrid.querySelectorAll('.chart-box');
  chartBoxes.forEach(b=>chartArea.appendChild(b));
  // 被动监听：ResizeObserver 替代 requestAnimationFrame 轮询
  chartBoxes.forEach(b=>{
    let cv=b.querySelector('canvas');
    if(cv&&cv.id&&_chartCtx[cv.id]){
      let ro=new ResizeObserver(()=>{
        let r=cv.getBoundingClientRect();
        if(r.width>0&&r.height>0){
          drawLineChart(cv,_chartCtx[cv.id].history,_chartCtx[cv.id].colorNames,_chartCtx[cv.id].colors,_chartCtx[cv.id].valueKey);
          ro.disconnect();
        }
      });
      ro.observe(cv);
    }
  });
}
/* ═══ 悔棋 ═══ */
function saveUndoState(){
  undoStack.push({
    board: cloneBoard(board),
    curPlayer: curPlayer,
    firstMovePos: firstMovePos,
    eliminatedPlayers: new Set(eliminatedPlayers),
    eliminationInfo: {...eliminationInfo},
    eliminationRounds: eliminationRounds.slice(),
    chainStats: JSON.parse(JSON.stringify(chainStats)),
    maxChainOverall: {...maxChainOverall},
    aiMove: null,  // AI 缓存走法，悔棋时无需重算
  });
  // 最多保留 50 步防止内存溢出
  if(undoStack.length>50)undoStack.shift();
  updateUndoBtn();
}
function undoLastMove(){
  if(gameMode==='lan'){showMsg('局域网对局不能悔棋','');return;}
  if(undoStack.length===0||gameOver||aiThinking||animating)return;

  // 悔棋一步就退到「上一位真人落子之前」。
  // 每项 undoStack 记录的是落子前的局面 + 该步的落子者（curPlayer）：
  // 如果弹出那一步是 AI 走的，说明退回去之后还是 AI 在等它自己落子，
  // 玩家会看到 AI 立刻又走一遍，等于没悔。所以继续往前退，直到轮到的
  // 是真人。整局没有真人（AI 斗蛐蛐）时只退一步 —— 否则会一路退到开局。
  let hasHuman=false;
  for(let p=0;p<maxPlayers;p++){ if(!aiPlayers.has(p)){ hasHuman=true; break; } }

  let state=undoStack.pop();
  let steps=1;
  if(hasHuman){
    while(state&&aiPlayers.has(state.curPlayer)&&undoStack.length>0){
      state=undoStack.pop();
      steps++;
    }
  }
  if(!state)return;

  board=state.board;
  curPlayer=state.curPlayer;
  firstMovePos=state.firstMovePos;
  eliminatedPlayers=state.eliminatedPlayers;
  eliminationInfo=state.eliminationInfo||{};
  eliminationRounds=state.eliminationRounds||[];
  chainStats=state.chainStats;
  maxChainOverall=state.maxChainOverall;
  // 移除 gameHistory 最后一条
  if(gameHistory.length>0)gameHistory.pop();
  renderBoard(true);
  renderPlayerBar();
  setBg(curPlayer);
  updateFastFinishBtn();
  updateUndoBtn();
  showMsg(steps>1?('已撤销 '+steps+' 步（退回到你的回合）'):'已撤销上一步','');
  // 如果当前轮到 AI 且有缓存走法，直接重放无需重算
  if(aiPlayers.has(curPlayer)&&!gameOver&&state.aiMove){
    replayAiMove(state.aiMove);
    return;
  }
  // 如果当前轮到 AI（无缓存），触发 AI
  if(aiPlayers.has(curPlayer)&&!gameOver)setTimeout(()=>triggerAI(),300);
}

/** 重放缓存 AI 走法（直接应用，节约 Rust 计算开销） */
async function replayAiMove(move){
  if(!move||move.length!==2)return;
  // 给用户反应时间，看清悔棋后的局面
  await sleep(300);
  let[x,y]=move;
  let el=cells?.[x]?.[y];
  if(el)addRipple(el);
  playClick();
  const rndSeed=(Math.floor(Math.random()*0x7fffffff))>>>0;
  let elim, killedBy, engWinner=null;
  try {
    let result=await tauriInvoke('process_move',{
      board:board,size:size,x:x,y:y,
      player:curPlayer,maxPlayers:maxPlayers,
      borderMode:borderMode,
      capMode:capMode,
      capStyle:capStyle,
      winCondition:winCondition,
      movesPlayed:movesPlayedNow(),
      seed:rndSeed
    });
    elim=await processClick(board,size,x,y,curPlayer,null,playerColor(curPlayer),result);
    board=result.board;
    killedBy=result.killedBy;
    elim=result.eliminated||[];
    engWinner=winnerFromEngine(result);
  }catch(e){
    elim=await processClick(board,size,x,y,curPlayer,null,playerColor(curPlayer));
  }
  handleEliminations(elim, killedBy, curPlayer);
  recordHistory({x:x,y:y,player:curPlayer,seed:rndSeed});
  renderBoard(true);
  let alive=[];
  for(let p=0;p<maxPlayers;p++){
    if(eliminatedPlayers.has(p))continue;
    alive.push(p);
  }
  // 引擎已按 winCondition 判过：棋子/点数碾压时场上还有别人的棋子
  if(engWinner!==null||alive.length<=1){
    gameOver=true;
    playGameOver();
    showSettlement(engWinner!==null?engWinner:alive[0],_colorNames||COLOR_NAMES,gameHistory);
    return;
  }
  let idx=alive.indexOf(curPlayer);
  if(idx<0)idx=0;
  curPlayer=alive[(idx+1)%alive.length];
  renderPlayerBar();
  setBg(curPlayer);
  updateFastFinishBtn();
  if(aiPlayers.has(curPlayer)&&!gameOver)setTimeout(()=>triggerAI(),400);
}
function updateUndoBtn(){
  let btn=document.getElementById('undoBtn');
  if(btn)btn.disabled=undoStack.length===0||gameOver||aiThinking;
}
function hidePauseOverlay(){
  let overlay=document.getElementById('pauseOverlay');
  overlay.style.display='none';
  // 清理图表 DOM 释放内存
  document.getElementById('pauseStats').innerHTML='';
  document.getElementById('pauseCharts').innerHTML='';
  // 回收 Canvas 资源
  ['pauseChartPieces','pauseChartPoints'].forEach(id=>{
    let el=document.getElementById(id);
    if(el){el.width=0;el.height=0}
  });
}
function resumeGame(){
  isPaused=false;
  resumeGameClock();   // 暂停期间的时间不算进本局
  document.getElementById('pauseBtn').textContent='暂停';
  hidePauseOverlay();
  updateUndoBtn();
  // 如果是 AI 回合，继续触发 AI
  if(aiPlayers.has(curPlayer)&&!gameOver)setTimeout(()=>triggerAI(),300);
}
async function endGameNow(){
  // 关闭暂停覆盖层
  hidePauseOverlay();
  isPaused=false;
  clearSavedGameState();
  if(gameOver){
    exitGame();
    return;
  }
  // 统计存活人数
  let survivorCount = 0;
  for(let p=0;p<maxPlayers;p++){
    if(!eliminatedPlayers.has(p) && hasPieces(p, board)){
      survivorCount++;
    }
  }
  if(survivorCount >= 2){
    // 2+ 存活 → 保存未完成记录，退回主菜单
    await saveUnfinishedGameHistory();
    gameOver = true;
    exitGame();
    return;
  }
  // 仅 1 人存活 → 正常结束，结算
  gameOver=true;
  updateUndoBtn();
  let bestP = 0, bestCnt = -1;
  for(let p=0;p<maxPlayers;p++){
    if(eliminatedPlayers.has(p))continue;
    let cnt=0;
    for(let r of board)for(let c of r)if(c.owner===p)cnt++;
    if(cnt>bestCnt){bestCnt=cnt;bestP=p}
  }
  recordHistory();
  playGameOver();
  const fullHistory = await flushAndGetFullHistory();
  showSettlement(bestCnt>0?bestP:null, _colorNames||COLOR_NAMES, fullHistory);
}

async function animateBoardDiff(oldBoard, newBoard, sz){
  // 对比老棋盘和新棋盘，找出变化的格子逐个展示爆炸动画
  let changed=[];
  for(let i=0;i<sz;i++)for(let j=0;j<sz;j++){
    let o=oldBoard[i][j],n=newBoard[i][j];
    if(o.owner!==null&&(n.owner===null||n.count<o.count||n.owner!==o.owner)){
      changed.push([i,j]);
    }
  }
  if(changed.length===0){renderBoard(true);return}
  for(let[cx,cy]of changed){
    renderBoard(true);
    let el=cells?.[cx]?.[cy];
    if(el)el.classList.add('explode');
    await sleep(180);
    if(el)el.classList.remove('explode');
  }
  renderBoard(true);
}

async function localClick(x,y,seedOverride){
  if(gameOver||aiThinking||isPaused||animating)return;
  // seedOverride 非空 = 这一手来自局域网对端（含房主算好的 AI 落子）。
  // 远端来的落子已经由发起端判定过合法性，这里不能再按「轮到 AI 就挡」处理，
  // 否则客户端会把房主发来的 AI 着法静默吞掉，棋盘从此停在原地。
  const fromRemote = seedOverride != null;
  // AI 首子由玩家放置：轮到 AI 且 AI 无棋子时，人类可点击为空 AI 放置首子
  if(!fromRemote && aiPlayers.has(curPlayer) && hasPieces(curPlayer,board)){
    showMsg('轮到 AI 思考，请等待', '');
    return;
  }
  if(aiPlayers.has(curPlayer) && !hasPieces(curPlayer,board)){
    // AI 无棋子：人类点击为空 AI 放置首子
    let c=board[x][y];
    if(c.owner!==null){showMsg('该位置已有棋子','');return}
    if(isInRestrictedZone(x,y,board)){
      showMsg('这里离已有棋子太近，换个位置','');return
    }
    saveUndoState();
    playClick();
    const clickEl=cells?.[x]?.[y];
    if(clickEl)addRipple(clickEl);
    // 联机下这一手可能来自远端：必须沿用对端的 seed，否则两端的爆炸随机不同
    const rndSeed=seedOverride!=null?seedOverride:((Math.floor(Math.random()*0x7fffffff))>>>0);
    let elim, killedBy, engWinner=null;
    try {
      let result=await tauriInvoke('process_move',{
        board:board,size:size,x:x,y:y,
        player:curPlayer,maxPlayers:maxPlayers,
        borderMode:borderMode,
        capMode:capMode,
        capStyle:capStyle,
        winCondition:winCondition,
        movesPlayed:movesPlayedNow(),
        seed:rndSeed
      });
      elim=await processClick(board,size,x,y,curPlayer,'explode',playerColor(curPlayer),result);
      board=result.board;
      killedBy=result.killedBy;
      elim=result.eliminated||[];
      engWinner=winnerFromEngine(result);
    }catch(e){
      elim=await processClick(board,size,x,y,curPlayer,'explode',playerColor(curPlayer));
    }
    handleEliminations(elim, killedBy, curPlayer);
    recordHistory({x:x,y:y,player:curPlayer,seed:rndSeed});
    // 联机：给 AI 放首子这一手也要广播；远端来的（seedOverride 非空）不再回发
    if(gameMode==='lan'&&lanRole==='host'&&seedOverride==null)lanSendMove(x,y,rndSeed);
    renderBoard(true);
    let alive=[];
    for(let p=0;p<maxPlayers;p++){
      if(eliminatedPlayers.has(p))continue;
      alive.push(p);
    }
    // 引擎已按 winCondition 判过：棋子/点数碾压时场上还有别人的棋子
    if(engWinner!==null||alive.length<=1){
      gameOver=true;
      playGameOver();
      showSettlement(engWinner!==null?engWinner:alive[0],_colorNames||COLOR_NAMES,gameHistory);
      return;
    }
    let idx=alive.indexOf(curPlayer);
    if(idx<0)idx=0;
    curPlayer=alive[(idx+1)%alive.length];
    renderPlayerBar();
    setBg(curPlayer);
    updateFastFinishBtn();
    if(aiPlayers.has(curPlayer)&&!gameOver)setTimeout(()=>triggerAI(),400);
    return;
  }
  saveUndoState();
  let c=board[x][y];
  let mine=hasPieces(curPlayer,board);
  if(mine){
    if(c.owner!==curPlayer){showMsg('只能点击自己的棋子','');return}
  }else{
    if(c.owner!==null){showMsg('不能抢占别人的格子','');return}
    if(isInRestrictedZone(x,y,board)){
      showMsg('这里离已有棋子太近，换个位置','');return
    }
  }
  playClick();
  // 落子波纹视觉反馈
  const clickEl=cells?.[x]?.[y];
  if(clickEl)addRipple(clickEl);
  const rndSeed=seedOverride!=null?seedOverride:((Math.floor(Math.random()*0x7fffffff))>>>0);
  let elim, killedBy, engWinner=null;
  try {
    let result=await tauriInvoke('process_move',{
      board:board,size:size,x:x,y:y,
      player:curPlayer,maxPlayers:maxPlayers,
      borderMode:borderMode,
      capMode:capMode,
      capStyle:capStyle,
      winCondition:winCondition,
      movesPlayed:movesPlayedNow(),
      seed:rndSeed
    });
    elim=await processClick(board,size,x,y,curPlayer,'explode',playerColor(curPlayer),result);
    board=result.board;
    killedBy=result.killedBy;
    elim=result.eliminated||[];
    engWinner=winnerFromEngine(result);
  }catch(e){
    elim=await processClick(board,size,x,y,curPlayer,'explode',playerColor(curPlayer));
  }
  handleEliminations(elim, killedBy, curPlayer);
  recordHistory({x:x,y:y,player:curPlayer,seed:rndSeed});
  // 联机：本地落子广播给其他设备；远端落子（seedOverride 非空）不再回发
  if(gameMode==='lan'&&seedOverride==null)lanSendMove(x,y,rndSeed);
  renderBoard(true);
  let alive=[];
  for(let p=0;p<maxPlayers;p++){
    if(eliminatedPlayers.has(p))continue;
    alive.push(p);
  }
  // 引擎已按 winCondition 判过：棋子/点数碾压时场上还有别人的棋子
  if(engWinner!==null||alive.length<=1){
    gameOver=true;
    playGameOver();
    showSettlement(engWinner!==null?engWinner:alive[0],_colorNames||COLOR_NAMES,gameHistory);
    return;
  }
  let idx=alive.indexOf(curPlayer);
  if(idx<0)idx=0;
  curPlayer=alive[(idx+1)%alive.length];
  renderPlayerBar();
  setBg(curPlayer);
  updateFastFinishBtn();
  if(aiPlayers.has(curPlayer)&&!gameOver)setTimeout(()=>triggerAI(),400);
}

/* ═══ 作弊（仅本地对局） ═══
 * 作弊操作像落子一样写进 gameHistory（mv=null + cheat），回放器按 cheat
 * 记录直接改棋盘，因此回放能完整重现作弊后的局面，并在该步标出来。
 * 联机对局禁用作弊：只改本机的棋盘会让两端分叉。
 */
let cheatMode=null;        // {kind:'place'|'convert'|'erase', player}
let cheatSelPlayer=0;      // 面板里选中的玩家

function cheatsAllowed(){
  // AI 思考/动画进行中不能作弊：落子流程还在跑，改完棋盘会被它覆盖
  return cheatEnabled&&gameMode!=='lan'&&!!board&&board.length>0&&!gameOver&&!aiThinking&&!animating;
}
function updateCheatBtn(){
  const btn=document.getElementById('cheatBtn');
  if(!btn)return;
  // 按钮的显示只看「本地对局且未结束」：AI 思考中也要留着，
  // 否则按钮一闪一闪，用户会以为是 bug。能不能操作由 cheatsAllowed 判定。
  const show=cheatEnabled&&gameMode!=='lan'&&!!board&&board.length>0&&!gameOver;
  if(!show){
    btn.style.display='none';
    if(cheatMode){cheatMode=null;hideCheatHint();}
    return;
  }
  btn.style.display='inline-block';
}
/** 作弊操作的展示文案（局内提示与回放提示共用） */
function cheatLabel(ch,names){
  if(!ch)return '';
  const nm=function(p){return (names&&names[p])||getPlayerLabel(p)};
  if(ch.kind==='revive')return '复活 '+nm(ch.player);
  if(ch.kind==='place')return nm(ch.player)+' 在空白处落子';
  if(ch.kind==='convert')return '把第'+(ch.x+1)+'行第'+(ch.y+1)+'列的棋子变为 '+nm(ch.player);
  if(ch.kind==='turn')return '强行轮到 '+nm(ch.player);
  if(ch.kind==='erase')return '清空第'+(ch.x+1)+'行第'+(ch.y+1)+'列';
  return '作弊操作';
}
/** 把一条作弊记录应用到棋盘。回放器复用同一个函数，保证两边行为一致。 */
function applyCheatToBoard(b,ch){
  if(!b||!ch||ch.kind==='turn')return;
  const row=b[ch.x];
  const c=row&&row[ch.y];
  if(!c||c.blocked)return;
  if(ch.kind==='erase'){c.owner=null;c.count=0;return}
  if(ch.kind==='convert'){if(c.owner!==null)c.owner=ch.player;return}
  if(ch.kind==='place'||ch.kind==='revive'){
    if(c.owner===null){c.owner=ch.player;c.count=ch.count}
  }
}
/** 复活玩家：清掉淘汰记录（棋盘上的子由作弊操作单独放） */
function revivePlayerState(p){
  if(!eliminatedPlayers.has(p))return;
  eliminatedPlayers.delete(p);
  delete eliminationInfo[p];
  eliminationRounds=eliminationRounds.map(function(r){return r.filter(function(x){return x!==p})}).filter(function(r){return r.length>0});
}
/** 给复活的玩家找一个位置：优先离已有棋子足够远的空格 */
function findReviveCell(){
  const far=[],any=[];
  for(let i=0;i<size;i++)for(let j=0;j<cols;j++){
    const c=board[i]&&board[i][j];
    if(!c||c.blocked||c.owner!==null)continue;
    any.push([i,j]);
    if(!isInRestrictedZone(i,j,board))far.push([i,j]);
  }
  const pool=far.length?far:any;
  return pool.length?pool[Math.floor(Math.random()*pool.length)]:null;
}
function hideCheatHint(){
  const el=document.getElementById('cheatHint');
  if(el)el.style.display='none';
}
function showCheatHint(kind){
  const el=document.getElementById('cheatHint');
  if(!el)return;
  const what=kind==='place'?'要落子的空格':(kind==='convert'?'要转化的棋子':'要清空的格子');
  el.textContent='作弊模式：点击'+what+'（再打开「作弊」可取消）';
  el.style.display='block';
}
/** 执行一条作弊：存档 → 改状态 → 记历史 → 重绘 */
function commitCheat(ch){
  if(!cheatsAllowed())return false;
  saveUndoState();
  if(ch.kind==='turn'||ch.kind==='place'||ch.kind==='convert'||ch.kind==='revive')revivePlayerState(ch.player);
  applyCheatToBoard(board,ch);
  if(ch.kind==='turn')curPlayer=ch.player;
  recordHistory(null,ch);
  cheatMode=null;hideCheatHint();
  renderBoard(true);renderPlayerBar();setBg(curPlayer);
  updateFastFinishBtn();updateUndoBtn();
  showMsg('已作弊：'+cheatLabel(ch,_colorNames),'');
  if(!gameOver&&aiPlayers.has(curPlayer))setTimeout(function(){triggerAI()},400);
  return true;
}
function openCheatModal(){
  if(!cheatsAllowed()){
    showMsg(gameMode==='lan'?'联机对局不能作弊':(aiThinking?'等 AI 思考完再作弊':'当前不能作弊'),'error');
    return;
  }
  if(cheatMode){cheatMode=null;hideCheatHint();}   // 再次打开 = 取消上一次的拾取
  cheatSelPlayer=curPlayer;
  renderCheatPlayerBtns();
  openModal('cheatModal');
}
function closeCheatModal(){cheatMode=null;hideCheatHint();closeModal('cheatModal')}
function renderCheatPlayerBtns(){
  const box=document.getElementById('cheatPlayerBtns');
  if(!box)return;
  box.innerHTML='';
  for(let p=0;p<maxPlayers;p++){
    const b=document.createElement('button');
    b.type='button';
    b.className='cheat-player'+(p===cheatSelPlayer?' selected':'');
    const dot=document.createElement('span');
    dot.className='cheat-player-dot';
    dot.style.background=playerColor(p);
    b.appendChild(dot);
    // 名字可能来自局域网对端：只用 textContent 插入
    b.appendChild(document.createTextNode(getPlayerLabel(p)));
    if(eliminatedPlayers.has(p)){
      const tag=document.createElement('span');
      tag.className='cheat-player-tag';
      tag.textContent='已淘汰';
      b.appendChild(tag);
    }
    b.onclick=(function(pid){return function(){
      cheatSelPlayer=pid;
      renderCheatPlayerBtns();
    }})(p);
    box.appendChild(b);
  }
}
function cheatRevive(){
  const p=cheatSelPlayer;
  if(!eliminatedPlayers.has(p)){showMsg('该玩家还在场上','error');return;}
  const pos=findReviveCell();
  const ch={kind:'revive',player:p};
  if(pos){ch.x=pos[0];ch.y=pos[1];ch.count=capForMode(pos[0],pos[1],size,borderMode)-1;}
  closeModal('cheatModal');cheatMode=null;hideCheatHint();
  commitCheat(ch);
}
function cheatForceTurn(){
  const p=cheatSelPlayer;
  if(eliminatedPlayers.has(p)){showMsg('该玩家已淘汰，先复活他','error');return;}
  closeModal('cheatModal');cheatMode=null;hideCheatHint();
  commitCheat({kind:'turn',player:p});
}
function cheatBeginPick(kind){
  cheatMode={kind:kind,player:cheatSelPlayer};
  closeModal('cheatModal');
  showCheatHint(kind);
}
function handleCheatPick(x,y){
  if(!cheatMode||!board[x]||!board[x][y])return;
  const c=board[x][y];
  if(c.blocked){showMsg('这里不是棋盘格子','error');return;}
  const ch={kind:cheatMode.kind,x:x,y:y};
  if(cheatMode.kind==='place'||cheatMode.kind==='convert')ch.player=cheatMode.player;
  if(cheatMode.kind==='place'){
    if(c.owner!==null){showMsg('这里已经有棋子了，换一个空格','error');return;}
    ch.count=capForMode(x,y,size,borderMode)-1;
  }
  if(cheatMode.kind==='convert'&&c.owner===null){showMsg('这里没有棋子可转化','error');return;}
  cheatMode=null;hideCheatHint();
  commitCheat(ch);
}

function handleClick(x,y){
  if(cheatMode){handleCheatPick(x,y);return;}   // 作弊拾取模式优先于正常落子
  if(board[x]&&board[x][y]&&board[x][y].blocked)return;   // 空洞点不动
  if(gameMode==='lan'&&curPlayer!==lanMyPid){
    // 例外：轮到 AI 且它还没有棋子时，由房主替它落首子
    const aiNeedsFirst = aiPlayers.has(curPlayer) && !hasPieces(curPlayer,board);
    if(!(aiNeedsFirst && lanRole==='host')){
      if(!gameOver&&!animating){
        if(aiNeedsFirst) showMsg('等待房主为 AI 落下首子', '');
        else if(aiPlayers.has(curPlayer)) showMsg('AI 正在思考…', '');
        else showMsg('等待其他玩家落子', '');
      }
      return;
    }
  }
  if(!aiThinking&&!isPaused&&!animating){
    if(_tutorialActive&&typeof tutorialAfterHumanClick==='function'){
      const willExplode=(typeof tutorialWillExplode==='function')?tutorialWillExplode(x,y):false;
      const p=localClick(x,y);
      if(p&&typeof p.then==='function'){
        p.then(function(){if(_tutorialActive)tutorialAfterHumanClick(x,y,willExplode)}).catch(function(){});
      }
    }else{
      localClick(x,y);
    }
  }
}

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
  return (w===null||w===undefined)?null:w;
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
function replayGame(){
  const c=_lastGameConfig;
  if(!c)return;
  if(c.capMode)capMode=normalizeCapMode(c.capMode);
  if(c.borderMode)borderMode=c.borderMode;
  if(c.capStyle)capStyle=c.capStyle;
  if(c.winCondition)winCondition=c.winCondition;
  if(c.rankMetric)playerBarMetric=c.rankMetric;
  cheatEnabled=!!c.cheat;
  // 随机模式：再来一局同样在开局瞬间重新随机确定，整局不再改变
  if(capMode==='random')capMode=resolveRandomCap();
  if(borderMode==='random')borderMode=resolveRandomBorder();
  _colorNames=c.colorNames||null;
  const replayColors=Array.isArray(c.colors)?c.colors:null;
  // 恢复棋盘形状（随机/自定义棋盘靠它，否则「再来一局」会变回普通矩形）
  boardCells=c.cells||null;
  if(c.mode==='ai'){
    clearBoardDOM();
    location.hash='#game';
    resetRoundHistory();
    undoStack=[];
    size=c.size;cols=c.cols||c.size;
    maxPlayers=c.aiCount+1;
    _playerColors=normalizePlayerColors(replayColors,maxPlayers);
    aiAlgorithm=c.aiAlgorithm||'strategy';
    selectedPlayerColor=c.humanIdx;
    board=mkBoard(size,cols,boardCells);curPlayer=0;gameOver=false;isPaused=false;firstMovePos=null;
    document.getElementById('pauseBtn').textContent='暂停';
    gameMode='ai';
    aiPlayers=new Set();
    aiConfigs=c.aiConfigs?JSON.parse(JSON.stringify(c.aiConfigs)):{};
    for(let p=0;p<maxPlayers;p++){if(p!==c.humanIdx)aiPlayers.add(p)}
    syncAiGlobalsFromConfigs();
    aiThinking=false;
    eliminatedPlayers=new Set();
    gameHistory=[];
    chainStats={};
    maxChainOverall={player:null,length:0};
    _liveRating=null;
    gameCount=(gameCount||0)+1;
    resetGameClock();   // 再来一局同样是新局
    recordHistory();
    renderBoard(true);
    show('game');
    document.body.style.background='';
    renderPlayerBar();
    if(aiPlayers.has(0))setTimeout(()=>triggerAI(),400);
  }else if(c.mode==='local'){
    clearBoardDOM();
    location.hash='#game';
    resetRoundHistory();
    undoStack=[];
    size=c.size;cols=c.cols||c.size;
    maxPlayers=c.maxPlayers;
    _playerColors=normalizePlayerColors(replayColors,maxPlayers);
    board=mkBoard(size,cols,boardCells);curPlayer=0;gameOver=false;isPaused=false;firstMovePos=null;
    document.getElementById('pauseBtn').textContent='暂停';
    gameMode='local';
    aiPlayers=new Set();
    aiConfigs={};
    aiThinking=false;
    syncAiGlobalsFromConfigs();
    eliminatedPlayers=new Set();
    gameHistory=[];
    chainStats={};
    maxChainOverall={player:null,length:0};
    _liveRating=null;
    resetGameClock();   // 再来一局同样是新局
    recordHistory();
    renderBoard(true);
    show('game');
    document.body.style.background='';
    renderPlayerBar();
  }else if(c.mode==='eve'){
    clearBoardDOM();
    location.hash='#game';
    resetRoundHistory();
    undoStack=[];
    size=c.size;cols=c.cols||c.size;
    maxPlayers=c.maxPlayers||c.aiCount;
    _playerColors=normalizePlayerColors(replayColors,maxPlayers);
    board=mkBoard(size,cols,boardCells);curPlayer=0;gameOver=false;isPaused=false;firstMovePos=null;
    document.getElementById('pauseBtn').textContent='暂停';
    gameMode='eve';
    aiPlayers=new Set();
    aiConfigs={};
    for(let p=0;p<maxPlayers;p++){
      aiPlayers.add(p);
      aiConfigs[p]={algorithm:(c.aiConfigs[p]||{}).algorithm||'strategy',depth:(c.aiConfigs[p]||{}).depth||2,randomScale:(c.aiConfigs[p]||{}).randomScale??10};
    }
    syncAiGlobalsFromConfigs();
    aiThinking=false;
    eliminatedPlayers=new Set();
    gameHistory=[];
    chainStats={};
    maxChainOverall={player:null,length:0};
    _liveRating=null;
    gameCount=(gameCount||0)+1;
    resetGameClock();   // 再来一局同样是新局
    recordHistory();
    renderBoard(true);
    show('game');
    document.body.style.background='';
    renderPlayerBar();
    if(aiPlayers.has(0))setTimeout(()=>triggerAI(),400);
  }
}

/// 长局溢出后 saved_game.json 只带内存中的最近一段，更早的回合在 round_data.json。
/// 继续游戏前把两段拼回去，否则恢复后的图表/回放会丢掉前半局。
async function mergeRoundHistoryIntoState(saved){
  if(!saved||!saved.savedHistory||!saved.maxPlayers)return;
  const mem=expandHistory(saved.savedHistory,saved.maxPlayers)||[];
  const want=Math.max(saved.historyRecordTotal||0, mem.length);
  if(want<=mem.length)return;
  let disk=[];
  try{disk=await tauriInvoke('load_round_history')}catch(e){}
  if(!Array.isArray(disk)||!disk.length){
    saved.historyRecordTotal=mem.length;
    return;
  }
  const need=want-mem.length;
  const prefix=disk.slice(0,Math.min(need,disk.length)).map(function(h,i){
    const m=Array.isArray(h.mv)?{x:h.mv[0],y:h.mv[1],player:h.mv[2],seed:h.mv[3]||0}:h.mv;
    return {...h,turn:i,mv:m||null};
  });
  const full=[...prefix,...mem].map(function(h,i){return {...h,turn:i}});
  saved.savedHistory=compactHistory(full,saved.maxPlayers);
  saved.historyRecordTotal=full.length;
}

// ─── 继续未完成的游戏 ───
async function continueGame(){
  let saved = await loadSavedGameState();
  if(!saved || !saved.board || !saved.size){
    try {
      const raw = localStorage.getItem('unfinishedGameState');
      if(raw) saved = JSON.parse(raw);
    } catch(e) {}
  }
  if(!saved || !saved.board || !saved.size){
    showMsg('未找到可继续的游戏记录','');
    return;
  }
  await mergeRoundHistoryIntoState(saved);
  // 消耗旧记录（清除 localStorage + 后端，标记历史记录为已用）
  let recordIdToDelete = null;
  try {
    const rawRec = localStorage.getItem('unfinishedGameRecord');
    if(rawRec){
      const rec = JSON.parse(rawRec);
      if(rec && rec.id) recordIdToDelete = rec.id;
    }
  } catch(e) {}
  clearSavedGameState();
  if(recordIdToDelete){
    tauriInvoke('delete_game_history_record', {recordId: recordIdToDelete}).catch(()=>{});
  }
  loadGameFromState(saved);
}

async function showSettlement(winner,colorNames,history){
  clearAiHint();
  updateCheatBtn();   // 对局结束后把顶栏的作弊按钮收起来
  updateFastFinishBtn();   // 对局结束后把「一键终局」收起来
    // 清理动态 settlement overlay（如果有残留）
  document.querySelectorAll('.settlement').forEach(e=>{if(e.id!=='pauseOverlay')e.remove()});
  clearSavedGameState();
  const fullHistory = await flushAndGetFullHistory();
  // 先落盘再渲染：后面任何一步（排名/图表/回放按钮）抛错都不该让这局记录丢掉。
  // 一键终局曾经因为保存挂在渲染之后而整条记录没写进历史列表。
  // 失败提示由 saveGameHistory 内部统一弹出，这里不重复
  await saveGameHistory(winner, undefined, undefined, undefined, fullHistory);
  const settleColors=normalizePlayerColors(_playerColors,maxPlayers);
  // 设置外框标题（放在玻璃框上方，作为页面固定标题）
  const titleEl = document.getElementById('chkOuterTitle');
  if(winner!==null&&winner!==undefined){
    // 名字可能来自局域网对端：色块用 DOM 建，名字走 textContent
    titleEl.textContent = '';
    const dot = document.createElement('span');
    dot.className = 'winner-color';
    dot.style.background = playerColor(winner,settleColors);
    titleEl.appendChild(dot);
    titleEl.appendChild(document.createTextNode(' ' + (colorNames?.[winner]||getPlayerLabel(winner)) + ' 获胜'));
  }else{
    titleEl.textContent = '对局统计';
  }
  // 渲染到 #checkout 页面（包 settlement 容器使 CSS 选择器生效）
  const prevPage = _originPage || 'welcome';
  const content = document.getElementById('checkoutContent');
  content.innerHTML = '<div class="settlement"><div class="settlement-inner" id="chkInner"></div></div>';
  const inner = document.getElementById('chkInner');
  // 排名列表
  let rankTitle=document.createElement('h4');
  rankTitle.style.cssText='margin:0 0 6px 0;font-size:.85rem;color:var(--text);text-align:center';
  rankTitle.textContent='最终排名';
  // 结算那一刻冻结本局用时，之后再进结算页数字也不会继续涨
  appendDurationLine(inner, freezeGameClock());
  inner.appendChild(rankTitle);
  renderRankingList(inner, board, maxPlayers, eliminatedPlayers, colorNames||_colorNames||COLOR_NAMES, aiConfigs, winner, chainStats, fullHistory, null, null, null, null, eliminationRounds, null, settleColors);
  renderGameCharts(inner, fullHistory, {
    winner, colorNames, colors: settleColors, eliminated: eliminatedPlayers,
    chainStats, maxChain: maxChainOverall, showTitle: false, _noBack: true, _noGrid: true,
    // 联机局不给「再来一局」：房间状态在别人手里，重开要走房间流程
    onReplay: gameMode === 'lan' ? null : () => { Router.navigate(_originPage || 'welcome'); }
  });
  // 回放对局按钮
  if(hasReplayMoves(fullHistory)){
    const replayBtn = document.createElement('button');
    replayBtn.className = 'glass-btn primary';
    replayBtn.textContent = '▶ 回放对局';
    replayBtn.style.marginTop = '6px';
    replayBtn.onclick = () => {
      openReplay({
        size: size,
        cols: cols,
        cells: boardCells,
        maxPlayers: maxPlayers,
        borderMode: borderMode || 'default',
        capMode: capMode || '4',
        capStyle: capStyle || 'one-two',
        winCondition: winCondition || 'last',
        gameCount: gameCount || 0,
        colorNames: _colorNames || colorNames || COLOR_NAMES,
        colors: settleColors,
        history: fullHistory,
      });
    };
    inner.appendChild(replayBtn);
  }
  // 返回主菜单按钮
  const homeBtn = document.createElement('button');
  homeBtn.className = 'glass-btn primary';
  homeBtn.textContent = '返回主菜单';
  homeBtn.style.marginTop = '6px';
  homeBtn.onclick = () => { if(gameMode==='lan'&&lanRole)lanLeaveRoom(); else Router.navigate('welcome'); };
  inner.appendChild(homeBtn);
  Router.navigate('checkout', prevPage);
}

function showHistoryDetail(r){
  const prevPage = 'history';
  const recColors=colorsOfRecord(r,r.playerCount||maxPlayers);
  // 设置外框标题
  const titleEl = document.getElementById('chkOuterTitle');
  if(r.winner!==null&&r.winner!==undefined){
    // 使用 DOM 方法避免 XSS：用户数据只通过 textContent 插入
    titleEl.innerHTML = '<span class="winner-color"></span> 获胜';
    const wSpan = titleEl.querySelector('.winner-color');
    if(wSpan) wSpan.style.background = playerColor(r.winner,recColors);
    const wName = document.createTextNode(r.colorNames?.[r.winner]||'玩家 '+(r.winner+1));
    titleEl.insertBefore(wName, titleEl.lastChild);
  }else{
    titleEl.textContent = '对局统计';
  }
  const content = document.getElementById('checkoutContent');
  content.innerHTML = '<div class="settlement"><div class="settlement-inner" id="chkHistoryInner"></div></div>';
  const inner = document.getElementById('chkHistoryInner');
  // 展开紧凑格式（若为旧版全量格式则原样返回）
  const historyData = expandHistory(r.history, r.playerCount||maxPlayers);
  if(!historyData||historyData.length<2){
    inner.innerHTML = '<p style="text-align:center;color:var(--dim);margin-top:12px">该记录无完整快照数据，无法展示图表</p>';
    Router.navigate('checkout', prevPage);
    return;
  }
  // 用记录中 playerCount 临时覆盖 maxPlayers 以复用统一渲染，不显示默认"返回主界面"
  const origMax = maxPlayers;
  const histPlayerCnt = r.playerCount || maxPlayers;
  maxPlayers = histPlayerCnt;
  // 排名列表（从最后一幕提取棋子数/点数）
  var rankingTitle=document.createElement('h4');
  rankingTitle.style.cssText='margin:0 0 6px 0;font-size:.85rem;color:var(--text);text-align:center';
  rankingTitle.textContent='最终排名';
  inner.appendChild(rankingTitle);
  var finalSnap={};
  if(historyData&&historyData.length>0){
    var lastTurn=historyData[historyData.length-1];
    if(lastTurn&&lastTurn.snapshot){
      for(var ps in lastTurn.snapshot){
        finalSnap[ps]=lastTurn.snapshot[ps];
      }
    }
  }
  // 判断被淘汰的玩家（最后一幕棋子数为0）
  var histEliminated=new Set();
  for(var pe=0;pe<histPlayerCnt;pe++){
    if(!finalSnap[String(pe)]||!finalSnap[String(pe)].pieces)histEliminated.add(pe);
  }
  // 回放必须用记录自己的淘汰顺序；传 null 而不是省略，
  // 否则会读到当前对局残留的全局 eliminationRounds（串味）
  renderRankingList(inner, [], histPlayerCnt, histEliminated, r.colorNames, r.aiConfigs||null, r.winner, r.chainStats, historyData, finalSnap, r.playerTypes, null, r.killedBy, r.eliminatedOrder||null, null, recColors);
  renderGameCharts(inner, historyData, {
    winner: r.winner, colorNames: r.colorNames, colors: recColors,
    chainStats: r.chainStats, maxChain: r.maxChain,
    showTitle: false, _noBack: true, _noGrid: true,
  });
  // 回放对局按钮（从记录中的落子数据重放）
  if(hasReplayMoves(historyData)){
    const replayBtn = document.createElement('button');
    replayBtn.className = 'glass-btn primary';
    replayBtn.textContent = '▶ 回放对局';
    replayBtn.onclick = () => {
      openReplay({
        size: r.boardSize || size,
        cols: r.boardCols || r.boardSize || size,
        cells: r.boardCells || null,
        maxPlayers: histPlayerCnt,
        borderMode: r.borderMode || 'default',
        capMode: r.capMode || '4',
        gameCount: r.gameCount || 0,
        colorNames: r.colorNames,
        colors: recColors,
        history: historyData,
      });
    };
    inner.appendChild(replayBtn);
  }
  // 添加"关闭"按钮（还原 maxPlayers）
  const closeBtn = document.createElement('button');
  closeBtn.className = 'glass-btn primary';
  closeBtn.textContent = '关闭';
  closeBtn.onclick = () => { maxPlayers = origMax; Router.back(); };
  inner.appendChild(closeBtn);
  Router.navigate('checkout', prevPage);
}

function showFullscreenChart(canvasId){
  let ctx=_chartCtx[canvasId];
  if(!ctx)return;
  // ---------- 创建全屏覆盖层 ----------
  let overlay=document.createElement('div');
  overlay.dataset.fschart='1';
  overlay.style.cssText='position:fixed;inset:0;z-index:2000;background:rgba(0,0,0,.93);display:flex;justify-content:center;align-items:center;padding:48px 20px 20px;animation:fadeIn .2s ease';
  // 压入一条虚拟历史，确保安卓侧滑/返回键触发 popstate 时先关闭预览（12 => 7,8,9）
  history.pushState(null,'');
  window._chartFsState=1;
  // 上方多留空间，避免图标紧贴边缘
  // overflow 不设 hidden，缩放后的内容可溢出显示
  let closeBtn=document.createElement('button');
  closeBtn.textContent='✕';
  closeBtn.style.cssText='position:fixed;top:16px;right:16px;z-index:2002;width:36px;height:36px;border-radius:50%;border:1px solid rgba(255,255,255,.15);background:rgba(0,0,0,.5);color:#fff;font-size:1.1rem;cursor:pointer;display:flex;align-items:center;justify-content:center;transition:.15s';
  closeBtn.onmouseover=()=>{closeBtn.style.background='rgba(255,255,255,.15)'};
  closeBtn.onmouseout=()=>{closeBtn.style.background='rgba(0,0,0,.5)'};
  // 容器：初始无 max 限制（transform 会让视觉尺寸变化）
  let container=document.createElement('div');
  container.style.cssText='display:flex;justify-content:center;align-items:center;transform-origin:center center';
  let bigCanvas=document.createElement('canvas');
  bigCanvas.style.cssText='max-width:90vw;max-height:90vh;border-radius:10px;box-shadow:0 8px 40px rgba(0,0,0,.5);cursor:grab;user-select:none;-webkit-user-select:none';
  bigCanvas.onclick=(e)=>e.stopPropagation();
  overlay.appendChild(container);
  container.appendChild(bigCanvas);
  overlay.appendChild(closeBtn);
  document.body.appendChild(overlay);

  // ----- 侧滑/触摸：阻止事件穿透到下层页面 -----
  let swipeStartX=null;
  overlay.addEventListener('touchstart',e=>{
    // 阻止 touch 事件穿透到下方页面
    e.stopPropagation();
    // 记录背景区域的触摸起点用于侧滑关闭检测
    if(e.target===overlay||e.target===closeBtn){
      swipeStartX=e.touches[0].clientX;
    }else{
      swipeStartX=null;
    }
  },{passive:true});

  overlay.addEventListener('touchmove',e=>{
    // 阻止 touch 事件穿透
    e.stopPropagation();
  },{passive:true});

  overlay.addEventListener('touchend',e=>{
    e.stopPropagation();
    // 检测水平侧滑关闭（背景区域或关闭按钮上的滑动）
    if(swipeStartX!==null){
      const endX=e.changedTouches[0].clientX;
      const dx=endX-swipeStartX;
      // 向右滑动超过 40px 视为侧滑关闭
      if(dx>40){
        closeFsOverlay();
      }
    }
    swipeStartX=null;
  },{passive:true});

  // ---------- 从数据重绘 ----------
  let baseW=0,baseH=0;
  setTimeout(()=>{
    let rect=bigCanvas.getBoundingClientRect();
    if(rect.width===0||rect.height===0)return;
    baseW=rect.width;baseH=rect.height;
    let dpr=window.devicePixelRatio||1;
    bigCanvas.width=baseW*dpr;
    bigCanvas.height=baseH*dpr;
    bigCanvas.style.width=baseW+'px';
    bigCanvas.style.height=baseH+'px';
    drawLineChart(bigCanvas,ctx.history,ctx.colorNames,ctx.colors,ctx.valueKey);
  },50);
  // ---------- 缩放 + 平移状态 ----------
  let scale=1,tx=0,ty=0;
  let isDragging=false;
  let dragStartX=0,dragStartY=0,panStartX=0,panStartY=0;
  let lastDist=0;
  function applyTransform(){
    container.style.transform=`translate(${tx}px,${ty}px) scale(${scale})`;
  }
  // ----- 统一关闭函数（清理所有事件监听） -----
  function closeFsOverlay(){
    document.removeEventListener('mousemove',onMouseMove);
    document.removeEventListener('mouseup',onMouseUp);
    if(overlay.parentNode)overlay.remove();
    // 弹回虚拟历史，并标记下次 popstate 跳过页面导航
    if(window._chartFsState){
      window._chartFsState=0;
      window._chartFsManualClose=1;  // 标记手动关闭，防止 popstate 误导航
      history.back();
    }
  }
  // ------- 鼠标拖拽平移（缩放后才可拖动） -------
  function onMouseDown(e){
    if(scale>1){
      isDragging=true;
      dragStartX=e.clientX;dragStartY=e.clientY;
      panStartX=tx;panStartY=ty;
      bigCanvas.style.cursor='grabbing';
    }
  }
  function onMouseMove(e){
    if(isDragging){
      tx=panStartX+(e.clientX-dragStartX);
      ty=panStartY+(e.clientY-dragStartY);
      applyTransform();
    }
  }
  function onMouseUp(){
    if(isDragging){
      isDragging=false;
      bigCanvas.style.cursor='grab';
    }
  }
  bigCanvas.addEventListener('mousedown',onMouseDown);
  document.addEventListener('mousemove',onMouseMove);
  document.addEventListener('mouseup',onMouseUp);
  // 背景点击或关闭按钮 -> 关闭
  overlay.onclick=function(e){
    if(e.target===overlay||e.target===closeBtn){
      closeFsOverlay();
    }
  };
  // ------- 双指缩放 + 单指平移（touch）-------
  bigCanvas.addEventListener('touchstart',e=>{
    e.preventDefault();
    if(e.touches.length===2){
      let dx=e.touches[0].clientX-e.touches[1].clientX;
      let dy=e.touches[0].clientY-e.touches[1].clientY;
      lastDist=Math.sqrt(dx*dx+dy*dy);
    }else if(e.touches.length===1&&scale>1){
      let t=e.touches[0];
      isDragging=true;
      dragStartX=t.clientX;dragStartY=t.clientY;
      panStartX=tx;panStartY=ty;
    }
  },{passive:false});
  bigCanvas.addEventListener('touchmove',e=>{
    e.preventDefault();
    if(e.touches.length===2){
      let dx=e.touches[0].clientX-e.touches[1].clientX;
      let dy=e.touches[0].clientY-e.touches[1].clientY;
      let dist=Math.sqrt(dx*dx+dy*dy);
      if(lastDist>0){
        let delta=dist/lastDist;
        scale=Math.max(0.5,Math.min(5,scale*delta));
        applyTransform();
      }
      lastDist=dist;
    }else if(e.touches.length===1&&isDragging&&scale>1){
      let t=e.touches[0];
      tx=panStartX+(t.clientX-dragStartX);
      ty=panStartY+(t.clientY-dragStartY);
      applyTransform();
    }
  },{passive:false});
  bigCanvas.addEventListener('touchend',e=>{
    e.preventDefault();
    lastDist=0;isDragging=false
  },{passive:false});
  // ------- 鼠标滚轮缩放 -------
  overlay.addEventListener('wheel',e=>{
    e.preventDefault();
    let newScale=Math.max(0.5,Math.min(5,scale+(e.deltaY>0?-0.1:0.1)));
    scale=newScale;
    applyTransform();
  },{passive:false});
}

/* ==================== GAME ACTIONS ==================== */
function exitGame(){
  if(lanRole) lanStopNet();
  // 退出时清理已保存状态（不再自动保存，由 endGameNow 管理）
  clearSavedGameState();
  // 刷盘残留历史再退出，清理磁盘回合数据
  if(gameHistory.length>0){flushAndGetFullHistory();tauriInvoke('clear_round_history').catch(e=>logWarn('Clear round history on exit failed:', e))}
  gameMode=null;gameOver=false;isPaused=false;firstMovePos=null;curPlayer=0;aiThinking=false;fastFinishing=false;
  _aiTurnToken++;
  aiPlayers=new Set();eliminatedPlayers=new Set();eliminationRounds=[];eliminationInfo={};gameHistory=[];chainStats={};
  maxChainOverall={player:null,length:0};_liveRating=null;turnCount=0;historyRecordTotal=0;undoStack=[];
    clearAiHint();
  cells=[];board=[];
  try{document.getElementById('board').innerHTML='';}catch(e){}
  document.body.style.background='';
  // ★ 只移除动态 settlement，保留静态 #pauseOverlay，关闭模态
  document.querySelectorAll('.settlement').forEach(e=>{if(e.id!=='pauseOverlay')e.remove()});
  try{document.getElementById('pauseOverlay').style.display='none';}catch(e){}
  document.querySelectorAll('.modal').forEach(e=>e.classList.remove('show'));
  // ★ 重新显示 game screen 中的暂停按钮和消息，确保 DOM 干净
  try{document.getElementById('pauseBtn').textContent='暂停';}catch(e){}
  try{document.getElementById('fastFinishBtn').style.display='none';}catch(e){}
  try{document.getElementById('fastFinishOverlay').style.display='none';}catch(e){}
  clearAiHint();
  showMsg('','');
  Router.navigate('welcome');
}

/* ==================== ABOUT ==================== */
// changelog 数据在 renderChangelogCards 内部构建，首次引导要读它，
// 所以在渲染时暴露到模块级（该渲染幂等，重复调用无副作用）
let CHANGELOG_VERSIONS=null;
function renderChangelogCards(){
  var container=document.getElementById('changelogContainer');
  if(!container)return;
  var versions=[
            {v:'v4.2.0 · 第 57 版',desc:'新增：首次安装交互式新手指导（真实对局、AI 首子禁区、两次爆炸）、应用内调色板与颜色冲突提示、更明显的启动和开局转场；修复：统计与排名指标对齐、AI 报告占位符转义'},
            {v:'v4.1.5 · 第 56 版',desc:'新增下载页与关于页内嵌 B 站宣传视频（https://b23.tv/QpqzJiw）；修复安卓返回键/侧滑首次退出不弹确认、关于与许可证等二级页面返回反复跳转、页内返回按钮同样回环的问题'},
            {v:'v4.1.4 · 第 55 版',desc:'新增本地对局作弊面板（复活玩家、空白落子、转化棋子、强行换人、清空格子），每一步写进回放并标出，可在游戏配置里开关；回放新增上一步/下一步、拖动进度条不再回闪；淘汰玩家的评分曲线改为断线；AI 介绍与性能评测合并为「关于 AI」'},
            {v:'v4.1.3 · 第 54 版',desc:'修复历史记录页玩家排名与结算页不一致、已淘汰玩家的局面评分掉到谷底（现固定为 0）；结算页与暂停页新增本局用时，暂停、切后台、退出继续都不计入'},
            {v:'v4.1.2 · 第 53 版',desc:'修复开局第一子落地就判胜负、碾压规则不生效、一键终局残留输家棋子与回放错位、评分曲线只画一半、历史记录丢失；AI 评估新增点数与棋子数两种轻量选项，最佳一步并入排名卡；轮 AI 时隐藏建议按钮，修复提示文字导致棋盘上下跳动'},
            {v:'v4.1.1 · 第 52 版',desc:'修复非 4 级阈值下爆炸动画闪回（引擎结果不再被前端重复判一遍）、移除视觉上无法区分的 6 级阈值、游戏配置改动立即生效无需先保存；优化评分图表标题与最具价值一步的显示，修复网页版页面结构与缓存导致的样式失效'},
            {v:'v4.1.0 · 第 51 版',desc:'新增局域网联机规则自定义（房主选棋盘、边界、阈值、胜负判定、每个 AI 的算法，可存多套预设）与 IPv6 跨网络联机；局内排名默认按 ML 评分，结算新增评分曲线和最具价值一步；悔棋自动退回上一位真人；修复二级页返回错乱与结算评分缺失'},
            {v:'v4.0.1 · 第 50 版',desc:'局域网联机打磨：每个 AI 可单独选算法（策略 / A-B / PVS 自由混搭）、房主改规则实时同步给所有人、联机禁用一键终局与悔棋（避免两端棋盘分叉）；修复 AI 落子被客户端忽略导致卡住、修复 Linux 桌面版构建失败'},
            {v:'v4.0.0 · 第 49 版',desc:'修复桌面与安卓版会因统计脚本跳转不良网站的问题（已彻底移除该 SDK）；新增局域网联机（直连对战，房主自选棋盘、边界、阈值，每个 AI 可单独选算法）；教学页合并联机教程、历史记录支持多选、开源许可补齐项目链接'},
            {v:'v3.4.3 · 第 48 版',desc:'新增自定义棋盘存档（可命名保存、随时切换与编辑）、棋盘编辑器支持按住滑动连续涂改、换用新图标；修复局中排名淘汰顺序错乱（一键终局时全部并列）'},
            {v:'v3.4.2 · 第 47 版',desc:'新增随机棋盘（按人数生成异形盘，每局不同）、异形棋盘支持全部边界、设置可关背景光球与背景跟随、补下载中心与联系作者入口；移除 MCTS；修正回环下 AI 评估失真；重写规则页'},
            {v:'v3.4.1 · 第 46 版',desc:'修复异型棋盘多处问题：AI 与点击不再落进空洞、仅保留默认边界、悔棋与回放不丢形状、重开不丢列数；修复更新说明中文乱码；AI 模型重训，不规则与长方形棋盘上更强'},
            {v:'v3.4.0 · 第 45 版',desc:'新增异型棋盘（长方形与自定义不规则形状：20×20 形状编辑器、十字/口字/L/U 预设、可导入导出）、新增自定义音效主题（四个音效位可各选内置音色或传入音频）、引导弹窗改为可折叠、设置页更名「更多」'},
            {v:'v3.3.8 · 第 43 版',desc:'新增首次进入引导（怎么玩 + 本版更新，可永久关闭）、历史记录搜索筛选、跨对局战绩汇总、键盘操作（方向键选格、回车落子）；修复设置无法保存（震动等重启后丢失）与对局页报错；优化 AI 思考计时、开局记住上次配置、导出体积'},
            {v:'v3.3.7 · 第 42 版',desc:'关于页新增第三方 SDK 与服务说明；各设置项加「!」帮助提示（点开看每项作用）；游戏规则与界面文案精简重写；下载页改版（开源与联系方式、平台卡片）'},
            {v:'v3.3.6 · 第 41 版',desc:'更换应用图标：原图标为 Tauri 官方默认图标（官方 Logo，未获官方授权，存在版权与品牌风险），更换为全新原创图标并同步桌面/Android/PWA；完善关于页许可证：新增第三方开源库许可清单；欢迎页、关于页、下载页与 README 嵌入新图标'},
            {v:'v3.3.5 · 第 40 版',desc:'设备性能检测优化：AI 测试默认混合四算法、毒蘑菇测试新增放大缩小动画、卡片间距与返回按钮位置调整；下载页 PWA 卡片置顶并同步下载版本号；大狗叫主题新增淘汰音效'},
    {v:'v3.3.4 · 第 39 版',desc:'设备性能检测升级：新增 Tauri 技术栈与性能优化介绍、每项检测前弹窗说明测试原理并提示耗时与 CPU 占用、优化检测流程体验'},
    {v:'v3.3.3 · 第 38 版',desc:'AI 评测页重写：两两对战432局胜率排行与完整报告、新增战力测试脚本；修复速爆/重炮模式对战与引爆判断、策略AI阈值迁移（二二/四四相接）、回环边界判断；优化MCTS搜索速度与数据生成进度条'},
{v:'v3.3.2 · 第 37 版',desc:'修复速爆/重炮规则（特殊格改为加0/加2、方向不再跳变）、修复无动画时爆炸回退闪烁、随机边界行为与引擎一致；移除混合模式；优化AI搜索速度、历史记录容错（单条损坏不影响列表）、回放进度条拖动体验；更新检查平台缺失时安全跳过'},
    {v:'v3.3.1 · 第 36 版',desc:'新增随机玩法：爆炸阈值每步随机、棋盘边界每步随机、混合保持开局确定；首子等级改为阈值减一；关于页 AI 评测更新、暗色按钮质感优化、修复系统主题下游戏内亮色切换失效'},
    {v:'v3.3.0 · 第 35 版',desc:'新增Windows桌面版支持（自动更新适配、按平台提供对应安装包）、修复桌面图标显示、构建脚本支持APK/exe双平台'},
    {v:'v3.2.3 · 第 34 版',desc:'新增局内AI走法建议（按钮选择算法与深度、仅提示当前一步）、修复弹窗弹出闪烁、随机刻度设置真正生效、PWA离线缓存修复、AI介绍内容更新'},
    {v:'v3.2.2 · 第 33 版',desc:'新增大狗叫音频主题（爆炸音效可选3种叫声模式）、新增静音主题、音效主题按钮两行排版优化'},
    {v:'v3.2.1 · 第 32 版',desc:'修复了3.2.0仓促发布的各种bug'},
    {v:'v3.2.0 · 第 31 版',desc:'新增设置页面（主题切换/震动开关/预设音效/手动检查更新）、新增AI帮忙与一键终局、重写背景光球动画、修复对局结算显示问题'},
    {v:'v3.1.7 · 第 30 版',desc:'新增自动更新功能：启动时静默检查更新、有更新时弹窗提示、浏览器下载安装；修复中文文件名 URL 编码问题；优化提示文字为英文'},
    {v:'v3.1.6 · 第 29 版',desc:'新增自动更新功能：每次启动自动检测新版本、下载后自动打开安装包；优化游戏体验；修复已知问题'},
    {v:'v3.1.5 · 第 28 版',desc:'新增3个棋盘模式，丰富游戏体验'},
    {v:'v3.1.4 · 第 27 版',desc:'排名列表UI优化：可点击详情弹窗、暂停/结算/历史三处排名、局内改名取消、按钮布局优化'},
    {v:'v3.1.3 · 第 26 版',desc:'修复历史记录无法保存（colorNames 类型不匹配导致 Rust 反序列化失败）、恢复后图表丢失、局内算法修改弹窗'},
    {v:'v3.1.2 · 第 25 版',desc:'PVS 绝杀修复（终局符号反转）、Killer/History 动态优化、QSearch 深度收窄至3层、warmup 移除、分支收紧、AI 战力评测页面（560局8选手）'},
    {v:'v3.1.1 · 第 24 版',desc:'ML 模型迭代自对弈训练（16维改进特征，800树，AUC 0.898），ML vs 手写 83% 胜率，颜色称谓修复，去除 beta 标记'},
    {v:'v3.1.1-beta · 第 23 版',desc:'增强版 AI 评估函数（位置权重+威胁评分+爆发势能），nbrs() 零分配性能优化，死代码清理，AI 首子由玩家放置，README/About 页面重写'},
    {v:'v3.0.0-beta · 第 21 版',desc:'排版变量体系重构，自定义AI选择弹窗，rand库随机化AI引擎，跳过按钮纯按钮化，README+About重写'},
    {v:'v2.3.9-beta · 第 19 版',desc:'开始游戏卡片和按钮放大、进行中游戏可放弃、历史图表修复、版本号回退 2.3.9-beta'},
  {v:'v3.0.0-beta · 第 18 版',desc:'v3.0 全新架构重写：全按钮统一 glass-btn 风格、可点击块统一 mode-card 风格、AI 对战支持逐个 AI 独立配置算法/深度、颜色选择排除 AI 使用'},
    {v:'v2.3.8 · 第 17 版',desc:'配色优化（奶白/深灰色）、震动反馈、双向棋盘人数限制、Cargo 编译优化'},
    {v:'v2.3.8 · 第 17 版',desc:'PVS 搜索性能优化：QSearch 深度收窄、Cell Copy、邻域展开去 Vec 分配、Null Window 跳过 QSearch'},
    {v:'v2.3.6-beta · 第 15 版',desc:'AI 代码全量迁移至 Rust 引擎，终局判断优化，开场随机性调整'},
    {v:'v2.3.6-beta · 第 14 版',desc:'中断游戏持久化：异常/暂停退出自动存为历史记录，历史页可继续未完成对局'},
    {v:'v2.3.4-beta · 第 12 版',desc:'安卓侧滑手势优化 & 退出确认：图表预览侧滑关闭、游戏暂停切换、退出确认弹窗'},
    {v:'v2.3.3-beta · 第 11 版',desc:'UI 统一：动画开关与悔棋/暂停按钮样式统一，版本号更新至 2.3.3-beta'},
    {v:'v2.3.1-alpha · 第 10 版',desc:'版本号更新至 2.3.1-alpha'},
    {v:'v2.3.0-beta · 第 9 版',desc:'Liquid Glass 主题优化：虹彩渐变玻璃、流体动画曲线、统一圆角与阴影体系、环境光晕背景'},
    {v:'v2.3.0-beta · 第 8 版',desc:'关于页重构：行内显示版本信息，长内容改为二级页面导航，统一玻璃主题'},
    {v:'v2.3.0-beta · 第 7 版',desc:'界面精简：减少 emoji 使用量（33 处替换），保留品牌标识和标准 UI 符号'},
    {v:'v2.3.0-beta · 第 6 版',desc:'暂停页显示修复：防止 Android WebView 恢复旧状态，新增返回主菜单按钮'},
    {v:'v2.3.0-beta · 第 5 版',desc:'UI/CSS 修复：补全缺失 CSS 变量 --glass-w-015，模态框背景适配浅色模式'},
    {v:'v2.3.0-beta · 第 4 版',desc:'无障碍优化：移除禁止缩放，新增 prefers-reduced-motion，触摸达标，屏幕阅读器支持'},
    {v:'v2.3.0-beta · 第 3 版',desc:'前端优化：消除 7 处静默错误吞噬，优化棋盘缓存内存使用'},
    {v:'v2.3.0-beta · 第 2 版',desc:'安全性增强：密码移除硬编码、启用 CSP、修复 3 处 XSS 向量'},
    {v:'v2.3.0-beta · 第 1 版',desc:'Rust 后端：修复 unset 空实现、u8 溢出防护、文件写入原子化、版本号统一'}
  ]
  CHANGELOG_VERSIONS=versions;
  for(var i=0;i<versions.length;i++){
    var card=document.createElement('div');card.className='cl-card';
    var vEl=document.createElement('div');vEl.className='cl-version';vEl.textContent=versions[i].v;
    var dEl=document.createElement('div');dEl.className='cl-desc';dEl.textContent=versions[i].desc;
    card.appendChild(vEl);card.appendChild(dEl);
    container.appendChild(card);
  }
}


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
/* ═══════════════ 游戏配置（预设） ═══════════════
 * 开局页只留「棋盘形状 / 大小 / 人数」，其余规则（边界、阈值、双爆方式、
 * 胜负判定）收进 game-config 二级页，并且可以存多套反复套用 ——
 * 和自定义棋盘同一个思路，但作用在规则而不是形状上。
 * 棋盘形状/大小/人数不进预设：它们和人数上限强耦合，每次开局重置更合理。
 */
const GAME_CONFIG_DEFAULT = {
  id: 'default', name: '标准',
  borderMode: 'default', capMode: '4', capStyle: 'one-two', winCondition: 'last',
  rankMetric: 'ml',
  cheat: true,   // 默认开启：本地对局顶栏直接给出「🛠 作弊」
};

function getGameConfigs(){
  let list = appSettings.gameConfigs;
  if(!Array.isArray(list) || list.length === 0) list = [];
  // default 必须存在且不可删：用户误删之后还得有东西可用
  if(!list.some(function(c){ return c && c.id === 'default'; })){
    list.unshift(Object.assign({}, GAME_CONFIG_DEFAULT));
  }
  // 补齐老数据缺失的字段，避免读到 undefined
  list = list.filter(Boolean).map(function(c){
    return Object.assign({}, GAME_CONFIG_DEFAULT, c,
      c.id === 'default' ? {name: c.name || '标准'} : {});
  });
  return list;
}

function saveGameConfigs(list){
  appSettings.gameConfigs = list;
  saveSettings();
}

function getActiveGameConfig(){
  const list = getGameConfigs();
  const id = appSettings.activeGameConfig;
  return list.find(function(c){ return c.id === id; }) || list[0];
}

/// 规则草稿：界面上的当前选择。
///
/// 用户改完规则就该立刻作用于这一局，不需要先点「保存」——
/// 「保存」只负责把当前选择存成一个可复用的预设。
/// 所以这里单独留一份草稿，它不依赖任何预设存在，
/// 也不会因为进/出配置页而被已保存的预设覆盖回去。
function getGameConfigDraft(){
  const d = appSettings.gameConfigDraft;
  if(d && typeof d === 'object') return Object.assign({}, GAME_CONFIG_DEFAULT, d);
  return getActiveGameConfig();
}

/// 把界面上的当前选择存成草稿（不写入预设）
function captureGameConfigDraft(){
  if(!document.getElementById('borderModeGroup')) return;
  const v = readGameConfigFromDom();
  appSettings.gameConfigDraft = v;
  saveSettings();
  updateGameConfigSummary();
}

/// 把某个组的选中态设成 value（找不到就保持原样）
function setGroupValue(id, value){
  const box = document.getElementById(id);
  if(!box) return;
  const btns = box.querySelectorAll('.gb,.tg-btn');
  let hit = null;
  btns.forEach(function(b){ if(b.dataset.value === String(value)) hit = b; });
  if(hit) setSelected(box, hit);
}

/// 双爆方式只在 5 级时有意义
function syncCapStyleRow(){
  const cap = getSelStr('capModeGroup') || '4';
  const row = document.getElementById('capStyleRow');
  if(row) row.style.display = (cap === '5') ? '' : 'none';
  syncCapStyleDesc();
}

function syncCapStyleDesc(){
  const el = document.getElementById('capStyleDesc');
  if(!el) return;
  const v = getSelStr('capStyleGroup') || 'one-two';
  el.textContent = v === 'two-one'
    ? '某个方向相邻的「两格」各送 1 点，多推一格出去'
    : '某个方向相邻的「一格」送 2 点，把那一格直接压到临界';
}

function syncRankMetricDesc(){
  const el = document.getElementById('rankMetricDesc');
  if(!el) return;
  const v = getSelStr('rankMetricGroup') || 'ml';
  const map = {
    ml: '按 ML 评估出的场面分排名，能看出谁在领先，而不只是谁占的格多（默认）',
    pieces: '按棋盘上的棋子数排名，最直观',
    points: '按棋子点数总和排名，堆得厚的排前面',
  };
  el.textContent = map[v] || map.ml;
}

function syncWinConditionDesc(){
  const el = document.getElementById('winConditionDesc');
  if(!el) return;
  const v = getSelStr('winConditionGroup') || 'last';
  const map = {
    last: '其他玩家的棋子被全部同化即出局，最后剩下的人赢。最直观。',
    pieces: '某人棋子数 ≥ 其余所有在场玩家棋子数之和时，他立刻获胜（至少 3 人参与才生效）。',
    points: '某人点数 ≥ 其余所有在场玩家点数之和时，他立刻获胜（至少 3 人参与才生效）。',
  };
  el.textContent = map[v] || map.last;
}

function readGameConfigFromDom(){
  return {
    borderMode: getSelStr('borderModeGroup') || 'default',
    capMode: getSelStr('capModeGroup') || '4',
    capStyle: getSelStr('capStyleGroup') || 'one-two',
    winCondition: getSelStr('winConditionGroup') || 'last',
    rankMetric: getSelStr('rankMetricGroup') || 'ml',
    cheat: getSelStr('enableCheatGroup') === 'true',
  };
}

function applyGameConfigToDom(cfg){
  const c = Object.assign({}, GAME_CONFIG_DEFAULT, cfg || {});
  setGroupValue('borderModeGroup', c.borderMode);
  setGroupValue('capModeGroup', c.capMode);
  setGroupValue('capStyleGroup', c.capStyle);
  setGroupValue('winConditionGroup', c.winCondition);
  setGroupValue('rankMetricGroup', c.rankMetric || 'ml');
  setGroupValue('enableCheatGroup', c.cheat ? 'true' : 'false');
  // 描述文字跟着选中态走
  const bd = document.getElementById('borderModeDesc');
  if(bd && BORDER_MODE_DESC[c.borderMode]) bd.textContent = BORDER_MODE_DESC[c.borderMode];
  const cd = document.getElementById('capModeDesc');
  if(cd && CAP_MODE_DESC[c.capMode]) cd.textContent = CAP_MODE_DESC[c.capMode];
  syncCapStyleRow();
  syncWinConditionDesc();
  syncRankMetricDesc();
  updateModeConflictUI('cfg');
  updateGameConfigSummary();
}

/// 开局页那一行显示当前预设的摘要
/// 草稿是否与当前预设不同（用于在摘要里提示「未保存」）
function isGameConfigDirty(){
  const act = getActiveGameConfig() || {};
  const cur = getGameConfigDraft() || {};
  for(const k of ['borderMode','capMode','capStyle','winCondition','rankMetric','cheat']){
    const a = act[k] == null ? GAME_CONFIG_DEFAULT[k] : act[k];
    const b = cur[k] == null ? GAME_CONFIG_DEFAULT[k] : cur[k];
    if(String(a) !== String(b)) return true;
  }
  return false;
}

function updateGameConfigSummary(){
  const el = document.getElementById('gameConfigSummary');
  if(!el) return;
  // 摘要显示的是「当前生效的规则」（草稿），不是已保存的预设 ——
  // 改了规则还没保存时，开头会带预设名 + 末尾标「未保存」，
  // 让用户知道现在打的是改过的规则，但预设本身还没被更新。
  const act = getActiveGameConfig();
  const cur = getGameConfigDraft() || {};
  const cap = cur.capMode || '4';
  const border = cur.borderMode || 'default';
  const bl = {default:'默认边界', wrap:'回环', bounce:'反弹', degrade:'降级', random:'随机边界'};
  const capLabel = cap === 'random' ? '随机阈值' : (cap + ' 级');
  const name = (act && act.name) ? act.name + ' · ' : '';
  el.textContent = name + (bl[border] || border) + ' · ' + capLabel +
    (isGameConfigDirty() ? ' · 未保存' : '');
}

function renderGameConfigSelect(){
  const sel = document.getElementById('gameConfigSelect');
  if(!sel) return;
  const list = getGameConfigs();
  const act = getActiveGameConfig();
  sel.innerHTML = '';
  for(const c of list){
    const o = document.createElement('option');
    o.value = c.id;
    o.textContent = c.name + (c.id === 'default' ? '（内置）' : '');
    sel.appendChild(o);
  }
  if(act) sel.value = act.id;
}

function initGameConfigPage(){
  renderGameConfigSelect();
  applyGameConfigToDom(getGameConfigDraft());

  const sel = document.getElementById('gameConfigSelect');
  if(sel) sel.onchange = function(){
    appSettings.activeGameConfig = this.value;
    // 切换预设等于换一套规则，草稿要跟着重置成该预设的值
    appSettings.gameConfigDraft = null;
    saveSettings();
    applyGameConfigToDom(getActiveGameConfig());
    showMsg('已切换到「' + (getActiveGameConfig().name || '') + '」', '');
  };

  const saveBtn = document.getElementById('gcSaveBtn');
  if(saveBtn) saveBtn.onclick = function(){
    const list = getGameConfigs();
    const act = getActiveGameConfig();
    const v = readGameConfigFromDom();
    const i = list.findIndex(function(c){ return c.id === act.id; });
    if(i < 0) return;
    list[i] = Object.assign({}, list[i], v);
    saveGameConfigs(list);
    appSettings.gameConfigDraft = v;   // 草稿与预设对齐
    saveSettings();
    applyGameConfigToDom(list[i]);
    renderGameConfigSelect();
    showMsg('已保存到「' + list[i].name + '」', '');
  };

  const saveAsBtn = document.getElementById('gcSaveAsBtn');
  if(saveAsBtn) saveAsBtn.onclick = function(){
    const name = (prompt('给这套配置起个名字', '配置 ' + (getGameConfigs().length + 1)) || '').trim().slice(0, 12);
    if(!name) return;
    const list = getGameConfigs();
    if(list.length >= 20){ showMsg('最多存 20 套配置', 'error'); return; }
    const rec = Object.assign({}, readGameConfigFromDom(), {
      id: 'g' + Date.now().toString(36),
      name: name,
    });
    list.push(rec);
    appSettings.activeGameConfig = rec.id;
    appSettings.gameConfigDraft = readGameConfigFromDom();
    saveGameConfigs(list);
    saveSettings();
    applyGameConfigToDom(rec);
    renderGameConfigSelect();
    showMsg('已另存为「' + name + '」', '');
  };

  const delBtn = document.getElementById('gcDelBtn');
  if(delBtn) delBtn.onclick = function(){
    const list = getGameConfigs();
    const act = getActiveGameConfig();
    if(act.id === 'default'){ showMsg('内置配置不能删除', 'error'); return; }
    if(!confirm('删除配置「' + act.name + '」？')) return;
    const next = list.filter(function(c){ return c.id !== act.id; });
    appSettings.activeGameConfig = 'default';
    appSettings.gameConfigDraft = null;
    saveGameConfigs(next);
    saveSettings();
    applyGameConfigToDom(getActiveGameConfig());
    renderGameConfigSelect();
    showMsg('已删除', '');
  };
}

Router.register('game-config', {
  back() { return Router.getPrev() || 'gameSetup'; },
  fixed: true,
  enter() { document.body.style.background = ''; initGameConfigPage(); },
  leave() {},
});

const HINTS = {
  'howto': {
    title: '怎么玩连锁棋',
    body:
      '<p>往格子里堆自己的棋子。堆满一格就炸，炸出去的点把邻居染成自己的、各加一个点，连锁到停为止，最后还有棋子的人赢。</p>'+
      '<ol>'+
      '<li><strong>点一下，多一个点</strong>：点空格长出一颗自己的棋子（1 点）；点自己已经有棋子的格子加 1 点。别人的格子点不动。</li>'+
      '<li><strong>3 个点是临界</strong>：默认 4 个点爆炸，所以一颗 3 点的棋子，再点一下就炸。</li>'+
      '<li><strong>爆炸</strong>：上下左右各送一个点，自己这一格清空。送到空格，就长出一颗你的棋子，带 1 点。</li>'+
      '<li><strong>同化</strong>：送到对方棋子，它变成你的，点数加 1。原来是 3 点的，加 1 点正好到 4 点 —— 跟着炸，连锁开始。</li>'+
      '<li><strong>出局与获胜</strong>：棋子被全部同化光就出局；最后还有棋子的人赢。</li>'+
      '<li><strong>第一手</strong>：不能下在已有棋子周围那 12 格里（上下左右各 2 格，加四个斜角）。</li>'+
      '<li><strong>第一颗棋子</strong>：落下就是临界状态（默认算 3 点），所以抢地盘那一步常常直接炸开。</li>'+
      '</ol>'+
      '<p>第一次玩就选 2 人、7×7、默认边界、4 级，以后想换再换。</p>'
  },
  'board-size': {
    title: '棋盘大小怎么选',
    body:
      '<p>棋盘越大，格子越多，一局拖得越久，也越难算清谁会先炸。</p>'+
      '<ul>'+
      '<li><strong>5×5 ~ 7×7</strong>：节奏快，几步就进连爆，新手推荐（默认 7×7）</li>'+
      '<li><strong>8×8 ~ 12×12</strong>：中盘拉锯，摸熟规则再玩</li>'+
      '<li><strong>13×13 ~ 19×19</strong>：长局，适合有耐心的人，也够多人混战</li>'+
      '</ul>'+
      '<p><strong>形状</strong>：除了正方形，还能选长方形（长宽各 5–19），或者用形状编辑器自己点出一个不规则棋盘——挖掉的格子就是「洞」。异形棋盘也支持全部边界：回环会绕过洞落到下一格，反弹会把撞到洞的能量弹回对面，降级则按形状轮廓算边缘和拐角；默认边界下棋子飞进洞才会消失。</p>'+
      '<p class="hint-tip">第一次玩就用默认 7×7，先感受一下「3 点再点一下就炸」是什么节奏。</p>'
  },
  'random-board': {
    title: '随机棋盘',
    body:
      '<p>按当前人数自动生成一块异形棋盘：棋盘大小随人数变化，再随机挖掉一些格子，'+
      '每次点「开始游戏」都会重新生成一块。</p>'+
      '<ul>'+
      '<li><strong>大小按人数</strong>：2 人 6×6，3~4 人 7×7，5~6 人 9×9，7 人以上 11×11</li>'+
      '<li><strong>保证连通</strong>：生成时会检查所有可用格连成一片，不会出现孤岛</li>'+
      '<li><strong>保证够用</strong>：可用格数按人数上限折算后一定容得下当前人数</li>'+
      '</ul>'+
      '<p class="hint-tip">挖掉的格子是「洞」，算形状边界：回环绕过去、反弹弹回来、降级按轮廓判定。</p>'
  },
  'border-mode': {
    title: '棋盘边界是什么',
    body:
      '<p>格子爆炸时朝上下左右各送一个点。它要是在棋盘边上，那几个「飞出棋盘」的点怎么办，就看这里。</p>'+
      '<ul>'+
      '<li><strong>默认边界</strong>：飞出棋盘的棋子直接消失。最直观，新手推荐</li>'+
      '<li><strong>回环边界</strong>：从右边飞出去，从左边飞回来，棋盘成了甜甜圈，一个点都不丢</li>'+
      '<li><strong>反弹边界</strong>：飞出去的能量弹回对面，边上和角落更容易堆出二级棋子</li>'+
      '<li><strong>降级边界</strong>：中央 4 点才爆，形状边缘 3 点就爆，拐角 2 点就爆。越靠边越危险</li>'+
      '<li><strong>随机边界</strong>：开局随机抽一种，整局都按它来</li>'+
      '</ul>'+
      '<p class="hint-tip">「降级边界」不能和「3 级 / 5 级」阈值一起用，选了会自动改回 4 级。</p>'+
      '<p class="hint-tip">不规则棋盘上的「洞」算形状边界：回环绕过去、反弹弹回来、降级按轮廓判定。</p>'
  },
  'cap-style': {
    title: '双爆方式是什么',
    body:
      '<p>只有把阈值选成 <strong>5 级</strong> 时才会出现这一项。阈值高了，光靠「每个方向各送 1 点」不容易炸开，所以高阈值会让某个方向多送一份能量，这里选的就是「怎么多送」。</p>'+
      '<ul>'+
      '<li><strong>相邻一格爆两个</strong>：某个方向相邻的那一格直接吃 2 点。把那一格一口气压到临界，下一步很容易连锁</li>'+
      '<li><strong>相邻两格各爆一个</strong>：某个方向连着推两格，每格各 1 点。推得更远，适合隔着空格切进去</li>'+
      '</ul>'+
      '<p>具体是哪个方向，每一炸都会重新随机。</p>'
  },
  'rank-metric': {
    title: '局内排名依据',
    body:
      '<p>棋盘上方那一排玩家标签，按什么排序。</p>'+
      '<ul>'+
      '<li><strong>ML 评分</strong>（默认）：用 AI 的评估模型给每个局面打分，能反映「谁形势好」，而不只是占格多少。分数带正负，正数表示占优</li>'+
      '<li><strong>棋子数</strong>：谁占的格子多谁排前面，最直观</li>'+
      '<li><strong>点数</strong>：按棋子点数总和排，堆得厚的在前</li>'+
      '</ul>'+
      '<p>不管选哪个，已淘汰的玩家都会沉到末尾。ML 评分是异步算的，刚开局那几步可能还没算出来，此时会先按棋子数排。</p>'
  },
  'win-condition': {
    title: '胜负判定怎么选',
    body:
      '<p>默认是「只剩一人」，也就是把别人的棋子全部同化掉才算赢。另外两种是<strong>提前结束</strong>的条件，用来防止大优局面还要磨很久。</p>'+
      '<ul>'+
      '<li><strong>只剩一人</strong>：最经典的玩法，棋子被清空即出局</li>'+
      '<li><strong>棋子数碾压</strong>：某人的棋子数 ≥ 其余所有人棋子数之和，当场判他赢</li>'+
      '<li><strong>点数碾压</strong>：某人的点数 ≥ 其余所有人点数之和，当场判他赢</li>'+
      '</ul>'+
      '<p>两种「碾压」判定都需要<strong>至少 3 人在场</strong>才有意义 —— 两个人时「其余人之和」就是对方的量，容易误解，所以 2 人局只提供「只剩一人」。</p>'+
      '<p><strong>前两轮不判碾压</strong>：每人各走一手算一轮，N 人局的前 2N 手只按「只剩一人」结算。开局第一手就可能连锁爆炸，让先手一下子多过其余人之和 —— 那是开局运气，不是实力差距。</p>'
  },
  'cheat-mode': {
    title: '作弊模式是什么',
    body:
      '<p>给本地对局开一个「🛠 作弊」按钮，用来临时改局面：复活已淘汰的玩家、在空白处长棋子、把棋子转化给指定玩家、强行换人、清空格子。</p>'+
      '<p class="hint-tip">它会打乱回合顺序和棋子归属，胜负与评分都可能失真 —— 正常对局建议关闭。</p>'+
      '<ul>'+
      '<li><strong>默认开启</strong>：开着的时候对局页显示这个按钮，可以在配置里关掉</li>'+
      '<li><strong>只在本地对局可用</strong>：联机对局没有，因为只改本机棋盘会让两端对不上</li>'+
      '<li><strong>每一步都留痕</strong>：作弊写进对局历史，回放到那一步会标出「本步为作弊」，之后按作弊后的局面继续播放</li>'+
      '</ul>'+
      '<p class="hint-tip">这个开关记在游戏配置里，可以和边界、阈值一起存成预设。</p>'
  },
  'cap-mode': {
    title: '爆炸阈值是什么',
    body:
      '<p>格子里攒到几个点才炸，这里选的就是那个数字。默认 4 点。</p>'+
      '<ul>'+
      '<li><strong>3 级（速爆）</strong>：3 点就炸，而且每炸一次有一个方向不送点。快，也乱</li>'+
      '<li><strong>4 级（标准）</strong>：4 点炸，朝上下左右各送一点。默认玩法</li>'+
      '<li><strong>5 级（重炮）</strong>：5 点才炸，但有一个方向会连送两点。憋得久，炸得狠</li>'+
      '<li><strong>随机</strong>：开局随机抽 3 / 4 / 5 之一，整局都按它来</li>'+
      '</ul>'+
      '<p class="hint-tip">3 级和 5 级都不能配「降级边界」。另外，你落下的第一颗棋子，直接就是「差一点就炸」的样子。</p>'
  },
  'players': {
    title: '能几个人一起玩',
    body:
      '<p>2~10 人，一台设备上轮流点，不用联网。</p>'+
      '<ul>'+
      '<li>每个人都能单独设成<strong>真人</strong>或 <strong>AI</strong>。全真人就是本地轮流下，全 AI 就是 AI 斗蛐蛐看戏，混着来也行</li>'+
      '<li>人数上限跟棋盘大小绑着：5×5 最多 5 人，6×6 最多 7 人，更大的棋盘能到 10 人</li>'+
      '</ul>'+
      '<p class="hint-tip">定好人数后，点下面的玩家卡片就能改名字和 AI 参数。</p>'
  },
  'player-config': {
    title: '怎么设置每位玩家',
    body:
      '<p>点下面任意一张玩家卡片，改名字、换类型（真人 / 各类 AI），顺便调这位 AI 的搜索深度、随机刻度、评估函数。</p>'+
      '<p>卡片上写的算法名就是它现在的 AI 类型。改完点「确认」，再点页面最下面的「开始游戏」。</p>'
  },
  'ai-type': {
    title: 'AI 类型怎么选',
    body:
      '<ul>'+
      '<li><strong>人类</strong>：自己点，不用 AI</li>'+
      '<li><strong>AI 策略</strong>：照固定规则出招，不搜索，一秒就下完。最快也最弱，新手拿它练手</li>'+
      '<li><strong>A-B（Alpha-Beta）</strong>：会往后推演好几步再决定，四种里最强（360 局含异形棋盘测试胜率 75.6%）</li>'+
      '<li><strong>PVS</strong>：A-B 的加速版，规则棋盘上两者接近（60.0%），同样深度下更快</li>'+
      '<li><strong>策略</strong>：按人工优先级出招，最快，新手和低配设备用得上</li>'+
      '</ul>'+
      '<p class="hint-tip">想轻松赢选「AI 策略」，想被打服选「A-B」。</p>'
  },
  'search-depth': {
    title: '搜索深度是什么',
    body:
      '<p>AI 往后推的步数（层数）。数字越大，它越能看到后面的连锁爆炸，也越强。</p>'+
      '<p>代价是时间：每加深一层，要算的走法成倍增加。手机上一般 1~3 层。</p>'+
      '<p class="hint-tip">想有来有回就用 1~2 层。AI 会犯错，你才有机会翻盘。</p>'
  },
  'random-scale': {
    title: '随机刻度是什么',
    body:
      '<p>AI 的「手滑程度」。数字越大，它越常不走最优解，给你的机会越多。</p>'+
      '<ul>'+
      '<li><strong>0%</strong>：每步都下它认为最好的，最强</li>'+
      '<li><strong>10% ~ 30%</strong>：偶尔失误，对局更有戏</li>'+
      '</ul>'+
      '<p>开局时随机值固定在 40%，之后随对局推进慢慢降到你设的数字。前期乱打，后期认真。</p>'+
      '<p class="hint-tip">「AI 策略」不吃这个设置。</p>'
  },
  'eval-func': {
    title: '评估函数怎么选',
    body:
      '<p>AI 判断「现在局势好不好」的打分方式。</p>'+
      '<ul>'+
      '<li><strong>ML 模型</strong>：拿大量对局数据训练出来的打分模型，判断更准，默认选它</li>'+
      '<li><strong>点数</strong>：只看「我的点数减对手点数」，最简单直观，算得最快</li>'+
      '<li><strong>棋子数</strong>：只看「我的棋子数减对手棋子数」，不管棋子等级</li>'+
      '<li><strong>手写规则</strong>：作者手写的位置和威胁优先级，处在两者之间（旧配置原本就是手写的才出现）</li>'+
      '</ul>'+
      '<p class="hint-tip">不确定就保持「ML 模型」。</p>'
  },
  'ai-advice': {
    title: '走法建议怎么用',
    body:
      '<p>让 AI 帮你算这一步该下哪儿。算完会在棋盘上高亮推荐位置，听不听随你。</p>'+
      '<ul>'+
      '<li>只算<strong>这一步</strong>，不会自动帮你接着走</li>'+
      '<li>算法越强、深度越高，建议越靠谱，但等得也越久。手机上 A-B / PVS 深度 1~3 够用</li>'+
      '</ul>'
  },
};

/** 打开说明弹窗（界面各处「!」按钮调用） */
function openHint(key){
  const hint=HINTS[key];
  if(!hint)return;
  const t=document.getElementById('hintModalTitle');
  const b=document.getElementById('hintModalBody');
  if(!t||!b)return;
  t.textContent=hint.title;
  b.innerHTML=hint.body;
  b.scrollTop=0;
  openModal('hintModal');
}
function showMsg(t,c){
  let el=document.getElementById('msg');el.textContent=t;el.className=c||'';
  // aria-live 只在有内容时开启：3 秒后清空若仍开着，读屏会把“空”也播报一次
  clearTimeout(showMsg._t);
  el.setAttribute('aria-live',t?'polite':'off');
  if(t)showMsg._t=setTimeout(()=>{
    el.setAttribute('aria-live','off');
    el.textContent='';el.className='';
  },3000);
}

let playerConfigs=[];
let editingPlayerIdx=-1;
// 使用已有的 COLOR_NAMES 常量
let _editingPlayerColor=COLORS[0];
let _colorEditingIdx=-1;
let _cpColor='#E74C3C',_cpH=0,_cpS=0,_cpV=0,_cpDragging=false,_cpBound=false;
const COLOR_CONFLICT_DELTA=20;
const COLOR_SEVERE_DELTA=8;
const COLOR_SUGGESTIONS=[
  '#E74C3C','#F39C12','#F1C40F','#2ECC71','#1ABC9C','#3498DB','#9B59B6','#E91E63',
  '#FF6B6B','#FF9F43','#FECA57','#1DD1A1','#00D2D3','#54A0FF','#5F27CD','#FF6B81',
  '#A3CB38','#009432','#1289A7','#0652DD','#9980FA','#EE5A24','#C23616','#7D5FFF'
];

function hexToLab(hex){
  const c=normalizeHexColor(hex);
  if(!c)return null;
  const conv=function(u){
    u=u/255;
    return u<=0.04045?u/12.92:Math.pow((u+0.055)/1.055,2.4);
  };
  const r=conv(parseInt(c.slice(1,3),16));
  const g=conv(parseInt(c.slice(3,5),16));
  const b=conv(parseInt(c.slice(5,7),16));
  const x=(r*0.4124+g*0.3576+b*0.1805)/0.95047;
  const y=(r*0.2126+g*0.7152+b*0.0722);
  const z=(r*0.0193+g*0.1192+b*0.9505)/1.08883;
  const f=function(t){return t>0.008856?Math.cbrt(t):(7.787*t+16/116)};
  const fx=f(x),fy=f(y),fz=f(z);
  return [116*fy-16,500*(fx-fy),200*(fy-fz)];
}
function colorDeltaE(a,b){
  const la=hexToLab(a),lb=hexToLab(b);
  if(!la||!lb)return Infinity;
  return Math.sqrt(Math.pow(la[0]-lb[0],2)+Math.pow(la[1]-lb[1],2)+Math.pow(la[2]-lb[2],2));
}
function colorNameForHex(hex){
  const i=COLORS.indexOf(normalizeHexColor(hex));
  return i>=0?COLOR_NAMES[i]:'';
}
function otherPlayerColorInfos(idx){
  const out=[];
  if(_inGameSettingsMode){
    const colors=normalizePlayerColors(_playerColors,maxPlayers);
    for(let p=0;p<maxPlayers;p++){
      if(p===idx)continue;
      out.push({
        player:p,
        name:(_colorNames&&_colorNames[p])||(aiPlayers.has(p)?'AI '+(p+1):'玩家 '+(p+1)),
        color:colors[p],
      });
    }
  }else if(typeof playerConfigs!=='undefined'){
    for(let p=0;p<playerConfigs.length;p++){
      if(p===idx)continue;
      const cfg=playerConfigs[p]||{};
      out.push({
        player:p,
        name:cfg.name||('玩家 '+(p+1)),
        color:normalizeHexColor(cfg.color)||COLORS[p%COLORS.length],
      });
    }
  }
  return out;
}
function colorConflictInfo(color,idx){
  const curLab=hexToLab(color);
  if(!curLab)return {nearest:null,near:[],all:[]};
  const all=otherPlayerColorInfos(idx).map(function(o){
    const d=colorDeltaE(color,o.color);
    return {player:o.player,name:o.name,color:o.color,delta:d};
  }).filter(function(o){return Number.isFinite(o.delta)}).sort(function(a,b){return a.delta-b.delta});
  return {nearest:all[0]||null,near:all.filter(function(o){return o.delta<=COLOR_CONFLICT_DELTA}),all:all};
}
function findColorSuggestions(count,color,idx){
  const info=colorConflictInfo(color,idx);
  const curLab=hexToLab(color);
  const list=[];
  for(const raw of COLOR_SUGGESTIONS){
    const c=normalizeHexColor(raw);
    if(!c||c===normalizeHexColor(color))continue;
    const lab=hexToLab(c);
    if(!lab)continue;
    let min=100;
    for(const o of (info.all||[])){
      const d=colorDeltaE(c,o.color);
      if(Number.isFinite(d)&&d<min)min=d;
    }
    const cur=curLab?colorDeltaE(c,color):100;
    list.push({color:c,min:min,cur:cur});
  }
  list.sort(function(a,b){return (b.min-a.min)||(b.cur-a.cur)});
  const picked=[];
  for(const x of list){
    if(picked.length>=count)break;
    if(x.min>COLOR_CONFLICT_DELTA&&x.cur>12)picked.push(x.color);
  }
  if(picked.length<count){
    for(const x of list){
      if(picked.length>=count)break;
      if(!picked.includes(x.color))picked.push(x.color);
    }
  }
  return picked;
}
function currentEditingPlayerLabel(){
  const nameInput=document.getElementById('playerNameInput');
  let label=(_inGameSettingsMode&&_colorNames&&_colorNames[_colorEditingIdx])||'';
  if(!label&&nameInput)label=nameInput.value.trim();
  if(!label)label='玩家 '+(_colorEditingIdx+1);
  return label;
}
function updateColorPreview(){
  const c=normalizeHexColor(_editingPlayerColor)||COLORS[0];
  const dot=document.getElementById('playerColorPreviewDot');
  const name=document.getElementById('playerColorPreviewName');
  const hex=document.getElementById('playerColorPreviewHex');
  const label=currentEditingPlayerLabel();
  if(dot)dot.style.background=c;
  if(name)name.textContent=label;
  if(hex)hex.textContent=c;
}
function colorConflictHtml(color,info,mode){
  const nearest=info.near[0];
  const severe=nearest.delta<=COLOR_SEVERE_DELTA;
  const colorName=colorNameForHex(nearest.color);
  const otherText=(colorName?colorName+' ':'')+nearest.color;
  const more=info.near.length>1?' 另有 '+(info.near.length-1)+' 位玩家颜色也接近。':'';
  const suggestions=findColorSuggestions(3,color,_colorEditingIdx);
  const sugg= suggestions.map(function(c){
    const call=mode==='picker'?"cpPickColor('"+c+"')":"setEditingPlayerColor('"+c+"','suggest')";
    return '<button type="button" class="color-suggest-btn" onclick="'+call+'" title="使用 '+c+'"><span class="color-suggest-dot" style="background:'+c+'"></span>'+c+'</button>';
  }).join('');
  return '<div class="color-conflict-head"><span class="color-conflict-icon">!</span><div class="color-conflict-body">'+
      '<div class="color-conflict-title">与「'+escapeHtml(nearest.name)+'」的颜色'+(severe?'几乎相同':'太接近')+'</div>'+
      '<div class="color-conflict-desc">色差 ΔE '+nearest.delta.toFixed(1)+'，低于清晰区分阈值。对方是 '+escapeHtml(otherText)+'。棋子和爆炸轨迹在棋盘上不易区分，建议换用区分度更高的颜色。'+more+'</div>'+
      '<div class="color-conflict-compare"><span class="color-conflict-swatch" style="background:'+normalizeHexColor(color)+'"></span><span class="color-conflict-note">当前</span><span class="color-conflict-swatch" style="background:'+nearest.color+'"></span><span class="color-conflict-note">'+escapeHtml(nearest.name)+'</span></div>'+
      (sugg?'<div class="color-conflict-suggest"><span class="color-conflict-suggest-label">建议换用</span>'+sugg+'</div>':'')+
    '</div></div>';
}
function updateColorConflictPanel(){
  const box=document.getElementById('playerColorConflict');
  if(!box)return;
  const info=colorConflictInfo(_editingPlayerColor,_colorEditingIdx);
  if(!info.nearest||!info.near.length){
    box.style.display='none';box.innerHTML='';box.className='color-conflict';
    return;
  }
  const nearest=info.near[0];
  const severe=nearest.delta<=COLOR_SEVERE_DELTA;
  box.className='color-conflict'+(severe?' severe':'');
  box.innerHTML=colorConflictHtml(_editingPlayerColor,info,'player');
  box.style.display='block';
}
function updateColorEditor(){
  updateColorPreview();
  updateColorConflictPanel();
}

function renderPlayerColorPresets(selected){
  const box=document.getElementById('playerColorPresets');
  if(!box)return;
  box.innerHTML='';
  COLORS.forEach(function(color,idx){
    const b=document.createElement('button');
    b.type='button';
    b.className='color-swatch'+(color===selected?' selected':'');
    b.style.background=color;
    b.title=COLOR_NAMES[idx]||color;
    b.setAttribute('aria-label','预设颜色 '+(COLOR_NAMES[idx]||color));
    b.setAttribute('aria-pressed',color===selected?'true':'false');
    b.onclick=function(){setEditingPlayerColor(color,'preset')};
    box.appendChild(b);
  });
}
function setEditingPlayerColor(value,source){
  const c=normalizeHexColor(value);
  if(!c)return;
  _editingPlayerColor=c;
  const picker=document.getElementById('playerColorPicker');
  const hex=document.getElementById('playerColorHex');
  const invalid=document.getElementById('playerColorInvalid');
  if(picker&&source!=='picker')picker.value=c;
  if(hex){
    if(source!=='hex')hex.value=c;
    hex.classList.remove('player-color-invalid');
  }
  if(invalid)invalid.style.display='none';
  renderPlayerColorPresets(c);
  updateColorEditor();
}
function initPlayerColorControls(idx,color){
  _colorEditingIdx=idx;
  _editingPlayerColor=normalizeHexColor(color)||COLORS[idx%COLORS.length];
  const picker=document.getElementById('playerColorPicker');
  const hex=document.getElementById('playerColorHex');
  const invalid=document.getElementById('playerColorInvalid');
  if(picker)picker.value=_editingPlayerColor;
  if(hex){hex.value=_editingPlayerColor;hex.classList.remove('player-color-invalid')}
  if(invalid)invalid.style.display='none';
  renderPlayerColorPresets(_editingPlayerColor);
  updateColorEditor();
  if(picker)picker.oninput=function(){setEditingPlayerColor(this.value,'picker')};
  if(hex){
    hex.oninput=function(){
      const raw=this.value.trim();
      const c=normalizeHexColor(this.value);
      const bad=!!raw&&!c;
      this.classList.toggle('player-color-invalid',bad);
      const inv=document.getElementById('playerColorInvalid');
      if(inv)inv.style.display=bad?'block':'none';
      if(c)setEditingPlayerColor(c,'hex');
    };
  }
  const nameInput=document.getElementById('playerNameInput');
  if(nameInput)nameInput.oninput=updateColorPreview;
}
function readPlayerColorFromModal(){
  const hex=document.getElementById('playerColorHex');
  const raw=hex?hex.value.trim():'';
  const invalid=document.getElementById('playerColorInvalid');
  if(raw){
    const c=normalizeHexColor(raw);
    if(!c){
      if(hex){hex.classList.add('player-color-invalid');hex.focus();}
      if(invalid)invalid.style.display='block';
      showMsg('颜色格式无效，请输入 #RRGGBB','error');
      return null;
    }
    if(invalid)invalid.style.display='none';
    return c;
  }
  if(invalid)invalid.style.display='none';
  return normalizeHexColor(_editingPlayerColor);
}
function confirmColorConflict(color){
  const info=colorConflictInfo(color,_colorEditingIdx);
  if(info.nearest&&info.nearest.delta<=COLOR_SEVERE_DELTA){
    return window.confirm('与「'+info.nearest.name+'」的颜色几乎相同，仍要使用吗？');
  }
  return true;
}

function hsvToRgb(h,s,v){
  h=((h%360)+360)%360;
  const c=v*s;
  const x=c*(1-Math.abs((h/60)%2-1));
  const m=v-c;
  let r=0,g=0,b=0;
  if(h<60){r=c;g=x}
  else if(h<120){r=x;g=c}
  else if(h<180){g=c;b=x}
  else if(h<240){g=x;b=c}
  else if(h<300){r=x;b=c}
  else{r=c;b=x}
  return [Math.round((r+m)*255),Math.round((g+m)*255),Math.round((b+m)*255)];
}
function hsvToHex(h,s,v){
  return '#'+hsvToRgb(h,s,v).map(function(x){return x.toString(16).padStart(2,'0')}).join('').toUpperCase();
}
function hexToHsv(hex){
  const c=normalizeHexColor(hex);
  if(!c)return {h:0,s:0,v:0};
  const r=parseInt(c.slice(1,3),16)/255;
  const g=parseInt(c.slice(3,5),16)/255;
  const b=parseInt(c.slice(5,7),16)/255;
  const max=Math.max(r,g,b),min=Math.min(r,g,b),d=max-min;
  let h=0;
  if(d){
    if(max===r)h=((g-b)/d)%6;
    else if(max===g)h=(b-r)/d+2;
    else h=(r-g)/d+4;
    h*=60;if(h<0)h+=360;
  }
  return {h:h,s:max?d/max:0,v:max};
}
function cpRender(updateHexInput){
  const hex=_cpColor;
  const sw=document.getElementById('cpPreviewSwatch');
  const hexText=document.getElementById('cpPreviewHex');
  const name=document.getElementById('cpPreviewName');
  const hue=document.getElementById('cpHue');
  const sv=document.getElementById('cpSv');
  const thumb=document.getElementById('cpSvThumb');
  const hexInput=document.getElementById('cpHex');
  const rgbEl=document.getElementById('cpRgb');
  if(sw)sw.style.background=hex;
  if(hexText)hexText.textContent=hex;
  if(name)name.textContent=currentEditingPlayerLabel();
  if(hue)hue.value=String(Math.round(_cpH));
  if(sv)sv.style.background='linear-gradient(to top,#000,transparent),linear-gradient(to right,#fff,hsl('+_cpH.toFixed(1)+',100%,50%))';
  if(thumb){thumb.style.left=(_cpS*100)+'%';thumb.style.top=((1-_cpV)*100)+'%';}
  if(hexInput&&updateHexInput!==false){hexInput.value=hex;hexInput.classList.remove('player-color-invalid');}
  const rgb=hsvToRgb(_cpH,_cpS,_cpV);
  if(rgbEl)rgbEl.textContent='RGB '+rgb.join(', ');
  if(updateHexInput!==false){
    const inv=document.getElementById('cpInvalid');
    if(inv)inv.style.display='none';
  }
}
function cpUpdateConflict(){
  const box=document.getElementById('cpConflict');
  if(!box)return;
  const info=colorConflictInfo(_cpColor,_colorEditingIdx);
  if(!info.nearest||!info.near.length){
    box.style.display='none';box.innerHTML='';box.className='color-conflict';
    return;
  }
  const nearest=info.near[0];
  box.className='color-conflict'+(nearest.delta<=COLOR_SEVERE_DELTA?' severe':'');
  box.innerHTML=colorConflictHtml(_cpColor,info,'picker');
  box.style.display='block';
}
function cpApplyFromHsv(updateHexInput){
  _cpColor=hsvToHex(_cpH,_cpS,_cpV);
  cpRender(updateHexInput);
  cpUpdateConflict();
}
function cpPickColor(hex){
  const c=normalizeHexColor(hex);
  if(!c)return;
  const hsv=hexToHsv(c);
  _cpH=hsv.h;_cpS=hsv.s;_cpV=hsv.v;_cpColor=c;
  cpRender(true);
  cpUpdateConflict();
}
function cpPickSv(e){
  const sv=document.getElementById('cpSv');
  if(!sv)return;
  const r=sv.getBoundingClientRect();
  if(!r.width||!r.height)return;
  _cpS=Math.max(0,Math.min(1,(e.clientX-r.left)/r.width));
  _cpV=1-Math.max(0,Math.min(1,(e.clientY-r.top)/r.height));
  cpApplyFromHsv(true);
}
function initColorPicker(){
  if(_cpBound)return;
  _cpBound=true;
  const sv=document.getElementById('cpSv');
  if(sv){
    sv.addEventListener('pointerdown',function(e){
      _cpDragging=true;
      try{sv.setPointerCapture(e.pointerId)}catch(_e){}
      e.preventDefault();
      cpPickSv(e);
    });
    sv.addEventListener('pointermove',function(e){if(_cpDragging)cpPickSv(e)});
    sv.addEventListener('pointerup',function(){_cpDragging=false});
    sv.addEventListener('pointercancel',function(){_cpDragging=false});
    sv.addEventListener('keydown',function(e){
      const step=e.shiftKey?0.1:0.03;
      if(e.key==='ArrowLeft')_cpS=Math.max(0,_cpS-step);
      else if(e.key==='ArrowRight')_cpS=Math.min(1,_cpS+step);
      else if(e.key==='ArrowUp')_cpV=Math.min(1,_cpV+step);
      else if(e.key==='ArrowDown')_cpV=Math.max(0,_cpV-step);
      else return;
      e.preventDefault();
      cpApplyFromHsv(true);
    });
    try{
      window.addEventListener('pointerup',function(){_cpDragging=false});
      window.addEventListener('pointercancel',function(){_cpDragging=false});
    }catch(e){}
  }
  const hue=document.getElementById('cpHue');
  if(hue)hue.addEventListener('input',function(){_cpH=parseFloat(this.value)||0;cpApplyFromHsv(true)});
  const hex=document.getElementById('cpHex');
  if(hex)hex.addEventListener('input',function(){
    const raw=this.value.trim();
    const c=normalizeHexColor(this.value);
    const bad=!!raw&&!c;
    this.classList.toggle('player-color-invalid',bad);
    const inv=document.getElementById('cpInvalid');
    if(inv)inv.style.display=bad?'block':'none';
    if(c){
      const hsv=hexToHsv(c);
      _cpH=hsv.h;_cpS=hsv.s;_cpV=hsv.v;_cpColor=c;
      cpRender(false);
      cpUpdateConflict();
    }
  });
}
function openColorPicker(){
  initColorPicker();
  const hex=normalizeHexColor(_editingPlayerColor)||COLORS[0];
  const hsv=hexToHsv(hex);
  _cpH=hsv.h;_cpS=hsv.s;_cpV=hsv.v;_cpColor=hex;
  cpRender(true);
  cpUpdateConflict();
  openModal('colorPickerModal');
}
function closeColorPicker(apply){
  if(apply){
    const hexInput=document.getElementById('cpHex');
    const raw=hexInput?hexInput.value.trim():'';
    if(raw&&!normalizeHexColor(raw)){
      if(hexInput){hexInput.classList.add('player-color-invalid');hexInput.focus();}
      const inv=document.getElementById('cpInvalid');
      if(inv)inv.style.display='block';
      return;
    }
    setEditingPlayerColor(_cpColor,'picker');
  }
  closeModal('colorPickerModal');
}

function openPlayerModal(idx){
  editingPlayerIdx=idx;
  const cfg=playerConfigs[idx];
  const pName=playerConfigs[idx]?.name||('玩家'+(idx+1));
  document.getElementById('playerModalTitle').textContent=pName+' 设置';
  // 设置页面显示名称输入框
  const nameRow=document.getElementById('playerNameInput').closest('.form-row');
  if(nameRow)nameRow.style.display='block';
  document.getElementById('playerNameInput').value=cfg.name||'';
  initPlayerColorControls(idx,cfg.color);
  document.getElementById('depthValue').textContent=String(cfg.depth);
  document.getElementById('randomScaleSlider').value=String(cfg.randomScale);
  document.getElementById('randomValueLabel').textContent=cfg.randomScale+'%';
  // 初始化类型按钮（updateModalRows 必须在此之后调用，否则读到上一轮残留状态）
  var btns=document.getElementById('playerTypeBtns');
  btns.querySelectorAll('.am-btn').forEach(function(b){b.classList.toggle('selected',b.dataset.value===cfg.type)});
  btns.querySelectorAll('.am-btn').forEach(function(b){b.onclick=function(){btns.querySelectorAll('.am-btn').forEach(function(x){x.classList.remove('selected')});this.classList.add('selected');updateModalRows();}});
  updateModalRows();
  document.getElementById('depthDecBtn').onclick=function(){var e=document.getElementById('depthValue');var v=parseInt(e.textContent)||2;if(v>1){v--;e.textContent=v}};
  document.getElementById('depthIncBtn').onclick=function(){var e=document.getElementById('depthValue');var v=parseInt(e.textContent)||2;if(v<10){v++;e.textContent=v}};
  document.getElementById('randomScaleSlider').oninput=function(){document.getElementById('randomValueLabel').textContent=this.value+'%'};
  // 初始化评估函数按钮
  renderEvalToggle(document.getElementById('playerEvalToggle'),evalKindOf(cfg));
  openModal('playerConfigModal');
}
function updateModalRows(){
  var btns=document.getElementById('playerTypeBtns');
  if(!btns)return;
  var sel=btns.querySelector('.am-btn.selected');
  var val=sel?sel.dataset.value:'human';
  var isAI=val!=='human';
  var needDepth=val==='alphabeta'||val==='pvs';
  var needEval=val==='alphabeta'||val==='pvs';
  document.getElementById('playerDepthRow').style.display=needDepth?'block':'none';
  document.getElementById('playerRandomRow').style.display=needDepth?'block':'none';
  document.getElementById('playerEvalRow').style.display=needEval?'block':'none';
}
function closePlayerModal(){
  _inGameSettingsMode=false;
  closeModal('playerConfigModal');
}
var _inGameSettingsMode=false;
var _inGameSettingsIdx=-1;
function openInGamePlayerConfig(idx){
  _inGameSettingsMode=true;
  _inGameSettingsIdx=idx;
  var pName=(_colorNames&&_colorNames[idx])||(aiPlayers.has(idx)?'AI '+(idx+1):'玩家 '+(idx+1));
  document.getElementById('playerModalTitle').textContent=pName+' 设置';
  // 局内不显示名称输入框
  const nameRow=document.getElementById('playerNameInput').closest('.form-row');
  if(nameRow)nameRow.style.display='none';
  var isAI=aiPlayers.has(idx);
  var cfg=aiConfigs[idx]||{};
  var curType=isAI?(cfg.algorithm||'strategy'):'human';
  var curDepth=cfg.depth||2;
  var curRandom=cfg.randomScale??10;
  var nameInput=document.getElementById('playerNameInput');
  if(nameInput)nameInput.value=pName;
  initPlayerColorControls(idx,playerColor(idx));
  document.getElementById('depthValue').textContent=String(curDepth);
  document.getElementById('randomScaleSlider').value=String(curRandom);
  document.getElementById('randomValueLabel').textContent=curRandom+'%';
  var btns=document.getElementById('playerTypeBtns');
  btns.querySelectorAll('.am-btn').forEach(function(b){b.classList.toggle('selected',b.dataset.value===curType)});
  btns.querySelectorAll('.am-btn').forEach(function(b){b.onclick=function(){btns.querySelectorAll('.am-btn').forEach(function(x){x.classList.remove('selected')});this.classList.add('selected');updateModalRows();}});
  updateModalRows();
  document.getElementById('depthDecBtn').onclick=function(){var e=document.getElementById('depthValue');var v=parseInt(e.textContent)||2;if(v>1){v--;e.textContent=v}};
  document.getElementById('depthIncBtn').onclick=function(){var e=document.getElementById('depthValue');var v=parseInt(e.textContent)||2;if(v<10){v++;e.textContent=v}};
  document.getElementById('randomScaleSlider').oninput=function(){document.getElementById('randomValueLabel').textContent=this.value+'%'};
  renderEvalToggle(document.getElementById('playerEvalToggle'),evalKindOf(cfg));
  openModal('playerConfigModal');
}
function saveInGamePlayerConfig(){
  var idx=_inGameSettingsIdx;
  var selBtn=document.querySelector('#playerTypeBtns .am-btn.selected');
  var newType=selBtn?selBtn.dataset.value:'human';
  var newDepth=parseInt(document.getElementById('depthValue').textContent)||2;
  var newRandom=parseInt(document.getElementById('randomScaleSlider').value)??10;
  var newEvalKind=readEvalToggle(document.getElementById('playerEvalToggle'),evalKindOf(aiConfigs[idx]));
  var newColor=readPlayerColorFromModal();
  if(!newColor)return;
  if(!confirmColorConflict(newColor))return;
  if(newType==='human'){
    if(aiPlayers.has(idx)){
      aiPlayers.delete(idx);
      delete aiConfigs[idx];
    }
  }else{
    aiPlayers.add(idx);
    aiConfigs[idx]={algorithm:newType,depth:newDepth,randomScale:newRandom};
    applyEvalKind(aiConfigs[idx],newEvalKind);
    if(!aiConfigs[0]){aiAlgorithm=newType;aiDepth=newDepth}
  }
  _inGameSettingsMode=false;
  closeModal('playerConfigModal');
  if(!_playerColors)_playerColors=normalizePlayerColors(null,maxPlayers);
  _playerColors[idx]=newColor;
  if(_lastGameConfig&&Array.isArray(_lastGameConfig.colors))_lastGameConfig.colors[idx]=newColor;
  renderBoard(true);
  renderPlayerBar();
  setBg(curPlayer);
  if(!gameOver&&idx===curPlayer&&aiPlayers.has(idx)&&hasPieces(idx,board)){
    setTimeout(function(){triggerAI()},300);
  }
}

function savePlayerConfig(){
  if(_inGameSettingsMode){
    saveInGamePlayerConfig();
    return;
  }
  const cfg=playerConfigs[editingPlayerIdx];
  const newColor=readPlayerColorFromModal();
  if(!newColor)return;
  if(!confirmColorConflict(newColor))return;
  cfg.name=document.getElementById('playerNameInput').value.trim();
  cfg.color=newColor;
  var selBtn=document.querySelector('#playerTypeBtns .am-btn.selected');
  cfg.type=selBtn?selBtn.dataset.value:'human';
  cfg.depth=parseInt(document.getElementById('depthValue').textContent)||2;
  cfg.randomScale=parseInt(document.getElementById('randomScaleSlider').value)??10;
  applyEvalKind(cfg,readEvalToggle(document.getElementById('playerEvalToggle'),evalKindOf(cfg)));
  closePlayerModal();
  generatePlayerConfigs();
}
function generatePlayerConfigs(){
  const cnt=getSel('setupPlayersGroup')||2;
  const sz=getSel('setupSizeGrid')||7;
  const maxP=getMaxPlayersBySize(sz);
  const realCnt=Math.min(cnt,maxP);
  while(playerConfigs.length<realCnt){
    const i=playerConfigs.length;
    playerConfigs.push({name:'',color:COLORS[i%COLORS.length],type:i===0?'human':'strategy',depth:2,randomScale:10,evalKind:'ml',useMlEval:true});
  }
  if(playerConfigs.length>realCnt)playerConfigs.length=realCnt;
  const container=document.getElementById('playerConfigList');
  container.innerHTML='';
  for(let i=0;i<realCnt;i++){
    const cfg=playerConfigs[i];
    const div=document.createElement('div');div.className='player-config-item';
    const dot=document.createElement('span');dot.className='color-dot';dot.style.background=normalizeHexColor(cfg.color)||COLORS[i%COLORS.length];
    const info=document.createElement('div');info.className='player-info';
    const nameText=cfg.name||('玩家 '+(i+1));
    const typeLabels={human:'人类',strategy:'AI·策略',alphabeta:'AI·A-B',pvs:'AI·PVS'};
    const typeText=typeLabels[cfg.type]||'人类';
    let detail=typeText;
    if(cfg.type!=='human'&&cfg.type!=='strategy')detail+=' · 深度 '+cfg.depth;
    if(cfg.type!=='human'&&cfg.type!=='strategy')detail+=' · 随机 '+cfg.randomScale+'%';
    if(cfg.type==='alphabeta'||cfg.type==='pvs')detail+=' · '+evalKindLabel(cfg);
    info.innerHTML='<strong>'+nameText+'</strong><span>'+detail+'</span>';
    const hint=document.createElement('span');hint.className='edit-hint';hint.textContent='编辑';
    div.appendChild(dot);div.appendChild(info);div.appendChild(hint);
    div.onclick=function(){openPlayerModal(i)};
    container.appendChild(div);
  }
  // 显示/隐藏评估函数行（有 AI 时显示）
  const er=document.getElementById('setupEvalRow');
  if(er){er.style.display=playerConfigs.some(c=>c.type!=='human')?'flex':'none'}
}

// 恢复上次开局用的棋盘大小/人数。
// 只负责还原选择，兼容性校验交给随后执行的 setupLobbySync。
function restoreLastSetup(){
  const last=appSettings.lastSetup;
  if(!last)return;
  const sg=document.getElementById('setupSizeGrid');
  const pg=document.getElementById('setupPlayersGroup');
  if(sg&&last.sz){
    const b=sg.querySelector('.size-btn[data-value="'+last.sz+'"]');
    if(b)setSelected(sg,b);
  }
  if(pg&&last.cnt){
    const b=pg.querySelector('.gb[data-value="'+last.cnt+'"]');
    if(b)setSelected(pg,b);
  }
}

// ─── 棋盘形状（开局页） ───
// 正方形走原来的尺寸按钮；长方形在这里选行/列；自定义跳形状编辑器页面。
function currentShapeMode(){
  // 注意用 getSelStr：getSel 是数字版，对 'square' 这种值取 parseInt 会得到 NaN
  const v=getSelStr('shapeModeGroup');
  return (v==='rect'||v==='custom'||v==='random')?v:'square';
}

/* ═══════ 随机棋盘 ═══════
 * 按人数挑一个大小合适的棋盘，再挖成连通的异形。
 * 生成结果必须满足两件事：
 *   1) 可用格连通 —— 断开的区域等于死棋，对局没法展开
 *   2) 可用格数折算的人数上限 ≥ 当前人数 —— 否则开局就有一半人没地方落子
 * 随机挖法：先挖贴边/贴角的矩形块（天然形成 L / U / 口 这类形状），
 * 再撒几个散点。每挖一次都校验上面两条，不合格就回滚。 */
let _randomShapeCache={cnt:0,board:null};

function randomBoardSize(cnt){
  // 与 getMaxPlayersByArea 的分档对齐，并留出挖洞后仍够用的余量
  if(cnt<=2)return 6;
  if(cnt<=4)return 7;
  if(cnt<=6)return 9;
  return 11;
}

// 连通性检查：从第一个可用格出发，能否走遍所有可用格
function isConnectedCells(cells){
  const rows=cells.length,cols=cells[0]?cells[0].length:0;
  let start=null,total=0;
  for(let i=0;i<rows;i++)for(let j=0;j<cols;j++)if(cells[i][j]==='1'){total++;if(!start)start=[i,j]}
  if(!start)return false;
  const seen=new Set([start[0]*cols+start[1]]);
  const q=[start];
  while(q.length){
    const [i,j]=q.pop();
    const nb=[[i-1,j],[i+1,j],[i,j-1],[i,j+1]];
    for(const [ni,nj] of nb){
      if(ni<0||nj<0||ni>=rows||nj>=cols)continue;
      if(cells[ni][nj]!=='1')continue;
      const k=ni*cols+nj;
      if(seen.has(k))continue;
      seen.add(k);q.push([ni,nj]);
    }
  }
  return seen.size===total;
}

function countOpenCells(cells){
  let n=0;
  for(const row of cells)for(const c of row)if(c==='1')n++;
  return n;
}

// 生成一块随机异形棋盘。force=true 时忽略缓存，重新生成（点「开始游戏」时用）
function makeRandomShape(cnt,force){
  if(!force&&_randomShapeCache.cnt===cnt&&_randomShapeCache.board)return _randomShapeCache.board;
  const need=Math.max(12,cnt*6);        // 每人至少 6 个可用格，否则挤成一团
  let best=null;
  for(let attempt=0;attempt<40;attempt++){
    const size=randomBoardSize(cnt);
    const cells=Array.from({length:size},()=>Array(size).fill('1'));
    const area=size*size;
    const keepTarget=Math.max(need,Math.floor(area*(0.6+Math.random()*0.25)));
    let open=area;

    const tryCarve=(i,j)=>{
      if(cells[i][j]!=='1')return false;
      cells[i][j]='0';
      const left=open-1;
      if(left<keepTarget||left<need){cells[i][j]='1';return false}
      if(!isConnectedCells(cells)){cells[i][j]='1';return false}
      open=left;return true;
    };

    // 1) 挖 2~4 个贴角或贴边的矩形块
    const blocks=2+Math.floor(Math.random()*3);
    for(let b=0;b<blocks;b++){
      const h=1+Math.floor(Math.random()*Math.max(1,Math.floor(size/3)));
      const w=1+Math.floor(Math.random()*Math.max(1,Math.floor(size/3)));
      const i0=Math.random()<0.5?0:size-h;
      const j0=Math.random()<0.5?0:size-w;
      for(let i=i0;i<i0+h;i++)for(let j=j0;j<j0+w;j++){
        if(open<=keepTarget)break;
        tryCarve(i,j);
      }
    }
    // 2) 散点：随机再抠掉几个边角格，形状不会太规整
    const dots=Math.floor(size*size*0.04);
    for(let k=0;k<dots;k++){
      if(open<=keepTarget)break;
      const i=Math.floor(Math.random()*size),j=Math.floor(Math.random()*size);
      const nearEdge=(i===0||j===0||i===size-1||j===size-1);
      if(nearEdge)tryCarve(i,j);
    }

    const board={rows:size,cols:size,cells:cells.map(r=>r.join(''))};
    if(getMaxPlayersByArea(open)>=cnt&&isConnectedCells(cells)){
      best=board;
      break;
    }
    if(!best&&getMaxPlayersByArea(open)>=cnt)best=board;
  }
  if(!best){
    // 极端情况兜底：整盘可用，至少保证能开局
    const size=randomBoardSize(cnt);
    best={rows:size,cols:size,cells:Array.from({length:size},()=>'1'.repeat(size))};
  }
  _randomShapeCache={cnt,board:best};
  return best;
}
function fillRectSizeSelects(){
  [['rectRows',size||7],['rectCols',cols||7]].forEach(function(p){
    const el=document.getElementById(p[0]);
    if(!el)return;
    if(!el.options.length){
      for(let v=5;v<=19;v++){
        const o=document.createElement('option');
        o.value=String(v);o.textContent=String(v);
        el.appendChild(o);
      }
    }
    if(!el.value)el.value=String(p[1]);
  });
}
// 读出当前选中的棋盘尺寸（长方形走行/列选择器，其余按正方形）
function readSetupBoard(){
  const mode=currentShapeMode();
  if(mode==='random'){
    // 用当前人数生成（带缓存，setup 页反复调用不会抖动）；
    // 真正开局时 startUnifiedGame 会强制重新生成一次
    const cnt=getSel('setupPlayersGroup')||2;
    return makeRandomShape(cnt,false);
  }
  if(mode==='custom'){
    const rec=getActiveCustomBoard();
    if(rec)return {rows:rec.rows,cols:rec.cols,cells:rec.cells};
    const s=getSel('setupSizeGrid')||7;   // 一块都还没建：退回正方形，别让开局卡住
    return {rows:s,cols:s,cells:null};
  }
  if(mode==='rect'){
    fillRectSizeSelects();
    const rr=document.getElementById('rectRows'), cc=document.getElementById('rectCols');
    const r=parseInt(rr&&rr.value,10)||7;
    const c=parseInt(cc&&cc.value,10)||7;
    return {rows:r,cols:c,cells:null};
  }
  const s=getSel('setupSizeGrid')||7;
  return {rows:s,cols:s,cells:null};
}
// 形状切换：显示对应的尺寸控件
// jumpToEditor：只有用户亲手点「自定义」才跳编辑器。
// 初始化时不能跳 —— 否则从编辑器返回开局页又会被弹回去，永远退不出来。
function applyShapeMode(jumpToEditor){
  const mode=currentShapeMode();
  const sq=document.getElementById('squareSizeRow');
  const rc=document.getElementById('rectSizeRow');
  const rr=document.getElementById('randomShapeRow');
  // 只有正方形才显示那排尺寸按钮；长方形走行/列选择器；自定义与随机都不显示
  if(sq)sq.style.display=(mode==='square')?'':'none';
  if(rc)rc.style.display=(mode==='rect')?'':'none';
  if(rr)rr.style.display=(mode==='random')?'block':'none';
  if(mode==='random'){
    const hint=document.getElementById('randomShapeHint');
    const cnt=getSel('setupPlayersGroup')||2;
    const b=makeRandomShape(cnt,false);
    if(hint)hint.textContent='按当前 '+cnt+' 人生成：'+b.rows+'×'+b.cols+'，'
      +countOpenCells(b.cells)+' 个可用格（每次点「开始游戏」都会重新随机）。';
  }
  const cbr=document.getElementById('customBoardRow');
  if(cbr)cbr.style.display=(mode==='custom')?'flex':'none';
  if(mode==='custom')renderCustomBoardList();
  // 形状变化可能影响边界/阈值的兼容性（如降级 + 3/5 级互斥），刷新一次按钮状态
  if(typeof updateModeConflictUI==='function')updateModeConflictUI();
  if(mode==='custom'&&jumpToEditor){
    // 点「自定义」进来 = 编辑当前选中的那块；一块都没有就走新建
    const a=getActiveCustomBoard();
    openBoardEditor(a?a.id:null);
    return;
  }
  setupLobbySync();
}
// 进入开局页时初始化形状选择（默认正方形）
function initShapeMode(){
  fillRectSizeSelects();
  // 自定义棋盘栏目的三个按钮：都走 openBoardEditor / deleteCustomBoard，
  // 只在「自定义」形状下可见，但绑定一次即可（板块常驻 DOM）
  const nb=document.getElementById('customBoardNewBtn');
  if(nb)nb.onclick=function(){openBoardEditor(null)};
  const eb=document.getElementById('customBoardEditBtn');
  if(eb)eb.onclick=function(){
    const a=getActiveCustomBoard();
    if(!a){openBoardEditor(null);return;}
    openBoardEditor(a.id);
  };
  const db=document.getElementById('customBoardDelBtn');
  if(db)db.onclick=function(){
    const a=getActiveCustomBoard();
    if(!a){alert('还没有可删除的棋盘');return;}
    if(!confirm('删除「'+a.name+'」？'))return;
    deleteCustomBoard(a.id);
    renderCustomBoardList();
    setupLobbySync();
  };
  const g=document.getElementById('shapeModeGroup');
  if(g){
    g.querySelectorAll('.tg-btn').forEach(function(b){
      b.onclick=function(){
        g.querySelectorAll('.tg-btn').forEach(function(x){x.classList.remove('selected')});
        this.classList.add('selected');
        applyShapeMode(true);
      };
    });
  }
  applyShapeMode(false);
}

function setupLobbySync(){
  const cnt=getSel('setupPlayersGroup')||2;
  const bd=readSetupBoard();
  // 可用格数才是真容量：异形棋盘挖掉的洞不算，否则会允许比实际能落子的更多玩家
  const openCells=bd.cells?countOpenCells(bd.cells):bd.rows*bd.cols;
  const maxP=getMaxPlayersByArea(openCells);
  const pg=document.getElementById('setupPlayersGroup');
  if(pg){
    pg.querySelectorAll('.gb').forEach(b=>{b.style.display=parseInt(b.dataset.value)<=maxP?'':'none'});
    const sc=pg.querySelector('.selected');
    if(sc&&parseInt(sc.dataset.value)>maxP){
      const f=pg.querySelector('.gb:not([style*="display: none"])');
      if(f)setSelected(pg,f);
    }
  }
  // 方形尺寸按钮的可用性只在正方形模式下维护（长方形时那一栏是隐藏的）
  const sg=document.getElementById('setupSizeGrid');
  if(sg&&currentShapeMode()!=='rect'){
    sg.querySelectorAll('.size-btn').forEach(b=>{b.style.display=cnt<=getMaxPlayersBySize(parseInt(b.dataset.value))?'':'none'});
    const ss=sg.querySelector('.selected');
    if(ss&&cnt>getMaxPlayersBySize(parseInt(ss.dataset.value))){
      const f=sg.querySelector('.size-btn:not([style*="display: none"])');
      if(f)setSelected(sg,f);
    }
  }
  setTimeout(generatePlayerConfigs,10);
}

function prefersReducedMotion(){
  try{return !!(window.matchMedia&&window.matchMedia('(prefers-reduced-motion: reduce)').matches)}catch(e){return false}
}
function startEntryFx(){
  try{
    if(prefersReducedMotion()){document.body.classList.remove('entry-pending');return;}
    const begin=function(){document.body.classList.remove('entry-pending');playEntryFx();};
    const raf=window.requestAnimationFrame||function(fn){return setTimeout(fn,16)};
    raf(function(){raf(function(){setTimeout(begin,120);});});
  }catch(e){try{document.body.classList.remove('entry-pending')}catch(_e){}}
}
function playEntryFx(){
  try{
    const overlay=document.getElementById('fxOverlay');
    if(overlay){
      overlay.style.setProperty('--fx-x',((window.innerWidth||0)/2)+'px');
      overlay.style.setProperty('--fx-y',((window.innerHeight||0)/2)+'px');
      overlay.classList.remove('run','light');
      void overlay.offsetWidth;
      overlay.classList.add('run');
    }
    document.body.classList.remove('entry-fx');
    void document.body.offsetWidth;
    document.body.classList.add('entry-fx');
    const token=++_fxToken;
    setTimeout(function(){
      try{document.body.classList.remove('entry-fx')}catch(e){}
      if(token!==_fxToken)return;
      if(overlay)overlay.classList.remove('run','light');
    },1800);
  }catch(e){}
}
let _startFxTimer=0;
let _fxToken=0;
function playStartFx(originEl,mode){
  try{
    if(prefersReducedMotion())return;
    const token=++_fxToken;
    const overlay=document.getElementById('fxOverlay');
    const rect=originEl&&originEl.getBoundingClientRect?originEl.getBoundingClientRect():null;
    const x=rect&&rect.width?rect.left+rect.width/2:(window.innerWidth||0)/2;
    const y=rect&&rect.height?rect.top+rect.height/2:(window.innerHeight||0)/2;
    if(overlay){
      overlay.style.setProperty('--fx-x',x+'px');
      overlay.style.setProperty('--fx-y',y+'px');
      overlay.classList.remove('run','light');
      void overlay.offsetWidth;
      if(mode!=='game')overlay.classList.add('light');
      overlay.classList.add('run');
    }
    if(mode==='game'){
      document.body.classList.remove('game-start-fx');
      void document.body.offsetWidth;
      document.body.classList.add('game-start-fx');
    }
    if(_startFxTimer)clearTimeout(_startFxTimer);
    _startFxTimer=setTimeout(function(){
      if(token!==_fxToken)return;
      try{document.body.classList.remove('game-start-fx')}catch(e){}
      if(overlay)overlay.classList.remove('run','light');
    },1100);
  }catch(e){}
}
function startSetupWithFx(btn){
  playStartFx(btn,'setup');
  Router.navigate('gameSetup');
}
function startUnifiedGame(originBtn){
  playStartFx(originBtn,'game');
  const cnt=getSel('setupPlayersGroup')||2;
  // 随机棋盘：点「开始游戏」这一下才真正生成，每次都不一样
  const bd=(currentShapeMode()==='random')?makeRandomShape(cnt,true):readSetupBoard();
  const sz=bd.rows;
  size=bd.rows;cols=bd.cols;boardCells=bd.cells||null;   // 行、列、空洞位图
  // 记住本次开局配置，下次进 setup 页时恢复（appSettings 会持久化）
  appSettings.lastSetup={sz:sz,cnt:cnt};
  saveSettings();
  generatePlayerConfigs();
  gameCount=(gameCount||0)+1;   // 文档里的开局随机衰减按局数走
  let aiCount=0;
  for(let i=0;i<cnt;i++){
    if(playerConfigs[i].type!=='human')aiCount++;
  }
  if(aiCount===0)startLocalFromSetup(sz,cnt);
  else if(aiCount===cnt)startEveFromSetup(sz,cnt);
  else startAIFromSetup(sz,cnt);
}
function startLocalFromSetup(sz,cnt){
  const bdCells=boardCells;   // 本局棋盘形状（随机/自定义时非 null），存进 _lastGameConfig 供「再来一局」
  clearSavedGameState();
  location.hash='#game';
  resetRoundHistory();
  undoStack=[];
  size=sz;maxPlayers=cnt;
  const _gc=readGameConfigFromDom();
  const userBorderMode=_gc.borderMode;
  const userCapMode=_gc.capMode;
  borderMode=userBorderMode;
  capMode=userCapMode;
  capStyle=_gc.capStyle;
  winCondition=_gc.winCondition;
  playerBarMetric=_gc.rankMetric || 'ml';
  cheatEnabled=!!_gc.cheat;   // 作弊开关随本局配置走，联机另算
  _liveRating=null;   // 上一局的评分不能带进新局
  // 2 人局只允许「只剩一人」：其余判定在两人时没有意义
  if(maxPlayers<3)winCondition='last';
  // 随机模式：开局瞬间用时间戳种子确定具体模式，整局不再改变
  if(borderMode==='random')borderMode=resolveRandomBorder();
  if(capMode==='random')capMode=resolveRandomCap();
  board=mkBoard(size,cols,boardCells);curPlayer=0;gameOver=false;isPaused=false;firstMovePos=null;
  document.getElementById('pauseBtn').textContent='暂停';
  gameMode='local';_originPage='gameSetup';
  aiPlayers=new Set();aiConfigs={};aiThinking=false;
  eliminatedPlayers=new Set();eliminationRounds=[];eliminationInfo={};gameHistory=[];chainStats={};
  maxChainOverall={player:null,length:0};
  _liveRating=null;
  let colorNames={};
  for(let i=0;i<cnt;i++){
    const cfg=playerConfigs[i];
    colorNames[i]=cfg.name||('玩家'+(i+1));
  }
  _colorNames=colorNames;
  _playerColors=normalizePlayerColors(playerConfigs.slice(0,cnt).map(function(cfg,i){return normalizeHexColor(cfg.color)||COLORS[i%COLORS.length]}),cnt);
  syncAiGlobalsFromConfigs();
  resetGameClock();   // 新局：本局用时归零
  recordHistory();
  renderBoard(true);
  show('game');
  document.body.style.background='';
  renderPlayerBar();
  _lastGameConfig={mode:'local',size,cols,maxPlayers,colorNames,colors:_playerColors.slice(),cells:bdCells,borderMode:userBorderMode,capMode:userCapMode,capStyle:capStyle,winCondition:winCondition,rankMetric:playerBarMetric,cheat:cheatEnabled};
}
function startAIFromSetup(sz,cnt){
  const bdCells=boardCells;   // 本局棋盘形状（随机/自定义时非 null），存进 _lastGameConfig 供「再来一局」
  clearSavedGameState();
  location.hash='#game';
  resetRoundHistory();
  undoStack=[];
  size=sz;maxPlayers=cnt;
  const _gc=readGameConfigFromDom();
  const userBorderMode=_gc.borderMode;
  const userCapMode=_gc.capMode;
  borderMode=userBorderMode;
  capMode=userCapMode;
  capStyle=_gc.capStyle;
  winCondition=_gc.winCondition;
  playerBarMetric=_gc.rankMetric || 'ml';
  cheatEnabled=!!_gc.cheat;   // 作弊开关随本局配置走，联机另算
  _liveRating=null;   // 上一局的评分不能带进新局
  // 2 人局只允许「只剩一人」：其余判定在两人时没有意义
  if(maxPlayers<3)winCondition='last';
  // 随机模式：开局瞬间用时间戳种子确定具体模式，整局不再改变
  if(borderMode==='random')borderMode=resolveRandomBorder();
  if(capMode==='random')capMode=resolveRandomCap();
  board=mkBoard(size,cols,boardCells);curPlayer=0;gameOver=false;isPaused=false;firstMovePos=null;
  document.getElementById('pauseBtn').textContent='暂停';
  gameMode='ai';_originPage='gameSetup';
  aiPlayers=new Set();aiConfigs={};aiThinking=false;
  eliminatedPlayers=new Set();eliminationRounds=[];eliminationInfo={};gameHistory=[];chainStats={};
  maxChainOverall={player:null,length:0};
  _liveRating=null;
  let colorNames={},humanIdx=-1;
  for(let i=0;i<cnt;i++){
    const cfg=playerConfigs[i];
    colorNames[i]=cfg.name||('玩家'+(i+1));
    if(cfg.type==='human'){
      if(humanIdx<0)humanIdx=i;
    }else{
      aiPlayers.add(i);
      aiConfigs[i]={algorithm:cfg.type,depth:cfg.depth,randomScale:cfg.randomScale??10,evalKind:evalKindOf(cfg),useMlEval:evalKindOf(cfg)==='ml'};
    }
  }
  syncAiGlobalsFromConfigs();
  if(humanIdx<0)humanIdx=0;
  _colorNames=colorNames;
  _playerColors=normalizePlayerColors(playerConfigs.slice(0,cnt).map(function(cfg,i){return normalizeHexColor(cfg.color)||COLORS[i%COLORS.length]}),cnt);
  selectedPlayerColor=humanIdx;
  resetGameClock();   // 新局：本局用时归零
  recordHistory();
  renderBoard(true);
  show('game');
  document.body.style.background='';
  renderPlayerBar();
  updateFastFinishBtn();
  if(aiPlayers.has(0))setTimeout(()=>triggerAI(),400);
  _lastGameConfig={mode:'ai',size,cols,aiCount:cnt-1,humanIdx,aiConfigs:JSON.parse(JSON.stringify(aiConfigs)),colorNames,colors:_playerColors.slice(),cells:bdCells,borderMode:userBorderMode,capMode:userCapMode,capStyle:capStyle,winCondition:winCondition,rankMetric:playerBarMetric,cheat:cheatEnabled};
}
function startEveFromSetup(sz,cnt){
  const bdCells=boardCells;   // 本局棋盘形状（随机/自定义时非 null），存进 _lastGameConfig 供「再来一局」
  clearSavedGameState();
  location.hash='#game';
  resetRoundHistory();
  undoStack=[];
  size=sz;maxPlayers=cnt;
  const _gc=readGameConfigFromDom();
  const userBorderMode=_gc.borderMode;
  const userCapMode=_gc.capMode;
  borderMode=userBorderMode;
  capMode=userCapMode;
  capStyle=_gc.capStyle;
  winCondition=_gc.winCondition;
  playerBarMetric=_gc.rankMetric || 'ml';
  cheatEnabled=!!_gc.cheat;   // 作弊开关随本局配置走，联机另算
  _liveRating=null;   // 上一局的评分不能带进新局
  // 2 人局只允许「只剩一人」：其余判定在两人时没有意义
  if(maxPlayers<3)winCondition='last';
  // 随机模式：开局瞬间用时间戳种子确定具体模式，整局不再改变
  if(borderMode==='random')borderMode=resolveRandomBorder();
  if(capMode==='random')capMode=resolveRandomCap();
  board=mkBoard(size,cols,boardCells);curPlayer=0;gameOver=false;isPaused=false;firstMovePos=null;
  document.getElementById('pauseBtn').textContent='暂停';
  gameMode='eve';_originPage='gameSetup';
  aiPlayers=new Set();aiConfigs={};aiThinking=false;
  eliminatedPlayers=new Set();eliminationRounds=[];eliminationInfo={};gameHistory=[];chainStats={};
  maxChainOverall={player:null,length:0};
  _liveRating=null;
  let colorNames={};
  for(let i=0;i<cnt;i++){
    const cfg=playerConfigs[i];
    colorNames[i]=cfg.name||('AI '+(i+1));
    aiPlayers.add(i);
    aiConfigs[i]={algorithm:cfg.type,depth:cfg.depth,randomScale:cfg.randomScale??10,evalKind:evalKindOf(cfg),useMlEval:evalKindOf(cfg)==='ml'};
  }
  syncAiGlobalsFromConfigs();
  _colorNames=colorNames;
  _playerColors=normalizePlayerColors(playerConfigs.slice(0,cnt).map(function(cfg,i){return normalizeHexColor(cfg.color)||COLORS[i%COLORS.length]}),cnt);
  resetGameClock();   // 新局：本局用时归零
  recordHistory();
  renderBoard(true);
  show('game');
  document.body.style.background='';
  renderPlayerBar();
  updateFastFinishBtn();
  if(aiPlayers.has(0))setTimeout(()=>triggerAI(),400);
  _lastGameConfig={mode:'eve',size,cols,maxPlayers:cnt,aiConfigs:JSON.parse(JSON.stringify(aiConfigs)),colorNames,colors:_playerColors.slice(),cells:bdCells,borderMode:userBorderMode,capMode:userCapMode,capStyle:capStyle,winCondition:winCondition,rankMetric:playerBarMetric,cheat:cheatEnabled};
}
window.addEventListener('popstate',()=>{
  const cur = Router._current;
  let handled = false;  // 标记是否处理了图层/模态（未切换页面）

  if(!handled && _tutorialActive){
    if(typeof stopTutorial==='function')stopTutorial();
    handled = true;
  }

  // ── 手动关闭图表预览的 popstate 回弹 ──
  if(window._chartFsManualClose){
    window._chartFsManualClose=0;
    handled = true;
  }

  // ── 图层/模态优先检查 ──
  if(!handled){
    // 1) 全屏图表覆盖层 (ChartPreview · 12) — 关闭预览
    var fsOverlay=document.querySelector('[data-fschart="1"]');
    if(fsOverlay){
      window._chartFsState=0;
      fsOverlay.remove();
      handled = true;
    }
  }

  if(!handled){
    // 1.2) 对局回放覆盖层 — 关闭回放，不切页面
    var rpOverlay=document.getElementById('replayOverlay');
    if(rpOverlay && rpOverlay.style.display==='flex'){
      if(typeof closeReplay==='function') closeReplay();
      handled = true;
    }
  }

  if(!handled){
    // 1.5) 玩家详情弹窗 (RankModal) — 关闭弹窗，不切页面
    var rankModal=document.querySelector('.rank-modal');
    if(rankModal){
      rankModal.remove();
      handled = true;
    }
  }

  if(!handled){
    // 2) 暂停覆盖层 (PausePage · 9) — 回到游戏 (13)
    var pauseLayer=document.getElementById('pauseOverlay');
    if(pauseLayer && pauseLayer.style.display==='flex'){
      if(typeof resumeGame==='function') resumeGame();
      handled = true;
    }
  }

  if(!handled){
    // 3) 任意标准弹窗（退出应用 / 退出局域网对局 / 提示等）— 侧滑返回先取消它
    var shownModals=document.querySelectorAll('.modal.show');
    if(shownModals.length){
      var topModal=shownModals[shownModals.length-1];
      if(topModal.id) closeModal(topModal.id);
      else topModal.classList.remove('show');
      handled = true;
    }
  }

  // ── 页面导航（查表跳转） ──
  if(!handled){
    // 侧滑返回：只有「需要做动作而不只是换页」的场景才单列，
    // 其余一律走 Router 的 back 声明（支持函数，能原路返回）。
    //
    // 以前这里是一张写死的表，把 about-ai 目标钉成
    // 'about'。这两个页面后来挪到了「更多」下，从那里进去再侧滑，
    // 就莫名其妙回到「关于」——正是这张表造成的。
    const SWIPE_SPECIAL = {
      'welcome':  () => showExitConfirm(),                          // 首页 => 退出确认
      'lan':      () => Router.switchPage('welcome'),               // 联机页 => 首页（离开会断网）
      'checkout': () => {                                           // 结算 => 来的大厅
        const prev = Router._checkoutPrev;
        Router.switchPage(prev || 'welcome');
      },
      'game':     () => {                                           // 对局 => 暂停/退出
        if(gameMode === 'lan') { openModal('lanExitConfirm'); return; }
        if(gameOver) exitGame(true);
        else if(isPaused) resumeGame();
        else togglePause();
      },
    };
    const special = SWIPE_SPECIAL[cur];
    if(special){
      special();
    }else{
      const target = Router._resolveBack(cur, 'welcome');
      if(target && target !== cur) Router.switchPage(target);
    }
  }

  // ── 历史栈永不枯竭 ──
  // 每次触发侧滑，不论是否切换页面，都压入两条历史状态。
  // 消耗一条补充两条，确保栈始终有足够条目，安卓不会因无历史记录而退出应用。
  history.pushState(null, '');
  history.pushState(null, '');
});

/* ═══════════════════ 对局回放 ═══════════════════ */
// 回放状态（覆盖层模式，不占用路由）
let _rp=null;

/// 兜底终局（步数上限 / 全员无子可落）会清掉非赢家棋子，回放必须执行同一操作。
function applyFinalClearToBoard(b,winner){
  if(!b||winner===undefined||winner===null)return;
  for(const row of b)for(const c of row){
    if(c.owner!==null&&c.owner!==winner){c.owner=null;c.count=0}
  }
}

/** history 中是否存在可回放的落子数据（mv） */
function hasReplayMoves(history){
  if(!Array.isArray(history)||history.length<2)return false;
  // 纯作弊局没有 mv，但同样可以回放：cheat 记录本身就够重建
  return history.some(h=>h&&(h.cheat||(h.mv&&((h.mv.x!==undefined&&h.mv.y!==undefined)||(Array.isArray(h.mv)&&h.mv.length>=3)))));
}

/**
 * 打开回放覆盖层
 * cfg: {size, maxPlayers, borderMode, colorNames, history}
 * history: [{turn, snapshot, mv:{x,y,player}}]，第 0 条为初始状态（mv=null）
 */
function openReplay(cfg){
  const history=cfg&&cfg.history;
  if(!hasReplayMoves(history)){
    try{showToast('该记录无棋谱数据，无法回放')}catch(e){alert('该记录无棋谱数据，无法回放')}
    return;
  }
  const size=cfg.size||7;
  const cols=cfg.cols||size;   // 长方形回放：列数可能不等于行数
  const maxPlayers=cfg.maxPlayers||2;
  const ov=document.getElementById('replayOverlay');
  _rp={
    size,
    cols,
    shapeCells: cfg.cells || null,   // 不规则形状的空洞位图，回放靠它还原
    maxPlayers,
    borderMode:cfg.borderMode||'default',
    capStyle:cfg.capStyle||'one-two',
    winCondition:cfg.winCondition||'last',
    capMode:normalizeCapMode(cfg.capMode||'4'),
    gameCount:cfg.gameCount||0,
    colorNames:cfg.colorNames||null,
    colors:normalizePlayerColors(cfg.colors,maxPlayers),
    history,
    total:history.length-1,        // 落子步数（第 0 条为初始状态）
    step:0,
    board:mkBoard(size,cols,cfg.cells||null),
    cells:null,
    curPlayer:0,
    playing:false,
    dragging:false,
    seeking:false,
    seekTarget:null,
    token:0,
    speed:1,
    ck:new Map(),                  // checkpoint: step -> board 克隆（每 100 步）
  };
  // 构建回放棋盘 DOM
  const bd=document.getElementById('rpBoard');
  bd.replaceChildren();
  bd.style.gridTemplateColumns=`repeat(${_rp.cols},1fr)`;
  applyBoardAspect(bd.parentElement, _rp.size, _rp.cols, 400);
  _rp.cells=[];
  for(let i=0;i<_rp.size;i++){
    const row=[];
    for(let j=0;j<_rp.cols;j++){
      const el=document.createElement('div');el.className='cell';
      bd.appendChild(el);row.push(el);
    }
    _rp.cells.push(row);
  }
  // 标题带上尺寸：长方形回放时一眼能看出拿到的是几行几列
  const rtitle=document.querySelector('#replayOverlay .replay-title');
  if(rtitle)rtitle.textContent='对局回放 · '+size+'×'+cols;
  // 重置控件
  const slider=document.getElementById('rpSlider');
  slider.min=0;slider.max=_rp.total;slider.value=0;
  // 进度条：拖动中预览步数并立即暂停播放；点击/松开才真正跳转（避免逐帧触发重放）
  // 注意：拖动中不能调用 rpUpdateUI()——它会按 _rp.step 把 slider.value 拉回当前步，覆盖拖动目标
  slider.oninput=function(){
    if(!_rp)return;
    // 拖动/键盘调整期间，任何旧 seek 都必须作废；否则长记录里旧 seek 算完会把
    // 滑块拉回它自己的目标，手指下的滑块就突然“跳”走了。
    if(_rp.playing||_rp.seeking){
      const wasPlaying=_rp.playing;
      _rp.playing=false;
      rpCancel();
      if(wasPlaying){
        const playBtn=document.getElementById('rpPlayBtn');
        if(playBtn){playBtn.textContent='▶';playBtn.classList.remove('playing');}
      }
    }
    const label=document.getElementById('rpStepLabel');
    if(label)label.textContent=this.value+' / '+_rp.total;
  };
  // 拖动中只预览步数，松开后一次性跳转：部分 WebView 会在拖动过程中反复触发
  // change，每次 seek 都把滑块拉回中间值，看起来就是「回闪」。
  const endDrag=function(){
    if(!_rp||!_rp.dragging)return;
    _rp.dragging=false;
    const s=document.getElementById('rpSlider');
    if(s)rpSeek(s.value);
  };
  // 一按下就停止播放并作废正在进行的 seek，不能等到第一个 input 事件：
  // 长记录 seek 很慢，期间旧 seek 完成时更新 UI 会覆盖拖动位置。
  slider.onpointerdown=rpBeginScrub;
  slider.ontouchstart=rpBeginScrub;
  slider.onpointerup=endDrag;
  slider.ontouchend=endDrag;
  slider.onpointercancel=endDrag;
  slider.ontouchcancel=endDrag;
  slider.onchange=function(){if(_rp&&_rp.dragging)return;rpSeek(this.value)};
  rpBuildTicks();
  rpRenderPlayers();
  rpRenderBoard(true);
  rpUpdateUI();
  ov.style.display='flex';
}
function closeReplay(){
  if(_rp){_rp.playing=false;_rp.token++;}
  _rp=null;
  const ov=document.getElementById('replayOverlay');
  if(ov)ov.style.display='none';
  const bd=document.getElementById('rpBoard');
  if(bd)bd.replaceChildren();
  const pp=document.getElementById('rpPlayers');
  if(pp)pp.innerHTML='';
  const ticks=document.getElementById('rpTicks');
  if(ticks)ticks.innerHTML='';
}
/** 渲染回放棋盘（popX/popY 为落子格，加 pop 动画） */
function rpRenderBoard(force,popX,popY){
  if(!_rp)return;
  const bd=_rp.board;
  for(let i=0;i<_rp.size;i++)for(let j=0;j<_rp.cols;j++){
    const el=_rp.cells[i][j],d=bd[i][j];
    el.innerHTML='';
    el.className='cell'+(d.blocked?' blocked':'');   // 空洞画成空白格
    if(!d.blocked&&d.owner!==null){
      const pc=playerColor(d.owner,_rp.colors);
      if(d.owner===_rp.curPlayer){
        const bg=document.createElement('div');bg.className='bg p'+d.owner;
        bg.style.background=pc;
        el.appendChild(bg);
      }
      const p=document.createElement('div');p.className='piece p'+d.owner;
      p.style.background=pc;
      el.appendChild(p);
      drawDots(p,d.count);
      if(popX!==undefined&&i===popX&&j===popY)p.classList.add('pop');
    }
  }
}
/** 渲染回放玩家条 */
function rpRenderPlayers(){
  const el=document.getElementById('rpPlayers');
  if(!el||!_rp)return;
  el.innerHTML='';
  const cnt={};
  for(let p=0;p<_rp.maxPlayers;p++)cnt[p]=0;
  for(const row of _rp.board)for(const c of row)if(c.owner!==null)cnt[c.owner]++;
  for(let p=0;p<_rp.maxPlayers;p++){
    const t=document.createElement('span');t.className='player-tag';
    if(p===_rp.curPlayer)t.classList.add('active');
    if(cnt[p]===0&&_rp.total>0)t.classList.add('elim');
    t.style.background=playerSoftColor(p,_rp.colors);
    t.style.color=playerColor(p,_rp.colors);
    const label=(_rp.colorNames&&_rp.colorNames[p])||('玩家 '+(p+1));
    t.textContent=`${label} ${cnt[p]}`;
    el.appendChild(t);
  }
}
/** 构建进度条步数刻度：步数少时逐格显示，多时等分取关键点 */
function rpBuildTicks(){
  const ticks=document.getElementById('rpTicks');
  if(!ticks||!_rp)return;
  ticks.innerHTML='';
  const total=_rp.total;
  let marks;
  if(total<=10){
    marks=[];
    for(let i=0;i<=total;i++)marks.push(i);
  }else{
    marks=[];
    for(let i=0;i<=4;i++)marks.push(Math.round(total*i/4));
  }
  marks=[...new Set(marks)];
  // 作弊步一定要出现在刻度上：等分刻度会漏掉非关键点
  if(_rp.history.some(function(h){return h&&h.cheat})){
    for(let i=0;i<=total;i++){if(_rp.history[i]&&_rp.history[i].cheat)marks.push(i)}
  }
  marks=[...new Set(marks)].sort((a,b)=>a-b);
  for(const m of marks){
    const d=document.createElement('div');
    d.className='rp-tick';
    d.textContent=m;
    const rec=_rp.history[m];
    if(rec&&rec.cheat){
      d.classList.add('cheat');
      d.title=cheatLabel(rec.cheat,_rp.colorNames);
    }
    ticks.appendChild(d);
  }
}
/** 更新进度条/步数标签/播放按钮 */
function rpUpdateUI(){
  if(!_rp)return;
  const label=document.getElementById('rpStepLabel');
  if(label)label.textContent=`${_rp.step} / ${_rp.total}`;
  const slider=document.getElementById('rpSlider');
  if(slider&&!_rp.dragging&&!_rp.seeking&&Number(slider.value)!==_rp.step)slider.value=_rp.step;
  const playBtn=document.getElementById('rpPlayBtn');
  if(playBtn){
    playBtn.textContent=_rp.playing?'⏸':'▶';
    playBtn.classList.toggle('playing',_rp.playing);
  }
  const prevBtn=document.getElementById('rpPrevBtn');
  if(prevBtn)prevBtn.disabled=_rp.step<=0;
  const nextBtn=document.getElementById('rpNextBtn');
  if(nextBtn)nextBtn.disabled=_rp.step>=_rp.total;
  // 当前步是作弊时明确标出来，避免用户以为曲线/棋盘是自己记错了
  const note=document.getElementById('rpCheatNote');
  if(note){
    const rec=_rp.history[_rp.step];
    if(rec&&rec.cheat){
      note.textContent='本步为作弊：'+cheatLabel(rec.cheat,_rp.colorNames);
      note.style.display='block';
    }else{
      note.style.display='none';
    }
  }
}
/** 上一步/下一步：先暂停，再跳到相邻步 */
async function rpStepBy(delta){
  if(!_rp)return;
  const target=Math.max(0,Math.min(_rp.total,_rp.step+delta));
  if(target===_rp.step)return;
  await rpSeek(target);
}
function rpReadSpeed(){
  const s=document.querySelector('#rpSpeedGroup .gb.selected');
  return s?parseFloat(s.dataset.value)||1:1;
}
function rpSleep(ms){return new Promise(r=>setTimeout(r,ms))}
/// 手指按下进度条：锁定为拖动中，并立即作废正在跑的播放/seek。
function rpBeginScrub(){
  if(!_rp)return;
  _rp.dragging=true;
  if(_rp.playing||_rp.seeking){
    _rp.playing=false;
    rpCancel();
    const playBtn=document.getElementById('rpPlayBtn');
    if(playBtn){playBtn.textContent='▶';playBtn.classList.remove('playing');}
  }
}
function rpCancel(){
  if(!_rp)return;
  _rp.token++;
  _rp.seeking=false;
  _rp.seekTarget=null;
}

/// 收集一段可以批量应用的纯落子（遇到作弊、兜底清盘或空步就停在边界）。
function rpCollectReplayMoves(hist,startStep,target,limit){
  const moves=[];
  let lastPlayer=0;
  for(let k=startStep+1;k<=target&&moves.length<limit;k++){
    const rec=hist[k];
    if(!rec||rec.cheat)break;
    if(rec.finalClear!==undefined&&rec.finalClear!==null)break;
    const mv=normalizeMv(rec.mv);
    if(!mv||mv.x<0||mv.y<0||mv.player<0||mv.x>=_rp.size||mv.y>=_rp.cols||mv.player>=_rp.maxPlayers)break;
    moves.push([mv.x,mv.y,mv.player,mv.seed||0]);
    lastPlayer=mv.player;
  }
  return {moves,lastPlayer};
}

/** 从最近 checkpoint（或开头）重建到目标步之前的棋盘，再逐步推进到 target */
async function rpGoTo(target, animate){
  if(!_rp)return;
  const token=_rp.token;
  const hist=_rp.history;
  if(target>_rp.total)target=_rp.total;
  if(target<0)target=0;
  if(target===_rp.step)return;   // 已在目标步：无需操作
  // 后退，或非动画的远跳：从最近 checkpoint 重建（不渲染，待推进到目标后一次渲染）。
  // 前进也利用 checkpoint，长局拖到后半段时不用从当前步一路重放。
  let from=0;
  for(const[k]of _rp.ck){if(k<=target&&k>from)from=k;}
  if(target<_rp.step||(!animate&&from>_rp.step)){
    if(from===0){
      _rp.board=mkBoard(_rp.size,_rp.cols||_rp.size,_rp.shapeCells);
      _rp.curPlayer=0;
    }else{
      // checkpoint 连 curPlayer 一起存：作弊可以强行换人，只靠上一步的
      // mv.player 推不出来（而且落子后该轮到的是下一位，原本就是近似值）。
      const cp=_rp.ck.get(from);
      _rp.board=cloneBoard(cp.board);
      _rp.curPlayer=cp.curPlayer;
    }
    _rp.step=from;
    if(token!==_rp.token)return;
  }
  let allowBatch=true;
  while(_rp.step<target){
    if(token!==_rp.token)return;
    if(!animate&&allowBatch){
      const batch=rpCollectReplayMoves(hist,_rp.step,target,50);
      if(batch.moves.length>0){
        let res=null;
        try{
          res=await tauriInvoke('replay_moves',{
            board:_rp.board,size:_rp.size,maxPlayers:_rp.maxPlayers,
            borderMode:_rp.borderMode,capMode:_rp.capMode,capStyle:_rp.capStyle,
            moves:batch.moves
          });
        }catch(e){
          logWarn('Replay batch failed, fall back to single steps:',e);
          allowBatch=false;
        }
        if(token!==_rp.token)return;
        if(res&&res.board&&res.applied>0){
          _rp.board=res.board;
          _rp.step+=res.applied;
          _rp.curPlayer=batch.moves[res.applied-1][2];
          if(_rp.step%25===0||_rp.step===target)_rp.ck.set(_rp.step,{board:cloneBoard(_rp.board),curPlayer:_rp.curPlayer});
          if(res.applied<batch.moves.length)allowBatch=false;
          continue;
        }
        if(res&&res.applied===0)allowBatch=false;
      }
    }
    const k=_rp.step+1;
    const rec=hist[k];
    const ch=rec&&rec.cheat;
    if(ch){
      // 作弊步不是落子：按记录直接改棋盘/回合，回放与当时局面一致
      if(ch.kind==='turn')_rp.curPlayer=ch.player;
      else{
        applyCheatToBoard(_rp.board,ch);
        // 与局内一致：只有「像落子」的 place / 带补子的 revive 才把当前玩家切过去，
        // 转化和清空不改回合
        if((ch.kind==='place'||ch.kind==='revive')&&ch.x!==undefined)_rp.curPlayer=ch.player;
      }
      _rp.step=k;
      if(rec.finalClear!==undefined&&rec.finalClear!==null)applyFinalClearToBoard(_rp.board,rec.finalClear);
      if(k%25===0)_rp.ck.set(k,{board:cloneBoard(_rp.board),curPlayer:_rp.curPlayer});
      if(animate){rpRenderBoard(true);rpRenderPlayers();rpUpdateUI();}
      continue;
    }
    const rawMv=rec&&rec.mv;
    if(!rawMv){
      _rp.step=k;
      if(rec&&rec.finalClear!==undefined&&rec.finalClear!==null)applyFinalClearToBoard(_rp.board,rec.finalClear);
      if(animate){rpRenderBoard();rpRenderPlayers();rpUpdateUI();}
      continue;
    }
    const mv=Array.isArray(rawMv)?{x:rawMv[0],y:rawMv[1],player:rawMv[2],seed:rawMv[3]||0}:rawMv;
    try{
      const r=await tauriInvoke('process_move',{
        board:_rp.board,size:_rp.size,x:mv.x,y:mv.y,
        player:mv.player,maxPlayers:_rp.maxPlayers,
        borderMode:_rp.borderMode,
        capMode:_rp.capMode,
        capStyle:_rp.capStyle,
        winCondition:_rp.winCondition,
        movesPlayed:k,   // 与正常落子一样，传“落完这一手后的手数”
        seed:(mv.seed!==undefined&&mv.seed!==null)?mv.seed:undefined
      });
      if(token!==_rp.token)return;
      _rp.board=r.board;
      _rp.curPlayer=mv.player;
      _rp.step=k;
      if(rec&&rec.finalClear!==undefined&&rec.finalClear!==null)applyFinalClearToBoard(_rp.board,rec.finalClear);
      if(k%25===0)_rp.ck.set(k,{board:cloneBoard(_rp.board),curPlayer:_rp.curPlayer});
      if(animate){
        // 恒定无落子动画：逐步渲染棋盘，让播放有过程感
        rpRenderBoard(true);
        rpRenderPlayers();
        rpUpdateUI();
      }
    }catch(e){
      logWarn('Replay move failed at step',k,e);
      break;
    }
    if(animate){
      // 实时读取当前倍速：播放中点击倍速按钮立即生效（按钮只改 DOM 选中态，
      // 不能依赖 rpPlayLoop 启动时快照的 _rp.speed）
      const delay=500/rpReadSpeed();  // 每步停顿：0.5x=1s / 1x=500ms / 2x=250ms / 4x=125ms
      if(delay>0)await rpSleep(delay);
    }
  }
  // 拖动/新的 seek 已经把这个 token 作废时，不能再用旧结果渲染最后一面棋盘
  if(!_rp||token!==_rp.token)return;
  // 非动画模式（单步/拖动/跳转）：一次渲染最终状态，避免后退时“先跳回 checkpoint 再快速重放”
  if(!animate){
    rpRenderBoard(true);
    rpRenderPlayers();
    rpUpdateUI();
  }
}
/** 重置到 step（先回到开头再推进） */
async function rpResetTo(step, animate){
  if(!_rp)return;
  rpCancel();
  const token=_rp.token;
  _rp.board=mkBoard(_rp.size,_rp.cols||_rp.size,_rp.shapeCells);
  _rp.curPlayer=0;
  _rp.step=0;
  _rp.ck.clear();
  rpRenderBoard(true);
  rpRenderPlayers();
  rpUpdateUI();
  if(step>0)await rpGoTo(step,animate);
}
/** 播放主循环 */
async function rpPlayLoop(){
  if(!_rp)return;
  const token=_rp.token;
  _rp.speed=rpReadSpeed();
  while(_rp&&_rp.playing&&_rp.step<_rp.total){
    if(_rp.token!==token)return;
    await rpGoTo(_rp.step+1,true);
    if(_rp.token!==token)return;
  }
  if(_rp&&_rp.step>=_rp.total){_rp.playing=false;rpUpdateUI();}
}
/** 播放/暂停切换 */
function rpTogglePlay(){
  // seek 还在跑时别启动播放：同一 token 下两个 rpGoTo 会同时改棋盘/步数
  if(!_rp||_rp.seeking)return;
  if(_rp.playing){
    _rp.playing=false;
    rpCancel();
    rpUpdateUI();
    return;
  }
  if(_rp.step>=_rp.total){
    // 已到末尾：从开头重播（同步回开始 + 直接播放，避免异步竞态导致棋盘状态错乱）
    _rp.playing=true;
    rpUpdateUI();
    rpCancel();
    rpResetTo(0,false);
    rpPlayLoop();
    return;
  }
  _rp.playing=true;
  rpUpdateUI();
  rpPlayLoop();
}
/** 进度条跳转（拖动松手、键盘、点击轨道都走这里） */
async function rpSeek(val){
  if(!_rp)return;
  const target=parseInt(val,10)||0;
  // pointerup 与 change 可能连续触发同一个目标；正在算它时不要重开一遍
  if(_rp.seeking&&_rp.seekTarget===target)return;
  _rp.playing=false;
  rpCancel();
  const token=_rp.token;
  _rp.seeking=true;
  _rp.seekTarget=target;
  // 前进/后退统一走 rpGoTo（内部按需从 checkpoint 重建，非动画模式只渲染最终状态）
  // 必须 await 完成后再更新 UI：rpGoTo 会先把 _rp.step 设为 checkpoint/0 再逐步推进，
  // 若提前调用 rpUpdateUI()，进度条会被拉到中间值（先跳回先前位置再跳向目标）
  await rpGoTo(target,false);
  // 期间又拖了一次或关掉了回放：旧结果不能再写回 UI，否则就是「回闪」
  if(!_rp||_rp.token!==token)return;
  _rp.seeking=false;
  _rp.seekTarget=null;
  rpUpdateUI();
}

// ═══════════════════════════════════════════════════════════════
// 设备性能检测（device-bench）
//   WebView 性能：WebGL 体积着色器压力测试（cznull volumeshader_bm 内核）
//   AI 计算性能：逐局调用 Rust 引擎 bench_ai_game，每局刷新进度
// ═══════════════════════════════════════════════════════════════

let dbWv = null;   // WebView 检测运行状态
let dbAi = null;   // AI 检测运行状态

function dbEl(id){ return document.getElementById(id); }

function showDeviceBenchView(v){
  const map = { main:'dbMain', wvRun:'dbWvRun', wvReport:'dbWvReport', aiRun:'dbAiRun', aiReport:'dbAiReport' };
  for(const k in map){
    const el = dbEl(map[k]);
    if(el) el.style.display = (k === v) ? '' : 'none';
  }
}

function initDeviceBenchPage(){
  if(dbWv && dbWv.running) finishWebviewBench();
  if(dbAi && dbAi.running) dbAi.cancelRequested = true;
  showDeviceBenchView('main');
}

function teardownDeviceBenchPage(){
  if(dbWv && dbWv.running){
    dbWv.running = false;
    if(dbWv.rafId) cancelAnimationFrame(dbWv.rafId);
    dbWv = null;
  }
  if(dbAi && dbAi.running) dbAi.cancelRequested = true;
}

// ── WebView 性能检测 ─────────────────────────────────────────

const DB_WV_VSHADER = [
  "#version 100 \n",
  "precision highp float;\n",
  "attribute vec4 position;",
  "varying vec3 dir, localdir;",
  "uniform vec3 right, forward, up, origin;",
  "uniform float x,y;",
  "void main() {",
  "   gl_Position = position; ",
  "   dir = forward + right * position.x*x + up * position.y*y;",
  "   localdir.x = position.x*x;",
  "   localdir.y = position.y*y;",
  "   localdir.z = -1.0;",
  "} "
].join('');

const DB_WV_KERNEL = [
  "float kernal(vec3 ver){\n",
  "   vec3 a;\n",
  "float b,c,d,e;\n",
  "   a=ver;\n",
  "   for(int i=0;i<5;i++){\n",
  "       b=length(a);\n",
  "       c=atan(a.y,a.x)*8.0;\n",
  "       e=1.0/b;\n",
  "       d=acos(a.z/b)*8.0;\n",
  "       b=pow(b,8.0);\n",
  "       a=vec3(b*sin(d)*cos(c),b*sin(d)*sin(c),b*cos(d))+ver;\n",
  "       if(b>6.0){\n",
  "           break;\n",
  "       }\n",
  "   }",
  "   return 4.0-a.x*a.x-a.y*a.y-a.z*a.z;",
  "}"
].join('');

const DB_WV_FSHADER = [
  "#version 100 \n",
  "#define PI 3.14159265358979324\n",
  "#define M_L 0.3819660113\n",
  "#define M_R 0.6180339887\n",
  "#define MAXR 8\n",
  "#define SOLVER 8\n",
  "precision highp float;\n",
  "float kernal(vec3 ver)\n;",
  "uniform vec3 right, forward, up, origin;\n",
  "varying vec3 dir, localdir;\n",
  "uniform float len;\n",
  "vec3 ver;\n",
  "int sign;",
  "float v, v1, v2;\n",
  "float r1, r2, r3, r4, m1, m2, m3, m4;\n",
  "vec3 n, reflect;\n",
  "const float step = 0.002;\n",
  "vec3 color;\n",
  "void main() {\n",
  "   color.r=0.0;\n",
  "   color.g=0.0;\n",
  "   color.b=0.0;\n",
  "   sign=0;",
  "   v1 = kernal(origin + dir * (step*len));\n",
  "   v2 = kernal(origin);\n",
  "   for (int k = 2; k < 1002; k++) {\n",
  "      ver = origin + dir * (step*len*float(k));\n",
  "      v = kernal(ver);\n",
  "      if (v > 0.0 && v1 < 0.0) {\n",
  "         r1 = step * len*float(k - 1);\n",
  "         r2 = step * len*float(k);\n",
  "         m1 = kernal(origin + dir * r1);\n",
  "         m2 = kernal(origin + dir * r2);\n",
  "         for (int l = 0; l < SOLVER; l++) {\n",
  "            r3 = r1 * 0.5 + r2 * 0.5;\n",
  "            m3 = kernal(origin + dir * r3);\n",
  "            if (m3 > 0.0) {\n",
  "               r2 = r3;\n",
  "               m2 = m3;\n",
  "            }\n",
  "            else {\n",
  "               r1 = r3;\n",
  "               m1 = m3;\n",
  "            }\n",
  "         }\n",
  "         if (r3 < 2.0 * len) {\n",
  "               sign=1;",
  "            break;\n",
  "         }\n",
  "      }\n",
  "      if (v < v1&&v1>v2&&v1 < 0.0 && (v1*2.0 > v || v1 * 2.0 > v2)) {\n",
  "         r1 = step * len*float(k - 2);\n",
  "         r2 = step * len*(float(k) - 2.0 + 2.0*M_L);\n",
  "         r3 = step * len*(float(k) - 2.0 + 2.0*M_R);\n",
  "         r4 = step * len*float(k);\n",
  "         m2 = kernal(origin + dir * r2);\n",
  "         m3 = kernal(origin + dir * r3);\n",
  "         for (int l = 0; l < MAXR; l++) {\n",
  "            if (m2 > m3) {\n",
  "               r4 = r3;\n",
  "               r3 = r2;\n",
  "               r2 = r4 * M_L + r1 * M_R;\n",
  "               m3 = m2;\n",
  "               m2 = kernal(origin + dir * r2);\n",
  "            }\n",
  "            else {\n",
  "               r1 = r2;\n",
  "               r2 = r3;\n",
  "               r3 = r4 * M_R + r1 * M_L;\n",
  "               m2 = m3;\n",
  "               m3 = kernal(origin + dir * r3);\n",
  "            }\n",
  "         }\n",
  "         if (m2 > 0.0) {\n",
  "            r1 = step * len*float(k - 2);\n",
  "            r2 = r2;\n",
  "            m1 = kernal(origin + dir * r1);\n",
  "            m2 = kernal(origin + dir * r2);\n",
  "            for (int l = 0; l < SOLVER; l++) {\n",
  "               r3 = r1 * 0.5 + r2 * 0.5;\n",
  "               m3 = kernal(origin + dir * r3);\n",
  "               if (m3 > 0.0) {\n",
  "                  r2 = r3;\n",
  "                  m2 = m3;\n",
  "               }\n",
  "               else {\n",
  "                  r1 = r3;\n",
  "                  m1 = m3;\n",
  "               }\n",
  "            }\n",
  "            if (r3 < 2.0 * len&&r3> step*len) {\n",
  "                   sign=1;",
  "               break;\n",
  "            }\n",
  "         }\n",
  "         else if (m3 > 0.0) {\n",
  "            r1 = step * len*float(k - 2);\n",
  "            r2 = r3;\n",
  "            m1 = kernal(origin + dir * r1);\n",
  "            m2 = kernal(origin + dir * r2);\n",
  "            for (int l = 0; l < SOLVER; l++) {\n",
  "               r3 = r1 * 0.5 + r2 * 0.5;\n",
  "               m3 = kernal(origin + dir * r3);\n",
  "               if (m3 > 0.0) {\n",
  "                  r2 = r3;\n",
  "                  m2 = m3;\n",
  "               }\n",
  "               else {\n",
  "                  r1 = r3;\n",
  "                  m1 = m3;\n",
  "               }\n",
  "            }\n",
  "            if (r3 < 2.0 * len&&r3> step*len) {\n",
  "                   sign=1;",
  "               break;\n",
  "            }\n",
  "         }\n",
  "      }\n",
  "      v2 = v1;\n",
  "      v1 = v;\n",
  "   }\n",
  "   if (sign==1) {\n",
  "      ver = origin + dir*r3 ;\n",
  "       r1=ver.x*ver.x+ver.y*ver.y+ver.z*ver.z;",
  "      n.x = kernal(ver - right * (r3*0.00025)) - kernal(ver + right * (r3*0.00025));\n",
  "      n.y = kernal(ver - up * (r3*0.00025)) - kernal(ver + up * (r3*0.00025));\n",
  "      n.z = kernal(ver + forward * (r3*0.00025)) - kernal(ver - forward * (r3*0.00025));\n",
  "      r3 = n.x*n.x+n.y*n.y+n.z*n.z;\n",
  "      n = n * (1.0 / sqrt(r3));\n",
  "      ver = localdir;\n",
  "      r3 = ver.x*ver.x+ver.y*ver.y+ver.z*ver.z;\n",
  "      ver = ver * (1.0 / sqrt(r3));\n",
  "      reflect = n * (-2.0*dot(ver, n)) + ver;\n",
  "      r3 = reflect.x*0.276+reflect.y*0.920+reflect.z*0.276;\n",
  "      r4 = n.x*0.276+n.y*0.920+n.z*0.276;\n",
  "      r3 = max(0.0,r3);\n",
  "      r3 = r3 * r3*r3*r3;\n",
  "      r3 = r3 * 0.45 + r4 * 0.25 + 0.3;\n",
  "      n.x = sin(r1*10.0)*0.5+0.5;\n",
  "      n.y = sin(r1*10.0+2.05)*0.5+0.5;\n",
  "      n.z = sin(r1*10.0-2.05)*0.5+0.5;\n",
  "      color = n*r3;\n",
  "   }\n",
  "   gl_FragColor = vec4(color.x, color.y, color.z, 1.0);",
  "}"
].join('');

function dbWvCreateProgram(gl){
  function compile(type, src){
    const sh = gl.createShader(type);
    gl.shaderSource(sh, src);
    gl.compileShader(sh);
    if(!gl.getShaderParameter(sh, gl.COMPILE_STATUS)){
      logWarn('dbWv shader compile error:', gl.getShaderInfoLog(sh));
      return null;
    }
    return sh;
  }
  const vs = compile(gl.VERTEX_SHADER, DB_WV_VSHADER);
  const fs = compile(gl.FRAGMENT_SHADER, DB_WV_FSHADER + DB_WV_KERNEL);
  if(!vs || !fs) return null;
  const prog = gl.createProgram();
  gl.attachShader(prog, vs);
  gl.attachShader(prog, fs);
  gl.linkProgram(prog);
  if(!gl.getProgramParameter(prog, gl.LINK_STATUS)){
    logWarn('dbWv program link error:', gl.getProgramInfoLog(prog));
    return null;
  }
  gl.useProgram(prog);
  return prog;
}

function dbWvSetup(gl, prog){
  const L = {
    position: gl.getAttribLocation(prog, 'position'),
    right: gl.getUniformLocation(prog, 'right'),
    forward: gl.getUniformLocation(prog, 'forward'),
    up: gl.getUniformLocation(prog, 'up'),
    origin: gl.getUniformLocation(prog, 'origin'),
    x: gl.getUniformLocation(prog, 'x'),
    y: gl.getUniformLocation(prog, 'y'),
    len: gl.getUniformLocation(prog, 'len')
  };
  const positions = [-1.0,-1.0,0.0, 1.0,-1.0,0.0, 1.0,1.0,0.0, -1.0,-1.0,0.0, 1.0,1.0,0.0, -1.0,1.0,0.0];
  const buffer = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(positions), gl.STATIC_DRAW);
  gl.vertexAttribPointer(L.position, 3, gl.FLOAT, false, 0, 0);
  gl.enableVertexAttribArray(L.position);
  gl.viewport(0, 0, 1024, 1024);
  return L;
}


let dbPendingTest = null;   // 待启动的检测类型：'webview' | 'ai'

// 测试前确认弹窗：警告（耗时/CPU/卡顿）+ 测试原理
function dbShowConfirm(type){
  dbPendingTest = type;
  const title = dbEl('dbConfirmTitle');
  const body = dbEl('dbConfirmBody');
  if(!title || !body) return;
  if(type === 'webview'){
    title.textContent = 'WebView 性能检测';
    body.innerHTML =
      '<div class="db-confirm-warn">⚠️ 检测期间设备可能：<b>耗时较长</b>（15~60 秒）、<b>CPU 占用高</b>、<b>界面卡顿</b>或发热</div>' +
      '<div class="db-confirm-principle">' +
      '<strong>测试原理</strong><br>' +
      '画面是一个全屏 WebGL 体积着色器（光线步进分形），持续旋转、周期放大缩小，逐帧记录帧间隔。' +
      '最后用平均 FPS、1% Low FPS 和丢帧率来看 WebView 的 GPU 渲染能力。' +
      '</div>';
  } else {
    title.textContent = 'AI 计算性能检测';
    body.innerHTML =
      '<div class="db-confirm-warn">⚠️ 检测期间设备可能：<b>CPU 占用高</b>、<b>耗时较长</b>（50 局全速模拟）、<b>发热</b>或掉电加快</div>' +
      '<div class="db-confirm-principle">' +
      '<strong>测试原理</strong><br>' +
      '用 Rust 引擎全速跑 AI 对局（首子分散布局，棋盘 / 人数 / 算法 / 深度都能换），逐局计时，同时统计各算法胜率和每步耗时。' +
      '跑完大致能看出这台设备的 AI 算力。' +
      '</div>';
  }
  openModal('dbBenchConfirm');
}

function dbConfirmStartTest(){
  closeModal('dbBenchConfirm');
  const t = dbPendingTest;
  dbPendingTest = null;
  if(t === 'webview') startWebviewBench();
  else if(t === 'ai') startAiBench();
}

function startWebviewBench(){
  if(dbWv && dbWv.running) return;
  const dur = parseInt(dbEl('dbWvDuration').value, 10) || 30;
  const canvas = dbEl('dbWvCanvas');
  const gl = canvas.getContext('webgl') || canvas.getContext('experimental-webgl');
  if(!gl){
    showMsg('当前 WebView 不支持 WebGL，无法进行性能检测', 'error');
    return;
  }
  const prog = dbWvCreateProgram(gl);
  if(!prog){
    showMsg('WebGL 着色器编译失败，无法开始检测', 'error');
    return;
  }
  const L = dbWvSetup(gl, prog);
  dbWv = {
    running: true, gl, prog, L, canvas,
    durationMs: dur * 1000,
    startTs: 0, lastTs: 0, endTs: 0,
    frames: 0,
    frameTimes: [],
    secFps: [],
    curSecFrames: 0, curSecStart: 0,
    ang1: 2.8, ang2: 0.4, len: 1.6, cenx: 0, ceny: 0, cenz: 0,
    lastUiUpdate: 0,
    rafId: 0
  };
  dbEl('dbWvDurationLabel').textContent = dur;
  showDeviceBenchView('wvRun');
  dbWv.startTs = performance.now();
  dbWv.curSecStart = dbWv.startTs;
  dbWv.rafId = requestAnimationFrame(dbWvFrame);
}

function dbWvFrame(ts){
  if(!dbWv || !dbWv.running) return;
  const dt = ts - dbWv.lastTs;
  dbWv.lastTs = ts;
  if(dbWv.frames > 0){
    dbWv.frameTimes.push(dt);
    dbWv.curSecFrames++;
  }
  dbWv.frames++;
  if(ts - dbWv.curSecStart >= 1000){
    dbWv.secFps.push(dbWv.curSecFrames * 1000 / (ts - dbWv.curSecStart));
    dbWv.curSecFrames = 0;
    dbWv.curSecStart = ts;
  }
  // 渲染一帧（cznull 体积着色器基准核心）
  dbWv.ang1 += 0.01;
  // 毒蘑菇缩放：相机距离周期推近/拉远（放大/缩小），范围 1.1~2.1，周期约 12.6s
  dbWv.len = 1.6 + 0.5 * Math.sin(ts * 0.0005);
  const gl = dbWv.gl, L = dbWv.L;
  gl.uniform1f(L.x, 1.0);
  gl.uniform1f(L.y, 1.0);
  gl.uniform1f(L.len, dbWv.len);
  gl.uniform3f(L.origin,
    dbWv.len * Math.cos(dbWv.ang1) * Math.cos(dbWv.ang2) + dbWv.cenx,
    dbWv.len * Math.sin(dbWv.ang2) + dbWv.ceny,
    dbWv.len * Math.sin(dbWv.ang1) * Math.cos(dbWv.ang2) + dbWv.cenz);
  gl.uniform3f(L.right, Math.sin(dbWv.ang1), 0, -Math.cos(dbWv.ang1));
  gl.uniform3f(L.up, -Math.sin(dbWv.ang2)*Math.cos(dbWv.ang1), Math.cos(dbWv.ang2), -Math.sin(dbWv.ang2)*Math.sin(dbWv.ang1));
  gl.uniform3f(L.forward, -Math.cos(dbWv.ang1)*Math.cos(dbWv.ang2), -Math.sin(dbWv.ang2), -Math.sin(dbWv.ang1)*Math.cos(dbWv.ang2));
  gl.drawArrays(gl.TRIANGLES, 0, 6);
  gl.finish();

  // UI 节流更新（250ms，避免 DOM 开销污染帧率测量）
  if(ts - dbWv.lastUiUpdate >= 250){
    dbWv.lastUiUpdate = ts;
    dbWvUpdateUi(ts);
  }
  const elapsed = ts - dbWv.startTs;
  if(elapsed >= dbWv.durationMs){
    dbWv.running = false;
    cancelAnimationFrame(dbWv.rafId);
    dbWv.endTs = ts;
    renderWvReport();
    return;
  }
  dbWv.rafId = requestAnimationFrame(dbWvFrame);
}

function dbWvUpdateUi(ts){
  const elapsed = (ts - dbWv.startTs) / 1000;
  const recent = dbWv.frameTimes.slice(-30);
  let acc = 0;
  for(const t of recent) acc += t;
  const avg = recent.length ? acc / recent.length : 0;
  const fps = avg > 0 ? 1000 / avg : 0;
  const numEl = dbEl('dbWvFpsNum');
  if(numEl) numEl.textContent = Math.round(fps);
  const big = dbEl('dbWvFpsBig');
  if(big) big.className = fps >= 55 ? 'good' : (fps >= 30 ? 'mid' : 'bad');
  const fm = dbEl('dbWvFrameMs'); if(fm) fm.textContent = avg.toFixed(1);
  const fr = dbEl('dbWvFrames'); if(fr) fr.textContent = dbWv.frames;
  const minFps = dbWv.secFps.length ? Math.min.apply(null, dbWv.secFps) : fps;
  const mf = dbEl('dbWvMinFps'); if(mf) mf.textContent = Math.round(minFps);
  const el2 = dbEl('dbWvElapsed'); if(el2) el2.textContent = elapsed.toFixed(1);
  const bar = dbEl('dbWvBar');
  if(bar) bar.style.width = Math.min(100, elapsed / (dbWv.durationMs / 1000) * 100).toFixed(1) + '%';
}

function finishWebviewBench(){
  if(!dbWv || !dbWv.running) return;
  dbWv.running = false;
  if(dbWv.rafId) cancelAnimationFrame(dbWv.rafId);
  dbWv.endTs = performance.now();
  renderWvReport();
}

function dbWvPercentile(sorted, pct){
  if(!sorted.length) return 0;
  const idx = Math.min(sorted.length - 1, Math.floor(sorted.length * pct));
  return sorted[idx];
}

function dbWvCollectInfo(){
  const gl = dbWv ? dbWv.gl : null;
  const info = {};
  info.ua = navigator.userAgent || '';
  info.platform = navigator.platform || '';
  info.language = navigator.language || '';
  info.screen = (window.screen && window.screen.width) ? window.screen.width + ' × ' + window.screen.height : '';
  info.windowSize = (window.innerWidth || 0) + ' × ' + (window.innerHeight || 0);
  info.dpr = window.devicePixelRatio || 1;
  info.hardwareConcurrency = navigator.hardwareConcurrency || '-';
  info.deviceMemory = navigator.deviceMemory || '-';
  if(gl){
    const get = function(p){
      try{ const v = gl.getParameter(p); return (v === null || v === undefined) ? '-' : String(v); }
      catch(e){ return '-'; }
    };
    info.glVersion = get(gl.VERSION);
    info.glVendor = get(gl.VENDOR);
    info.glRenderer = get(gl.RENDERER);
    info.glslVersion = get(gl.SHADING_LANGUAGE_VERSION);
    info.glMaxTexture = get(gl.MAX_TEXTURE_SIZE);
  }
  try{
    if(performance.memory){
      info.jsHeap = (performance.memory.usedJSHeapSize / 1048576).toFixed(1) + ' MB / ' +
                    (performance.memory.totalJSHeapSize / 1048576).toFixed(1) + ' MB';
    }
  }catch(e){}
  // 解析 WebView 内核版本
  const ua = info.ua;
  const chromeM = ua.match(/Chrome\/([\d.]+)/);
  const chrome = chromeM ? chromeM[1] : '';
  let wvLabel;
  if(/Android/.test(ua)){
    wvLabel = 'Android WebView' + (chrome ? ' · Chrome/' + chrome : '');
  } else if(/iPhone|iPad|iPod/.test(ua)){
    wvLabel = 'WKWebView' + (chrome ? ' · Safari/' + chrome : '');
  } else if(chrome){
    wvLabel = 'Chromium 内核 · Chrome/' + chrome;
  } else {
    wvLabel = 'WebView / 浏览器';
  }
  info.webview = wvLabel;
  return info;
}

function renderWvReport(){
  const s = dbWv;
  const durSec = Math.max(0.001, (s.endTs - s.startTs) / 1000);
  const n = s.frameTimes.length;
  const total = s.frameTimes.reduce(function(a, b){ return a + b; }, 0);
  const avgMs = n ? total / n : 0;
  const avgFps = avgMs > 0 ? 1000 / avgMs : 0;
  const sorted = s.frameTimes.slice().sort(function(a, b){ return a - b; });
  const p99Ms = dbWvPercentile(sorted, 0.99);
  const onePctCount = Math.max(1, Math.floor(n * 0.01));
  let worstSum = 0;
  for(let i = Math.max(0, sorted.length - onePctCount); i < sorted.length; i++) worstSum += sorted[i];
  const onePctAvgMs = worstSum / onePctCount;
  const onePctFps = onePctAvgMs > 0 ? 1000 / onePctAvgMs : 0;
  const minSecFps = s.secFps.length ? Math.min.apply(null, s.secFps) : avgFps;
  const dropped = s.frameTimes.filter(function(t){ return t > 50; }).length;
  const info = dbWvCollectInfo();

  const fmt = function(v){ return v.toFixed(1); };
  const row = function(k, v){ return '<div class="db-report-row"><span class="db-report-key">' + k + '</span><span class="db-report-val">' + v + '</span></div>'; };

  let html = '';
  html += '<div class="about-card"><h3>WebView 性能报告</h3>' +
    '<div class="db-report-grid">' +
    '<div class="db-big-metric"><div class="db-big-num">' + fmt(avgFps) + '</div><div class="db-big-label">平均 FPS</div></div>' +
    '<div class="db-big-metric"><div class="db-big-num">' + fmt(minSecFps) + '</div><div class="db-big-label">最低 FPS（1s 窗口）</div></div>' +
    '<div class="db-big-metric"><div class="db-big-num">' + fmt(onePctFps) + '</div><div class="db-big-label">1% Low FPS</div></div>' +
    '</div></div>';

  html += '<div class="about-card"><h3>⏱ 表现统计</h3>' +
    row('测试时长', durSec.toFixed(1) + ' s') +
    row('总帧数', n + ' 帧') +
    row('平均帧时间', fmt(avgMs) + ' ms') +
    row('P99 帧时间', fmt(p99Ms) + ' ms') +
    row('1% Low 帧时间', fmt(onePctAvgMs) + ' ms') +
    row('丢帧数（帧时间 > 50ms）', dropped + ' 帧') +
    '</div>';

  html += '<div class="about-card"><h3>WebView 与设备信息</h3>' +
    row('WebView', info.webview) +
    row('User-Agent', '<span style="font-size:.68rem;word-break:break-all">' + info.ua + '</span>') +
    row('平台 / 语言', info.platform + ' / ' + info.language) +
    row('屏幕 / 窗口', info.screen + ' / ' + info.windowSize) +
    row('DPR / 并发 / 内存', info.dpr + ' / ' + info.hardwareConcurrency + ' 核 / ' + info.deviceMemory + ' GB') +
    (info.glVersion ? row('WebGL 版本', info.glVersion) : '') +
    (info.glVendor ? row('GPU 厂商', info.glVendor) : '') +
    (info.glRenderer ? row('GPU 渲染器', info.glRenderer) : '') +
    (info.glslVersion ? row('GLSL 版本', info.glslVersion) : '') +
    (info.glMaxTexture ? row('最大纹理尺寸', info.glMaxTexture) : '') +
    (info.jsHeap ? row('JS 堆（已用/总量）', info.jsHeap) : '') +
    '</div>';

  html += '<div style="display:flex;gap:8px;margin-top:10px">' +
    '<button class="glass-btn" onclick="showDeviceBenchView(\'main\');dbWv=null" style="flex:1">← 返回检测页</button>' +
    '<button class="glass-btn primary" onclick="startWebviewBench()" style="flex:1">↻ 重新检测</button>' +
    '</div>';

  dbEl('dbWvReport').innerHTML = html;
  showDeviceBenchView('wvReport');
}

// ── AI 计算性能检测 ──────────────────────────────────────────

function dbBuildAiPlayers(algType, count, depth){
  const ALGS = ['strategy', 'alphabeta', 'pvs'];
  const players = [];
  for(let i = 0; i < count; i++){
    const alg = algType === 'mixed' ? ALGS[i % ALGS.length] : algType;
    players.push({ algorithm: alg, depth: depth });
  }
  return players;
}

function dbAlgName(alg){
  return ({ strategy: '策略', alphabeta: 'A-B', pvs: 'PVS' })[alg] || alg;
}

async function startAiBench(){
  if(dbAi && dbAi.running){
    showMsg('已有 AI 计算性能检测正在运行', 'warn');
    return;
  }
  const size = parseInt(dbEl('dbAiSize').value, 10) || 7;
  const count = parseInt(dbEl('dbAiPlayers').value, 10) || 4;
  const algType = dbEl('dbAiAlgs').value || 'strategy';
  const depth = parseInt(dbEl('dbAiDepth').value, 10) || 2;
  const games = parseInt(dbEl('dbAiGames').value, 10) || 50;
  const players = dbBuildAiPlayers(algType, count, depth);
  const seed = (Date.now() % 100000) >>> 0;

  dbAi = {
    running: true, cancelRequested: false,
    size, players, games, depth, algType, seed,
    results: [], error: null,
    startTs: performance.now()
  };
  dbEl('dbAiProgressLabel').textContent = '0 / ' + games + ' 局';
  dbEl('dbAiElapsedLabel').textContent = '0.0 s';
  dbEl('dbAiBar').style.width = '0%';
  dbEl('dbAiLastGames').innerHTML = '';
  showDeviceBenchView('aiRun');

  const cfg = { size: size, players: players, borderMode: 'default', capMode: '4' };
  for(let g = 0; g < games; g++){
    if(dbAi.cancelRequested) break;
    try{
      const r = await tauriInvoke('bench_ai_game', { config: cfg, gameCount: seed + g });
      dbAi.results.push({ id: g, elapsedMs: r.elapsedMs || 0, steps: r.steps || 0, winner: r.winner });
    }catch(e){
      logWarn('bench_ai_game failed:', e);
      dbAi.error = String(e && e.message || e);
      break;
    }
    dbUpdateAiProgress();
    await sleep(0);
  }
  dbAi.running = false;
  dbUpdateAiProgress();
  renderAiBenchReport();
}

function dbUpdateAiProgress(){
  if(!dbAi) return;
  const done = dbAi.results.length;
  const total = dbAi.games;
  const pct = Math.min(100, done / total * 100);
  const bar = dbEl('dbAiBar'); if(bar) bar.style.width = pct.toFixed(1) + '%';
  const lbl = dbEl('dbAiProgressLabel');
  if(lbl) lbl.textContent = done + ' / ' + total + ' 局' + (dbAi.cancelRequested ? '（已停止）' : '');
  const el = dbEl('dbAiElapsedLabel');
  if(el) el.textContent = ((performance.now() - dbAi.startTs) / 1000).toFixed(1) + ' s';
  const recent = dbAi.results.slice(-5);
  const wrap = dbEl('dbAiLastGames');
  if(wrap){
    wrap.innerHTML = recent.map(function(r){
      const w = (r.winner !== null && r.winner !== undefined) ? ('胜者 ' + dbAlgName(dbAi.players[r.winner] && dbAi.players[r.winner].algorithm)) : '无胜者';
      return '<div class="db-ai-last-row">#' + (r.id + 1) + ' · ' + (r.elapsedMs / 1000).toFixed(2) + ' s · ' + r.steps + ' 步 · ' + w + '</div>';
    }).join('');
  }
}

function stopAiBench(){
  if(dbAi && dbAi.running){
    dbAi.cancelRequested = true;
  }
}

function renderAiBenchReport(){
  const res = dbAi.results;
  const players = dbAi.players;
  const wallSec = (performance.now() - dbAi.startTs) / 1000;
  const totalMs = res.reduce(function(s, r){ return s + r.elapsedMs; }, 0);
  const avgMs = res.length ? totalMs / res.length : 0;
  const totalSteps = res.reduce(function(s, r){ return s + r.steps; }, 0);
  const avgSteps = res.length ? totalSteps / res.length : 0;

  // 按算法聚合（胜负按玩家所属算法）
  const algMap = {};
  players.forEach(function(p){
    if(!algMap[p.algorithm]){
      algMap[p.algorithm] = { name: dbAlgName(p.algorithm), wins: 0, games: 0, totalMs: 0, players: [] };
    }
  });
  players.forEach(function(p, i){
    algMap[p.algorithm].games += res.length;
    algMap[p.algorithm].players.push(i + 1);
  });
  res.forEach(function(r){
    if(r.winner !== null && r.winner !== undefined && players[r.winner]){
      algMap[players[r.winner].algorithm].wins++;
    }
  });
  res.forEach(function(r){
    players.forEach(function(p){ algMap[p.algorithm].totalMs += r.elapsedMs; });
  });
  const algs = Object.keys(algMap).map(function(k){ return algMap[k]; })
    .sort(function(a, b){ return b.wins - a.wins; });

  const row = function(k, v){ return '<div class="db-report-row"><span class="db-report-key">' + k + '</span><span class="db-report-val">' + v + '</span></div>'; };

  let html = '';
  html += '<div class="about-card"><h3>AI 计算性能报告</h3>' +
    row('测试配置', dbAi.size + '×' + dbAi.size + ' 棋盘 · ' + players.length + ' 人 · 深度 ' + dbAi.depth + (dbAi.algType === 'mixed' ? ' · 混合四算法' : ' · ' + dbAlgName(dbAi.algType))) +
    row('完成局数', res.length + ' / ' + dbAi.games + ' 局' + (dbAi.cancelRequested ? '（提前停止）' : '')) +
    (dbAi.error ? row('错误', dbAi.error) : '') +
    row('墙钟总耗时', wallSec.toFixed(1) + ' s') +
    row('引擎总计算耗时', (totalMs / 1000).toFixed(2) + ' s') +
    row('平均每局耗时', avgMs.toFixed(1) + ' ms') +
    row('平均每局步数', avgSteps.toFixed(0) + ' 步') +
    row('平均每步耗时', avgSteps > 0 ? (avgMs / avgSteps).toFixed(2) + ' ms' : '-') +
    '</div>';

  html += '<div class="about-card"><h3>🥇 算法胜负与耗时</h3>';
  algs.forEach(function(a){
    const wr = a.games > 0 ? (a.wins / a.games * 100).toFixed(1) + '%' : '-';
    html += '<div class="db-alg-row">' +
      '<div class="db-alg-head"><span class="db-alg-name">' + a.name + '</span>' +
      '<span class="db-alg-win">' + a.wins + ' 胜 / ' + a.games + ' 局 · 胜率 ' + wr + '</span></div>' +
      '<div class="db-progress-track" style="height:8px"><div class="db-progress-fill" style="width:' + (a.games ? (a.wins / a.games * 100) : 0) + '%"></div></div>' +
      '<div class="db-alg-sub">平均局耗时 ' + (a.games ? (a.totalMs / a.games).toFixed(1) : 0) + ' ms</div>' +
      '</div>';
  });
  html += '</div>';

  // 每局明细（滚动列表）
  html += '<div class="about-card"><h3>每局明细（' + res.length + ' 局）</h3><div class="db-ai-detail">';
  res.forEach(function(r){
    const w = (r.winner !== null && r.winner !== undefined) ? dbAlgName(players[r.winner] && players[r.winner].algorithm) : '-';
    html += '<div class="db-ai-detail-row">#' + (r.id + 1) + ' · <b>' + (r.elapsedMs / 1000).toFixed(2) + ' s</b> · ' + r.steps + ' 步 · 胜者 ' + w + '</div>';
  });
  html += '</div></div>';

  html += '<div style="display:flex;gap:8px;margin-top:10px">' +
    '<button class="glass-btn" onclick="showDeviceBenchView(\'main\');dbAi=null" style="flex:1">← 返回检测页</button>' +
    '<button class="glass-btn primary" onclick="startAiBench()" style="flex:1">↻ 重新测试</button>' +
    '</div>';

  dbEl('dbAiReport').innerHTML = html;
  showDeviceBenchView('aiReport');
}

/* ═══════ 首次安装新手指导（交互式真实对局） ═══════ */
const TUTORIAL_SEEN_KEY='chainchess:tutorialSeen';
let _tutorialReturn='gameSetup',_tutorialPhase='idle',_tutorialTimer=0,_tutorialFinalTitle='',_tutorialFinalText='';

function tutorialSeen(){
  try{return localStorage.getItem(TUTORIAL_SEEN_KEY)==='1'}catch(e){return false}
}
function markTutorialSeen(){
  try{localStorage.setItem(TUTORIAL_SEEN_KEY,'1')}catch(e){}
}
function setupTutorialGame(){
  gameHistory=[];historyRecordTotal=0;_ratingGen++;_ratingPending.length=0;
  _aiTurnToken++;
  board=mkBoard(7,7,null);
  size=7;cols=7;maxPlayers=2;boardCells=null;curPlayer=0;firstMovePos=null;
  gameMode='ai';gameOver=false;isPaused=false;animating=false;aiThinking=false;fastFinishing=false;
  aiPlayers=new Set([1]);
  aiConfigs={1:{algorithm:'strategy',depth:2,randomScale:0,evalKind:'ml',useMlEval:true}};
  aiAlgorithm='strategy';aiDepth=2;
  eliminatedPlayers=new Set();eliminationRounds=[];eliminationInfo={};chainStats={};
  maxChainOverall={player:null,length:0};undoStack=[];_liveRating=null;chainSkipAll=false;
  _colorNames={0:'你',1:'AI'};_playerColors=['#E74C3C','#3498DB'];
  borderMode='default';capMode='4';capStyle='one-two';winCondition='last';
  playerBarMetric='points';cheatEnabled=false;
  try{if(typeof lanRole!=='undefined')lanRole=null}catch(e){}
  clearAiHint();
  recordHistory();
  renderBoard(true);
  renderPlayerBar();
  try{document.getElementById('msg').textContent='';}catch(e){}
  try{const po=document.getElementById('pauseOverlay');if(po)po.style.display='none';}catch(e){}
  try{const ff=document.getElementById('fastFinishBtn');if(ff)ff.style.display='none';}catch(e){}
  document.body.style.background='';
  _lastGameConfig=null;
}
function tutorialBestPiece(owner){
  let best=null;
  for(let i=0;i<size;i++)for(let j=0;j<cols;j++){
    const c=board[i]&&board[i][j];
    if(!c||c.blocked||c.owner!==owner)continue;
    if(!best||c.count>best.count||(c.count===best.count&&(i<best.x||(i===best.x&&j<best.y)))){
      best={x:i,y:j,count:c.count};
    }
  }
  return best;
}
function tutorialCellSelector(piece){
  return piece?('#board .cell[data-i="'+piece.x+'"][data-j="'+piece.y+'"]'):null;
}
function tutorialMarkForbidden(on){
  const marked=document.querySelectorAll('#board .cell.tutorial-forbidden');
  for(let i=0;i<marked.length;i++)marked[i].classList.remove('tutorial-forbidden');
  if(!on)return;
  for(let i=0;i<size;i++)for(let j=0;j<cols;j++){
    const d=board[i]&&board[i][j];
    if(!d||d.blocked)continue;
    if(isInRestrictedZone(i,j,board)){
      const el=cells[i]&&cells[i][j];
      if(el)el.classList.add('tutorial-forbidden');
    }
  }
}
function tutorialView(){
  if(_tutorialPhase==='first_move'){
    return {label:'1 / 5',title:'欢迎来到新手教程',text:'先点任意一个空格，落下你的第一颗棋子。',target:'#board'};
  }
  if(_tutorialPhase==='ai_first'){
    return {label:'2 / 5',title:'帮 AI 落第一颗棋子',text:'现在轮到 AI，但它还没有棋子。红色斜纹是禁止落子区域，点击禁区外的一个空格，帮 AI 落下第一颗棋子。',target:'#board'};
  }
  if(_tutorialPhase==='first_explosion'){
    const p=tutorialBestPiece(0);
    return {label:'3 / 5',title:'完成第一次爆炸',text:'你的第一颗棋子现在是 '+(p?p.count:3)+' 点。点一下高亮的棋子，让它达到 4 点并爆炸。',target:tutorialCellSelector(p)||'#board'};
  }
  if(_tutorialPhase==='ai_move'){
    return {label:'4 / 5',title:'看 AI 走一步',text:'AI 会自己点它的棋子。等它走完，就再次轮到你。',target:tutorialCellSelector(tutorialBestPiece(1))||'#board'};
  }
  if(_tutorialPhase==='second_explosion'){
    const p=tutorialBestPiece(0);
    return {label:'5 / 5',title:'轮流加子，完成第二次爆炸',text:'每次点自己的棋子加 1 点，然后 AI 会走一步。继续轮流，把任意一颗攒到 4 点，完成第二次爆炸。'+(p?' 当前最高是 '+p.count+' 点。':''),target:tutorialCellSelector(p)||'#board'};
  }
  if(_tutorialPhase==='ai_second_move'){
    return {label:'5 / 5',title:'AI 正在走一步',text:'等 AI 走完，再继续点你的棋子加子。',target:tutorialCellSelector(tutorialBestPiece(1))||'#board'};
  }
  return {label:'完成',title:_tutorialFinalTitle||'新手指导完成',text:_tutorialFinalText||'你已经学会了基本操作。',target:null,final:true};
}
function positionTutorialSpotlight(targetSelector){
  const layer=document.getElementById('tutorialLayer');
  const spot=document.getElementById('tutorialSpotlight');
  const tip=document.getElementById('tutorialTip');
  if(!layer||!spot)return;
  const target=targetSelector?document.querySelector(targetSelector):null;
  const r=target?target.getBoundingClientRect():null;
  if(!r||!r.width||!r.height){
    spot.classList.remove('show');
    if(tip)tip.classList.remove('at-top');
    return;
  }
  const pad=12;
  const left=Math.max(4,r.left-pad);
  const top=Math.max(4,r.top-pad);
  const right=Math.min(window.innerWidth-4,r.right+pad);
  const bottom=Math.min(window.innerHeight-4,r.bottom+pad);
  spot.style.left=left+'px';
  spot.style.top=top+'px';
  spot.style.width=(right-left)+'px';
  spot.style.height=(bottom-top)+'px';
  spot.classList.add('show');
  if(tip)tip.classList.toggle('at-top',r.top>window.innerHeight*0.55);
}
function tutorialRender(extraHint){
  if(!_tutorialActive)return;
  const layer=document.getElementById('tutorialLayer');
  if(!layer)return;
  const view=tutorialView();
  layer.classList.add('show');
  layer.setAttribute('aria-hidden','false');
  layer.classList.toggle('final',!!view.final);
  const stepLabel=document.getElementById('tutorialStepLabel');
  const title=document.getElementById('tutorialTitle');
  const text=document.getElementById('tutorialText');
  const skip=document.getElementById('tutorialSkipBtn');
  const next=document.getElementById('tutorialNextBtn');
  if(stepLabel)stepLabel.textContent=view.label;
  if(title)title.textContent=view.title;
  if(text)text.textContent=view.text+(extraHint?' '+extraHint:'');
  if(skip)skip.textContent=view.final?'退出':'跳过';
  if(next){
    next.style.display=view.final?'':'none';
    next.textContent='完成';
  }
  tutorialMarkForbidden(_tutorialPhase==='ai_first');
  positionTutorialSpotlight(view.target);
  const tip=document.getElementById('tutorialTip');
  if(tip&&(view.final||_tutorialPhase==='first_move')){
    try{tip.focus({preventScroll:true})}catch(e){try{tip.focus()}catch(_e){}}
  }
}
function tutorialSetPhase(phase){
  _tutorialPhase=phase;
  tutorialRender();
}
function tutorialEnterFinal(title,text){
  _tutorialPhase='done';
  _tutorialFinalTitle=title;
  _tutorialFinalText=text;
  isPaused=true;aiThinking=false;animating=false;_aiTurnToken++;
  tutorialRender();
}
function tutorialWillExplode(x,y){
  if(!_tutorialActive||_tutorialPhase!=='second_explosion'||curPlayer!==0)return false;
  const c=board[x]&&board[x][y];
  if(!c||c.owner!==0)return false;
  return (c.count+1)>=capForMode(x,y,size,borderMode,c);
}
function tutorialAfterHumanClick(x,y,willExplode){
  if(!_tutorialActive)return;
  if(_tutorialPhase==='first_move'){
    if(curPlayer===1&&tutorialBestPiece(0))tutorialSetPhase('ai_first');
    else tutorialRender('请先点一个空格，落下你的第一颗棋子。');
    return;
  }
  if(_tutorialPhase==='ai_first'){
    if(curPlayer===0&&tutorialBestPiece(1))tutorialSetPhase('first_explosion');
    else tutorialRender('这个位置不行：AI 的第一颗棋子必须放在红色斜纹区域之外。');
    return;
  }
  if(_tutorialPhase==='first_explosion'){
    if(curPlayer===1)tutorialSetPhase('ai_move');
    else if(gameOver)tutorialEnterFinal('第一次爆炸完成','你已经打出了第一次爆炸，不过对局也结束了。');
    else tutorialRender('现在点击高亮的自己的棋子，让它达到 4 点并爆炸。');
    return;
  }
  if(_tutorialPhase==='second_explosion'){
    if(willExplode&&(curPlayer===1||gameOver)){
      tutorialEnterFinal('第二次爆炸完成','太棒了！你已经学会了落子、帮 AI 落子、爆炸和轮流加子。记住：把对手的棋子同化或清空，就能获胜。');
    }else if(curPlayer===1){
      tutorialSetPhase('ai_second_move');
    }else{
      tutorialRender('点自己的棋子给它加 1 点。');
    }
    return;
  }
  if(_tutorialPhase==='ai_move'||_tutorialPhase==='ai_second_move'){
    tutorialRender('稍等，AI 正在走这一步。');
  }
}
function tutorialWatch(){
  if(!_tutorialActive)return;
  if(_tutorialPhase!=='done'&&gameOver){
    tutorialEnterFinal('对局结束','这局已经分出胜负，但你已经掌握了基本操作。');
    return;
  }
  if((_tutorialPhase==='ai_move'||_tutorialPhase==='ai_second_move')&&curPlayer===0&&!aiThinking&&!animating&&!isPaused){
    tutorialSetPhase('second_explosion');
  }
}
function startTutorial(origin){
  try{
    if(_tutorialActive)return;
    const cur=Router._current||'welcome';
    _tutorialReturn=(origin==='first')?'gameSetup':(origin||cur||'gameSetup');
    if(_tutorialReturn==='game')_tutorialReturn='gameSetup';
    _tutorialActive=true;
    window._tutorialActive=true;
    _tutorialPhase='first_move';_tutorialFinalTitle='';_tutorialFinalText='';
    setupTutorialGame();
    markTutorialSeen();
    try{const ver=currentAppVersion();if(ver&&!appSettings.introSeenVersion){appSettings.introSeenVersion=ver;saveSettings();}}catch(e){}
    try{document.body.classList.remove('entry-pending','entry-fx')}catch(e){}
    try{const ov=document.getElementById('fxOverlay');if(ov)ov.classList.remove('run','light');}catch(e){}
    document.body.classList.add('tutorial-active');
    if(_tutorialTimer)clearInterval(_tutorialTimer);
    _tutorialTimer=setInterval(tutorialWatch,250);
    if(cur!=='game'){
      Router.navigate('game');
      setTimeout(function(){if(_tutorialActive)tutorialRender();},460);
    }else{
      setTimeout(function(){if(_tutorialActive)tutorialRender();},0);
    }
  }catch(e){
    _tutorialActive=false;window._tutorialActive=false;
    if(_tutorialTimer){clearInterval(_tutorialTimer);_tutorialTimer=0;}
    _tutorialPhase='idle';
    try{document.body.classList.remove('tutorial-active')}catch(_e){}
    try{const gameEl=document.getElementById('game');if(gameEl)gameEl.removeAttribute('inert');}catch(_e){}
  }
}
function stopTutorial(){
  if(!_tutorialActive)return;
  _tutorialActive=false;window._tutorialActive=false;
  if(_tutorialTimer){clearInterval(_tutorialTimer);_tutorialTimer=0;}
  _tutorialPhase='idle';
  _aiTurnToken++;
  _ratingGen++;_ratingPending.length=0;
  try{const layer=document.getElementById('tutorialLayer');if(layer){layer.classList.remove('show','final');layer.setAttribute('aria-hidden','true');}}catch(e){}
  try{tutorialMarkForbidden(false);}catch(e){}
  try{const spot=document.getElementById('tutorialSpotlight');if(spot)spot.classList.remove('show');}catch(e){}
  try{const tip=document.getElementById('tutorialTip');if(tip)tip.classList.remove('at-top');}catch(e){}
  document.body.classList.remove('tutorial-active');
  try{const gameEl=document.getElementById('game');if(gameEl)gameEl.removeAttribute('inert');}catch(e){}
  try{
    gameMode=null;gameOver=false;isPaused=false;animating=false;aiThinking=false;fastFinishing=false;
    aiPlayers=new Set();aiConfigs={};eliminatedPlayers=new Set();
    eliminationRounds=[];eliminationInfo={};gameHistory=[];chainStats={};
    maxChainOverall={player:null,length:0};undoStack=[];firstMovePos=null;
    historyRecordTotal=0;_liveRating=null;_unfinishedHistorySaved=false;
    document.body.style.background='';
    document.querySelectorAll('.settlement').forEach(function(e){if(e.id!=='pauseOverlay')e.remove()});
    const po=document.getElementById('pauseOverlay');if(po)po.style.display='none';
    document.querySelectorAll('.modal').forEach(function(e){e.classList.remove('show')});
  }catch(e){}
  const target=_tutorialReturn||'gameSetup';
  _tutorialReturn='';
  if(Router._current!==target&&typeof Router.switchPage==='function')Router.switchPage(target);
}
function tutorialNext(){
  if(_tutorialActive&&_tutorialPhase==='done')stopTutorial();
}
function maybeAutoTutorial(){
  if(_tutorialActive||tutorialSeen())return;
  if(window._tutorialFirstRun===undefined){setTimeout(maybeAutoTutorial,500);return;}
  if(!window._tutorialFirstRun||!settingsLoaded)return;
  if(document.body.classList.contains('entry-pending')||document.body.classList.contains('entry-fx')){
    setTimeout(maybeAutoTutorial,500);return;
  }
  const cur=Router._current||'welcome';
  if(cur!=='welcome'&&cur!=='gameSetup'&&cur!=='settings'&&cur!=='game-config')return;
  if(document.querySelector('.modal.show')){setTimeout(maybeAutoTutorial,800);return;}
  startTutorial('first');
}
window.addEventListener('resize',function(){
  if(_tutorialActive)tutorialRender();
});


/* ═══════ 启动：同步首页路由状态并垫出历史条目 ═══════
 * HTML 默认把 #welcome 设为 active，但 Router._current 还是 null、history 也
 * 没有条目。安卓 WebView 的返回回调在 canGoBack() 为 false 时会直接结束
 * Activity，于是首次按返回键/侧滑退出根本不经过 popstate，既没有退出确认，
 * 也不会在首页弹出「退出应用」。先补上欢迎页状态，再按页面导航相同的约定
 * 垫两条 #welcome，让返回键/侧滑始终走统一的 popstate 逻辑。
 */
function initRouterHistory(){
  Router._current = 'welcome';
  Router._prev = null;
  Router._stack = ['welcome'];
  if (location.hash !== '#welcome') {
    history.replaceState(null, '', '#welcome');
  }
  history.pushState(null, '', '#welcome');
  history.pushState(null, '', '#welcome');
}
initRouterHistory();
setTimeout(maybeAutoTutorial,1500);

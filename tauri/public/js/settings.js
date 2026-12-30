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


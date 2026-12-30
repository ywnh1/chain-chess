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
  // 人数上限按实际棋盘（自定义/随机/长方形）的可用格数算，不能拿正方形尺寸栏的旧值
  const bd=readSetupBoard();
  const openCells=bd.cells?countOpenCells(bd.cells):bd.rows*bd.cols;
  const maxP=getMaxPlayersByArea(openCells);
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


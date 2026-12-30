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



/* ==================== GAME ACTIONS ==================== */
function exitGame(){
  if(lanRole) lanStopNet();
  // 退出时清理已保存状态（不再自动保存，由 endGameNow 管理）
  clearSavedGameState();
  // 刷盘残留历史再退出，清理磁盘回合数据
  if(gameHistory.length>0){flushAndGetFullHistory();tauriInvoke('clear_round_history').catch(e=>logWarn('Clear round history on exit failed:', e))}
  gameMode=null;gameOver=false;isPaused=false;firstMovePos=null;curPlayer=0;aiThinking=false;fastFinishing=false;
  _aiTurnToken++;
  aiPlayers=new Set();eliminatedPlayers=new Set();eliminationRounds=[];eliminationInfo={};gameHistory=[];chainStats={};explodeStats={};manualStats={};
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

/* ═══ Fork 分叉：把当前局面存成未完成历史记录，然后结束当前对局 ═══ */
async function forkGame(){
  if(gameOver)return;
  if(gameMode==='lan'){showMsg('局域网对局不能 Fork','');return;}
  if(_tutorialActive||gameMode==='tutorial'){showMsg('教程中不能 Fork','');return;}
  if(aiThinking||animating){showMsg('等这一步结束再 Fork','');return;}
  const ok=await saveUnfinishedGameHistory(true);
  if(!ok){showMsg('Fork 失败：保存局面失败','error');return;}
  _unfinishedHistorySaved=true;
  gameOver=true;
  exitGame();
  try{showToast('已 Fork 到历史记录')}catch(e){}
}

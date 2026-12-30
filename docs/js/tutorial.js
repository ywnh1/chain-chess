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
  eliminatedPlayers=new Set();eliminationRounds=[];eliminationInfo={};chainStats={};explodeStats={};manualStats={};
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
    eliminationRounds=[];eliminationInfo={};gameHistory=[];chainStats={};explodeStats={};manualStats={};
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

setTimeout(maybeAutoTutorial,1500);
startEntryFx();

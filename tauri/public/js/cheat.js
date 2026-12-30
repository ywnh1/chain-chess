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


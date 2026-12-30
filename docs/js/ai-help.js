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


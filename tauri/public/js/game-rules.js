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


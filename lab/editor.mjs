import {makePuzzle, solve, solved} from './puzzle.mjs';
import {build, glb} from './solid.mjs';
import {preview} from './view.mjs';
import {N, preset, encode, decode} from './drawings.mjs';

const $ = id => document.getElementById(id);
const grids = [$('front'), $('side')], mesh = $('mesh');
const camera = [...document.querySelectorAll('[data-view]')];
const description = document.querySelector('header p');
const standardHeading = [description.textContent,description.dataset.zh];
const labels = [...document.querySelectorAll('[data-zh]')].map(el => [el,el.textContent]);
const language = new URLSearchParams(location.search).get('lang');
let chinese = language ? language === 'zh' : navigator.language.startsWith('zh');
const text = (en,zh) => chinese ? zh : en;
const historyStack = [], redoStack = [];
let shared = decode(location.hash.slice(1));
const params = new URLSearchParams(location.search);
const design = ['gate','monogram'].includes(params.get('design')) ? params.get('design') : 'eclipse';
const clonePair = value => value.map(mask=>mask.slice());
let pair = shared ? clonePair(shared) : preset(design), base = shared ? 'custom' : design;
let challenge = params.get('puzzle')==='1' ? (shared ? solve(pair) : makePuzzle(pair)) : null;
if (challenge) pair=clonePair(challenge.grids);
let hints=false, model, renderer, yaw = 42, pitch = 22, frame, timer;
let movieUrl=null, recording=null;
const offline = location.protocol==='file:' || document.body.hasAttribute('data-offline');
try {renderer = preview(mesh)} catch (e) {console.error(e)}

function view() {
  renderer?.draw(yaw,pitch);
  $('angle').textContent = Math.round(yaw)+'°';
  for (const b of camera) {
    const target = Number(b.dataset.view);
    b.setAttribute('aria-pressed',String(target===yaw && pitch===(target===42 ? 22 : 0)));
  }
}

function report() {
  description.textContent = challenge
    ? text('Can one pixel on the right reconnect the sculpture?', '只在右图补一格，能让雕塑连起来吗？')
    : text(...standardHeading);
  const {components, voxels, missingRows, lost} = model;
  const valid = components === 1 && !lost;
  $('download').disabled = !valid;
  $('cut').disabled = !valid;
  $('animate').disabled = !valid || !renderer || !!recording;
  $('challenge').hidden = !challenge;
  const won = solved(pair,challenge);
  if (challenge) {
    const {row, columns} = challenge;
    $('challengeLabel').textContent = text('One pixel · Row '+(row+1),'补一格 · 第 '+(row+1)+' 行');
    $('challengeText').textContent = hints
      ? text('Working columns ', '能连通的列为 ')+columns.map(x=>x+1).join(text(', ','、'))
      : text('One move must join all the pieces.','在右图只补一格，让所有部分接起来。');
    $('hintButton').textContent = hints ? text('Hide','隐藏') : text('Show answers','看解法');
    $('hintButton').setAttribute('aria-pressed',String(hints));
  }
  $('undo').disabled = !historyStack.length;
  $('redo').disabled = !redoStack.length;
  $('metric').textContent = text(voxels+' blocks · '+components+(components===1?' piece':' pieces'),
    voxels+' 个方块 · '+components+' 个连通部分');
  document.body.toggleAttribute('data-invalid',!valid && !!(voxels||lost));
  let message;
  if (lost) {
    const r = missingRows[0];
    const more = missingRows.length-1;
    message = text('Row '+r+(more?' and '+more+' more':'')+' · '+lost+(lost===1?' pixel lost':' pixels lost')+'. Fill the pink rows.',
      '第 '+r+' 行'+(more?'等 '+(more+1)+' 行':'')+'缺笔，共丢失 '+lost+' 格。请在粉色处补画。');
  } else if (!voxels) {
    message = text('Add ink at the same height on both grids.','在两张图的同一高度各画一笔。');
  } else if (components>1) {
    message = text('Both shadows match, but there are '+components+' pieces. Join adjacent layers.',
      '两面投影吻合，模型分成了 '+components+' 块。试着连上相邻层。');
  } else {
    message = text('Both shadows match. One connected piece.','两面投影吻合，模型连成一体。');
  }
  if (won) {
    const n=challenge.lost;
    message=text('Solved! One pixel restored '+n+(n===1?' pixel.':' pixels.'),'成功！一格补回了 '+n+' 格，模型也连上了。');
  } else if (challenge && valid) {
    message=text('Connected. Retry to solve with just one pixel on the right.','已连通。点重试，只在右图补一格试试。');
  }
  $('result').textContent = message;
  $('placeholder').hidden = !!renderer && !!voxels;
  $('placeholder').textContent = renderer
    ? text('Start with a matching row.','从同一行开始画。')
    : text('WebGL 2 is unavailable. You can still draw and export.','当前浏览器无法预览 3D，仍可绘图和导出。');
  for (const b of camera) b.disabled = !renderer || !voxels;
}

function translate() {
  document.documentElement.lang = chinese ? 'zh-CN' : 'en';
  for (const [label,en] of labels) label.textContent = text(en,label.dataset.zh);
  $('lang').hidden=false;
  $('lang').textContent=text('中文','EN');
  $('lang').setAttribute('aria-label',text('Switch to Chinese','切换英文'));
  const suffix='?lang='+text('en','zh');
  $('gallery').href=(offline?'https://yhq777.github.io/proof-of-merge/':'../')+suffix;
  document.querySelector('.home').href='https://yhq777.github.io/'+suffix;
  $('undo').title=text('Undo stroke','撤销一笔')+' (⌘ / Ctrl + Z)';
  $('redo').title=text('Redo stroke','重做一笔')+' (⌘ / Ctrl + Shift + Z)';
  $('preset').setAttribute('aria-label',text('Starting drawings','选择示例'));
  $('link').setAttribute('aria-label',text('Link to this drawing','作品链接'));
  mesh.setAttribute('aria-label',text('Rotate with a drag or arrow keys','拖动或用方向键旋转'));
  document.title=text('Shape Lab · Draw two shadows, build a sculpture','Shape Lab · 画两张图，做一件雕塑');
  if (model) {report(); paint()}
}

const cursors = [[11,11],[11,11]];
let hover=null;
function point(k,x,y) {
  if (hover && hover.k===k && hover.x===x && hover.y===y) return;
  hover={k,x,y}; paint();
}
function paint() {
  const lost = new Set(model.missingRows);
  const focus = grids.findIndex(el=>el.matches(':focus-visible'));
  const aim = hover ?? (focus<0?null:{k:focus,x:cursors[focus][0],y:cursors[focus][1]});
  grids.forEach((el,k) => {
    const ctx = el.getContext('2d');
    // Round cell boundaries in device pixels so thin lines stay visible on
    // small phones, even where the drawing width is not divisible by 24.
    const ratio=Math.min(3,devicePixelRatio||1);
    const size=Math.max(N*4,Math.round(el.getBoundingClientRect().width*ratio));
    if(el.width!==size) {el.width=el.height=size}
    const cell = el.width/N;
    const grid=Math.max(1,Math.round(ratio*.75));
    const edge=n=>Math.round(n*cell);
    ctx.fillStyle = '#d9dce7';
    ctx.fillRect(0,0,el.width,el.height);
    pair[k].forEach((value,i) => {
      const row = Math.floor(i/N), x = i%N;
      ctx.fillStyle = lost.has(row+1) ? (value ? '#d63623' : '#ffd9d1') :
        (value ? '#244cde' : '#ffffff');
      const left=edge(x), top=edge(row);
      const width=edge(x+1)-left-grid, height=edge(row+1)-top-grid;
      ctx.fillRect(left,top,width,height);
      if (hints && k===1 && row===challenge?.row && challenge.columns.includes(x)) {
        ctx.fillStyle='#047364';
        ctx.fillRect(left+width*.18,top+height*.18,width*.64,height*.64);
      }
    });
    const [x,y]=cursors[k];
    // A horizontal guide connects corresponding layers on both drawings.
    if (aim) {
      ctx.fillStyle='rgba(55,94,217,.095)';
      ctx.fillRect(0,aim.y*cell,el.width,cell);
      if (aim.k===k) {
        ctx.strokeStyle='#102465';
        ctx.lineWidth=cell*.26;
        ctx.strokeRect((aim.x+.1)*cell,(aim.y+.1)*cell,cell*.8,cell*.8);
        ctx.strokeStyle='#ffffff';
        ctx.lineWidth=cell*.1;
        ctx.strokeRect((aim.x+.21)*cell,(aim.y+.21)*cell,cell*.58,cell*.58);
      }
    }
    $(el.id+'Point').textContent=aim?.k===k
      ? text('Row '+(aim.y+1)+' · Col '+(aim.x+1), '行 '+(aim.y+1)+' · 列 '+(aim.x+1))
      : (k?'90°':'0°');
    const ink=pair[k][y*N+x];
    el.setAttribute('aria-label',text((k?'Side':'Front')+', row '+(y+1)+', column '+(x+1)+(ink?', filled':', empty'),
      (k?'侧面':'正面')+'，第 '+(y+1)+' 行，第 '+(x+1)+' 列，'+(ink?'已填色':'空白')));
  });
}

function rebuild() {
  closeClip();
  $('noPuzzle').hidden=true;
  $('invite').textContent=text('Copy puzzle','复制题目链接');
  model = build(...pair,N);
  renderer?.update(model,pair);
  $('link').hidden=true;
  clearTimeout(timer);
  $('share').textContent=text('Copy link','复制作品链接');
  if (!offline && location.hash && encode(pair)!==location.hash.slice(1)) {
    history.replaceState(null,'',location.pathname+location.search);
  }
  report(); paint(); view();
}

function snapshot() {
  return {pair:clonePair(pair),base,challenge,selected:$('preset').value};
}
function save() {
  redoStack.length=0;
  if (historyStack.length===40) historyStack.shift();
  historyStack.push(snapshot());
}
function restore(source,destination) {
  const last=source.pop();
  if (!last) return;
  destination.push(snapshot());
  pair = last.pair;
  base = last.base;
  challenge=last.challenge; hints=false;
  $('preset').value = last.selected;
  rebuild();
}
function change() {
  $('preset').value='custom';
  rebuild();
}

// A whole drag is one undo step, even if pointer events skip over cells.
function drawGrid(el,k) {
  let stroke;
  const clamp = i => Math.max(0,Math.min(N-1,i));
  function cell(e) {
    const r = el.getBoundingClientRect();
    return [clamp(Math.floor((e.clientX-r.left)*N/r.width)),clamp(Math.floor((e.clientY-r.top)*N/r.height))];
  }
  el.onpointerdown = e => {
    if (!e.isPrimary || e.button!==0) return;
    el.setPointerCapture(e.pointerId);
    save();
    const [x,y]=cursors[k]=cell(e);
    hover={k,x,y};
    const value = 1-pair[k][y*N+x];
    stroke = {x,y,value};
    pair[k][y*N+x]=value;
    change();
  };
  el.onpointermove = e => {
    if (!stroke || !el.hasPointerCapture(e.pointerId)) {
      if (e.pointerType==='mouse') point(k,...cell(e));
      return;
    }
    const [x,y]=cursors[k]=cell(e);
    hover={k,x,y};
    const dx=x-stroke.x, dy=y-stroke.y;
    const steps=Math.max(Math.abs(dx),Math.abs(dy));
    if (!steps) return;
    for(let i=1;i<=steps;i++) {
      const col=stroke.x+Math.round(dx*i/steps), row=stroke.y+Math.round(dy*i/steps);
      pair[k][row*N+col]=stroke.value;
    }
    stroke.x=x; stroke.y=y;
    change();
  };
  el.onlostpointercapture = (event) => {
    stroke=null;
    if (event.pointerType!=='mouse') {hover=null;paint()}
  };
  el.onpointerleave = () => {hover=null;paint()};
  el.onfocus=el.onblur=()=>{hover=null;paint()};
  el.onkeydown = e => {
    hover=null;
    const [x,y]=cursors[k];
    const moves={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]};
    if (Object.hasOwn(moves,e.key)) {
      e.preventDefault();
      const [dx,dy]=moves[e.key];
      cursors[k]=[clamp(x+dx),clamp(y+dy)];
      paint();
    } else if (e.key===' ' || e.key==='Enter') {
      e.preventDefault();
      if(e.repeat) return;
      save();
      pair[k][y*N+x]^=1;
      change();
    }
  };
}

let drag=null;
mesh.onpointerdown = e => {
  if (!e.isPrimary) return;
  cancelAnimationFrame(frame);
  mesh.setPointerCapture(e.pointerId);
  drag=[e.clientX,e.clientY,yaw,pitch];
};
const tilt = value => Math.max(-87,Math.min(87,value));
const degrees = value => (value%360+360)%360;
mesh.onpointermove = e => {
  if (!drag || !mesh.hasPointerCapture(e.pointerId)) return;
  yaw=degrees(drag[2]+(e.clientX-drag[0])*200/mesh.clientWidth);
  pitch=tilt(drag[3]+(e.clientY-drag[1])*.38);
  view();
};
mesh.onlostpointercapture = () => {drag=null};
mesh.onkeydown = e => {
  if(!['ArrowRight','ArrowLeft','ArrowDown','ArrowUp'].includes(e.key)) return;
  e.preventDefault();
  cancelAnimationFrame(frame);
  yaw=degrees(yaw+(e.key==='ArrowRight'?5:e.key==='ArrowLeft'?-5:0));
  pitch=tilt(pitch+(e.key==='ArrowUp'?5:e.key==='ArrowDown'?-5:0));
  view();
};
for (const b of camera) b.onclick = () => {
  cancelAnimationFrame(frame);
  const target=Number(b.dataset.view), a=yaw, t=pitch;
  const step=(target-a+540)%360-180, incline=target===42?22:0;
  const ms=matchMedia('(prefers-reduced-motion: reduce)').matches?1:400;
  const start=performance.now();
  function turn(now) {
    const f=Math.min(1,Math.max(0,(now-start)/ms)), u=f*f*(3-2*f);
    yaw=f===1?target:degrees(a+u*step);
    pitch=f===1?incline:t+u*(incline-t);
    view();
    if(f<1) frame=requestAnimationFrame(turn);
  }
  frame=requestAnimationFrame(turn);
};

window.addEventListener('hashchange', () => {
  const next=decode(location.hash.slice(1));
  if (!next) return;
  shared=next;
  base='custom';
  pair=clonePair(shared);
  challenge=new URLSearchParams(location.search).get('puzzle')==='1'?solve(pair):null;
  hints=false;
  historyStack.length=redoStack.length=0;
  $('preset').value=base;
  rebuild();
});
$('preset').value=challenge?'custom':base;
$('preset').onchange = e => {
  const name = e.target.value;
  const current=base==='custom'?shared:preset(base);
  save();
  historyStack.at(-1).selected=encode(current)===encode(pair)?base:'custom';
  challenge=null; hints=false;
  base=name;
  pair=preset(name);
  rebuild();
};
function resetPuzzle() {
  save();
  pair=clonePair(challenge.grids);
  hints=false;
  change();
}
$('again').onclick = () => {
  if(challenge) return resetPuzzle();
  save();
  pair=base==='custom'?clonePair(shared):preset(base);
  $('preset').value=base;
  rebuild();
};
$('undo').onclick=()=>restore(historyStack,redoStack);
$('redo').onclick=()=>restore(redoStack,historyStack);
document.addEventListener('keydown',event=>{
  if (!(event.ctrlKey||event.metaKey) || event.altKey || event.key.toLowerCase()!=='z') return;
  if (event.target.matches('input,select,textarea,[contenteditable]')) return;
  event.preventDefault();
  $(event.shiftKey?'redo':'undo').click();
});
$('retry').onclick=resetPuzzle;
$('hintButton').onclick=()=>{hints=!hints; report(); paint()};
$('cut').onclick=() => {
  const next=makePuzzle(pair);
  if (!next) { $('noPuzzle').hidden=false; return }
  save();
  challenge=next;
  hints=false;
  pair=clonePair(next.grids);
  change();
};
$('lang').onclick=() => {
  chinese=!chinese;
  if (!offline) {
    const url=new URL(location.href);
    url.searchParams.set('lang',text('en','zh'));
    history.replaceState(null,'',url);
  }
  translate();
};
async function copyLink(puzzle) {
  const button=puzzle?$('invite'):$('share');
  const url=new URL(offline?'https://yhq777.github.io/proof-of-merge/lab/':location.href);
  url.search='';
  url.searchParams.set('lang',text('en','zh'));
  if (puzzle) url.searchParams.set('puzzle','1');
  url.hash=encode(puzzle?challenge.grids:pair);
  if (!offline && !puzzle) history.replaceState(null,'',url);
  $('link').hidden=true;
  try {
    await navigator.clipboard.writeText(url.href);
    button.textContent=text('Copied','已复制');
    clearTimeout(timer);
    timer=setTimeout(()=>{
      $('share').textContent=text('Copy link','复制作品链接');
      $('invite').textContent=text('Copy puzzle','复制题目链接');
    },2000);
  } catch {
    $('link').hidden=false;
    $('link').value=url.href;
    $('link').select();
  }
}
$('share').onclick=()=>copyLink(false);
$('invite').onclick=()=>copyLink(true);
$('download').onclick=() => {
  const url=URL.createObjectURL(new Blob([glb(model)],{type:'model/gltf-binary'}));
  const a=document.createElement('a');
  a.href=url;
  a.download='shape-lab.glb';
  a.click();
  setTimeout(()=>URL.revokeObjectURL(url),30000);
};
function closeClip() {
  recording?.abort();
  recording=null;
  if(movieUrl) URL.revokeObjectURL(movieUrl);
  movieUrl=null;
  $('movie').removeAttribute('src');
  $('movie').hidden=true;
  $('saveMovie').hidden=true;
  $('saveMovie').removeAttribute('href');
  $('clip').hidden=true;
}
$('closeMovie').onclick=()=>{closeClip(); report()};
$('animate').onclick=async () => {
  closeClip();
  const task=recording=new AbortController();
  const current=model, masks=clonePair(pair);
  $('clip').hidden=false;
  $('progress').textContent=text('Preparing…','准备中…');
  $('animate').disabled=true;
  $('clip').scrollIntoView({block:'nearest'});
  try {
    const {clip}=await import('./turntable.mjs');
    if (task.signal.aborted) return;
    const result=await clip(current,masks,task.signal,frame=>{
      $('progress').textContent=text('Rendering ','渲染中 ')+frame+' / 48';
    });
    if (task.signal.aborted || !result) return;
    movieUrl=URL.createObjectURL(result);
    $('movie').src=movieUrl;
    $('movie').alt=text('Rotating model of these two drawings','两张画对应的旋转模型');
    $('saveMovie').href=movieUrl;
    $('movie').hidden=$('saveMovie').hidden=false;
    $('progress').textContent='480 × 600 · GIF · '+Math.ceil(result.size/1024)+' KiB';
    $('clip').scrollIntoView({block:'nearest'});
  } catch {
    if (!task.signal.aborted) $('progress').textContent=text('GIF unavailable. Try a browser with WebGL 2.','无法生成动图，请使用支持 WebGL 2 的浏览器。');
  } finally {
    if(recording===task) {recording=null;report()}
  }
};
translate();
grids.forEach(drawGrid);
rebuild();
new ResizeObserver(view).observe(mesh);
const gridObserver=new ResizeObserver(paint);
for(const grid of grids) gridObserver.observe(grid);

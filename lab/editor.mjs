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
const historyStack = [];
let shared = decode(location.hash.slice(1));
const puzzle = new URLSearchParams(location.search).get('puzzle')==='1' && !shared;
let pair = shared?.map(mask=>mask.slice()) || preset('eclipse'), base = shared ? 'custom' : 'eclipse';
let challenge, model, renderer, yaw = 42, pitch = 22, frame, timer;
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
  description.textContent = puzzle && base==='eclipse'
    ? text('Can one pixel on the right reconnect the moon?', '只在右图补一格，能把断开的月牙接起来吗？')
    : text(...standardHeading);
  const {components, voxels, missingRows, lost} = model;
  const valid = components === 1 && !lost;
  $('download').disabled = !valid;
  $('cut').disabled = !valid;
  $('undo').disabled = !historyStack.length;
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
  if (challenge && valid && base==='eclipse' &&
      pair[0].every((v,i)=>v===challenge[0][i]) &&
      pair[1].every((v,i)=>v===challenge[1][i] || Math.floor(i/N)===12) &&
      pair[1].slice(12*N,13*N).reduce((a,b)=>a+b,0)===1) {
    message=text('Solved! One pixel brought back seven and joined both halves.','成功！一格补回了七格，月牙也连上了。');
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
  $('preset').setAttribute('aria-label',text('Starting drawings','选择示例'));
  $('link').setAttribute('aria-label',text('Link to this drawing','作品链接'));
  mesh.setAttribute('aria-label',text('Rotate with a drag or arrow keys','拖动或用方向键旋转'));
  document.title=text('Shape Lab · Draw two shadows, build a sculpture','Shape Lab · 画两张图，做一件雕塑');
  if (model) {report(); paint()}
}

const cursors = [[11,11],[11,11]];
function paint() {
  const lost = new Set(model.missingRows);
  grids.forEach((el,k) => {
    const ctx = el.getContext('2d');
    const cell = el.width/N;
    ctx.fillStyle = '#dddeda';
    ctx.fillRect(0,0,el.width,el.height);
    pair[k].forEach((value,i) => {
      const row = Math.floor(i/N), x = i%N;
      ctx.fillStyle = lost.has(row+1) ? (value ? '#d63623' : '#ffd9d1') :
        (value ? '#2147d3' : '#fffefa');
      ctx.fillRect(x*cell+1,row*cell+1,cell-2,cell-2);
    });
    const [x,y]=cursors[k];
    if (el.matches(':focus-visible')) {
      ctx.strokeStyle='#171924';
      ctx.lineWidth=5;
      ctx.strokeRect(x*cell,y*cell,cell,cell);
    }
    const ink=pair[k][y*N+x];
    el.setAttribute('aria-label',text((k?'Side':'Front')+', row '+(y+1)+', column '+(x+1)+(ink?', filled':', empty'),
      (k?'侧面':'正面')+'，第 '+(y+1)+' 行，第 '+(x+1)+' 列，'+(ink?'已填色':'空白')));
  });
}

function rebuild() {
  model = build(...pair,N);
  renderer?.update(model,pair);
  $('link').hidden=true;
  clearTimeout(timer);
  $('share').textContent=text('Copy link','复制作品链接');
  if (location.hash && encode(pair)!==location.hash.slice(1)) {
    history.replaceState(null,'',location.pathname+location.search);
  }
  report(); paint(); view();
}

function save() {
  if (historyStack.length===40) historyStack.shift();
  historyStack.push({pair:pair.map(mask=>mask.slice()),base,selected:$('preset').value});
}
function undo() {
  const last = historyStack.pop();
  if (!last) return;
  pair = last.pair;
  base = last.base;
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
    const value = 1-pair[k][y*N+x];
    stroke = {x,y,value};
    pair[k][y*N+x]=value;
    change();
  };
  el.onpointermove = e => {
    if (!stroke || !el.hasPointerCapture(e.pointerId)) return;
    const [x,y]=cursors[k]=cell(e);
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
  el.onlostpointercapture = () => {stroke=null};
  el.onfocus=el.onblur=paint;
  el.onkeydown = e => {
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
  pair=shared.map(mask=>mask.slice());
  historyStack.length=0;
  $('preset').value=base;
  rebuild();
});
$('preset').value=base;
$('preset').onchange = e => {
  const name = e.target.value;
  // The change event fires after selection, so recover the previous label.
  const current=base==='custom'?shared:preset(base);
  save();
  historyStack.at(-1).selected=encode(current)===encode(pair)?base:'custom';
  base=name;
  pair=preset(name);
  rebuild();
};
$('again').onclick = () => {
  save();
  const initial = base==='custom' ? shared : base==='eclipse' ? challenge : null;
  pair=initial ? initial.map(mask=>mask.slice()) : preset(base);
  $('preset').value=initial ? 'custom' : base;
  rebuild();
};
$('undo').onclick=undo;
$('cut').onclick=() => {
  save();
  const rows=Array.from({length:N},(_,i)=>i)
    .filter(i=>pair[1].subarray(i*N,(i+1)*N).includes(1));
  const r=rows[Math.floor(rows.length/2)];
  pair[1].fill(0,r*N,(r+1)*N);
  change();
};
$('lang').onclick=() => {
  chinese=!chinese;
  const url=new URL(location.href);
  url.searchParams.set('lang',text('en','zh'));
  history.replaceState(null,'',url);
  translate();
};
$('share').onclick=async () => {
  const url=new URL(location.href);
  url.searchParams.delete('puzzle');
  url.hash=encode(pair);
  history.replaceState(null,'',url);
  try {
    await navigator.clipboard.writeText(url.href);
    $('share').textContent=text('Copied','已复制');
    clearTimeout(timer);
    timer=setTimeout(()=>$('share').textContent=text('Copy link','复制作品链接'),2000);
  } catch {
    $('link').hidden=false;
    $('link').value=url.href;
    $('link').select();
  }
};
$('download').onclick=() => {
  const url=URL.createObjectURL(new Blob([glb(model)],{type:'model/gltf-binary'}));
  const a=document.createElement('a');
  a.href=url;
  a.download='shape-lab.glb';
  a.click();
  setTimeout(()=>URL.revokeObjectURL(url),30000);
};
translate();
grids.forEach(drawGrid);
rebuild();
new ResizeObserver(view).observe(mesh);
// The puzzle is exactly the same operation as cutting the example by hand.
if (puzzle) {
  $('cut').click();
  challenge=pair.map(mask=>mask.slice());
}

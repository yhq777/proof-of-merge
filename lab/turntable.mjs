// Make a small rotating print, drawing the actual mesh at every camera angle.
import {N} from './drawings.mjs';
import {createGif} from './gif.mjs';
import {preview} from './view.mjs';

const ink='#212321', blue='#2147d3', paper='#faf9f5';

export function pose(i) {
  const forward=i<=24;
  const t=forward?i/24:(48-i)/24;
  const s=t*t*(3-2*t);
  return {yaw:90*s,pitch:Math.sin(s*Math.PI)*(forward?23:-15),delay:i%24===0?65:8};
}

function stamp(ctx,mask,x,y) {
  ctx.fillStyle=blue;
  mask.forEach((b,i)=>{
    if (b) ctx.fillRect(x+i%N*3,y+Math.floor(i/N)*3,3,3);
  });
}

function layout(ctx,pair) {
  ctx.textAlign='left';
  ctx.fillStyle=paper;
  ctx.fillRect(0,0,480,600);
  ctx.fillStyle=ink;
  ctx.font='40px Baskerville, Georgia, serif';
  ctx.fillText('Shape',26,55);
  const wordWidth=ctx.measureText('Shape').width;
  ctx.fillStyle=blue;
  ctx.font='italic 40px Baskerville, Georgia, serif';
  ctx.fillText('Lab',36+wordWidth,55);
  ctx.fillStyle='#c5c6bc';
  ctx.fillRect(28,78,424,1);
  ctx.fillRect(28,490,424,1);
  stamp(ctx,pair[0],26,509);
  stamp(ctx,pair[1],382,509);
  ctx.fillStyle=ink;
  ctx.textAlign='center';
  ctx.font='italic 21px Baskerville, Georgia, serif';
  ctx.fillText('One solid, two shadows',240,539);
  ctx.font='13px monospace';
  ctx.fillText('0°                90°',240,566);
  ctx.fillStyle='#b5b6b1';
  ctx.fillRect(190,561,100,1);
}

export async function clip(model,pair,signal,progress) {
  const scene=document.createElement('canvas'), page=document.createElement('canvas');
  page.width=480;
  page.height=600;
  const ctx=page.getContext('2d',{willReadFrequently:true,alpha:false});
  const turn=preview(scene);
  if (!turn || !ctx) throw Error('Preview unavailable');
  try {
    turn.update(model,pair);
    const gif=createGif(480,600);
    for (let i=0;i<48;i++) {
      await new Promise(resolve=>requestAnimationFrame(resolve));
      if (signal.aborted) return null;
      const {yaw,pitch,delay}=pose(i);
      turn.draw(yaw,pitch,840,780);
      if (turn.lost()) throw Error('Preview unavailable');
      layout(ctx,pair);
      ctx.drawImage(scene,30,90,420,390);
      ctx.textAlign='right';
      ctx.font='18px monospace';
      ctx.fillStyle=ink;
      ctx.fillText(Math.round(yaw)+'°',450,50);
      ctx.fillStyle=blue;
      ctx.beginPath();
      ctx.arc(190+100*yaw/90,561,4,0,2*Math.PI);
      ctx.fill();
      gif.addFrame(ctx.getImageData(0,0,480,600).data,delay);
      progress(i+1);
    }
    return new Blob([gif.finish()],{type:'image/gif'});
  } finally {
    turn.dispose();
  }
}

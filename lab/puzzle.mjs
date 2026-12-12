// Repair exactly one empty row in the side view. Count solutions without changing the drawing.
import {N} from './drawings.mjs';
import {inspect} from './solid.mjs';

export function solve(pair) {
  const [front,side] = pair;
  const {missingRows,components,lost} = inspect(front,side,N);
  if (missingRows.length !== 1 || components < 2) return null;
  const row = missingRows[0]-1, start=row*N;
  if (!row || row===N-1 || side.subarray(start,start+N).some(Boolean)) return null;
  const trial=side.slice(), columns=[];
  for (let x=0;x<N;x++) {
    // A single added depth must touch both adjacent layers. This alone is not sufficient.
    const i=start+x;
    if (!side[i-N] || !side[i+N]) continue;
    trial[i]=1;
    if (inspect(front,trial,N).components===1) columns.push(x);
    trial[i]=0;
  }
  if (!columns.length) return null;
  return {row,columns,lost,grids:[front.slice(),side.slice()]};
}

export function makePuzzle(pair) {
  const {components,lost}=inspect(...pair,N);
  if (components!==1 || lost) return null;
  const [front,side]=pair;
  const rows=Array.from({length:N},(_,i)=>i).filter(i=>side.subarray(i*N,(i+1)*N).some(Boolean));
  const middle=rows[Math.floor(rows.length/2)];
  // Prefer a central cut with both successful and unsuccessful placements.
  let easy=null;
  for (const r of rows.slice(1,-1).sort((a,b)=>Math.abs(a-middle)-Math.abs(b-middle))) {
    const result=solve([front,side.slice().fill(0,r*N,(r+1)*N)]);
    if (result && result.columns.length<N) return result;
    if (result) easy=result;
  }
  return easy;
}

export function solved(pair,challenge) {
  if (!challenge) return false;
  if (!pair[0].every((v,i)=>v===challenge.grids[0][i])) return false;
  const start=challenge.row*N;
  let added=-1;
  for (let i=0;i<pair[1].length;i++) {
    if (pair[1][i]===challenge.grids[1][i]) continue;
    if (added!==-1 || !challenge.columns.includes(i-start)) return false;
    added=i;
  }
  return added!==-1;
}

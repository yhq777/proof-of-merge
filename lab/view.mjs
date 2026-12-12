// Orthographic, event-driven preview. Each turn changes only two uniforms.
import {N} from './drawings.mjs';

const vertex = `#version 300 es
layout(location=0) in vec3 position;
layout(location=1) in vec3 normal;
uniform vec2 angle, scale;
uniform highp sampler2D masks;
out vec3 light;
out float ambient;
out vec3 face;
out vec3 coords;

float filled(vec3 p) {
  ivec3 at = ivec3(floor(p));
  if (any(lessThan(at,ivec3(0))) || any(greaterThanEqual(at,ivec3(${N})))) return 0.;
  int row = ${N-1}-at.y;
  return texelFetch(masks,ivec2(at.x,row),0).r *
         texelFetch(masks,ivec2(at.z,row+${N}),0).r;
}

void main(){
  float c=cos(angle.x), s=sin(angle.x), u=cos(angle.y), v=sin(angle.y);
  mat3 R=mat3(c,s*v,-s*u,0.,u,v,s,-c*v,c*u);
  vec3 p=R*position, n=R*normal;
  gl_Position=vec4(p.xy*scale,-p.z*.5,1.);
  coords=(position+1.)*${N/2}.;
  face=abs(normal);
  // Count solid neighbours on the outward side of this corner.
  vec3 a=face.yzx*.5, b=face.zxy*.5, q=round(coords)+normal*.5;
  float blocked=filled(q+a+b)+filled(q-a+b)+filled(q+a-b)+filled(q-a-b);
  ambient=1.-blocked*.19;
  float key=max(0.,dot(n,normalize(vec3(-.42,.79,.74))));
  float fill=max(0.,dot(n,normalize(vec3(.9,.4,.2))));
  float tint=clamp((p.y+p.z)*.24+.45,0.,1.);
  light=vec3(.46,.115,.03)+vec3(.52,.335,.134)*key
    +vec3(.18,.068,.03)*fill+vec3(.11,.10,.056)*tint;
}`;

const fragment = `#version 300 es
precision highp float;
in vec3 light;
in vec3 coords;
in float ambient;
in vec3 face;
out vec4 color;
void main(){
  vec3 line=abs(fract(coords)-.5);
  float seam=max(max(line.x-face.x,line.y-face.y),line.z-face.z);
  float bevel=smoothstep(.44,.5,seam);
  color=vec4(light*(.23+.77*ambient)+vec3(.052,.042,.023)*bevel,1.);
}`;

export function preview(canvas) {
  const gl = canvas.getContext('webgl2', {antialias:true, alpha:true, powerPreference:'low-power'});
  if (!gl) return null;
  const program = gl.createProgram();
  for (const [kind, source] of [[gl.VERTEX_SHADER,vertex],[gl.FRAGMENT_SHADER,fragment]]) {
    const shader = gl.createShader(kind);
    gl.shaderSource(shader,source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader,gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(shader));
    gl.attachShader(program,shader);
    gl.deleteShader(shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program,gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(program));
  gl.useProgram(program);
  const buffers = [0,1].map(i => {
    const buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER,buffer);
    gl.enableVertexAttribArray(i);
    gl.vertexAttribPointer(i,3,gl.FLOAT,false,0,0);
    return buffer;
  });
  gl.bindTexture(gl.TEXTURE_2D,gl.createTexture());
  for (const filter of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER])
    gl.texParameteri(gl.TEXTURE_2D,filter,gl.NEAREST);
  const texture = new Uint8Array(2*N*N);
  const angle = gl.getUniformLocation(program,'angle');
  const scale = gl.getUniformLocation(program,'scale');
  gl.enable(gl.DEPTH_TEST);
  gl.enable(gl.CULL_FACE);
  let count=0;
  function update(model,pair) {
    count=model.positions.length/3;
    [model.positions,model.normals].forEach((array,i) => {
      gl.bindBuffer(gl.ARRAY_BUFFER,buffers[i]);
      gl.bufferData(gl.ARRAY_BUFFER,array,gl.DYNAMIC_DRAW);
      texture.set(pair[i],i*N*N);
    });
    gl.texImage2D(gl.TEXTURE_2D,0,gl.R8,N,2*N,0,gl.RED,gl.UNSIGNED_BYTE,texture);
  }
  function draw(yaw,pitch,exportWidth,exportHeight) {
    const ratio=Math.min(devicePixelRatio,2);
    const w=exportWidth??Math.round(canvas.clientWidth*ratio), h=exportHeight??Math.round(canvas.clientHeight*ratio);
    if(!w || !h) return;
    if(w!==canvas.width || h!==canvas.height) {canvas.width=w; canvas.height=h}
    gl.viewport(0,0,w,h);
    gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
    if(!count) return;
    const a=yaw*Math.PI/180, t=pitch*Math.PI/180;
    const width=Math.abs(Math.cos(a))+Math.abs(Math.sin(a));
    const height=Math.cos(t)+width*Math.abs(Math.sin(t));
    const size=.94*Math.min(w/width,h/height);
    gl.uniform2f(angle,a,t);
    gl.uniform2f(scale,size/w,size/h);
    gl.drawArrays(gl.TRIANGLES,0,count);
  }
  return {draw,update,lost:()=>gl.isContextLost(),dispose(){
    gl.getExtension('WEBGL_lose_context')?.loseContext();
  }};
}

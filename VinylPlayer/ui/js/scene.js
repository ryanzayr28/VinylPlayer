// The room is a path-traced still (render/room.py). Only two things are drawn live on top of it:
// the Spotify cover on the sleeve and the turning record label, lit with light captured by the same render.
import layout from '../scene/layout.js';

export const REF_W = 450, REF_H = 300;

const VS = `#version 300 es
void main(){ vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2); gl_Position = vec4(p * 2. - 1., 0., 1.); }`;
const FS = `#version 300 es
precision highp float;
uniform sampler2D uPlate, uLight, uMask, uCover, uLabel;
uniform mat3 uCoverH, uLabelH;
uniform vec2 uSize;
uniform float uAngle, uHasCover;
out vec4 color;
vec3 lin(vec3 c){ return pow(c, vec3(2.2)); }
vec2 map(mat3 h, vec2 p){ vec3 q = h * vec3(p, 1.); return q.xy / q.z; }
void main(){
  vec2 st = vec2(gl_FragCoord.x, uSize.y - gl_FragCoord.y) / uSize;   // 0..1, y down
  vec2 ref = st * vec2(450., 300.);
  vec3 c = texture(uPlate, st).rgb;
  vec2 m = texture(uMask, st).rg;
  vec3 light = lin(texture(uLight, st).rgb) / .8;
  vec2 cu = map(uCoverH, ref);
  vec3 cover = lin(texture(uCover, cu).rgb) * light + .004;
  c = mix(c, pow(clamp(cover, 0., 1.), vec3(1. / 2.2)), m.r * uHasCover);
  vec2 lu = map(uLabelH, ref) - .5;
  float s = sin(uAngle), k = cos(uAngle);
  vec3 lab = lin(texture(uLabel, mat2(k, -s, s, k) * lu + .5).rgb) * light;
  c = mix(c, pow(clamp(lab, 0., 1.), vec3(1. / 2.2)), m.g);
  color = vec4(c, 1.);
}`;

const load = (src) => new Promise((ok, fail) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => fail(new Error(`cannot load ${src}`)); i.src = src; });

function labelCanvas(cover) {
  const c = document.createElement('canvas'); c.width = c.height = 512;
  const x = c.getContext('2d');
  if (cover) x.drawImage(cover, 0, 0, 512, 512);
  else {
    x.fillStyle = '#4a6b45'; x.fillRect(0, 0, 512, 512);
    x.fillStyle = '#eadfc0'; x.textAlign = 'center'; x.font = '600 58px Georgia, serif';
    x.fillText('VinylPlayer', 256, 150); x.font = '40px Georgia, serif'; x.fillText('SIDE A  ·  33⅓', 256, 400);
  }
  return c;
}

export async function createRoom(canvas) {
  const gl = canvas.getContext('webgl2', { antialias: false, powerPreference: 'low-power' });
  if (!gl) throw new Error('WebGL 2 is not available');
  const prog = gl.createProgram();
  for (const [type, src] of [[gl.VERTEX_SHADER, VS], [gl.FRAGMENT_SHADER, FS]]) {
    const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
    gl.attachShader(prog, s);
  }
  gl.linkProgram(prog); gl.useProgram(prog);
  const u = (n) => gl.getUniformLocation(prog, n);

  const textures = [0, 1, 2, 3, 4].map((unit) => {
    const t = gl.createTexture();
    gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
    return t;
  });
  const upload = (unit, image) => {
    gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, textures[unit]);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  };
  ['uPlate', 'uLight', 'uMask', 'uCover', 'uLabel'].forEach((n, i) => gl.uniform1i(u(n), i));
  gl.uniformMatrix3fv(u('uCoverH'), false, layout.cover);
  gl.uniformMatrix3fv(u('uLabelH'), false, layout.label);
  (await Promise.all(['scene/plate.jpg', 'scene/light.png', 'scene/mask.png'].map(load))).forEach((img, i) => upload(i, img));
  upload(4, labelCanvas(null));

  let angle = 0;
  const uAngle = u('uAngle'), uSize = u('uSize'), uHasCover = u('uHasCover');
  const render = () => { gl.uniform1f(uAngle, angle); gl.drawArrays(gl.TRIANGLES, 0, 3); };
  return {
    render,
    resize(w, h, dpr) {
      canvas.width = Math.round(w * Math.min(dpr, 2)); canvas.height = Math.round(h * Math.min(dpr, 2));
      gl.viewport(0, 0, canvas.width, canvas.height); gl.uniform2f(uSize, canvas.width, canvas.height); render();
    },
    spin(dt) { angle = (angle + dt * (100 / 3 / 60) * Math.PI * 2) % (Math.PI * 2); },
    /** New cover for the sleeve and the record label; null restores the plain room. */
    async setCover(url) {
      const img = url ? await load(url).catch(() => null) : null;
      if (img) upload(3, img);
      upload(4, labelCanvas(img));
      gl.uniform1f(uHasCover, img ? 1 : 0); render();
    },
  };
}

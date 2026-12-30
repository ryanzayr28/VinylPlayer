// The room is a path-traced still (render/room.py). Drawn live on top of it: the Spotify cover on the sleeve, the
// turning record label and the user's own decorations, all lit with light captured by the same render.
import layout from '../scene/layout.js';

// The render is 16:9. Coordinates stay in the original 450x300 layout, with PAD extra on each side.
export const REF_W = 1600 / 3, REF_H = 300;
const PAD = (REF_W - 450) / 2;

const VS = `#version 300 es
void main(){ vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2); gl_Position = vec4(p * 2. - 1., 0., 1.); }`;
const FS = `#version 300 es
precision highp float;
uniform sampler2D uPlate, uLight, uMask, uCover, uLabel, uWall, uDecorWall, uDecorTop, uNoGlass, uArm;
uniform vec4 uArmBox;          // x, y, width, height of the arm's cell on screen
uniform vec3 uArmGrid;         // columns, rows, cells
uniform vec2 uArmFrame;        // first of the two nearest angles, mix towards the next
uniform mat3 uCoverH, uLabelH;
uniform vec2 uSize;
uniform float uAngle, uHasCover, uExposure, uWarmth, uVignette, uCoverGain, uHue, uSaturation, uContrast;
uniform vec2 uView;   // REF_W, PAD
out vec4 color;
vec3 lin(vec3 c){ return pow(c, vec3(2.2)); }
vec2 map(mat3 h, vec2 p){ vec3 q = h * vec3(p, 1.); return q.xy / q.z; }
// Turn the hue (radians) and scale the saturation, keeping brightness (same weights as CSS hue-rotate).
vec3 recolour(vec3 c){
  vec3 grey = vec3(dot(c, vec3(.213, .715, .072)));
  vec3 d = c - grey;
  d = d * cos(uHue) + cross(vec3(.57735), d) * sin(uHue);
  d += grey - vec3(dot(grey + d, vec3(.213, .715, .072)));
  return clamp(grey + d * uSaturation, 0., 1.);
}
// One rendered angle of the tonearm, premultiplied.
vec4 armCell(float i, vec2 local){
  vec2 cell = vec2(mod(i, uArmGrid.x), floor(i / uArmGrid.x));
  vec4 a = texture(uArm, (cell + clamp(local, .002, .998)) / uArmGrid.xy);
  return vec4(recolour(a.rgb) * a.a, a.a);
}
void main(){
  vec2 st = vec2(gl_FragCoord.x, uSize.y - gl_FragCoord.y) / uSize;   // 0..1, y down
  vec2 ref = st * vec2(uView.x, 300.) - vec2(uView.y, 0.);
  vec3 c = recolour(texture(uPlate, st).rgb);
  c = clamp((c - .35) * uContrast + .35, 0., 1.);
  vec2 m = texture(uMask, st).rg;
  vec3 light = lin(recolour(texture(uLight, st).rgb)) / .8;
  // Posters and stickers on the wall: only where bare wall shows, so furniture and plants stay in front.
  vec4 poster = texture(uDecorWall, st);
  // Soft roll-off so paper next to the lamp does not burn out.
  vec3 paper = lin(poster.rgb) * light;
  paper = mix(paper, .5 + .42 * (1. - exp(-(paper - .5) / .42)), step(.5, paper));
  paper = pow(clamp(paper, 0., 1.), vec3(1. / 2.2));
  // Where the open lid is, the picture is behind it: a faint veil, then the lid's own edges and reflections on top.
  vec2 wall = texture(uWall, st).rg;   // bare wall, lid
  vec3 glass = recolour(texture(uPlate, st).rgb) - recolour(texture(uNoGlass, st).rgb);
  paper = mix(paper, clamp(paper * .93 + recolour(vec3(.05, .042, .032)) + glass * 1.6, 0., 1.), wall.g);
  c = mix(c, paper, poster.a * wall.r);
  vec2 cu = map(uCoverH, ref);
  vec3 cover = lin(texture(uCover, cu).rgb) * light * uCoverGain + .004;
  c = mix(c, pow(clamp(cover, 0., 1.), vec3(1. / 2.2)), m.r * uHasCover);
  vec2 lu = map(uLabelH, ref) - .5;
  float s = sin(uAngle), k = cos(uAngle);
  vec3 lab = lin(texture(uLabel, mat2(k, -s, s, k) * lu + .5).rgb) * light;
  c = mix(c, pow(clamp(lab, 0., 1.), vec3(1. / 2.2)), m.g);
  vec2 al = (st - uArmBox.xy) / uArmBox.zw;
  if (all(greaterThanEqual(al, vec2(0.))) && all(lessThanEqual(al, vec2(1.)))) {
    vec4 arm = mix(armCell(uArmFrame.x, al), armCell(min(uArmFrame.x + 1., uArmGrid.z - 1.), al), uArmFrame.y);
    vec3 rgb = arm.a > 0. ? clamp((arm.rgb / arm.a - .35) * uContrast + .35, 0., 1.) : vec3(0.);
    c = mix(c, rgb, arm.a);
  }
  // Stickers placed in front of everything get a fixed warm room tint.
  vec4 front = texture(uDecorTop, st);
  c = mix(c, front.rgb * recolour(vec3(.92, .80, .66)), front.a);
  // Live grading (Lighting settings).
  c *= uExposure;
  c *= vec3(1. + .10 * uWarmth, 1., 1. - .18 * uWarmth);
  c *= 1. - uVignette * smoothstep(.35, 1.1, length((st - .5) * vec2(1.5, 1.35)));
  color = vec4(c, 1.);
}`;

const load = (src) => new Promise((ok, fail) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => fail(new Error(`cannot load ${src}`)); i.src = src; });

function labelCanvas(cover, color) {
  const c = document.createElement('canvas'); c.width = c.height = 512;
  const x = c.getContext('2d');
  if (cover) x.drawImage(cover, 0, 0, 512, 512);
  else {
    x.fillStyle = color || '#4a6b45'; x.fillRect(0, 0, 512, 512);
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

  const textures = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((unit) => {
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
  ['uPlate', 'uLight', 'uMask', 'uCover', 'uLabel', 'uWall', 'uDecorWall', 'uDecorTop', 'uNoGlass'].forEach((n, i) => gl.uniform1i(u(n), i));
  gl.uniformMatrix3fv(u('uCoverH'), false, layout.cover);
  gl.uniformMatrix3fv(u('uLabelH'), false, layout.label);
  (await Promise.all(['scene/plate.jpg', 'scene/light.png', 'scene/mask.png', 'scene/wall.png', 'scene/noglass.jpg'].map(load))).forEach((img, i) => upload([0, 1, 2, 5, 8][i], img));
  upload(4, labelCanvas(null));

  // Tonearm: angles run from rest (over the arm rest) onto the outer groove (index `swing`) and in to the label.
  const { angles, swing, box, cols, rows } = layout.arm;
  let arm = angles[0];
  const showArm = () => {
    let i = angles.findIndex((a) => a <= arm);
    i = i < 0 ? angles.length - 1 : Math.max(1, i);
    const f = Math.min(1, Math.max(0, (angles[i - 1] - arm) / (angles[i - 1] - angles[i])));
    gl.uniform2f(u('uArmFrame'), i - 1, f);
  };
  gl.uniform1i(u('uArm'), 9);
  gl.uniform4f(u('uArmBox'), ...box); gl.uniform3f(u('uArmGrid'), cols, rows, angles.length);
  showArm();
  const armImage = await load('scene/arm.webp');

  let angle = 0, rpm = 100 / 3, cover = null, look = { labelFromCover: true, labelColor: '#4a6b45', showCover: true };
  const uAngle = u('uAngle'), uSize = u('uSize'), uHasCover = u('uHasCover');
  gl.uniform2f(u('uView'), REF_W, PAD);
  const render = () => { gl.uniform1f(uAngle, angle); gl.drawArrays(gl.TRIANGLES, 0, 3); };
  const surfaces = () => {
    upload(4, labelCanvas(look.labelFromCover ? cover : null, look.labelColor));
    gl.uniform1f(uHasCover, cover && look.showCover ? 1 : 0);
  };
  // Full-frame canvases are sampled without mipmaps, which would be rebuilt on every drag step.
  const uploadFlat = (unit, image) => {
    gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, textures[unit]);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  };
  uploadFlat(9, armImage);
  return {
    render,
    /** Posters on the wall, and stickers in front of everything (two full-frame canvases). */
    setDecor(wall, front) { uploadFlat(6, wall); uploadFlat(7, front); render(); },
    resize(w, h, dpr) {
      canvas.width = Math.round(w * Math.min(dpr, 2)); canvas.height = Math.round(h * Math.min(dpr, 2));
      gl.viewport(0, 0, canvas.width, canvas.height); gl.uniform2f(uSize, canvas.width, canvas.height); render();
    },
    /** Move the needle towards its place for this point in the song (null = back to rest). True while still moving. */
    stepArm(progress, dt) {
      const last = angles[angles.length - 1];
      const target = progress == null ? angles[0] : angles[swing] + (last - angles[swing]) * progress;
      const gap = target - arm;
      // Small steps follow the song exactly; lifting on or off and seeking glide there.
      const glide = Math.abs(gap) > 1.2;
      arm = glide ? arm + Math.sign(gap) * Math.min(Math.abs(gap), 40 * dt) : target;
      showArm();
      return arm !== target;
    },
    spin(dt) { angle = (angle + dt * (rpm / 60) * Math.PI * 2) % (Math.PI * 2); },
    /** Live settings: lighting grade, record speed, label and cover. */
    apply(s) {
      gl.uniform1f(u('uExposure'), s.brightness); gl.uniform1f(u('uWarmth'), s.warmth);
      gl.uniform1f(u('uVignette'), s.vignette); gl.uniform1f(u('uCoverGain'), s.coverBrightness);
      gl.uniform1f(u('uHue'), s.hue * Math.PI / 180); gl.uniform1f(u('uSaturation'), s.saturation);
      gl.uniform1f(u('uContrast'), s.contrast);
      rpm = s.rpm;
      look = { labelFromCover: s.labelFromCover, labelColor: s.labelColor, showCover: s.showCover };
      surfaces(); render();
    },
    /** New cover for the sleeve and the record label; null restores the plain room. */
    async setCover(url) {
      const img = url ? await load(url).catch(() => null) : null;
      cover = img;
      if (img) upload(3, img);
      surfaces(); render();
    },
  };
}

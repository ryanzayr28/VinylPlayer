// The room is a path-traced still (render/room.py). Drawn live on top of it: the Spotify cover on the sleeve, the
// turning record label and the user's own decorations, all lit with light captured by the same render.
import { createCrowd, screenCanvas } from './party.js';

/** Rooms: each has its own render in its own folder. `tint` is the room light on stickers placed in front. */
export const ROOMS = {
  warm: { label: 'Warm Room', dir: 'scene/', tint: [.92, .80, .66] },
  rainy: { label: 'Rainy Midnight Listening Room', dir: 'scene/rainy/', rain: true, tint: [.60, .46, .36] },
  disco: { label: 'Disco Mode', dir: 'scene/disco/', disco: true, tint: [.62, .34, .40] },
};

// The render is 16:9. Coordinates stay in the original 450x300 layout, with PAD extra on each side.
export const REF_W = 1600 / 3, REF_H = 300;
const PAD = (REF_W - 450) / 2;

const VS = `#version 300 es
void main(){ vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2); gl_Position = vec4(p * 2. - 1., 0., 1.); }`;
const FS = `#version 300 es
precision highp float;
uniform sampler2D uPlate, uLight, uMask, uCover, uLabel, uWall, uDecorWall, uDecorTop, uNoGlass, uArm, uWindow, uCrowd, uLightL, uLightR;
uniform float uDisco, uFlash, uClock, uLevel;
uniform vec2 uPulse;           // flash on the left and on the right
uniform vec3 uColL, uColR, uHueL, uHueR;
uniform float uTime, uRain;
uniform vec3 uTint;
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
float hash(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
// The room picture seen through a drop of water: shifted, so the drop shows an upside-down bit of the view.
vec3 through(vec2 st, vec2 offset){ return recolour(textureLod(uPlate, st - offset / vec2(uView.x, 300.), 0.).rgb); }

// Rain on the window, in picture units (300 high). Three layers: falling rain outside, beads resting on
// the glass, and heavier drops that run down and leave a trail.
vec3 rain(vec3 c, vec2 st, vec2 ref){
  for (int i = 0; i < 3; i++) {
    float fi = float(i), w = 3.2 + fi * 2.1, len = 22. + fi * 14., speed = 230. + fi * 110.;
    vec2 p = vec2(ref.x + ref.y * .07, ref.y - uTime * speed);
    float col = floor(p.x / w), y = p.y / len + hash(vec2(col, fi)) * 7.;
    if (hash(vec2(col, floor(y) + fi * 31.)) > .80) {
      float f = fract(y), dx = abs(fract(p.x / w) - .5) * w;
      float a = smoothstep(.45 + fi * .12, 0., dx) * smoothstep(0., .75, f) * smoothstep(1., .9, f);
      c += a * (.09 + .05 * fi) * uRain * vec3(.55, .70, .95);
    }
  }
  // beads
  for (int i = 0; i < 2; i++) {
    float fi = float(i), cell = 7. + fi * 7.;
    vec2 g = ref / cell + fi * 17.3, id = floor(g), f = fract(g) - .5;
    float h = hash(id), life = fract(uTime * (.025 + .05 * hash(id + 3.1)) + hash(id + 7.7));
    if (h < .34 * uRain) {
      vec2 d = f - (vec2(hash(id + 1.3), hash(id + 2.9)) - .5) * .55;
      float r = .09 + .13 * hash(id + 5.2), q = length(d * vec2(1.15, .9)) / r;
      if (q < 1.) {
        vec3 drop = through(st, d * cell * 3.5) * 1.18 + .02;
        drop *= 1. - .45 * smoothstep(.55, 1., q) * smoothstep(-.3, .5, d.y / r);   // shaded lower rim
        drop += vec3(.55, .65, .8) * smoothstep(.45, 0., length(d / r - vec2(-.3, -.4)));  // glint
        c = mix(c, drop, smoothstep(1., .75, q) * smoothstep(1., .85, life) * smoothstep(0., .04, life));
      }
    }
  }
  // runners: one per column, moving in little stops and starts
  float w = 13., col = floor(ref.x / w), h = hash(vec2(col, 9.));
  if (h < .75 * uRain) {
    float t = fract(uTime / (6. + 9. * hash(vec2(col, 4.))) + h * 5.);
    float head = mix(-25., 230., t + .028 * sin(t * 31.));
    float x = (col + .5) * w + sin(ref.y * .11 + h * 40.) * 1.8 + sin(ref.y * .29 + col) * .7;
    float dx = ref.x - x, up = head - ref.y;
    if (up > 0.) {  // thin wet trail that dries, with droplets left behind
      float wet = smoothstep(1.3, 0., abs(dx)) * exp(-up / 42.);
      c = mix(c, through(st, vec2(dx * 6., 0.)) * 1.22 + .025, wet * .8);
      float b = length(vec2(dx, mod(ref.y + h * 50., 6.5) - 3.25));
      c = mix(c, through(st, vec2(dx, 0.) * 5.) * 1.25 + .07, smoothstep(1., .4, b) * exp(-up / 60.) * step(3., up));
    }
    vec2 d = vec2(ref.x - ((col + .5) * w + sin(head * .11 + h * 40.) * 1.8 + sin(head * .29 + col) * .7), ref.y - head);
    float q = length(d * vec2(1., .75)) / 2.3;
    if (q < 1.) {
      vec3 drop = through(st, d * 6.) * 1.2 + .02;
      drop += vec3(.6, .7, .85) * smoothstep(.55, 0., length(d / 2.3 - vec2(-.25, -.45)));
      c = mix(c, drop * (1. - .35 * smoothstep(.6, 1., q)), smoothstep(1., .7, q));
    }
  }
  return c;
}

// ---- Disco Mode ----
// The render comes as three lights: a dim base, and white light from each side that is coloured here.
const vec3 REF_L = vec3(1., .07, .36), REF_R = vec3(1., .27, .04);     // what the tonearm was rendered under
vec3 shoulder(vec3 x){ return mix(x, .6 + .4 * (1. - exp(-(x - .6) / .4)), step(.6, x)); }
vec3 srgb(vec3 c){ return pow(clamp(c, 0., 1.), vec3(1. / 2.2)); }

const vec2 BALL = vec2(258.3, 41.7);
const float BALL_R = 32.9;
vec2 pic(float ix, float iy){ return vec2(ix / 1344. * (1600. / 3.) - (1600. / 3. - 450.) / 2., iy / 756. * 300.); }

// One moving spotlight beam from a lamp.
vec3 beam(vec2 ref, vec2 lamp, float angle, vec3 col, float power){
  vec2 d = ref - lamp, dir = vec2(cos(angle), sin(angle));
  float t = dot(d, dir), off = abs(d.x * dir.y - d.y * dir.x), width = 1.6 + max(t, 0.) * .115;
  float body = exp(-pow(off / width, 2.)) * exp(-max(t, 0.) / 230.) * smoothstep(-2., 6., t);
  float dust = .82 + .18 * sin(t * .09 - uClock * 2.3 + off * .35);
  float lens = exp(-dot(d, d) / 14.);
  return col * (body * dust * power + lens * (.25 + power)) + lens * power * .5;
}

// Spots of light thrown by the mirror ball, turning round it.
vec3 wallDots(vec2 ref){
  vec2 d = ref - BALL;
  float r = length(d), a = atan(d.y, d.x) + uClock * .11;
  float ring = floor(log(max(r, 1.)) * 9.), n = 46. + mod(ring, 3.) * 8.;
  vec2 cell = vec2(a / 6.28318 * n, log(max(r, 1.)) * 9.);
  vec2 f = fract(cell) - .5;
  float h = hash(vec2(mod(floor(cell.x), n), ring));
  float dot_ = smoothstep(.34, .12, length(f * vec2(1., 1.5))) * step(.45, h) * smoothstep(40., 75., r) * smoothstep(330., 120., r);
  float twinkle = .6 + .4 * sin(uClock * 2. + h * 40.);
  return mix(uHueL, uHueR, step(.72, h)) * dot_ * twinkle * (.20 + .55 * uFlash);
}

vec3 ballSparkle(vec2 ref){
  vec2 d = ref - BALL;
  float r = length(d);
  vec3 warm = mix(uHueR, vec3(1., .85, .7), .45), c = vec3(0.);
  if (r < BALL_R) {
    vec3 n = vec3(d / BALL_R, sqrt(1. - r * r / (BALL_R * BALL_R)));
    vec2 ll = vec2(atan(n.x, n.z) + uClock * .5, asin(n.y));
    vec2 g = ll * vec2(9.5, 10.5);
    float h = hash(floor(g));
    float on_ = pow(max(0., sin(uClock * (1.5 + h * 3.) + h * 50.)), 12.);
    vec2 f = fract(g) - .5;
    c += mix(warm, mix(uHueL, uHueR, step(.5, h)), .5) * smoothstep(.55, .15, length(f)) * on_ * (.7 + uFlash) * step(.62, h);
  }
  float out_ = max(r - BALL_R, 0.);
  c += warm * exp(-out_ / 14.) * (.05 + .20 * uFlash) * step(BALL_R * .9, r);
  float a = atan(d.y, d.x) + uClock * .07;
  float rays = pow(.5 + .5 * sin(a * 17. + sin(a * 5.) * 2.), 7.) * step(BALL_R, r) * exp(-out_ / 90.);
  return c + warm * rays * (.07 + .22 * uFlash);
}

vec3 club(vec2 st, vec2 ref, float front){
  // haze glowing behind the crowd, the ball's dots on the wall
  float side = smoothstep(0., 450., ref.x);
  vec3 haze = mix(uHueL, uHueR, side);
  float band = exp(-pow((ref.y - 132.) / 40., 2.));
  vec3 add = (haze * band * (.22 + .18 * uFlash + .06 * uLevel) + wallDots(ref)) * (1. - front);
  return add;
}
vec3 dancers(vec3 c, vec2 st, vec2 ref, float front){
  vec4 p = texture(uCrowd, st);
  if (p.a <= 0.) return c;
  float side = smoothstep(60., 390., ref.x);
  vec3 near = mix(uHueL, uHueR, side);
  float haze = p.g;
  vec3 body = mix(vec3(.022, .004, .010), near * .26, haze) + near * uFlash * .04;
  body += mix(uHueR, uHueL, side) * p.r * (1. - haze) * (.34 + .5 * uFlash);
  body = mix(body, c, .06 + haze * .25);
  return mix(c, body, p.a * (1. - front));
}
vec3 beams(vec2 ref, float front){
  float t = uClock;
  vec3 b = beam(ref, pic(294., 26.), .62 + .38 * sin(t * .55), uHueL, .26 + .55 * uPulse.x)
         + beam(ref, pic(1243., 28.), 2.52 - .38 * sin(t * .55 + .7), uHueR, .26 + .55 * uPulse.y)
         + beam(ref, pic(450., 153.), .95 + .55 * sin(t * .8 + 2.), uHueR, .17 + .46 * uPulse.y)
         + beam(ref, pic(1068., 155.), 2.20 - .55 * sin(t * .8 + 4.), uHueL, .17 + .46 * uPulse.x);
  return b * (1. - .78 * front);
}

void main(){
  vec2 st = vec2(gl_FragCoord.x, uSize.y - gl_FragCoord.y) / uSize;   // 0..1, y down
  vec2 ref = st * vec2(uView.x, 300.) - vec2(uView.y, 0.);
  vec3 c = recolour(texture(uPlate, st).rgb);
  vec3 shift = vec3(1.);       // how the lights now differ from those the arm and label were rendered under
  float front = 0.;
  if (uDisco > .5) {
    vec3 base = lin(texture(uPlate, st).rgb), l = lin(texture(uLightL, st).rgb), r = lin(texture(uLightR, st).rgb);
    vec3 now = shoulder(base + l * uColL + r * uColR);
    shift = clamp((now + .006) / (shoulder(base + l * REF_L + r * REF_R) + .006), .35, 2.2);
    c = recolour(srgb(now));
    front = texture(uWindow, st).r;
  }
  c = clamp((c - .35) * uContrast + .35, 0., 1.);
  if (uDisco > .5) c += recolour(club(st, ref, front));
  float pane = texture(uWindow, st).r;
  if (uDisco < .5 && pane > 0. && uRain > 0.) c = mix(c, rain(c, st, ref), pane);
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
  if (uDisco > .5) {           // a laptop screen gives its own light
    vec3 shown = lin(texture(uCover, cu).rgb) * .85 * uCoverGain;
    for (int i = 0; i < 2; i++) {
      float top_ = i == 0 ? .088 : .330;
      vec2 w = vec2((cu.x - .332) / .645, (cu.y - top_) / .212);
      if (w.x > 0. && w.x < 1. && w.y > 0. && w.y < 1.) {
        float n = floor((w.x + uClock * .12) * 110.);
        float amp = (.18 + .8 * hash(vec2(n, float(i)))) * (.35 + .65 * uLevel);
        if (abs(w.y - .5) * 2. < amp) shown = lin(i == 0 ? vec3(.25, .65, 1.) : vec3(1., .35, .55));
        if (abs(w.x - .5) < .004) shown = vec3(.8);
      }
    }
    cover = shown + .004;
  }
  c = mix(c, pow(clamp(cover, 0., 1.), vec3(1. / 2.2)), m.r * uHasCover);
  vec2 lu = map(uLabelH, ref) - .5;
  float s = sin(uAngle), k = cos(uAngle);
  vec3 lab = lin(texture(uLabel, mat2(k, -s, s, k) * lu + .5).rgb) * light;
  c = mix(c, pow(clamp(lab * shift, 0., 1.), vec3(1. / 2.2)), m.g);
  vec2 al = (st - uArmBox.xy) / uArmBox.zw;
  if (all(greaterThanEqual(al, vec2(0.))) && all(lessThanEqual(al, vec2(1.)))) {
    vec4 arm = mix(armCell(uArmFrame.x, al), armCell(min(uArmFrame.x + 1., uArmGrid.z - 1.), al), uArmFrame.y);
    vec3 rgb = arm.a > 0. ? clamp((arm.rgb / arm.a - .35) * uContrast + .35, 0., 1.) : vec3(0.);
    c = mix(c, srgb(lin(rgb) * shift), arm.a);
  }
  if (uDisco > .5) {           // dancers behind the booth, then the beams and the ball's glitter in the air
    c = dancers(c, st, ref, front);
    c += recolour(beams(ref, front) + ballSparkle(ref));
  }
  // Stickers placed in front of everything get a fixed room tint.
  vec4 top_ = texture(uDecorTop, st);
  c = mix(c, top_.rgb * recolour(uTint), top_.a);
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

  const textures = [...Array(14).keys()].map((unit) => {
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
  gl.uniform1i(u('uArm'), 9); gl.uniform1i(u('uWindow'), 10);
  gl.uniform1i(u('uCrowd'), 11); gl.uniform1i(u('uLightL'), 12); gl.uniform1i(u('uLightR'), 13);
  const crowd = createCrowd(REF_W);
  upload(4, labelCanvas(null));

  // Tonearm: angles run from rest (over the arm rest) onto the outer groove (index `swing`) and in to the label.
  let layout = null, arm = 0, room = null, wanted = null;
  const showArm = () => {
    const { angles } = layout.arm;
    let i = angles.findIndex((a) => a <= arm);
    i = i < 0 ? angles.length - 1 : Math.max(1, i);
    const f = Math.min(1, Math.max(0, (angles[i - 1] - arm) / (angles[i - 1] - angles[i])));
    gl.uniform2f(u('uArmFrame'), i - 1, f);
  };

  /** Swap in another room's pictures. Everything is loaded before anything changes, so there is no half-drawn frame. */
  async function loadRoom(name) {
    const r = ROOMS[name];
    const next = (await import(`../${r.dir}layout.js`)).default;
    const files = ['plate.jpg', 'light.png', 'mask.png', 'wall.png', 'arm.webp', r.rain || r.disco ? 'plate.jpg' : 'noglass.jpg',
      ...(r.rain ? ['window.png'] : []), ...(r.disco ? ['front.png', 'lightL.jpg', 'lightR.jpg'] : [])];
    const images = await Promise.all(files.map((f) => load(r.dir + f)));
    if (wanted !== name) return;       // switched again while loading
    const [plate, light, mask, wall, armImage, noglass, pane, lightL, lightR] = images;
    upload(0, plate); upload(1, light); upload(2, mask); upload(5, wall); upload(8, noglass);
    if (pane) upload(10, pane); else upload(10, document.createElement('canvas'));
    if (lightL) { upload(12, lightL); upload(13, lightR); }
    gl.uniform1f(u('uDisco'), r.disco ? 1 : 0);
    gl.activeTexture(gl.TEXTURE9); gl.bindTexture(gl.TEXTURE_2D, textures[9]);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, armImage);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    const first = !layout;
    // The last room's posters and stickers must not show up in this one; decor.js draws this room's next.
    if (!first) { const none = document.createElement('canvas'); uploadFlat(6, none); uploadFlat(7, none); }
    layout = next; room = name;
    const { angles, box, cols, rows } = layout.arm;
    if (first) arm = angles[0];
    gl.uniformMatrix3fv(u('uCoverH'), false, layout.cover);
    gl.uniformMatrix3fv(u('uLabelH'), false, layout.label);
    gl.uniform4f(u('uArmBox'), ...box); gl.uniform3f(u('uArmGrid'), cols, rows, angles.length);
    gl.uniform3f(u('uTint'), ...r.tint);
    showArm();
    surfaces();
    return true;
  }
  let angle = 0, rpm = 100 / 3, cover = null, look = { labelFromCover: true, labelColor: '#4a6b45', showCover: true };
  const uAngle = u('uAngle'), uSize = u('uSize'), uHasCover = u('uHasCover');
  gl.uniform2f(u('uView'), REF_W, PAD);
  const render = () => { gl.uniform1f(uAngle, angle); gl.drawArrays(gl.TRIANGLES, 0, 3); };
  const surfaces = () => {
    upload(4, labelCanvas(look.labelFromCover ? cover : null, look.labelColor));
    // In the club the cover is shown on the laptop's screen, which is on whether or not there is a cover.
    const disco = !!ROOMS[room]?.disco;
    if (disco) upload(3, screenCanvas(look.showCover ? cover : null));
    else if (cover) upload(3, cover);
    gl.uniform1f(uHasCover, disco || (cover && look.showCover) ? 1 : 0);
  };
  wanted = 'warm';
  await loadRoom('warm');

  // Full-frame canvases are sampled without mipmaps, which would be rebuilt on every drag step.
  const uploadFlat = (unit, image) => {
    gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, textures[unit]);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  };
  return {
    render,
    /** The room on screen. */
    get name() { return room; },
    /** Show another room (see ROOMS). True once it is on screen. */
    async setRoom(name) {
      if (name === wanted || !ROOMS[name]) return false;
      wanted = name;
      const swapped = await loadRoom(name);
      render();
      return !!swapped;
    },
    /** Seconds, for the rain. Returns true if the room shown has moving weather. */
    weather(seconds) { gl.uniform1f(u('uTime'), seconds % 3600); return !!ROOMS[room].rain; },
    /** One moment of Disco Mode's lights (see party.js), with the dancers if wanted. */
    party(show, withCrowd) {
      gl.uniform3f(u('uColL'), ...show.left); gl.uniform3f(u('uColR'), ...show.right);
      gl.uniform3f(u('uHueL'), ...show.leftHue); gl.uniform3f(u('uHueR'), ...show.rightHue);
      gl.uniform1f(u('uFlash'), show.flash); gl.uniform2f(u('uPulse'), ...show.pulse);
      gl.uniform1f(u('uClock'), show.clock % 3600); gl.uniform1f(u('uLevel'), show.level);
      const people = withCrowd ? crowd.draw(show.motion, show.energy, show.hit) : document.createElement('canvas');
      uploadFlat(11, people);
    },
    /** Posters on the wall, and stickers in front of everything (two full-frame canvases). */
    setDecor(wall, front) { uploadFlat(6, wall); uploadFlat(7, front); render(); },
    resize(w, h, dpr) {
      canvas.width = Math.round(w * Math.min(dpr, 2)); canvas.height = Math.round(h * Math.min(dpr, 2));
      gl.viewport(0, 0, canvas.width, canvas.height); gl.uniform2f(uSize, canvas.width, canvas.height); render();
    },
    /** Move the needle towards its place for this point in the song (null = back to rest). True while still moving. */
    stepArm(progress, dt) {
      const { angles, swing } = layout.arm;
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
      gl.uniform1f(u('uRain'), s.rain);
      rpm = s.rpm;
      look = { labelFromCover: s.labelFromCover, labelColor: s.labelColor, showCover: s.showCover };
      surfaces(); render();
    },
    /** New cover for the sleeve and the record label; null restores the plain room. */
    async setCover(url) {
      const img = url ? await load(url).catch(() => null) : null;
      cover = img;
      surfaces(); render();
    },
  };
}

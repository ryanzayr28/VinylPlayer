// The room fills the window, follows Spotify, and is adjusted from the settings panel.
import { createRoom, REF_W, REF_H } from './scene.js';
import { createDecor } from './decor.js';
import { createShow } from './party.js';
import { settings, onChange, update, hasSaved, fromGlassLyrics, buildPanel, safeFont, upgrade, DEFAULT_FONT, STYLES } from './settings.js';

const stage = document.getElementById('stage');
const lyricsEl = document.getElementById('lyrics');
const panel = document.getElementById('panel');
const tauri = window.__TAURI__;
const room = await createRoom(document.getElementById('room'));
let view = null, styleLyrics = () => {}, decor = null;

// Where the lyrics sit on each room's wall (percent of the scene), and how big they are there.
const WALL = { warm: { x: 14, y: 7, width: 1, height: 1, size: 1 }, rainy: { x: 15, y: 15.8, width: .55, height: .68, size: .62 }, disco: { x: 10, y: 14, width: .55, height: .68, size: .62 } };

/** Cover the whole window (no black bars) and keep the lyrics inside the visible part. */
function fit() {
  const s = Math.max(innerWidth / REF_W, innerHeight / REF_H);
  const w = Math.ceil(REF_W * s), h = Math.ceil(REF_H * s);
  stage.style.width = `${w}px`; stage.style.height = `${h}px`;
  const cutX = (w - innerWidth) / 2, cutY = (h - innerHeight) / 2;
  const px = (pct, of) => (pct / 100) * of;
  const at = WALL[settings.room] || WALL.warm;
  // Each line has half a letter of padding on both sides (room for the glow); the box grows to match.
  const fs = w * 0.0439 * settings.fontSize * at.size;
  lyricsEl.style.left = `${Math.max(cutX + 8, px(at.x + settings.x, w)) - fs / 2}px`;
  lyricsEl.style.top = `${Math.max(cutY + 8, px(at.y + settings.y, h))}px`;
  lyricsEl.style.width = `${px(settings.width * at.width, w) + fs}px`;
  lyricsEl.style.height = `${px(settings.height * at.height, h)}px`;
  lyricsEl.style.setProperty('--fs', `${fs}px`);
  room.resize(w, h, devicePixelRatio);
  view?.scrollToActive();
}

let playing = false, raf = 0, last = 0;
let songProgress = () => null; // 0..1 through the song, or null when nothing is loaded
const lightShow = createShow();
let listening = false;
/** Listen to the PC's sound only while the disco room is on screen and something is playing. */
async function listenForBeats() {
  const want = settings.room === 'disco' && playing && !document.hidden;
  if (want === listening) return;
  listening = want;
  let real = false;
  if (tauri) {
    try { real = await tauri.core.invoke('audio_listen', { on: want }); } catch (e) { flash(`Could not listen for the beat: ${e}`); }
  }
  lightShow.simulate(want && !real);
}
function frame(t) {
  const dt = Math.min(.1, (t - last) / 1000);
  const raining = room.weather(t / 1000) && settings.rain > 0;
  const disco = room.name === 'disco';
  // Rain or idle dancers alone (music paused) are drawn at half rate to go easy on the GPU.
  if (!playing && (raining || disco) && dt < .03 && !armMoving) { raf = requestAnimationFrame(frame); return; }
  last = t;
  if (playing) room.spin(dt);
  armMoving = room.stepArm(songProgress(), dt);
  if (disco) room.party(lightShow.update(dt, playing, settings), settings.crowd);
  room.render();
  raf = playing || armMoving || raining || disco ? requestAnimationFrame(frame) : 0;
}
let armMoving = false;
/** No animation loop at all while hidden, or (in a room where nothing moves by itself) while paused. */
function animate() {
  listenForBeats();
  if (!raf && !document.hidden) { last = performance.now(); raf = requestAnimationFrame(frame); }
}
function setPlaying(p) { playing = p; animate(); }
document.addEventListener('visibilitychange', () => animate());

function apply() {
  const s = settings, css = (k, v) => lyricsEl.style.setProperty(k, v);
  css('--font', safeFont(s.font) || DEFAULT_FONT); css('--fw', s.weight); css('--lh', s.lineHeight); css('--align', s.align);
  css('--jc', s.align === 'center' ? 'center' : s.align === 'right' ? 'flex-end' : 'flex-start');
  css('--text', s.otherColor); css('--active', s.color);
  css('--prev', s.prevOpacity); css('--next', s.nextOpacity); css('--cur', s.activeOpacity);
  css('letter-spacing', `${s.letterSpacing}em`);
  css('--hl', s.glow); css('--accent', s.glowColor);
  // Light ink and glow have to sit on top of the wall (multiplying would darken the glow away).
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(s.color.slice(i, i + 2), 16));
  css('mix-blend-mode', s.glow > 0 || r + g + b > 384 ? 'normal' : 'multiply');
  // GlassLyrics' "smooth" animation: lines glide to their new place.
  document.documentElement.dataset.anim = 'smooth';
  document.documentElement.dataset.lstyle = STYLES[s.style] ? s.style : 'rise_word';
  room.apply(s);
  fit();
  styleLyrics();
  room.setRoom(s.room).then((swapped) => { if (swapped) decor?.roomChanged(); animate(); });
  animate();
}

// ---- window controls ----
const win = tauri?.window.getCurrentWindow();
async function applyWindow(patch = settings) {
  if (!win) return;
  if ('titleBar' in patch) await win.setDecorations(settings.titleBar);
  if ('onTop' in patch) await win.setAlwaysOnTop(settings.onTop);
  if ('fullscreen' in patch) await win.setFullscreen(settings.fullscreen);
}
let flashTimer = 0;
function flash(message) {
  const f = document.getElementById('flash');
  f.textContent = message; f.classList.add('on');
  clearTimeout(flashTimer); flashTimer = setTimeout(() => f.classList.remove('on'), 2200);
}
/** "Wrong lyrics?": the next version the providers have for this song, as in GlassLyrics. */
async function wrongLyrics() {
  const b = document.getElementById('b-wrong');
  if (!tauri || b.classList.contains('busy')) return;
  b.classList.add('busy');
  try { flash(await tauri.core.invoke('lyrics_next_version')); } catch (e) { flash(String(e)); }
  b.classList.remove('busy');
}
document.getElementById('b-wrong').onclick = wrongLyrics;
const toggleFull = () => update({ fullscreen: !settings.fullscreen });
const togglePanel = (open = panel.hidden) => { panel.hidden = !open; wake(); };
let idle = 0;
function wake() {
  document.body.classList.remove('idle'); clearTimeout(idle);
  idle = setTimeout(() => { if (panel.hidden && !decor?.editing) document.body.classList.add('idle'); }, 2500);
}
addEventListener('mousemove', wake);
document.getElementById('b-settings').onclick = () => togglePanel();
document.getElementById('b-full').onclick = toggleFull;
document.getElementById('b-min').onclick = () => win?.minimize();
document.getElementById('b-close').onclick = () => win?.close();
stage.addEventListener('dblclick', (e) => { if (!decor?.editing && !e.target.closest('button')) toggleFull(); });
// With no title bar, dragging the picture moves the window.
let press = null;
stage.addEventListener('mousedown', (e) => { press = e.button === 0 && !decor?.editing && !e.target.closest('button') ? [e.screenX, e.screenY] : null; });
addEventListener('mouseup', () => { press = null; });
stage.addEventListener('mousemove', (e) => {
  if (press && !settings.fullscreen && Math.hypot(e.screenX - press[0], e.screenY - press[1]) > 4) { press = null; win?.startDragging(); }
});
addEventListener('keydown', (e) => {
  if (e.target.closest?.('input[type=text]')) return;
  if (e.key === 'F11') { e.preventDefault(); toggleFull(); }
  else if (e.key === 'Escape') { if (decor?.editing) decor.edit(false); else if (!panel.hidden) togglePanel(false); else if (settings.fullscreen) toggleFull(); }
  else if (e.key === ',' && e.ctrlKey) togglePanel();
  else if (e.key.toLowerCase() === 'w' && !e.ctrlKey && !e.repeat) wrongLyrics();
  else if (e.key.toLowerCase() === 's' && !e.ctrlKey) {
    const all = Object.keys(STYLES);
    update({ style: all[(all.indexOf(settings.style) + 1) % all.length] });
  }
});

const importGlass = async () => (tauri ? fromGlassLyrics(await tauri.core.invoke('glasslyrics_look').catch(() => null)) : false);
// Editing decorations needs the whole scene, so the settings panel closes while it is on.
decor = await createDecor({ room, stage, onEdit: (on) => { if (on) panel.hidden = true; wake(); } });
buildPanel(panel, { importGlass, close: () => togglePanel(false), extra: decor.section });
addEventListener('resize', fit);
onChange((_, patch) => { apply(); applyWindow(patch); });
apply();
await applyWindow();
wake();

if (tauri) await live();
else if (new URLSearchParams(location.search).has('demo')) await demo();

/** The installed app: Spotify and lyrics, using GlassLyrics' clock and lyric renderer. */
async function live() {
  // common.js reads the Tauri bridge when it loads, so it is imported only here.
  const { LyricsView } = await import('./lyricsview.js');
  const { PlayerClock, startClockSync, createDriver, applyLyricsSettings, invoke, listen, el } = await import('./common.js');
  // First start: look like GlassLyrics does on this PC.
  if (!hasSaved()) await importGlass();
  upgrade(await invoke('glasslyrics_look').catch(() => null));
  view = new LyricsView(lyricsEl, 'list');
  const clock = new PlayerClock();
  const driver = createDriver(view, clock);
  let spinning = false;
  const onClock = () => {
    if (clock.playing !== spinning) { spinning = clock.playing; setPlaying(spinning); }
    driver.kick();
    animate(); // a seek while paused still has to move the needle
  };
  songProgress = () => (clock.loaded && clock.duration > 0 ? Math.min(1, Math.max(0, clock.now() / clock.duration)) : null);
  let latest = { status: 'idle' };
  const show = (u) => {
    latest = u;
    view.setUpdate(u);
    // Messages must not inherit the previous song's scroll position.
    if (u.status !== 'found') view.inner.style.transform = 'none';
    if (u.status === 'idle') view.message('Play something in Spotify.');
    if (u.status === 'choose') {
      view.message(u.message);
      u.candidates.slice(0, 3).forEach((c, index) => view.inner.append(el('button', {
        class: 'pick',
        text: `${c.lyrics.meta.title} · ${c.lyrics.meta.artist}`,
        onclick: () => invoke('choose_lyrics', { index }),
      })));
    }
    driver.kick();
  };
  let styled = '';
  styleLyrics = () => {
    // Click-to-seek and distance blur are GlassLyrics player features that do not belong on a wall.
    applyLyricsSettings({ lyrics: { click_to_seek: false, distance_falloff: false, word_by_word: settings.wordByWord, estimate_words: settings.estimateWords } });
    const key = [settings.style, settings.wordByWord, settings.estimateWords].join();
    if (key !== styled) { styled = key; show(latest); } else { view.scrollToActive(); driver.kick(); }
  };
  styleLyrics();
  await listen('lyrics-update', show);
  await listen('artwork', (url) => room.setCover(url));
  await listen('audio-beat', (b) => lightShow.hear(b));
  startClockSync(clock, onClock);
  const now = await invoke('snapshot');
  await room.setCover(now.artwork);
  show(now.lyrics);
}

/** Browser preview only (?demo): made-up lines and a spinning record. */
async function demo() {
  // GlassLyrics' modules expect the Tauri bridge; stub it for the browser preview only.
  window.__TAURI__ = { core: { invoke: async () => null }, event: { listen: async () => () => {} } };
  const { LyricsView } = await import('./lyricsview.js');
  const text = ['the lamp is warm tonight', 'you know what this', 'room is like at ten', 'the needle finds the line', 'and lets it play again'];
  view = new LyricsView(lyricsEl, 'list');
  view.setUpdate({ status: 'found', lyrics: { sync: 'line', lines: text.map((t, i) => ({ start_ms: i * 3500, end_ms: (i + 1) * 3500, text: t, words: [] })) } });
  styleLyrics = () => view.restyle();
  const t0 = performance.now() - 4000;
  songProgress = () => ((performance.now() - t0) % (text.length * 3500)) / (text.length * 3500);
  const step = () => view.tick((performance.now() - t0) % (text.length * 3500));
  step(); setInterval(step, 200);
  const cover = new URLSearchParams(location.search).get('cover');
  if (cover) await room.setCover(cover);
  setPlaying(true);
}

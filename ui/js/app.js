// The room, sized to the window, following Spotify.
// In a normal browser, ?demo previews the wall lyrics and the spinning record with made-up sample lines.
import { createRoom, REF_W, REF_H } from './scene.js';

const stage = document.getElementById('stage');
const lyricsEl = document.getElementById('lyrics');
const room = await createRoom(document.getElementById('room'));
let view = null;

function fit() {
  // Keep the composition: letterbox instead of stretching.
  const s = Math.min(innerWidth / REF_W, innerHeight / REF_H);
  const w = Math.round(REF_W * s), h = Math.round(REF_H * s);
  stage.style.width = `${w}px`; stage.style.height = `${h}px`;
  lyricsEl.style.setProperty('--fs', `${w * 0.052}px`);
  room.resize(w, h, devicePixelRatio);
  view?.scrollToActive();
}
addEventListener('resize', fit);
fit();

let playing = false, raf = 0, last = 0;
function frame(t) {
  room.spin(Math.min(.1, (t - last) / 1000)); last = t;
  room.render();
  raf = requestAnimationFrame(frame);
}
/** No animation loop at all while paused or hidden. */
export function setPlaying(p) {
  playing = p;
  cancelAnimationFrame(raf); raf = 0;
  if (p && !document.hidden) { last = performance.now(); raf = requestAnimationFrame(frame); }
}
document.addEventListener('visibilitychange', () => setPlaying(playing));

if (window.__TAURI__) await live();
else if (new URLSearchParams(location.search).has('demo')) await demo();

/** The installed app: Spotify and lyrics, using GlassLyrics' clock and lyric renderer. */
async function live() {
  // common.js reads the Tauri bridge when it loads, so it is imported only here.
  const { LyricsView } = await import('./lyricsview.js');
  const { PlayerClock, startClockSync, createDriver, applyLyricsSettings, invoke, listen, el } = await import('./common.js');
  // Click-to-seek and distance blur are GlassLyrics player features that do not belong on a wall.
  applyLyricsSettings({ lyrics: { click_to_seek: false, distance_falloff: false } });
  const STYLES = ['rise_glow', 'word_lift', 'rise_word', 'plain_sweep', 'shimmer'];
  let style = 0;
  try { style = Math.max(0, STYLES.indexOf(localStorage.getItem('lstyle'))); } catch { /* storage unavailable */ }
  document.documentElement.dataset.lstyle = STYLES[style];

  view = new LyricsView(lyricsEl, 'list');
  const clock = new PlayerClock();
  const driver = createDriver(view, clock);
  let spinning = false;
  const onClock = () => {
    if (clock.playing !== spinning) { spinning = clock.playing; setPlaying(spinning); }
    driver.kick();
  };
  const show = (u) => {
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
  await listen('lyrics-update', show);
  await listen('artwork', (url) => room.setCover(url));
  startClockSync(clock, onClock);
  const now = await invoke('snapshot');
  await room.setCover(now.artwork);
  show(now.lyrics);
  // S cycles the GlassLyrics lyric styles.
  addEventListener('keydown', (e) => {
    if (e.key.toLowerCase() !== 's') return;
    style = (style + 1) % STYLES.length;
    document.documentElement.dataset.lstyle = STYLES[style];
    try { localStorage.setItem('lstyle', STYLES[style]); } catch { /* storage unavailable */ }
    view.restyle();
    driver.kick();
  });
}

/** Browser preview only (?demo): made-up lines and a spinning record. */
async function demo() {
    // GlassLyrics' modules expect the Tauri bridge; stub it for the browser preview only.
    window.__TAURI__ = { core: { invoke: async () => null }, event: { listen: async () => () => {} } };
    const { LyricsView } = await import('./lyricsview.js');
    const text = ['the lamp is warm tonight', 'you know what this', 'room is like at ten', 'the needle finds the line', 'and lets it play again'];
    view = new LyricsView(lyricsEl, 'list');
    view.setUpdate({ status: 'found', lyrics: { sync: 'line', lines: text.map((t, i) => ({ start_ms: i * 3500, end_ms: (i + 1) * 3500, text: t, words: [] })) } });
    const t0 = performance.now() - 4000;
    const step = () => view.tick((performance.now() - t0) % (text.length * 3500));
    step(); setInterval(step, 200);
    const cover = new URLSearchParams(location.search).get('cover');
    if (cover) await room.setCover(cover);
    setPlaying(true);
}

// Phases 3-4: the room, sized to the window. Spotify and lyrics are wired up in Phase 5.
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

if (new URLSearchParams(location.search).has('demo')) {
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

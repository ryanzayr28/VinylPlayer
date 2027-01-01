// Settings, presets and the settings panel. Stored in the app's own web storage, which survives restarts and updates.
export const DEFAULT_FONT = '"SF Pro Display", "Inter Variable", Inter, "Segoe UI Variable Display", "Segoe UI", "Microsoft YaHei UI", "Yu Gothic UI", "Malgun Gothic", system-ui, sans-serif';
const SERIF = '"Cormorant Garamond", "Iowan Old Style", "Palatino Linotype", Georgia, serif';
export const STYLES = { rise_word: 'Rise & word glow', rise_glow: 'Rise & glow', word_lift: 'Word lift', plain_sweep: 'Plain sweep', shimmer: 'Shimmer sweep' };

export const DEFAULTS = {
  room: 'warm', rain: .7, flash: .6, colorBeats: 8, crowd: true,
  brightness: 1, warmth: 0, vignette: .15, hue: 0, saturation: 1, contrast: 1,
  font: DEFAULT_FONT, fontSize: 1, weight: 700, color: '#fff8ee', otherColor: '#fff1de', prevOpacity: .16, nextOpacity: .42, activeOpacity: 1, glow: .7, glowColor: '#ffb066',
  letterSpacing: -.012, lineHeight: 1.18, align: 'left', x: 0, y: 0, width: 38, height: 26.5,
  style: 'rise_word', wordByWord: true, estimateWords: true,
  rpm: 33.3, labelFromCover: true, labelColor: '#4a6b45', showCover: true, coverBrightness: 1,
  fullscreen: false, onTop: false, titleBar: false,
};
// Every room keeps its own settings; only the room choice and the window behaviour are shared.
const SHARED = ['room', 'fullscreen', 'onTop', 'titleBar'];
const OWN = Object.keys(DEFAULTS).filter((k) => !SHARED.includes(k));
// A room visited for the first time starts from the defaults, keeping the lettering already chosen.
const LETTERING = ['font', 'weight', 'style', 'wordByWord', 'estimateWords', 'glow', 'glowColor'];
// Presets change the look only.
const LOOK = OWN.filter((k) => k !== 'rain');
const pick = (from, keys) => Object.fromEntries(keys.filter((k) => k in from).map((k) => [k, from[k]]));
export const BUILT_IN = {
  'Original Reference': {},
  'Ink Lyrics': { color: '#180a03', otherColor: '#3a1d0c', nextOpacity: .4, prevOpacity: .12, glow: 0 },
  'Dark Vinyl': { brightness: .72, vignette: .5, nextOpacity: .3 },
  'Warm Vintage': { warmth: .75, brightness: 1.04, vignette: .3 },
  'Midnight': { brightness: .5, warmth: -.15, vignette: .65, color: '#f3dcc0', otherColor: '#d9b997', nextOpacity: .45, prevOpacity: .18 },
};

const read = (k, fallback) => { try { return JSON.parse(localStorage.getItem(k)) ?? fallback; } catch { return fallback; } };
const write = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* storage unavailable */ } };

/** Keep only known keys of the right type, so an old or damaged value cannot break the app. */
function clean(obj) {
  const out = {};
  for (const [k, d] of Object.entries(DEFAULTS)) if (typeof obj?.[k] === typeof d) out[k] = obj[k];
  return out;
}
/** Font names go into CSS: allow only a conservative character set (same rule as GlassLyrics). */
export const safeFont = (s) => (typeof s === 'string' && /^[\w ,"'\-]{1,300}$/.test(s) ? s : null);

export const hasSaved = () => read('vp.settings', null) !== null;
export const settings = { ...DEFAULTS, ...clean(read('vp.settings', {})) };
const listeners = [];
export const onChange = (fn) => listeners.push(fn);
// The saved settings of the rooms not on screen (the one on screen is in `settings`).
const rooms = read('vp.rooms', {});
function changeRoom(next) {
  rooms[settings.room] = pick(settings, OWN);
  write('vp.rooms', rooms);
  return { ...pick(DEFAULTS, OWN), ...(rooms[next] ? pick(clean(rooms[next]), OWN) : pick(settings, LETTERING)) };
}
export function update(patch, { save = true } = {}) {
  const moved = patch.room && patch.room !== settings.room;
  if (moved) patch = { ...changeRoom(patch.room), ...patch };
  Object.assign(settings, patch);
  write('vp.settings', settings);
  // Entering a room is not an edit to its preset.
  if (save && !moved && LOOK.some((k) => k in patch)) autosave();
  listeners.forEach((fn) => fn(settings, patch));
}

// Presets save themselves: each room remembers which preset it is on, and every change to the look (moving the
// lyrics included) or to the posters and stickers is written over that preset, for that room.
const FIRST = 'Original Reference';
const active = read('vp.active', {});     // room -> preset name
const saved = read('vp.saved', {});       // room -> preset name -> { look, decor }
const userPresets = () => read('vp.presets', {});
const exists = (name) => Object.hasOwn(BUILT_IN, name) || Object.hasOwn(userPresets(), name);
const activeName = () => (exists(active[settings.room]) ? active[settings.room] : FIRST);
let decorHook = null;                     // set by decor.js: { snapshot(), restore(layout) }
export const connectDecor = (hook) => { decorHook = hook; };
export function autosave() {
  const entry = ((saved[settings.room] ||= {})[activeName()] ||= {});
  entry.look = pick(settings, LOOK);
  if (decorHook) entry.decor = decorHook.snapshot();
  write('vp.saved', saved);
}
const setActive = (name) => { active[settings.room] = name; write('vp.active', active); };
/** A preset as it was made, before any changes saved over it. */
const original = (name) => pick({ ...DEFAULTS, ...(Object.hasOwn(BUILT_IN, name) ? BUILT_IN[name] : clean(userPresets()[name])) }, LOOK);
/** Show a preset in the current room, as it was last left there. */
function openPreset(name) {
  setActive(name);
  const entry = saved[settings.room]?.[name];
  update({ ...original(name), ...pick(clean(entry?.look), LOOK) }, { save: false });
  if (entry?.decor) decorHook?.restore(entry.decor);
  autosave();
}

/** Glow and word-animation choices as GlassLyrics has them. */
function motionFrom(g) {
  const patch = {};
  if (Number.isFinite(g.highlight)) patch.glow = Math.min(1, Math.max(0, g.highlight));
  if (/^#[0-9a-f]{6}$/i.test(g.accent || '')) patch.glowColor = g.accent;
  if (typeof g.word_by_word === 'boolean') patch.wordByWord = g.word_by_word;
  if (typeof g.estimate_words === 'boolean') patch.estimateWords = g.estimate_words;
  return patch;
}
/** Once, for people updating from a version without glow: take GlassLyrics' glow, or the normal defaults. */
export function upgrade(g) {
  if (read('vp.glow', false)) return;
  write('vp.glow', true);
  // Dark lettering nobody changed becomes GlassLyrics' light lettering, which is what lets the glow show.
  const ink = settings.color === '#180a03' && settings.otherColor === '#3a1d0c';
  const light = { color: DEFAULTS.color, otherColor: DEFAULTS.otherColor, prevOpacity: DEFAULTS.prevOpacity, nextOpacity: DEFAULTS.nextOpacity };
  update({ estimateWords: true, ...(ink ? light : {}), ...(g ? motionFrom(g) : {}) });
}

/** Apply the font, weight and style saved by GlassLyrics. */
export function fromGlassLyrics(g) {
  if (!g) return false;
  const patch = {};
  if (safeFont(g.font_family)) patch.font = g.font_family;
  if (Number.isFinite(g.font_weight)) patch.weight = Math.min(900, Math.max(100, g.font_weight));
  if (STYLES[g.lyric_style]) patch.style = g.lyric_style;
  Object.assign(patch, motionFrom(g));
  update(patch);
  return true;
}

// Controls that only one room has.
const ONLY_IN = { rain: 'rainy', flash: 'disco', colorBeats: 'disco', crowd: 'disco' };
const CONTROLS = [
  ['Room theme', [['room', 'Room', { warm: 'Warm Room', rainy: 'Rainy Midnight Listening Room', disco: 'Disco Mode' }], ['rain', 'Rain', 0, 1, .05],
    ['flash', 'Beat flicker', 0, 1, .05], ['colorBeats', 'Change colours', { 4: 'Every 4 beats', 8: 'Every 8 beats', 16: 'Every 16 beats', 32: 'Every 32 beats', 0: 'Never' }], ['crowd', 'Dancing crowd', 'check']]],
  ['Lighting', [['brightness', 'Brightness', .4, 1.4, .01], ['warmth', 'Warmth', -1, 1, .05], ['vignette', 'Edge shadow', 0, .8, .01]]],
  ['Room colour', [['hue', 'Hue shift', -180, 180, 1], ['saturation', 'Saturation', 0, 2, .02], ['contrast', 'Contrast', .6, 1.5, .01]]],
  ['Wall lyrics', [['font', 'Font', { [DEFAULT_FONT]: 'SF Pro Display', [SERIF]: 'Editorial serif' }], ['fontSize', 'Size', .6, 1.6, .02], ['weight', 'Weight', 100, 900, 50],
    ['color', 'Current line', 'color'], ['otherColor', 'Other lines', 'color'], ['prevOpacity', 'Past opacity', 0, 1, .02], ['nextOpacity', 'Upcoming opacity', 0, 1, .02],
    ['activeOpacity', 'Current opacity', .3, 1, .02], ['glow', 'Glow strength', 0, 1, .05], ['glowColor', 'Glow colour', 'color'], ['letterSpacing', 'Letter spacing', -.05, .1, .002], ['lineHeight', 'Line spacing', 1, 1.8, .02],
    ['align', 'Alignment', { left: 'Left', center: 'Centre', right: 'Right' }], ['x', 'Move sideways', -8, 45, .5], ['y', 'Move up or down', -5, 30, .5],
    ['width', 'Width', 20, 70, 1], ['height', 'Visible height', 8, 55, .5], ['style', 'Lyric style', STYLES], ['wordByWord', 'Word highlighting', 'check'], ['estimateWords', 'Estimate word timing', 'check']]],
  ['Vinyl', [['rpm', 'Speed (rpm)', 10, 78, .1], ['labelFromCover', 'Cover on label', 'check'], ['labelColor', 'Plain label colour', 'color']]],
  ['Album sleeve', [['showCover', 'Show album cover', 'check'], ['coverBrightness', 'Cover brightness', .5, 2, .02]]],
  ['Window', [['fullscreen', 'Full screen', 'check'], ['onTop', 'Always on top', 'check'], ['titleBar', 'Windows title bar', 'check']]],
];

export function buildPanel(panel, { importGlass, close, extra }) {
  const h = (tag, props = {}, ...kids) => { const n = Object.assign(document.createElement(tag), props); n.append(...kids); return n; };
  const button = (text, onclick) => h('button', { type: 'button', textContent: text, onclick });
  const inputs = {};
  const presets = h('select');
  const refresh = () => {
    presets.value = activeName();
    for (const [k, i] of Object.entries(inputs)) {
      if (ONLY_IN[k]) i.parentElement.hidden = settings.room !== ONLY_IN[k];
      if (i.type === 'checkbox') i.checked = settings[k];
      else {
        if (i.tagName === 'SELECT' && ![...i.options].some((o) => o.value === String(settings[k]))) i.add(new Option('From GlassLyrics', settings[k]));
        i.value = settings[k];
      }
    }
  };

  const group = ([title, rows]) => [h('h3', { textContent: title }), ...rows.map(([key, label, a, b, c]) => {
      let input;
      if (a === 'check') input = h('input', { type: 'checkbox', onchange: (e) => update({ [key]: e.target.checked }) });
      else if (a === 'color') input = h('input', { type: 'color', oninput: (e) => update({ [key]: e.target.value }) });
      else if (typeof a === 'object') input = h('select', { onchange: (e) => update({ [key]: typeof DEFAULTS[key] === 'number' ? Number(e.target.value) : e.target.value }) }, ...Object.entries(a).map(([v, t]) => new Option(t, v)));
      else input = h('input', { type: 'range', min: a, max: b, step: c, oninput: (e) => update({ [key]: Number(e.target.value) }) });
      inputs[key] = input;
      return h('label', {}, label, input);
    })];

  const fillPresets = () => {
    presets.replaceChildren(...[...Object.keys(BUILT_IN), ...Object.keys(userPresets())].map((n) => new Option(n, n)));
    presets.value = activeName();
  };
  presets.onchange = () => {
    const name = presets.value;
    autosave();           // the preset being left keeps what is on screen
    openPreset(name);
  };
  const nameBox = h('input', { type: 'text', placeholder: 'Preset name', maxLength: 40 });
  const isMine = () => Object.hasOwn(userPresets(), activeName());
  const note = h('small');
  const named = () => {
    const n = nameBox.value.trim();
    if (!n || Object.hasOwn(BUILT_IN, n) || n === '__proto__') { note.textContent = 'Type a new name first.'; return null; }
    return n;
  };
  /** Add or remove a preset, carrying what each room has saved under it. `from` renames; no `name` deletes. */
  const store = (name, values, from) => {
    const all = userPresets();
    if (from) delete all[from];
    if (name) all[name] = values;
    write('vp.presets', all);
    for (const room of new Set([...Object.keys(saved), ...Object.keys(active)])) {
      const mine = (saved[room] ||= {});
      if (name) delete mine[name];
      if (from && name && mine[from]) mine[name] = mine[from];
      if (from) delete mine[from];
      if (from && active[room] === from) active[room] = name || FIRST;
    }
    write('vp.saved', saved); write('vp.active', active);
    nameBox.value = ''; note.textContent = '';
  };
  const addCopy = (name) => { store(name, pick(settings, LOOK)); setActive(name); autosave(); fillPresets(); };
  fillPresets();

  panel.replaceChildren(
    h('header', {}, 'Settings', button('✕', close)),
    ...group(CONTROLS[0]),
    h('h3', { textContent: 'Presets' }), presets, h('div', { className: 'row' }, nameBox),
    h('div', { className: 'row' },
      button('Save as new', () => { const n = named(); if (n) addCopy(n); }),
      button('Rename', () => {
        const n = named();
        if (!n) return;
        if (!isMine()) { note.textContent = 'Built-in presets cannot be renamed.'; return; }
        const from = activeName();
        if (n !== from) { store(n, userPresets()[from], from); fillPresets(); }
      }),
      button('Duplicate', () => addCopy(`${activeName()} copy`)),
      button('Delete', () => {
        if (!isMine()) { note.textContent = 'Built-in presets cannot be deleted.'; return; }
        store(null, null, activeName()); openPreset(activeName()); fillPresets();
      }),
      button('Restore original', () => {
        delete saved[settings.room]?.[activeName()];
        update(original(activeName()), { save: false });
        autosave();
      })),
    h('small', { textContent: 'Changes to the lyrics, the look and your stickers are saved to the chosen preset automatically.' }),
    note,
    extra,
    ...CONTROLS.slice(1).flatMap(group),
    h('div', { className: 'row' },
      button('Use my GlassLyrics font', async () => { note2.textContent = (await importGlass()) ? 'Font, weight and style copied from GlassLyrics.' : 'No GlassLyrics settings found on this PC.'; refresh(); }),
      button('Reset to defaults', () => update({ ...DEFAULTS, room: settings.room }))),
  );
  const note2 = h('small');
  panel.append(note2, h('small', { textContent: 'Each room is a rendered picture, so its furniture and lamps cannot be moved here. Each room keeps its own settings, posters and stickers; saved presets can be used in either room, each keeping its own changes.' }));
  refresh();
  onChange(refresh);
}

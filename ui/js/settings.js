// Settings, presets and the settings panel. Stored in the app's own web storage, which survives restarts and updates.
export const DEFAULT_FONT = '"SF Pro Display", "Inter Variable", Inter, "Segoe UI Variable Display", "Segoe UI", "Microsoft YaHei UI", "Yu Gothic UI", "Malgun Gothic", system-ui, sans-serif';
const SERIF = '"Cormorant Garamond", "Iowan Old Style", "Palatino Linotype", Georgia, serif';
export const STYLES = { rise_word: 'Rise & word glow', rise_glow: 'Rise & glow', word_lift: 'Word lift', plain_sweep: 'Plain sweep', shimmer: 'Shimmer sweep' };

export const DEFAULTS = {
  room: 'warm', rain: .7,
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
export function update(patch) {
  if (patch.room && patch.room !== settings.room) patch = { ...changeRoom(patch.room), ...patch };
  Object.assign(settings, patch);
  write('vp.settings', settings);
  listeners.forEach((fn) => fn(settings, patch));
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

const CONTROLS = [
  ['Room theme', [['room', 'Room', { warm: 'Warm Room', rainy: 'Rainy Midnight Listening Room' }], ['rain', 'Rain', 0, 1, .05]]],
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
  const refresh = () => {
    for (const [k, i] of Object.entries(inputs)) {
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
      else if (typeof a === 'object') input = h('select', { onchange: (e) => update({ [key]: e.target.value }) }, ...Object.entries(a).map(([v, t]) => new Option(t, v)));
      else input = h('input', { type: 'range', min: a, max: b, step: c, oninput: (e) => update({ [key]: Number(e.target.value) }) });
      inputs[key] = input;
      return h('label', {}, label, input);
    })];

  const presets = h('select');
  const userPresets = () => read('vp.presets', {});
  const fillPresets = (selected) => {
    presets.replaceChildren(...[...Object.keys(BUILT_IN), ...Object.keys(userPresets())].map((n) => new Option(n, n)));
    if (selected) presets.value = selected;
  };
  const load = () => {
    const name = presets.value;
    const values = Object.hasOwn(BUILT_IN, name) ? { ...DEFAULTS, ...BUILT_IN[name] } : { ...DEFAULTS, ...clean(userPresets()[name]) };
    update(Object.fromEntries(LOOK.map((k) => [k, values[k]])));
  };
  const chosen = {};   // the preset shown for each room
  let shownRoom = settings.room;
  presets.onchange = () => { chosen[settings.room] = presets.value; load(); };
  onChange(() => {
    if (settings.room === shownRoom) return;
    shownRoom = settings.room;
    presets.value = chosen[shownRoom] ?? Object.keys(BUILT_IN)[0];
  });
  const nameBox = h('input', { type: 'text', placeholder: 'Preset name', maxLength: 40 });
  const isMine = () => Object.hasOwn(userPresets(), presets.value);
  const note = h('small');
  const store = (name, values, drop) => {
    const all = userPresets();
    if (drop) delete all[drop];
    if (name) all[name] = values;
    write('vp.presets', all); fillPresets(name); nameBox.value = ''; note.textContent = '';
  };
  const named = () => {
    const n = nameBox.value.trim();
    if (!n || Object.hasOwn(BUILT_IN, n) || n === '__proto__') { note.textContent = 'Type a new name first.'; return null; }
    return n;
  };
  const current = () => Object.fromEntries(LOOK.map((k) => [k, settings[k]]));
  fillPresets();

  panel.replaceChildren(
    h('header', {}, 'Settings', button('✕', close)),
    ...group(CONTROLS[0]),
    h('h3', { textContent: 'Presets' }), presets, h('div', { className: 'row' }, nameBox),
    h('div', { className: 'row' },
      button('Save as new', () => { const n = named(); if (n) store(n, current()); }),
      button('Rename', () => { const n = named(); if (n && isMine()) store(n, userPresets()[presets.value], presets.value); else if (n) note.textContent = 'Built-in presets cannot be renamed.'; }),
      button('Duplicate', () => { const from = presets.value; store(`${from} copy`, isMine() ? userPresets()[from] : { ...DEFAULTS, ...BUILT_IN[from] }); }),
      button('Delete', () => { if (isMine()) store(null, null, presets.value); else note.textContent = 'Built-in presets cannot be deleted.'; })),
    note,
    extra,
    ...CONTROLS.slice(1).flatMap(group),
    h('div', { className: 'row' },
      button('Use my GlassLyrics font', async () => { note2.textContent = (await importGlass()) ? 'Font, weight and style copied from GlassLyrics.' : 'No GlassLyrics settings found on this PC.'; refresh(); }),
      button('Reset to defaults', () => update({ ...DEFAULTS, room: settings.room }))),
  );
  const note2 = h('small');
  panel.append(note2, h('small', { textContent: 'Each room is a rendered picture, so its furniture and lamps cannot be moved here. Each room keeps its own settings, posters and stickers; saved presets can be used in either room.' }));
  refresh();
  onChange(refresh);
}

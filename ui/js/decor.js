// The user's own decorations: a picture in the wall frame, plus posters and stickers that can be dragged,
// resized and rotated. Positions are fractions of the 16:9 scene. Stored in IndexedDB (images are too big
// for web storage). The pictures themselves are drawn by scene.js, so they are lit by the room.
const W = 1920, H = 1080, FRAME_W = 909, FRAME_H = 600;   // frame canvas has the aspect of the framed picture

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const image = (src) => new Promise((ok, fail) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => fail(new Error('not an image')); i.src = src; });
const canvas = (w, h) => Object.assign(document.createElement('canvas'), { width: w, height: h });
const h = (tag, props = {}, ...kids) => { const n = Object.assign(document.createElement(tag), props); n.append(...kids); return n; };
const button = (text, onclick) => h('button', { type: 'button', textContent: text, onclick });

function db() {
  return new Promise((ok, fail) => {
    const r = indexedDB.open('vinylplayer', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('kv');
    r.onsuccess = () => ok(r.result); r.onerror = () => fail(r.error);
  });
}
async function stored(value) {
  const store = (await db()).transaction('kv', value ? 'readwrite' : 'readonly').objectStore('kv');
  return new Promise((ok, fail) => {
    const r = value ? store.put(value, 'decor') : store.get('decor');
    r.onsuccess = () => ok(r.result); r.onerror = () => fail(r.error);
  });
}

/** Read a picked file and shrink it, keeping transparency. */
async function readImage(file) {
  const url = URL.createObjectURL(file);
  try {
    const img = await image(url);
    const k = Math.min(1, 1280 / Math.max(img.naturalWidth, img.naturalHeight));
    const c = canvas(Math.max(1, Math.round(img.naturalWidth * k)), Math.max(1, Math.round(img.naturalHeight * k)));
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    return { src: c.toDataURL('image/webp', .92), aspect: c.width / c.height };
  } finally { URL.revokeObjectURL(url); }
}

export async function createDecor({ room, stage, onEdit }) {
  let state = { picture: null, items: [] };
  try { state = { ...state, ...(await stored()) }; } catch { /* nothing saved, or storage unavailable */ }
  const images = new Map();
  const load = async (src) => { if (!images.has(src)) images.set(src, await image(src)); return images.get(src); };

  const wall = canvas(W, H), top = canvas(W, H), frame = canvas(FRAME_W, FRAME_H);
  const note = h('small');
  let saveTimer = 0;
  const save = () => {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => stored(state).catch(() => { note.textContent = 'Could not save your decorations.'; }), 300);
  };

  async function drawItems() {
    const ctx = { wall: wall.getContext('2d'), front: top.getContext('2d') };
    for (const x of Object.values(ctx)) x.clearRect(0, 0, W, H);
    const loaded = await Promise.all(state.items.map((i) => load(i.src).catch(() => null)));
    for (const x of Object.values(ctx)) x.clearRect(0, 0, W, H);
    state.items.forEach((i, n) => {
      if (!loaded[n]) return;
      const x = ctx[i.front ? 'front' : 'wall'], w = i.w * W, ht = w / i.aspect;
      x.save(); x.translate(i.x * W, i.y * H); x.rotate((i.rot * Math.PI) / 180); x.globalAlpha = i.opacity;
      x.drawImage(loaded[n], -w / 2, -ht / 2, w, ht); x.restore();
    });
    room.setDecor(wall, top);
  }
  async function drawPicture() {
    const p = state.picture;
    const img = p && await load(p.src).catch(() => null);
    if (!img) { room.setPicture(null); return; }
    const k = Math.max(FRAME_W / img.width, FRAME_H / img.height) * p.zoom;
    const w = img.width * k, ht = img.height * k;
    frame.getContext('2d').clearRect(0, 0, FRAME_W, FRAME_H);
    frame.getContext('2d').drawImage(img, -(w - FRAME_W) * p.px, -(ht - FRAME_H) * p.py, w, ht);
    room.setPicture(frame);
  }

  // ---- editor over the scene ----
  const layer = h('div', { id: 'decor-layer', hidden: true });
  const tools = h('div', { id: 'decor-tools', hidden: true });
  stage.append(layer); document.body.append(tools);
  let editing = false, selected = null;
  const find = () => state.items.find((i) => i.id === selected);
  const changed = () => { save(); drawItems(); place(); };

  function place() {
    for (const box of layer.children) {
      const i = state.items.find((x) => x.id === box.dataset.id);
      if (!i) continue;
      box.style.left = `${i.x * 100}%`; box.style.top = `${i.y * 100}%`; box.style.width = `${i.w * 100}%`;
      box.style.aspectRatio = i.aspect; box.style.transform = `translate(-50%,-50%) rotate(${i.rot}deg)`;
      box.classList.toggle('sel', i.id === selected);
    }
  }
  function boxes() {
    layer.replaceChildren(...state.items.map((i) => {
      const box = h('div', { className: 'decor-box' }, h('span', { className: 'size', title: 'Drag to resize' }), h('span', { className: 'turn', title: 'Drag to rotate' }));
      box.dataset.id = i.id;
      return box;
    }));
    place(); toolbar();
  }
  function toolbar() {
    const i = find();
    tools.hidden = !editing;
    if (!editing) return;
    const range = (label, key, min, max, step) => h('label', {}, label,
      h('input', { type: 'range', min, max, step, value: i[key], oninput: (e) => { i[key] = Number(e.target.value); changed(); } }));
    tools.replaceChildren(
      ...(i ? [
        range('Size', 'w', .02, .8, .005), range('Rotate', 'rot', -180, 180, 1), range('Opacity', 'opacity', .1, 1, .02),
        button(i.front ? 'In front of objects' : 'On the wall', () => { i.front = !i.front; changed(); toolbar(); }),
        button('Bring to top', () => { state.items = [...state.items.filter((x) => x !== i), i]; boxes(); changed(); }),
        button('Delete', remove),
      ] : [h('span', { textContent: state.items.length ? 'Click a picture to edit it.' : 'No pictures yet.' })]),
      button('Add image', () => picker.click()),
      button('Done', () => edit(false)));
  }
  function remove() {
    state.items = state.items.filter((i) => i.id !== selected);
    selected = null; boxes(); changed();
  }
  function edit(on) {
    editing = on; layer.hidden = !on; selected = on ? selected : null;
    document.body.classList.toggle('editing', on);
    boxes(); onEdit(on);
  }

  layer.addEventListener('pointerdown', (e) => {
    const box = e.target.closest('.decor-box');
    selected = box?.dataset.id ?? null;
    place(); toolbar();
    const i = find();
    if (!i) return;
    e.preventDefault();
    const r = layer.getBoundingClientRect(), cx = r.left + i.x * r.width, cy = r.top + i.y * r.height;
    const mode = e.target.className;
    const start = { x: i.x, y: i.y, w: i.w, rot: i.rot, mx: e.clientX, my: e.clientY, d: Math.hypot(e.clientX - cx, e.clientY - cy), a: Math.atan2(e.clientY - cy, e.clientX - cx) };
    const move = (m) => {
      if (mode === 'size') i.w = clamp((start.w * Math.hypot(m.clientX - cx, m.clientY - cy)) / Math.max(1, start.d), .02, .8);
      else if (mode === 'turn') i.rot = ((((start.rot + ((Math.atan2(m.clientY - cy, m.clientX - cx) - start.a) * 180) / Math.PI) % 360) + 540) % 360) - 180;
      else { i.x = clamp(start.x + (m.clientX - start.mx) / r.width, 0, 1); i.y = clamp(start.y + (m.clientY - start.my) / r.height, 0, 1); }
      place(); drawItems();
    };
    const up = () => { removeEventListener('pointermove', move); removeEventListener('pointerup', up); save(); toolbar(); };
    addEventListener('pointermove', move); addEventListener('pointerup', up);
  });
  addEventListener('keydown', (e) => {
    if (editing && (e.key === 'Delete' || e.key === 'Backspace') && find() && !e.target.closest?.('input[type=text]')) remove();
  });

  // ---- file pickers and the Settings section ----
  const filePicker = (use) => {
    const i = h('input', { type: 'file', accept: 'image/*', hidden: true });
    i.onchange = async () => {
      const file = i.files[0]; i.value = '';
      if (!file) return;
      try { use(await readImage(file)); note.textContent = ''; } catch { note.textContent = 'That file could not be read as a picture.'; }
    };
    document.body.append(i);
    return i;
  };
  const picker = filePicker(({ src, aspect }) => {
    const item = { id: crypto.randomUUID(), src, aspect, x: .34, y: .3, w: Math.min(.14, .25 * aspect), rot: 0, opacity: 1, front: false };
    state.items.push(item); selected = item.id;
    edit(true); changed();
  });
  const framePicker = filePicker(({ src }) => { state.picture = { src, zoom: 1, px: .5, py: .5 }; save(); drawPicture(); frameControls(); });

  const frameBox = h('div');
  function frameControls() {
    const p = state.picture;
    const range = (label, key, min, max) => h('label', {}, label,
      h('input', { type: 'range', min, max, step: .01, value: p[key], oninput: (e) => { p[key] = Number(e.target.value); save(); drawPicture(); } }));
    frameBox.replaceChildren(...(p ? [range('Zoom', 'zoom', 1, 3), range('Crop sideways', 'px', 0, 1), range('Crop up/down', 'py', 0, 1)] : []));
  }
  frameControls();
  const section = h('div', {},
    h('h3', { textContent: 'My decorations' }),
    h('div', { className: 'row' }, button('Picture for the frame', () => framePicker.click()),
      button('Original painting', () => { state.picture = null; save(); drawPicture(); frameControls(); })),
    frameBox,
    h('div', { className: 'row' }, button('Add poster or sticker', () => picker.click()), button('Edit posters and stickers', () => edit(true))),
    note);

  await Promise.all([drawItems(), drawPicture()]);
  return { section, edit, get editing() { return editing; } };
}

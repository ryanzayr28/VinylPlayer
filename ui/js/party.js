// Disco Mode's show: turns beats into light and movement, and draws the dancers. Beats come from the PC's own
// sound (see crates/beat); in a browser preview, or if listening is not possible, a steady tempo stands in.

// Colour pairs for the left and right lights. The first pair matches the render.
const PAIRS = [
  [[1, .07, .36], [1, .27, .04]],
  [[.30, .08, 1], [1, .04, .45]],
  [[.02, .50, 1], [.65, .04, 1]],
  [[1, .03, .03], [1, .50, 0]],
  [[0, .85, .45], [.06, .22, 1]],
  [[1, .04, .55], [.02, .70, .80]],
];
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);

export function createShow() {
  let beats = 0, since = 9, period = .5, strength = 0, level = 0, heard = 0, flash = 0;
  let pair = 0, from = PAIRS[0], to = PAIRS[0], fade = 1, sinceChange = 0, motion = 0, clock = 0, simulated = false;
  const beat = (s) => {
    if (since > .28 && since < 1.2) period += (since - period) * .2;
    since = 0; strength = s; flash = s; beats++; sinceChange++;
  };
  return {
    /** An event from the sound listener. */
    hear({ level: l, beat: b }) { heard = l; if (b > 0) beat(b); },
    /** No real sound to listen to: keep time at 120 beats a minute. */
    simulate(on) { simulated = on; },
    update(dt, playing, s) {
      clock += dt; since += dt;
      if (simulated && playing) { heard = .75; if (since >= .5) beat(beats % 4 === 0 ? 1 : .7); }
      if (!playing) heard = 0;
      level += (heard - level) * Math.min(1, dt * 4);
      heard *= Math.exp(-dt * 1.5);                     // no sound arrives during silence, so fade on our own
      flash *= Math.exp(-dt * 7);
      const every = Number(s.colorBeats);
      if (every > 0 && sinceChange >= every) {
        sinceChange = 0; from = [left(), right()]; pair = (pair + 1) % PAIRS.length; to = PAIRS[pair]; fade = 0;
      }
      if (every === 0 && pair !== 0) { from = [left(), right()]; pair = 0; to = PAIRS[0]; fade = 0; }
      fade = Math.min(1, fade + dt * 4);
      // The dancers keep the beat while there is one and sway slowly when the music stops.
      const lively = playing && level > .05 && since < 2.5;
      motion += dt / (lively ? period : 2.4);
      const k = s.flash, odd = beats % 2;
      const power = (mine) => 1 - .3 * k + k * (.25 * level + (mine ? 1.1 : .35) * flash);
      return {
        left: left().map((v) => v * power(!odd)), right: right().map((v) => v * power(odd)),
        leftHue: left(), rightHue: right(),
        flash: flash * k, pulse: [(odd ? .3 : 1) * flash * k, (odd ? 1 : .3) * flash * k], motion, clock, level,
        energy: lively ? clamp(.35 + level * .65, 0, 1) : .12, hit: lively ? flash * (.5 + strength * .5) : 0,
      };
    },
  };
  function left() { return mix(from[0], to[0], fade); }
  function right() { return mix(from[1], to[1], fade); }
}

// ---- the dancers ----
// Drawn as silhouettes in three rows. Red carries the lit edge and green how far back (hazy) a person is;
// the app's shader does the actual colouring. Positions are in the room's 300-high picture units.
const W = 960, H = 540;
function seeded(n) { return () => ((n = (n * 16807) % 2147483647) - 1) / 2147483646; }

export function createCrowd(refWidth) {
  const canvas = Object.assign(document.createElement('canvas'), { width: W, height: H });
  const layer = Object.assign(document.createElement('canvas'), { width: W, height: H });
  const out = canvas.getContext('2d'), ctx = layer.getContext('2d');
  const k = H / 300, rand = seeded(1234);
  const rows = [
    { size: 6.0, y: 134, gap: 16, haze: .62, blur: 2.2 },
    { size: 8.2, y: 145, gap: 27, haze: .34, blur: 1.4 },
    { size: 11, y: 158, gap: 45, haze: .08, blur: .9 },
  ].map((row) => {
    const people = [];
    for (let x = -20; x < refWidth + 20; x += row.gap * (.7 + rand() * .6)) {
      people.push({ x, y: row.y + (rand() - .5) * 9, size: row.size * (.85 + rand() * .3), phase: rand(), style: Math.floor(rand() * 12), hair: Math.floor(rand() * 4), lean: (rand() - .5) * .25 });
    }
    return { ...row, people };
  });

  function limb(points, width) {
    ctx.lineWidth = width; ctx.beginPath(); ctx.moveTo(...points[0]);
    for (const p of points.slice(1)) ctx.lineTo(...p);
    ctx.stroke();
  }
  function person(p, m, energy, hit) {
    const r = p.size * k, t = m + p.phase * .18;
    const down = Math.abs(Math.cos(Math.PI * t));       // 1 on the beat: knees bend
    const side = Math.sin(Math.PI * (m * .5 + p.phase * .4));
    const x = p.x * k + side * r * .55 * (.4 + energy), y = p.y * k + down * r * .65 * energy - (p.style === 5 ? (1 - down) * r * energy : 0);
    const tilt = p.lean + side * .14 * energy;
    const at = (dx, dy) => [x + dx * r - dy * r * tilt, y + dy * r + dx * r * tilt];   // around the head
    // shoulders and body
    ctx.beginPath(); ctx.moveTo(...at(-1.9, 2.0));
    ctx.quadraticCurveTo(...at(-1.6, 1.15), ...at(-.45, 1.05)); ctx.lineTo(...at(.45, 1.05));
    ctx.quadraticCurveTo(...at(1.6, 1.15), ...at(1.9, 2.0)); ctx.lineTo(x + 1.5 * r, y + 11 * r); ctx.lineTo(x - 1.5 * r, y + 11 * r); ctx.fill();
    limb([at(0, .4), at(0, 1.4)], r * .8);
    ctx.beginPath(); ctx.ellipse(x, y, r * .82, r, tilt, 0, Math.PI * 2); ctx.fill();
    if (p.hair === 1) { ctx.beginPath(); ctx.ellipse(x, y - r * .2, r * 1.15, r * .98, tilt, 0, Math.PI * 2); ctx.fill(); }
    if (p.hair === 2) { ctx.beginPath(); ctx.ellipse(...at(side * -.6 - .7, .5), r * .48, r * 1.15, tilt + .45 + side * .3, 0, Math.PI * 2); ctx.fill(); }
    if (p.hair === 3) { ctx.beginPath(); ctx.arc(...at(0, -1.02), r * .42, 0, Math.PI * 2); ctx.fill(); }
    // arms: up and pumping, waving, or swinging low
    const pump = Math.cos(Math.PI * 2 * t), wave = Math.sin(Math.PI * (m + p.phase));
    const arm = (s, raised) => {
      const shoulder = at(s * 1.55, 1.75);
      const [elbow, hand] = raised
        ? [at(s * (3.0 + .3 * wave * s), .2 - .55 * pump * energy), at(s * 2.1 + wave * 1.4 * energy, -2.9 + (1.3 * pump - .9 * hit) * energy)]
        : [at(s * (2.3 + .25 * pump * energy), 3.7), at(s * (1.5 - .8 * pump * s * energy), 4.6 - 1.6 * energy * down)];
      limb([shoulder, elbow], r * .72); limb([elbow, hand], r * .54);
      ctx.beginPath(); ctx.arc(hand[0], hand[1], r * .38, 0, Math.PI * 2); ctx.fill();
    };
    const lively = energy > .2;
    arm(-1, lively && (p.style === 1 || p.style === 3));
    arm(1, lively && (p.style === 2 || p.style === 3 || p.style === 5));
  }

  return {
    canvas,
    draw(motion, energy, hit) {
      out.clearRect(0, 0, W, H);
      for (const row of rows) {
        ctx.clearRect(0, 0, W, H);
        ctx.lineCap = ctx.lineJoin = 'round';
        const g = Math.round(row.haze * 255);
        for (const p of row.people) {
          // lit edge first, the dark body a little lower over it
          ctx.fillStyle = ctx.strokeStyle = `rgb(255,${g},0)`; person(p, motion, energy, hit);
          ctx.save(); ctx.translate(0, 1.7); ctx.fillStyle = ctx.strokeStyle = `rgb(0,${g},0)`; person(p, motion, energy, hit); ctx.restore();
        }
        out.filter = `blur(${row.blur}px)`; out.drawImage(layer, 0, 0); out.filter = 'none';
      }
      return canvas;
    },
  };
}

/** The laptop's screen: the album art in a mixing program of our own. The moving waveforms are added live. */
export function screenCanvas(cover) {
  const c = Object.assign(document.createElement('canvas'), { width: 1024, height: 660 });
  const x = c.getContext('2d'), rand = seeded(77);
  const box = (px, py, w, h, color) => { x.fillStyle = color; x.fillRect(px, py, w, h); };
  box(0, 0, 1024, 660, '#0b0e14'); box(0, 0, 1024, 40, '#171b24');
  for (let i = 0; i < 9; i++) box(18 + i * 46, 14, 30, 11, '#39404f');
  box(24, 58, 300, 300, '#161a22');
  if (cover) x.drawImage(cover, 24, 58, 300, 300);
  box(340, 58, 660, 140, '#10141d'); box(340, 218, 660, 140, '#10141d');   // waveforms
  for (let i = 0; i < 12; i++) {
    const y = 384 + i * 22;
    box(24, y, 976, 20, i === 3 ? '#14406b' : i % 2 ? '#10131b' : '#141823');
    box(36, y + 6, 14, 8, i === 3 ? '#4fc3ff' : '#4a5264');
    box(66, y + 7, 130 + rand() * 250, 6, '#aab3c6'); box(470, y + 7, 90 + rand() * 180, 6, '#737d92'); box(790, y + 7, 46, 6, '#737d92'); box(900, y + 7, 60, 6, '#737d92');
  }
  return c;
}

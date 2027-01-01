# "Disco Mode": a DJ booth looking out over a club floor. Run through
#   python room.py OUTDIR --theme disco
# Positions are pixels of the 1344x756 concept picture. The crowd, beams, wall dots and colour changes are drawn
# live by the app; this renders the booth, and the light from the left and right separately so the app can recolour it.
# Runs in its own copy of room.py's names, so nothing here can overwrite the turntable's numbers.
import subprocess
from PIL import Image

def uv(ix, iy): return ix / 1344 * VIEW_W - PAD, iy / 756 * 300
def at(ix, iy, d):
    u, v = uv(ix, iy); return Vector(((u - 225) * d / F, CAM_Y + d, H - (v - HOR) * d / F))
def atz(ix, iy, z):
    """The point at height z that appears at this picture position."""
    u, v = uv(ix, iy); d = F * (H - z) / (v - HOR); return Vector(((u - 225) * d / F, CAM_Y + d, z))
def wl(px_, d): return px_ / 1344 * VIEW_W * d / F          # world length of px_ picture pixels at depth d
def depth(p): return p.y - CAM_Y

pr = random.Random(7)
GROUPS = {'base': [], 'left': [], 'right': []}
EMISSIVE = []

def glow(name, color, strength, base=(0, 0, 0)):
    m = mat(name, base, .35, Emission_Color=(*color, 1), Emission_Strength=strength); EMISSIVE.append(m); return m

M_SHELL = grainy('satin black', (.010, .009, .010), .32, 220, .1, Coat_Weight=.15)
M_GRILL = grainy('cone', (.014, .012, .013), .55, 240, .4)
M_SILVER = metal('deck silver', (.50, .47, .46), .28)
M_GUN = metal('gunmetal', (.09, .08, .09), .34)
M_PAD = grainy('leatherette', (.012, .008, .008), .48, 260, .5, Coat_Weight=.2)
M_LED_W = glow('led white', (.8, .9, 1.0), 6)
M_LED_A = glow('led amber', (1.0, .42, .05), 6)
M_LED_G = glow('led green', (.15, 1.0, .3), 4)
M_LED_B = glow('led blue', (.1, .45, 1.0), 6)
M_LED_R = glow('led red', (1.0, .05, .04), 5)
LEDS = [M_LED_W, M_LED_A, M_LED_A, M_LED_G, M_LED_B, M_LED_R]

def orient(o, direction):
    """Turn a lathed object (axis +z) to face `direction`."""
    o.rotation_euler = Vector(direction).normalized().to_track_quat('Z', 'Y').to_euler(); return o

# ---------------------------------------------------------------- back wall, booth rail
M_CLUB = grainy('club wall', (.062, .032, .044), .9, 30, .5)
box('club wall', (18, .2, 14), (0, WALL_Y + .12, 0), M_CLUB, bevel=0)
RAIL = wood('rail', (.010, .002, .001), (.06, .012, .006), (.14, .03, .012), 1.4, coat=.5, rough=(.2, .34))
for ix0, ix1 in ((95, 1250),):
    a, b = at(ix0, 452, 6.42), at(ix1, 452, 6.42)
    box('booth rail', (b.x - a.x, .10, wl(14, 6.42)), (a + b) / 2, RAIL, bevel=.012)

# ---------------------------------------------------------------- disco ball and its chain
bc = at(756, 105, 6.05); br = wl(83, 6.05)
M_MIRROR = metal('mirror tile', (.86, .62, .46), .10, .06)
rows, cols = 30, 60
for r in range(rows):
    a0, a1 = math.pi * r / rows, math.pi * (r + 1) / rows
    n = max(6, int(cols * math.sin((a0 + a1) / 2) + .5))
    for c in range(n):
        b0, b1 = 2 * math.pi * c / n, 2 * math.pi * (c + 1) / n
        def p(a, b, k=1.0): return bc + Vector((math.sin(a) * math.cos(b), math.sin(a) * math.sin(b), math.cos(a))) * br * k
        mid = p((a0 + a1) / 2, (b0 + b1) / 2)
        pts = [mid + (q - mid) * .91 for q in (p(a0, b0), p(a1, b0), p(a1, b1), p(a0, b1))]
        jit = Vector((pr.uniform(-1, 1), pr.uniform(-1, 1), pr.uniform(-1, 1))) * br * .006
        pts[0] += jit; pts[2] -= jit
        me = bpy.data.meshes.new('tile'); me.from_pydata([tuple(q) for q in pts], [], [(0, 1, 2, 3)])
        o = link(bpy.data.objects.new('tile', me)); o.data.materials.append(M_MIRROR)
lathe('ball core', [(br * .985 * math.sin(math.pi * i / 24), -br * .985 * math.cos(math.pi * i / 24)) for i in range(25)], bc, M_GUN, 64)
tube('chain', [bc + Vector((0, 0, br)), bc + Vector((0, 0, br + .45))], .012, M_CHROME, smooth=False)

# ---------------------------------------------------------------- spotlight heads (the beams are drawn by the app)
M_BULB = glow('spot lens', (1.0, .85, .75), 18)
for ix, iy in ((294, 26), (1243, 28), (450, 153), (1068, 155)):
    p = at(ix, iy, 6.35)
    orient(lathe('can', [(0, -.11), (.055, -.11), (.07, .02), (.06, .03), (0, .03)], p, M_SHELL, 32), (0, -1, -.4))
    lathe('lens', [(0, -.018), (.022, -.012), (.028, 0), (.022, .012), (0, .018)], p + Vector((0, -.05, -.015)), M_BULB, 24)

# ---------------------------------------------------------------- bar shelf
M_NICHE = glow('bar light', (1.0, .24, .03), 1.1)
a, b = at(1145, 221, 6.42), at(1258, 290, 6.42)
box('niche', (b.x - a.x, .03, a.z - b.z), ((a.x + b.x) / 2, a.y + .04, (a.z + b.z) / 2), M_NICHE, bevel=0)
box('shelf top', (b.x - a.x + .06, .14, .025), ((a.x + b.x) / 2, a.y - .02, a.z), RAIL)
box('shelf low', (b.x - a.x + .06, .16, .03), ((a.x + b.x) / 2, a.y - .03, b.z), RAIL)
for i, ix in enumerate((1166, 1180, 1193, 1216, 1228, 1240)):
    base_ = at(ix, 283, 6.34); h_ = wl(34 + pr.uniform(-5, 5), 6.34); r_ = wl(5.4, 6.34)
    g = mat(f'bottle{i}', pr.choice([(.5, .16, .03), (.12, .25, .09), (.4, .4, .4)]), .06, Transmission_Weight=.85, IOR=1.45)
    lathe('bottle', [(0, 0), (r_, 0), (r_, h_ * .6), (r_ * .35, h_ * .76), (r_ * .35, h_), (0, h_)], base_, g, 32)

# ---------------------------------------------------------------- speakers
def speaker(x0, y0, x1, y1, d, drivers, deep=.34, yaw=0.0):
    c = at((x0 + x1) / 2, (y0 + y1) / 2, d); w, h_ = wl(x1 - x0, d), wl(y1 - y0, d)
    turn_ = Matrix.Rotation(yaw, 3, 'Z'); face = turn_ @ Vector((0, -1, 0))
    box('cabinet', (w, deep, h_), c - face * deep / 2, M_SHELL, bevel=.03, rot=(0, 0, yaw))
    for fx, fy, fr in drivers:
        p = c + turn_ @ Vector(((fx - .5) * w, 0, (.5 - fy) * h_)); R_ = fr * w
        orient(lathe('surround', [(R_ * .80, 0), (R_ * .86, .022), (R_ * .95, .026), (R_, 0)], p, M_RUBBER, 64), face)
        orient(lathe('cone', [(0, .006), (R_ * .22, .012), (R_ * .3, -.004), (R_ * .8, .012)], p + face * .004, M_GRILL, 64), face)
        orient(lathe('cap', [(0, .028), (R_ * .14, .022), (R_ * .22, .006)], p + face * .004, M_GUN, 40), face)
speaker(-60, 62, 90, 355, 6.2, [(.56, .22, .20), (.55, .66, .40)], yaw=.16)
speaker(1262, 40, 1400, 350, 6.2, [(.45, .22, .20), (.45, .66, .42)], yaw=-.16)
speaker(-14, 402, 90, 556, 5.85, [(.5, .26, .15), (.5, .66, .34)], yaw=.2)
speaker(1160, 388, 1258, 540, 5.9, [(.5, .24, .14), (.5, .66, .34)], yaw=-.1)
speaker(1263, 398, 1372, 547, 5.8, [(.45, .24, .13), (.45, .66, .33)], yaw=-.2)

def slab(corners_px, z0, z1, m, bevel=.012):
    """A flat box whose TOP face appears at these four picture points (back-left, back-right, front-right, front-left)."""
    top_ = [atz(ix, iy, z1) for ix, iy in corners_px]
    verts = [(p.x, p.y, z0) for p in top_] + [tuple(p) for p in top_]
    faces = [(0, 1, 2, 3), (4, 7, 6, 5), (0, 4, 5, 1), (1, 5, 6, 2), (2, 6, 7, 3), (3, 7, 4, 0)]
    me = bpy.data.meshes.new('slab'); me.from_pydata(verts, [], faces)
    o = link(bpy.data.objects.new('slab', me)); finish(o, m, bevel, smooth=False)
    def on(fx, fy, lift=0.0):        # a point on the top face, fx left to right, fy back to front
        p = (top_[0].lerp(top_[1], fx)).lerp(top_[3].lerp(top_[2], fx), fy); return p + Vector((0, 0, lift))
    return on

def knob(p, r, m=M_SHELL, cap=M_SILVER):
    lathe('knob', [(0, 0), (r, 0), (r * .86, r * 1.5), (0, r * 1.55)], p, m, 24)
    box('tick', (r * .16, r * .9, r * .12), p + Vector((0, -r * .35, r * 1.55)), cap, bevel=0)

# ---------------------------------------------------------------- mixer
on = slab([(678, 499), (938, 499), (952, 603), (660, 603)], 0, .14, M_GUN)
slab([(694, 505), (922, 505), (932, 594), (682, 594)], .14, .146, M_SHELL, .002)
for i in range(4):
    fx = .2 + i * .19
    for j, fy in enumerate((.09, .22, .35, .48)):
        knob(on(fx, fy, .008), .019, M_BRASS if j == 3 else M_SHELL, pr.choice((M_SILVER, M_SILVER, M_LED_A)))
    box('slot', (.012, .17, .004), on(fx, .76, .009), M_RUBBER, bevel=0)
    box('fader', (.052, .030, .034), on(fx, pr.uniform(.66, .86), .026), M_SILVER, bevel=.006)
    box('cue', (.050, .032, .012), on(fx, .595, .012), pr.choice((M_LED_A, M_GUN, M_LED_W)), bevel=.003)
for fx, col in ((.05, M_SHELL), (.93, M_SHELL)):
    for fy in (.1, .25, .42, .58, .74):
        knob(on(fx, fy, .008), .015, col)
for i in range(9):
    for fx in (.108, .853):
        box('meter', (.016, .014, .004), on(fx, .12 + i * .045, .008), M_LED_G if i > 2 else M_LED_A, bevel=0)
box('mini screen', (.15, .10, .004), on(.905, .08, .01), glow('mixer screen', (.2, .5, 1.0), 1.2), bevel=0)
box('cross slot', (.19, .012, .004), on(.5, .94, .009), M_RUBBER, bevel=0)
box('crossfader', (.034, .05, .03), on(.5, .94, .024), M_SILVER, bevel=.005)

# ---------------------------------------------------------------- media players (no maker's marks)
def screen_art(name, hue):
    w, h_ = 480, 170; img = np.zeros((h_, w, 3)) + [.01, .015, .03]
    for x in range(0, w, 3):
        a_ = int(8 + 44 * abs(math.sin(x * .031) * math.sin(x * .011 + 1)) * (.5 + .5 * rng.random()))
        img[85 - a_:85 + a_, x:x + 2] = hue
    img[8:30, 12:200] = [.45, .5, .6]; img[140:160, 12:470] = [.05, .08, .14]; img[140:160, 12:250] = [.1, .45, .9]
    return save_png(name, img)

def player(back_l, back_r, front_r, front_l, jog, name):
    on = slab([back_l, back_r, front_r, front_l], 0, .15, M_SHELL)
    s0, s1, s2, s3 = on(.18, .02, .012), on(.80, .02, .012), on(.82, .30, .012), on(.16, .30, .012)
    lift = Vector((0, 0, .10))
    m = mat(name, (0, 0, 0), .15); nt, b = nodes(m)
    t = nt.nodes.new('ShaderNodeTexImage'); t.image = bpy.data.images.load(screen_art(name, [.15, .55, 1.0]))
    nt.links.new(t.outputs['Color'], b.inputs['Emission Color']); b.inputs['Emission Strength'].default_value = 1.3; EMISSIVE.append(m)
    quad('player screen', [s3, s2, s1 + lift, s0 + lift], m)
    tube('screen frame', [s3, s2, s1 + lift, s0 + lift, s3], .012, M_GUN, smooth=False)
    c = on(*jog); r = (on(1, jog[1]).x - on(0, jog[1]).x) * .25
    lathe('jog rim', [(0, 0), (r, 0), (r, .030), (r * .9, .045), (r * .78, .045), (0, .045)], c, M_SILVER, 120, ribs=80, rib_depth=.018)
    lathe('jog top', [(0, 0), (r * .76, 0), (r * .74, .014), (0, .014)], c + Vector((0, 0, .045)), M_GUN, 96)
    lathe('jog ring', [(r * .36, 0), (r * .44, .004), (r * .46, 0)], c + Vector((0, 0, .061)), M_LED_W, 64)
    lathe('jog label', [(0, .004), (r * .3, .002), (r * .3, 0)], c + Vector((0, 0, .06)), M_SILVER, 64)
    for fx, fy, col in ((.09, .72, M_LED_A), (.09, .90, M_LED_G)):
        p = on(fx, fy, .004)
        lathe('button', [(0, 0), (.040, 0), (.038, .016), (0, .018)], p, M_GUN, 40)
        lathe('button light', [(.041, 0), (.046, .012), (.051, 0)], p, col, 40)
    for i in range(6):
        box('hot cue', (.052, .026, .010), on(.12 + i * .075, .37, .006), LEDS[i % len(LEDS)] if i % 2 else M_GUN, bevel=.003)
    for fx, fy in ((.92, .12), (.92, .24), (.08, .14), (.08, .30), (.92, .42)):
        knob(on(fx, fy, .006), .020)
    box('pitch slot', (.012, .2, .004), on(.93, .74, .008), M_RUBBER, bevel=0)
    box('pitch', (.055, .028, .028), on(.93, .70, .022), M_SILVER, bevel=.005)
    front = on(.5, 1.0, -.075)
    box('front light', (.12, .006, .012), front + Vector((0, -.008, 0)), M_LED_W, bevel=0)

player((925, 484), (1122, 484), (1222, 588), (962, 588), (.52, .66), 'deck b')
player((450, 484), (602, 484), (600, 540), (420, 540), (.3, .7), 'deck a')

# ---------------------------------------------------------------- small controller, far right
on = slab([(1228, 548), (1352, 552), (1400, 636), (1262, 640)], 0, .10, M_SHELL)
for i in range(6):
    for j in range(3):
        knob(on(.08 + i * .16, .14 + j * .2, .006), .016)
    box('pad', (.055, .05, .012), on(.08 + i * .16, .82, .008), LEDS[i] if i % 3 else M_GUN, bevel=.004)

# ---------------------------------------------------------------- laptop on a stand
d_s = 5.86
sc = [at(154, 418, d_s), at(372, 414, d_s), at(368, 281, d_s + .10), at(146, 283, d_s + .10)]   # bl br tr tl
n = (sc[1] - sc[0]).cross(sc[3] - sc[0]).normalized()
n = -n if n.y > 0 else n
ctr = sum(sc, Vector()) / 4
lid_pts = [p + (p - ctr) * .075 for p in sc]
def plate_mesh(name, pts, thick, m):
    verts = [tuple(p) for p in pts] + [tuple(p - thick) for p in pts]
    faces = [(0, 1, 2, 3), (4, 7, 6, 5), (0, 4, 5, 1), (1, 5, 6, 2), (2, 6, 7, 3), (3, 7, 4, 0)]
    me = bpy.data.meshes.new(name); me.from_pydata(verts, [], faces)
    return finish(link(bpy.data.objects.new(name, me)), m, .008, smooth=False)
plate_mesh('laptop lid', [p - n * .004 for p in lid_pts], n * .028, M_SILVER)
plate_mesh('bezel', [p - n * .002 for p in [q + (q - ctr) * .045 for q in sc]], n * .003, M_SHELL)
SCREEN = [p + n * .004 for p in sc]
M_SCREEN = glow('laptop screen', (.04, .07, .12), 1.0)
quad('laptop screen', SCREEN, M_SCREEN)
zk = sc[0].z - .035
on = slab([(152, 424), (374, 420), (432, 466), (190, 484)], zk - .035, zk, M_SILVER)
for row in range(5):
    for col in range(14):
        box('key', (.042, .034, .008), on(.07 + col * .066, .1 + row * .115, .004), M_SHELL, bevel=.002, rot=(0, 0, .02))
box('trackpad', (.3, .09, .004), on(.5, .82, .002), M_GUN, bevel=.002)
for fx, fy in ((.1, .15), (.9, .15), (.1, .9), (.9, .9)):
    p = on(fx, fy, -.04)
    tube('stand leg', [p, Vector((p.x, p.y, 0))], .014, M_SHELL, smooth=False)
for fy in (.15, .9):
    tube('stand bar', [on(.1, fy, -.05), on(.9, fy, -.05)], .016, M_SHELL, smooth=False)
tube('laptop cable', [on(0, .3, -.02), atz(118, 452, .22), atz(120, 520, .02), atz(180, 560, .012), atz(230, 560, .012)], .011, M_SILVER)

# ---------------------------------------------------------------- audio box, record pile
on = slab([(212, 532), (352, 524), (362, 556), (218, 566)], 0, .11, M_SHELL)
for i in range(5):
    p = on(.12 + i * .17, 1.0, -.055)
    orient(lathe('jack', [(0, 0), (.020, 0), (.018, .025), (0, .027)], p, M_GUN, 24), (0, -1, 0))
box('lamp', (.018, .004, .018), on(.93, 1.0, -.03) + Vector((0, -.006, 0)), M_LED_B, bevel=0)

z = 0.0
for i in range(9):
    j = pr.uniform(-5, 5)
    on = slab([(-60 + j, 566), (168 + j, 562), (206 + j, 618), (-40 + j, 640)], z, z + .019, M_CARD if i % 3 else M_PAPER, .003)
    z += .021
pile = on(.56, .42, .006)
M_GROOVE = mat('spare vinyl', (.004, .004, .004), .22, Specular_IOR_Level=.6)
lathe('spare record', [(0, 0), (.30, 0), (.305, .005), (0, .008)], pile, M_GROOVE, 160, ribs=0)
lathe('spare label', [(0, 0), (.085, 0), (0, .002)], pile + Vector((0, 0, .008)), grainy('tan label', (.45, .20, .07), .5, 200, .1), 64)
for k in range(1, 9):
    lathe('groove', [(.10 + k * .022, 0), (.102 + k * .022, .0025), (.104 + k * .022, 0)], pile + Vector((0, 0, .0062)), M_GROOVE, 128)

# ---------------------------------------------------------------- headphones lying on the desk, and cables
def cup(p, axis, r):
    axis = Vector(axis).normalized()
    orient(lathe('cup', [(0, -.07), (r * .7, -.07), (r, -.045), (r, .02), (r * .86, .045), (0, .045)], p, M_SHELL, 64), axis)
    orient(lathe('cushion', [(r * .45, .04), (r * .6, .10), (r * .86, .105), (r * 1.02, .07), (r * .92, .04)], p, M_PAD, 64), axis)
    orient(lathe('cup ring', [(r * .50, -.072), (r * .56, -.082), (r * .62, -.072)], p, M_GUN, 64), axis)

R1 = wl(58, 4.75)
c1, c2 = atz(204, 690, R1 * .92), atz(314, 668, R1 * .9)
cup(c1, (.75, -.6, .28), R1 * .95); cup(c2, (-.55, -.78, .3), R1)
tube('band', [c1 + Vector((-.06, .05, .08)), atz(146, 634, .26), atz(222, 600, .33), atz(330, 610, .26), c2 + Vector((.03, .08, .10))], .040, M_PAD)
R2 = wl(33, 5.05)
c3, c4 = atz(878, 668, R2), atz(938, 662, R2)
cup(c3, (.86, -.45, .2), R2); cup(c4, (-.86, -.45, .2), R2)
tube('band b', [c3 + Vector((0, 0, R2 * .7)), atz(846, 618, .19), atz(904, 594, .27), atz(968, 618, .19), c4 + Vector((0, 0, R2 * .7))], .024, M_PAD)

def coil(a, b, turns, r, thick):
    d_ = (b - a); s = d_.normalized(); u = s.orthogonal().normalized(); v = s.cross(u)
    pts = []
    for i in range(turns * 10 + 1):
        t = i / (turns * 10); ang = 2 * math.pi * turns * t
        pts.append(a + d_ * t + (u * math.cos(ang) + v * math.sin(ang)) * r)
    tube('coil', pts, thick, M_SHELL, smooth=False)
coil(atz(398, 656, .045), atz(634, 678, .045), 26, .032, .011)
tube('lead a', [c2 + Vector((.09, -.02, -.05)), atz(392, 668, .03), atz(398, 656, .045)], .014, M_SHELL)
tube('lead b', [atz(634, 678, .045), atz(676, 640, .014), atz(690, 590, .06), atz(692, 560, .15)], .013, M_SHELL)
tube('lead c', [atz(380, 670, .02), atz(428, 700, .012), atz(440, 780, .012)], .012, M_SHELL)
tube('lead d', [atz(882, 690, .03), atz(905, 735, .012), atz(895, 790, .012)], .010, M_SHELL)

# ---------------------------------------------------------------- gooseneck microphone
foot = atz(1140, 533, .0)
lathe('mic foot', [(0, 0), (.085, 0), (.075, .035), (0, .04)], foot, M_SHELL, 48)
head = at(1082, 385, depth(foot))
tube('gooseneck', [foot + Vector((0, 0, .03)), at(1139, 450, depth(foot)), at(1125, 395, depth(foot)), head], .012, M_SHELL)
orient(lathe('mic head', [(0, -.075), (.032, -.07), (.040, .03), (.030, .065), (0, .075)], head, M_GRILL, 40), (-.85, -.2, .45))

# ---------------------------------------------------------------- light: one dim base, and one set from each side
def L(group, kind, loc, energy, target=None, color=(1, 1, 1), **kw):
    o = light(kind, loc, color, energy, **kw)
    if target is not None: aim(o, target)
    o.visible_camera = False
    GROUPS[group].append(o); return o

L('base', 'AREA', (0, -4.6, 3.2), 14, (0, -.4, 0), (1.0, .62, .55), size=3.5)
L('base', 'AREA', bc + Vector((0, -1.0, -.5)), 9, bc, (1.0, .45, .18), size=.5)
L('base', 'POINT', bc + Vector((0, -.1, -br - .25)), 5, None, (1.0, .38, .1), shadow_soft_size=.2)
L('base', 'AREA', (0, -.2, 2.3), 5, (0, WALL_Y, 1.0), (1.0, .10, .10), size=1.5)
for group, s in (('left', -1), ('right', 1)):
    L(group, 'SPOT', (s * 1.7, -.5, 2.7), 120, (s * 2.1, WALL_Y, 1.5), spot_size=math.radians(100), spot_blend=1.0, shadow_soft_size=.25)
    L(group, 'AREA', (s * 2.6, -1.6, 1.8), 34, (s * .5, -.6, 0), size=.6)
    L(group, 'AREA', (s * 1.2, .32, 1.15), 16, (s * .7, -1.2, 0), shape='RECTANGLE', size=1.2, size_y=.12)
    L(group, 'POINT', (s * 3.2, -.2, 1.2), 22, None, shadow_soft_size=.3)
    L(group, 'AREA', bc + Vector((s * 1.5, -.9, .1)), 16, bc, size=.3)

# ---------------------------------------------------------------- rendering
def emit_strength(on_):
    for m in EMISSIVE:
        b = m.node_tree.nodes['Principled BSDF']
        if 'was' not in m: m['was'] = b.inputs['Emission Strength'].default_value
        b.inputs['Emission Strength'].default_value = m['was'] if on_ else 0.0

def render_all():
    """Called by room.py once the camera exists."""
    vs = scene.view_settings
    vs.view_transform = 'Standard'; vs.look = 'None'; vs.exposure = 0
    cam.dof.aperture_fstop = 1.6
    bg_ = world.node_tree.nodes['Background']; bg_.inputs['Color'].default_value = (.05, .02, .03, 1)
    lights = [o for g in GROUPS.values() for o in g]
    for o in ARM: o.hide_render = not DRAFT
    def only(group):
        for o in lights: o.hide_render = o not in GROUPS[group]
        emit_strength(group == 'base'); bg_.inputs['Strength'].default_value = .5 if group == 'base' else 0
    for group in ('base', 'left', 'right'):
        if os.path.exists(os.path.join(OUT, f'pass_{group}.png')): continue   # resumes an interrupted render
        only(group); render(f'pass_{group}.png')
    if DRAFT: return
    # the tonearm is rendered under the lights the app starts with
    REF = {'left': (1.0, .07, .36), 'right': (1.0, .27, .04)}
    for o in lights: o.hide_render = False
    for g, col in REF.items():
        for o in GROUPS[g]: o.data.color = col
    emit_strength(True); bg_.inputs['Strength'].default_value = .5
    for o in ARM: o.hide_render = True
    render('plate.png')
    layout_arm = arm_frames(finish='disco_post.py')
    for o in ARM: o.hide_render = True

    def whiten(m):
        nt, b = nodes(m)
        for l in list(b.inputs['Base Color'].links): nt.links.remove(l)
        b.inputs['Base Color'].default_value = (.8, .8, .8, 1); b.inputs['Coat Weight'].default_value = 0; b.inputs['Roughness'].default_value = .8
    for m in (M_LABEL, M_CLUB): whiten(m)
    for o in lights: o.data.color = (1, .8, .75)
    cy.samples = 48
    render('light.png')

    def emit(col):
        m = bpy.data.materials.new('matte'); m.use_nodes = True; nt = m.node_tree; nt.nodes.clear()
        e = nt.nodes.new('ShaderNodeEmission'); e.inputs['Color'].default_value = (*col, 1)
        o = nt.nodes.new('ShaderNodeOutputMaterial'); nt.links.new(e.outputs[0], o.inputs[0]); return m
    black, red, green, white = (emit(c) for c in [(0, 0, 0), (1, 0, 0), (0, 1, 0), (1, 1, 1)])
    slots = [(o, i, s.material) for o in scene.collection.objects if o.type in ('MESH', 'CURVE') for i, s in enumerate(o.material_slots)]
    def matte(name, colours, rest):
        for o, i, m in slots: o.material_slots[i].material = colours.get(m, rest)
        render(name)
    bg_.inputs['Strength'].default_value = 0
    for o in lights: o.hide_render = True
    cam.dof.use_dof = False
    cy.samples = 24; cy.use_denoising = False; cy.use_adaptive_sampling = False
    matte('wall.png', {M_CLUB: white}, black)
    matte('front.png', {M_CLUB: black}, white)        # everything the dancers are behind
    matte('mask.png', {M_SCREEN: red, M_LABEL: green}, black)
    wall = Image.open(os.path.join(OUT, 'wall.png')).convert('RGB').getchannel('R')
    Image.merge('RGB', (wall, Image.new('L', wall.size), wall)).save(os.path.join(OUT, 'wall.png'))
    with open(os.path.join(OUT, 'layout.js'), 'w') as f:
        f.write('// Written by render/room.py\nexport default ' + json.dumps({
            'cover': homography([px(p) for p in SCREEN]), 'label': homography([px(p) for p in label_quad]), 'arm': layout_arm}) + ';\n')

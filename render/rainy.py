# "Rainy Midnight Listening Room": the decor, window and lights of the second room. Run through
#   python room.py OUTDIR --theme rainy
# The desk, turntable, tonearm, album sleeve and camera are the same as in the warm room.
# Positions are pixels of the 1672x941 concept picture, so they can be compared with it directly.
from PIL import Image, ImageDraw, ImageFilter

def uv(ix, iy): return ix / 1672 * VIEW_W - PAD, iy / 941 * 300
def wp(ix, iy, y=WALL_Y): return on_wall(*uv(ix, iy), y)
def tp(ix, iy, z=0.0): return on_table(*uv(ix, iy), z)
def at(ix, iy, d):
    u, v = uv(ix, iy); return Vector(((u - 225) * d / F, CAM_Y + d, H - (v - HOR) * d / F))
def wall_len(px_, y=WALL_Y): return px_ / 1672 * VIEW_W * (y - CAM_Y) / F

pr = random.Random(33)

# ---------------------------------------------------------------- the night outside (painted, 2x the concept picture)
def view_art():
    W_, H_ = 827 * 2, 540 * 2
    ox, oy = 598, -20
    y, x = np.mgrid[0:H_, 0:W_]
    ix, iy = x / 2 + ox, y / 2 + oy
    t = np.clip(iy / 520, 0, 1)
    img = np.stack([np.interp(t, [0, .45, 1], c) for c in ([.070, .105, .140], [.115, .150, .175], [.215, .265, .295])], -1)
    cloud = fbm(H_, W_, 4)
    img *= (.62 + .85 * cloud)[..., None]
    d = np.hypot(ix - 1190, iy - 60)
    img += np.exp(-(d / 110) ** 2)[..., None] * np.array([.20, .25, .34])
    moon = np.clip((31 - d) / 2.5, 0, 1)
    img = img * (1 - moon[..., None]) + moon[..., None] * (np.array([.90, .92, .94]) * (.80 + .30 * fbm(H_, W_, 22))[..., None])
    veil = np.clip((fbm(H_, W_, 6) - .48) * 3, 0, 1) * np.exp(-(((iy - 92) / 30) ** 2 + ((ix - 1185) / 120) ** 2))
    img = img * (1 - .85 * veil[..., None]) + .85 * veil[..., None] * np.array([.10, .14, .19])
    pil = Image.fromarray((np.clip(img, 0, 1) * 255).astype(np.uint8))
    dr = ImageDraw.Draw(pil)
    P = lambda a, b: ((a - ox) * 2, (b - oy) * 2)
    def block(x0, x1, top, shade_):
        dr.rectangle([P(x0, top), P(x1, 540)], fill=shade_)
        dr.rectangle([P(x0 + 8, top - 7), P(x0 + 26, top)], fill=shade_)
    for x0, x1, top in ((598, 640, 300), (840, 905, 285), (900, 990, 340), (1010, 1075, 395), (1150, 1200, 330), (1350, 1430, 300)):
        block(x0, x1, top, (19, 27, 38))
    for x0, x1, top in ((620, 732, 268), (728, 852, 296), (868, 945, 312), (1068, 1150, 345), (1192, 1368, 236), (1130, 1196, 396), (960, 1070, 440)):
        block(x0, x1, top, (11, 15, 22))
    for px_, a, b in ((1115, 290, 520), (1220, 210, 250)):
        dr.line([P(px_, a), P(px_, b)], fill=(6, 8, 12), width=8)
    for a, b in (((1000, 310), (1250, 292)), ((1000, 322), (1300, 318)), ((1060, 300), (1200, 345))):
        dr.line([P(*a), P(*b)], fill=(7, 9, 14), width=3)
    for wx in range(1100, 1135, 12): dr.line([P(wx, 300), P(wx, 318)], fill=(7, 9, 14), width=4)
    # faint unlit windows, so the blocks read as buildings
    for _ in range(260):
        a, b = pr.uniform(610, 1420), pr.uniform(300, 500)
        dr.rectangle([P(a, b), P(a + 6, b + 9)], fill=(24, 32, 45))
    lit = Image.new('RGB', pil.size); dl = ImageDraw.Draw(lit)
    def window(a, b, w, h, cols=2, rows=2, k=1.0):
        for i in range(cols):
            for j in range(rows):
                p = P(a + i * (w + 3), b + j * (h + 3))
                dl.rectangle([p, (p[0] + w * 2, p[1] + h * 2)], fill=tuple(int(c * k * pr.uniform(.85, 1)) for c in (255, 168, 72)))
    window(669, 340, 9, 10, 3); window(861, 357, 6, 8); window(862, 428, 6, 7, k=.7)
    window(1237, 281, 9, 10); window(1237, 354, 9, 10); window(1155, 447, 6, 8, k=.65)
    for a, b in ((752, 345), (1297, 465), (780, 470), (1180, 460), (905, 405), (1330, 420)):
        window(a, b, 4, 6, 1, 1, pr.uniform(.35, .7))
    for _ in range(90):   # distant street lights
        a, b = pr.uniform(610, 1420), pr.uniform(470, 505); p = P(a, b)
        dl.ellipse([p, (p[0] + 5, p[1] + 5)], fill=(int(pr.uniform(90, 230)), int(pr.uniform(70, 150)), 60))
    glow = lit.filter(ImageFilter.GaussianBlur(14))
    a = np.asarray(pil.filter(ImageFilter.GaussianBlur(1.6)), np.float32) / 255
    a = 1 - (1 - a) * (1 - .7 * np.asarray(glow, np.float32) / 255)
    core = np.asarray(lit.filter(ImageFilter.GaussianBlur(1.2)), np.float32) / 255
    a = np.where(core.max(-1, keepdims=True) > .05, np.maximum(a, core), a)
    # rain already on the pane: fine beads and far streaks (the moving rain is drawn by the app)
    beads = Image.new('L', pil.size); db = ImageDraw.Draw(beads)
    for _ in range(1700):
        cx, cy = pr.uniform(0, W_), pr.uniform(0, H_) ** 1.0; r = pr.choice((1, 1, 1, 1.5, 2, 2.6))
        db.ellipse([cx - r, cy - r, cx + r, cy + r * 1.25], fill=int(pr.uniform(30, 140)))
    for _ in range(3200):
        cx, cy = pr.uniform(0, W_), pr.uniform(0, H_); ln = pr.uniform(16, 58)
        db.line([(cx, cy), (cx - 1, cy + ln)], fill=int(pr.uniform(22, 72)), width=1)
    b = np.asarray(beads, np.float32)[..., None] / 255
    a = a + b * np.array([.36, .46, .62])
    return save_png('window_view', a)

M_VIEW = bpy.data.materials.new('night'); M_VIEW.use_nodes = True
_nt = M_VIEW.node_tree; _nt.nodes.clear()
_t = _nt.nodes.new('ShaderNodeTexImage'); _t.image = bpy.data.images.load(view_art()); _t.extension = 'EXTEND'
_e = _nt.nodes.new('ShaderNodeEmission'); _e.inputs['Strength'].default_value = 1.35
_o = _nt.nodes.new('ShaderNodeOutputMaterial')
_nt.links.new(_t.outputs['Color'], _e.inputs['Color']); _nt.links.new(_e.outputs[0], _o.inputs[0])

# ---------------------------------------------------------------- window
YV = WALL_Y - .004
quad('night view', [wp(598, 520, YV), wp(1425, 520, YV), wp(1425, -20, YV), wp(598, -20, YV)], M_VIEW)
M_FRAME = grainy('window paint', (.050, .040, .034), .38, 160, .12, Coat_Weight=.2)

def bar(x0, y0, x1, y1, depth, m=M_FRAME, bevel=.008):
    """A wall-mounted bar given by its picture rectangle."""
    y = WALL_Y - depth
    c = (wp(x0, y0, y) + wp(x1, y1, y)) / 2
    return box('bar', (wall_len(x1 - x0, y), depth, wall_len(y1 - y0, y)), c + Vector((0, depth / 2, 0)), m, bevel=bevel)

bar(570, -40, 600, 535, .13); bar(1404, -40, 1428, 535, .13); bar(598, -40, 1406, -14, .11)
bar(598, 505, 1406, 532, .11); bar(596, 530, 1428, 556, .19)               # bottom rail and sill
bar(994, -20, 1020, 508, .085); bar(598, 115, 1406, 143, .09)               # cross bars
for x0, x1 in ((600, 624), (1368, 1404)): bar(x0, -20, x1, 508, .07)
for x0, y0, x1, y1 in ((624, 143, 994, 150), (1020, 143, 1368, 150), (624, 498, 994, 506), (1020, 498, 1368, 506)):
    bar(x0, y0, x1, y1, .035, bevel=.003)
M_PANE = mat('pane', (.9, .95, 1.0), .03, Transmission_Weight=1.0, IOR=1.02, Specular_IOR_Level=.8)
PANES = []
for x0, y0, x1, y1 in ((624, -14, 994, 115), (1020, -14, 1368, 115), (624, 143, 994, 505), (1020, 143, 1368, 505)):
    o = quad('pane', [wp(x0, y1, WALL_Y - .03), wp(x1, y1, WALL_Y - .03), wp(x1, y0, WALL_Y - .03), wp(x0, y0, WALL_Y - .03)], M_PANE)
    o.visible_shadow = False; PANES.append(o)
M_RAIL = wood('rail', (.012, .004, .002), (.055, .017, .006), (.13, .045, .016), 2.0, coat=.4)
box('back rail', (13, .07, .085), Vector((0, WALL_Y - .035, .0425)), M_RAIL, bevel=.008)

# ---------------------------------------------------------------- shelf with books, lantern and a little cactus
SY = WALL_Y - .36
box('shelf', (wall_len(640, SY), .36, wall_len(40, SY)), (wp(230, 130, SY) + Vector((0, .18, 0))), M_RAIL, bevel=.01)
x = -30
cols = [(.018, .020, .022), (.050, .016, .010), (.020, .032, .026), (.012, .016, .034), (.085, .060, .032), (.028, .012, .010)]
while x < 268:
    w = pr.uniform(15, 31); book_top = pr.uniform(-25, 30); y = SY + .08 + pr.uniform(0, .04)
    m = grainy('spine', pr.choice(cols), .5, 220, .2)
    bar_h = 108 - book_top
    c = wp(x + w / 2, book_top + bar_h / 2, y)
    box('shelf book', (wall_len(w - 2, y), .2, wall_len(bar_h, y)), c + Vector((0, .1, 0)), m, bevel=.008)
    for band in (book_top + 12, 108 - 16):
        box('band', (wall_len(w - 4, y), .006, wall_len(3, y)), wp(x + w / 2, band, y - .004), M_BRASS, bevel=0)
    x += w
# cactus in a clay pot, and a glass lantern
base = wp(325, 108, SY + .12)
lathe('cactus pot', [(0, 0), (.085, 0), (.105, .12), (.09, .12), (0, .11)], base, grainy('clay', (.16, .055, .025), .7, 80, .4), 64)
M_CACTUS = grainy('cactus', (.030, .085, .028), .55, 60, .4)
for dx, h_, r in ((0, .28, .055), (-.075, .15, .035), (.072, .19, .036)):
    lathe('cactus', [(0, 0), (r * .8, 0), (r, h_ * .5), (r * .8, h_ * .88), (0, h_)], base + Vector((dx, 0, .1)), M_CACTUS, 120, ribs=18, rib_depth=.12)
lan = wp(437, 108, SY + .12)
cyl('lantern foot', .125, .035, lan, M_BRASS)
cyl('lantern cap', .125, .03, lan + Vector((0, 0, .29)), M_BRASS)
M_FROST = mat('frosted lantern', (.9, .55, .22), .6, Emission_Color=(1.0, .50, .11, 1), Emission_Strength=3.2)
lant = lathe('lantern glass', [(.085, .035), (.112, .09), (.115, .23), (.09, .29)], lan, M_FROST, 96, ribs=16, rib_depth=.05)
lant.visible_shadow = False
for a in range(4):
    an = math.pi / 4 + a * math.pi / 2
    tube('lantern post', [lan + Vector((.122 * math.cos(an), .122 * math.sin(an), .03)), lan + Vector((.122 * math.cos(an), .122 * math.sin(an), .3))], .007, M_BRASS, smooth=False)

# ---------------------------------------------------------------- ivy trailing from the shelf
def leaves(p, size, spread):
    leaf(p + Vector((pr.uniform(-spread, spread), pr.uniform(-.05, .02), pr.uniform(-spread, spread))), size * pr.uniform(.7, 1.25),
         pr.uniform(-.8, .8), pr.uniform(-.8, .35), pr.uniform(-2.6, 2.6), M_LEAF[pr.randrange(3)])
IY = SY - .06
pot = wp(105, 95, SY + .12)
lathe('ivy pot', [(0, -.09), (.09, -.09), (.13, .07), (.11, .07), (0, .06)], pot, grainy('pot', (.05, .035, .025), .6, 90, .3), 64)
for _ in range(120):
    leaves(wp(pr.uniform(40, 185), pr.uniform(70, 145), IY + pr.uniform(0, .08)), .095, .02)
for path in ([(70, 130), (45, 220), (75, 300), (65, 400), (90, 470), (80, 545)], [(110, 140), (135, 230), (175, 300), (150, 380), (165, 460)],
             [(150, 125), (190, 170), (232, 190)], [(95, 150), (100, 260), (120, 330), (105, 430)], [(170, 140), (160, 230), (185, 270)], [(60, 130), (28, 190), (38, 260)]):
    pts = [wp(a, b, IY) for a, b in path]
    tube('vine', pts, .0045, M_STEM)
    for a, b in zip(pts, pts[1:]):
        for i in range(5):
            leaves(a.lerp(b, (i + .5) / 5), .082, .03)

# ---------------------------------------------------------------- stacked books on the desk, left
b0 = tp(112, 638); b0.z = 0
for i, (col, w, dp, rz) in enumerate([((.030, .020, .014), .66, .36, .03), ((.020, .024, .030), .64, .35, -.04), ((.055, .026, .012), .58, .32, .06)]):
    z = i * .075
    box('pages', (w - .02, dp - .02, .055), b0 + Vector((.008, 0, z + .037)), M_PAPER, bevel=.003, rot=(0, 0, rz))
    for dz in (.006, .068):
        box('board', (w, dp, .012), b0 + Vector((0, 0, z + dz)), grainy('cloth', col, .55, 220, .2), bevel=.004, rot=(0, 0, rz))

# ---------------------------------------------------------------- dome desk lamp
lb = tp(1446, 626); lb.z = 0
M_DOME = metal('lamp metal', (.30, .235, .175), .32, .1)
lathe('lamp base', [(0, 0), (.15, 0), (.155, .015), (.14, .03), (.03, .04), (0, .04)], lb, M_DOME, 96)
tube('lamp stem', [lb + Vector((0, 0, .03)), lb + Vector((0, 0, .84))], .018, M_DOME, smooth=False)
R_D = .32
dome = lathe('dome', [(R_D, .0), (R_D * .985, .06), (R_D * .9, .16), (R_D * .72, .25), (R_D * .45, .315), (R_D * .15, .34), (0, .343)], lb + Vector((0, 0, .53)), M_DOME, 128)
dome.rotation_euler = (-.56, 0, 0)
md = dome.modifiers.new('thick', 'SOLIDIFY'); md.thickness = .008
cyl('knob', .022, .04, lb + Vector((0, 0, .87)), M_BLACK)
M_BULB = mat('bulb', (0, 0, 0), .4, Emission_Color=(1.0, .62, .25, 1), Emission_Strength=28.0)
lathe('bulb', [(0, 0), (.05, .015), (.07, .05), (.05, .09), (0, .1)], lb + Vector((0, -.07, .535)), M_BULB, 48)

# ---------------------------------------------------------------- reed diffuser, pencil cup, potted plant
M_GLASSY = mat('bottle', (1.0, .72, .42), .05, Transmission_Weight=1.0, IOR=1.45)
r0 = tp(1446, 648); r0.z = 0
box('diffuser', (.13, .13, .17), r0 + Vector((0, 0, .086)), M_GLASSY, bevel=.03).visible_shadow = False
cyl('neck', .03, .05, r0 + Vector((0, 0, .17)), M_BRASS)
for i in range(7):
    tube('reed', [r0 + Vector((pr.uniform(-.02, .02), 0, .1)), r0 + Vector((pr.uniform(-.15, .15), pr.uniform(-.05, .05), pr.uniform(.45, .58)))], .0045, M_CARD, smooth=False)
c0 = tp(1496, 620); c0.z = 0
lathe('cup', [(0, 0), (.09, 0), (.098, .27), (.084, .27), (0, .02)], c0, M_DOME, 64)
for i in range(6):
    a = c0 + Vector((pr.uniform(-.045, .045), pr.uniform(-.03, .03), .05))
    b = a + Vector((pr.uniform(-.09, .09), pr.uniform(-.04, .04), pr.uniform(.3, .38)))
    tube('pencil', [a, b], .0085, pr.choice((M_BLACK, M_BRASS, M_CARD, M_CHROME)), smooth=False)
q = tp(1573, 643); q.z = 0
lathe('white pot', [(0, 0), (.15, 0), (.165, .02), (.17, .34), (.152, .34), (.14, .30), (0, .30)], q, grainy('ceramic', (.55, .50, .44), .3, 200, .05, Coat_Weight=.4), 96)
for i in range(34):
    a, rr = pr.uniform(0, 2 * math.pi), pr.uniform(.02, .2)
    p = q + Vector((rr * math.cos(a), rr * math.sin(a) * .7, pr.uniform(.36, .66)))
    tube('stalk', [q + Vector((0, 0, .3)), p], .005, M_STEM, smooth=False)
    leaf(p, pr.uniform(.09, .14), pr.uniform(-1.2, 1.2), pr.uniform(-1.3, -.2), pr.uniform(-1.4, 1.4), M_LEAF[1 if i % 2 else 0])

# ---------------------------------------------------------------- tray with a leather notebook and pen
M_LEATHER = grainy('leather', (.030, .013, .007), .42, 130, .5, Coat_Weight=.15)
t0 = tp(1360, 712); t0.z = 0
TW, TD = .93, .5
box('tray', (TW, TD, .025), t0 + Vector((0, 0, .0125)), M_RAIL, bevel=.006)
for sx, sy, ox_, oy_ in ((TW, .03, 0, TD / 2), (TW, .03, 0, -TD / 2), (.03, TD, TW / 2, 0), (.03, TD, -TW / 2, 0)):
    box('lip', (sx, sy, .06), t0 + Vector((ox_, oy_, .03)), M_RAIL, bevel=.008)
box('note pages', (.50, .33, .05), t0 + Vector((-.09, 0, .05)), M_PAPER, bevel=.004, rot=(0, 0, .08))
box('note cover', (.53, .35, .018), t0 + Vector((-.09, 0, .084)), M_LEATHER, bevel=.008, rot=(0, 0, .08))
box('strap', (.17, .045, .012), t0 + Vector((.11, .0, .097)), M_LEATHER, bevel=.004, rot=(0, 0, .08))
cyl('stud', .018, .008, t0 + Vector((.05, -.004, .102)), M_BRASS)
tube('pen', [t0 + Vector((.27, .13, .042)), t0 + Vector((.35, -.15, .042))], .017, M_BLACK, smooth=False)
tube('pen clip', [t0 + Vector((.283, .085, .058)), t0 + Vector((.305, .01, .058))], .004, M_CHROME, smooth=False)

# ---------------------------------------------------------------- out-of-focus foreground: a plant and a chair back
M_DARKLEAF = grainy('near leaf', (.022, .058, .017), .38, 60, .2)
for ix_, iy_, s_ in ((15, 560, .17), (-15, 660, .2), (55, 730, .14), (15, 810, .19), (110, 880, .17), (185, 920, .15), (30, 905, .22), (90, 815, .11), (-20, 870, .2), (230, 955, .14), (55, 620, .1)):
    for k_ in range(3):
        leaf(at(ix_ + pr.uniform(-40, 40), iy_ + pr.uniform(-35, 35), 3.1 + pr.uniform(-.15, .2)), s_ * pr.uniform(.6, .95),
             pr.uniform(-.7, .7), pr.uniform(-.8, .3), pr.uniform(-1.8, 1.8), M_DARKLEAF)
tube('near stem', [at(-30, 990, 3.1), at(40, 760, 3.15), at(30, 560, 3.2)], .012, M_DARKLEAF)
M_CHAIR = grainy('chair', (.006, .005, .005), .38, 120, .3)
tube('chair back', [at(775, 975, 2.9), at(835, 893, 2.9), at(950, 866, 2.9), at(1150, 866, 2.9), at(1290, 890, 2.9), at(1340, 975, 2.9)], .045, M_CHAIR)
box('chair pad', (1.28 * 2.9 / 3, .06, .2), at(1057, 955, 2.92), M_CHAIR, bevel=.03)

# ---------------------------------------------------------------- night lighting
lamp = light('POINT', lb + Vector((0, 0, .53)), (1.0, .55, .17), 48, shadow_soft_size=.06); lamp.visible_camera = False
spill_up = light('POINT', lb + Vector((0, -.25, .5)), (1.0, .55, .18), 9, shadow_soft_size=.2); spill_up.visible_camera = False
glowl = light('POINT', lan + Vector((0, -.16, .16)), (1.0, .48, .10), 9, shadow_soft_size=.11); glowl.visible_camera = False
ivy_key = light('POINT', Vector((wp(235, 265).x, WALL_Y - .34, wp(235, 265).z)), (1.0, .42, .08), 8, shadow_soft_size=.12); ivy_key.visible_camera = False
behind = Vector((base_sleeve.x - size / 2 + .05, base_sleeve.y + .17, .40))
g_l = light('AREA', behind, (1.0, .40, .08), 13, shape='RECTANGLE', size=.16, size_y=.7)
aim(g_l, behind + Vector((-1.0, .45, -.04))); g_l.visible_camera = False
moonlight = light('AREA', wp(1010, 250, WALL_Y - .2), (.36, .52, 1.0), 9, shape='RECTANGLE', size=2.4, size_y=1.4)
aim(moonlight, moonlight.location + Vector((0, -1, -.45))); moonlight.visible_camera = False; moonlight.visible_glossy = False; moonlight.visible_transmission = False
front = light('AREA', (-.6, -4.2, 3.0), (1.0, .66, .40), 14, size=3.0); aim(front, (0, 0, .4))
top_warm = light('AREA', (1.0, -1.0, 2.9), (1.0, .60, .30), 10, size=1.6); aim(top_warm, (.6, .2, 0))

rim = light('AREA', (-2.4, -3.6, 1.9), (1.0, .55, .22), 6, size=.5); aim(rim, at(100, 760, 3.1))
pool = light('AREA', (lb.x - .45, lb.y - .5, 1.6), (1.0, .60, .24), 8, size=.35); aim(pool, (lb.x - .6, lb.y - .5, 0)); pool.visible_camera = False

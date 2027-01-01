"""Path-traced VinylPlayer room (Blender Cycles, via the `bpy` package).
    python room.py OUTDIR [--width 1800] [--samples 220] [--draft]
Layout is in "reference pixels" (450x300 crop of the reference photo), so it can be compared with the photo directly."""
import bpy, bmesh, math, sys, os, json, random
import numpy as np
from mathutils import Vector, Matrix
from bpy_extras.object_utils import world_to_camera_view

args = sys.argv[1:]
OUT = args[0]
opt = lambda k, d: int(args[args.index(k) + 1]) if k in args else d
WIDTH, SAMPLES, DRAFT = opt('--width', 1800), opt('--samples', 220), '--draft' in args
THEME = args[args.index('--theme') + 1] if '--theme' in args else 'warm'
RAINY = THEME == 'rainy'
DISCO = THEME == 'disco'
shade = None
random.seed(4); rng = np.random.default_rng(4)

F, HOR, H, CAM_Y, WALL_Y = 600.0, -80.0, 2.77, -6.0, 0.5
VIEW_W = 1600 / 3   # 16:9 frame in reference pixels (300 high); the original 450 wide crop sits in the middle
PAD = (VIEW_W - 450) / 2

def on_table(u, v, z=0.0):
    d = F * (H - z) / (v - HOR)
    return Vector(((u - 225) * d / F, CAM_Y + d, z))

def on_wall(u, v, y=WALL_Y):
    d = y - CAM_Y
    return Vector(((u - 225) * d / F, y, H - (v - HOR) * d / F))

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene

# ---------------------------------------------------------------- materials
def mat(name, color=(.8, .8, .8), rough=.5, metal=0.0, **extra):
    m = bpy.data.materials.new(name); m.use_nodes = True
    b = m.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = (*color, 1)
    b.inputs['Roughness'].default_value = rough
    b.inputs['Metallic'].default_value = metal
    for k, v in extra.items():
        b.inputs[k.replace('_', ' ')].default_value = v
    return m

def nodes(m):
    nt = m.node_tree
    return nt, nt.nodes['Principled BSDF']

def noise(nt, coord, scale, detail=8.0, rough=.6, stretch=(1, 1, 1), distortion=0.0):
    mp = nt.nodes.new('ShaderNodeMapping'); mp.inputs['Scale'].default_value = stretch
    nt.links.new(coord, mp.inputs['Vector'])
    n = nt.nodes.new('ShaderNodeTexNoise')
    n.inputs['Scale'].default_value = scale; n.inputs['Detail'].default_value = detail
    n.inputs['Roughness'].default_value = rough; n.inputs['Distortion'].default_value = distortion
    nt.links.new(mp.outputs['Vector'], n.inputs['Vector'])
    return n.outputs['Fac']

def ramp(nt, src, stops):
    r = nt.nodes.new('ShaderNodeValToRGB')
    el = r.color_ramp.elements
    while len(el) < len(stops): el.new(.5)
    for e, (p, c) in zip(el, stops):
        e.position = p; e.color = (*c, 1) if isinstance(c, tuple) else (c, c, c, 1)
    nt.links.new(src, r.inputs['Fac'])
    return r.outputs['Color']

def bump(nt, bsdf, height, strength, distance=.02, prev=None):
    b = nt.nodes.new('ShaderNodeBump')
    b.inputs['Strength'].default_value = strength; b.inputs['Distance'].default_value = distance
    nt.links.new(height, b.inputs['Height'])
    if prev: nt.links.new(prev, b.inputs['Normal'])
    if bsdf: nt.links.new(b.outputs['Normal'], bsdf.inputs['Normal'])
    return b.outputs['Normal']

def obj_coord(nt):
    return nt.nodes.new('ShaderNodeTexCoord').outputs['Object']

def plaster():
    m = mat('plaster', rough=.88); nt, b = nodes(m); c = obj_coord(nt)
    nt.links.new(ramp(nt, noise(nt, c, .9, 9, .65), [(.3, (.47, .355, .255)), (.7, (.56, .43, .31))]), b.inputs['Base Color'])
    n1 = bump(nt, None, noise(nt, c, 38, 6, .62), .35, .012)
    bump(nt, b, noise(nt, c, 5.5, 5, .5), .25, .05, prev=n1)
    return m

def wood(name, dark, mid, light, scale=1.0, coat=.25, rough=(.28, .48)):
    m = mat(name); nt, b = nodes(m); c = obj_coord(nt)
    grain = noise(nt, c, 2.2 * scale, 10, .68, stretch=(.16, 2.6, 2.6), distortion=1.4)
    fine = noise(nt, c, 9 * scale, 6, .7, stretch=(.06, 5, 5), distortion=.3)
    mix = nt.nodes.new('ShaderNodeMath'); mix.operation = 'MULTIPLY_ADD'; mix.inputs[1].default_value = .45
    nt.links.new(fine, mix.inputs[0]); nt.links.new(grain, mix.inputs[2])
    off = nt.nodes.new('ShaderNodeMath'); off.operation = 'SUBTRACT'; off.inputs[1].default_value = .225
    nt.links.new(mix.outputs[0], off.inputs[0])
    nt.links.new(ramp(nt, off.outputs[0], [(.34, dark), (.5, mid), (.68, light)]), b.inputs['Base Color'])
    nt.links.new(ramp(nt, noise(nt, c, 1.6, 8, .7), [(.3, rough[0]), (.7, rough[1])]), b.inputs['Roughness'])
    bump(nt, b, fine, .18, .006)
    b.inputs['Coat Weight'].default_value = coat; b.inputs['Coat Roughness'].default_value = .16
    return m

def metal(name, color, rough, wear=.12):
    m = mat(name, color, rough, 1.0); nt, b = nodes(m); c = obj_coord(nt)
    nt.links.new(ramp(nt, noise(nt, c, 14, 8, .72), [(.3, max(rough - wear * .5, .03)), (.72, rough + wear)]), b.inputs['Roughness'])
    bump(nt, b, noise(nt, c, 160, 3), .04, .003)
    return m

def grainy(name, color, rough, scale=90, strength=.2, **kw):
    m = mat(name, color, rough, **kw); nt, b = nodes(m)
    bump(nt, b, noise(nt, obj_coord(nt), scale, 5), strength, .006)
    return m

def image_mat(name, path, rough=.45, coat=0.0):
    m = mat(name, rough=rough); nt, b = nodes(m)
    t = nt.nodes.new('ShaderNodeTexImage'); t.image = bpy.data.images.load(path)
    nt.links.new(t.outputs['Color'], b.inputs['Base Color'])
    bump(nt, b, noise(nt, obj_coord(nt), 120, 4), .08, .004)
    b.inputs['Coat Weight'].default_value = coat; b.inputs['Coat Roughness'].default_value = .12
    return m

M_WALL = plaster()
M_TABLE = wood('table', (.022, .004, .002), (.11, .020, .006), (.24, .056, .014), coat=.35)
M_WALNUT = wood('walnut', (.016, .007, .003), (.06, .024, .01), (.135, .058, .022), 1.6, coat=.2)
M_OAK = wood('ledge', (.09, .036, .012), (.23, .105, .036), (.38, .19, .07), 2.0, coat=.15)
M_CREAM = grainy('cream', (.60, .50, .36), .34, 260, .08, Coat_Weight=.2)
M_ALU = metal('aluminium', (.62, .57, .50), .24)
M_CHROME = metal('chrome', (.72, .68, .62), .12, .08)
M_BRASS = metal('brass', (.55, .34, .11), .26, .16)
M_BLACK = grainy('black plastic', (.012, .010, .009), .36, 200, .12)
M_RUBBER = grainy('rubber', (.009, .008, .008), .62, 300, .25)
M_CARD = grainy('card edge', (.16, .12, .09), .7, 140, .35)
M_PAPER = grainy('paper edge', (.62, .54, .40), .82, 40, .5)

# ---------------------------------------------------------------- geometry
def link(o):
    scene.collection.objects.link(o); return o

def finish(o, material, bevel=0.0, seg=3, smooth=True):
    o.data.materials.append(material)
    if smooth:
        for p in o.data.polygons: p.use_smooth = True
    if bevel:
        md = o.modifiers.new('bevel', 'BEVEL'); md.width = bevel; md.segments = seg; md.limit_method = 'ANGLE'
        md.harden_normals = False
    if smooth:
        o.data.set_sharp_from_angle(angle=math.radians(40))
    return o

def box(name, size, loc, material, bevel=.008, rot=(0, 0, 0)):
    bm = bmesh.new(); bmesh.ops.create_cube(bm, size=1)
    bmesh.ops.scale(bm, vec=size, verts=bm.verts)
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    o = link(bpy.data.objects.new(name, me)); o.location = loc; o.rotation_euler = rot
    return finish(o, material, bevel)

def lathe(name, profile, loc, material, steps=96, ribs=0, rib_depth=0.0, bevel=0.0):
    """Revolve (radius, z) pairs; optional vertical ribs modulate the radius (pressed glass)."""
    verts, faces, n = [], [], len(profile)
    for i in range(steps):
        a = 2 * math.pi * i / steps
        k = 1 + rib_depth * abs(math.sin(a * ribs / 2)) if ribs else 1
        verts += [(r * k * math.cos(a), r * k * math.sin(a), z) for r, z in profile]
    for i in range(steps):
        j = (i + 1) % steps
        faces += [(i * n + p, j * n + p, j * n + p + 1, i * n + p + 1) for p in range(n - 1)]
    me = bpy.data.meshes.new(name); me.from_pydata(verts, [], faces)
    o = link(bpy.data.objects.new(name, me)); o.location = loc
    return finish(o, material, bevel)

def cyl(name, r, h, loc, material, bevel=.006, steps=96):
    return lathe(name, [(0, 0), (r, 0), (r, h), (0, h)], loc, material, steps, bevel=bevel)

def tube(name, points, radius, material, smooth=True):
    cu = bpy.data.curves.new(name, 'CURVE'); cu.dimensions = '3D'; cu.bevel_depth = radius
    cu.bevel_resolution = 6; cu.use_fill_caps = True; cu.resolution_u = 24
    s = cu.splines.new('BEZIER' if smooth else 'POLY')
    if smooth:
        s.bezier_points.add(len(points) - 1)
        for p, co in zip(s.bezier_points, points):
            p.co = co; p.handle_left_type = p.handle_right_type = 'AUTO'
    else:
        s.points.add(len(points) - 1)
        for p, co in zip(s.points, points): p.co = (*co, 1)
    o = link(bpy.data.objects.new(name, cu)); o.data.materials.append(material)
    return o

# ---------------------------------------------------------------- painted textures (all original)
def save_png(name, rgb):
    h, w, _ = rgb.shape
    img = bpy.data.images.new(name, w, h, alpha=True)
    a = np.ones((h, w, 4), np.float32); a[..., :3] = np.clip(rgb[::-1], 0, 1)
    img.pixels.foreach_set(a.ravel())
    path = os.path.join(OUT, name + '.png'); img.filepath_raw = path; img.file_format = 'PNG'; img.save()
    return path

def fbm(h, w, base=4, octaves=7):
    out = np.zeros((h, w)); amp = 1
    for o in range(octaves):
        n = base * 2 ** o
        g = rng.random((n + 2, n + 2))
        y, x = np.linspace(0, n, h), np.linspace(0, n, w)
        yi, xi = y.astype(int), x.astype(int); fy, fx = (y - yi)[:, None], (x - xi)[None, :]
        fy, fx = fy * fy * (3 - 2 * fy), fx * fx * (3 - 2 * fx)
        a = g[yi][:, xi]; b = g[yi][:, xi + 1]; c = g[yi + 1][:, xi]; d = g[yi + 1][:, xi + 1]
        out += amp * ((a * (1 - fx) + b * fx) * (1 - fy) + (c * (1 - fx) + d * fx) * fy); amp *= .55
    return (out - out.min()) / (out.max() - out.min())

def cover_art():
    s = 900; y, x = np.mgrid[0:s, 0:s] / s
    n = fbm(s, s, 3); base = np.zeros((s, s, 3)) + [.035, .05, .03]
    light = np.exp(-(((x - .74) / .3) ** 2 + ((y - .34) / .36) ** 2))
    base += light[..., None] * np.array([.62, .68, .22]) * (.55 + .9 * n[..., None])
    fold = np.clip(1 - np.abs((x - .46) + .1 * np.sin(y * 7) + (n - .5) * .25) / .2, 0, 1) * np.clip((y - .18) * 2, 0, 1)
    base *= 1 - .75 * fold[..., None]
    base += (rng.random((s, s, 1)) - .5) * .045
    return save_png('cover_art', base)

def magazine_art():
    """A cream printed cover: a photo block, a masthead bar and rows of 'type'."""
    h, w = 560, 900; img = np.zeros((h, w, 3)) + [.80, .75, .63]
    img *= .93 + .1 * fbm(h, w, 6)[..., None]
    img[46:150, 60:840] = [.10, .08, .07]
    img[190:500, 60:420] = np.stack([fbm(310, 360, 4)] * 3, -1) * [.55, .34, .22] + .05
    for row in range(196, 500, 26):
        x = 470
        while x < 830:
            l = int(rng.integers(20, 90)); img[row:row + 9, x:min(x + l, 840)] = [.16, .13, .11]; x += l + 14
    return save_png('magazine_art', img)

COVER, MAG = cover_art(), magazine_art()

def quad(name, corners, material):
    me = bpy.data.meshes.new(name); me.from_pydata([tuple(c) for c in corners], [], [(0, 1, 2, 3)])
    uv = me.uv_layers.new()
    for li, c in zip(range(4), [(0, 0), (1, 0), (1, 1), (0, 1)]): uv.data[li].uv = c
    me.materials.append(material)
    return link(bpy.data.objects.new(name, me))

# ---------------------------------------------------------------- room
if not DISCO:
    box('wall', (16, .2, 10), (0, WALL_Y + .1, 1.5), M_WALL, bevel=0)
if RAINY:   # darker, polished desk that catches the lamps
    M_TABLE = wood('desk', (.010, .0028, .0012), (.045, .012, .004), (.12, .036, .011), coat=.7, rough=(.16, .3))
if DISCO:
    M_TABLE = wood('booth', (.012, .003, .0015), (.055, .014, .005), (.14, .042, .013), coat=.6, rough=(.2, .34))
box('table', (13, 3.2, .2), (0, WALL_Y - 1.62, -.1), M_TABLE, bevel=.018)

# album sleeve on its ledge (the cover face is re-textured live by the app)
if not DISCO:
    size = 1.1; base = on_table(94, 250)
    base_sleeve = base.copy()
    tilt, yaw = math.radians(-5), math.radians(7)    # turned a little towards the camera
    from mathutils import Euler
    R = Euler((tilt, 0, yaw)).to_matrix()
    turn = Euler((0, 0, yaw))
    box('ledge', (size + .2, .22, .075), base + Vector((0, 0, .0375)), M_OAK, bevel=.012, rot=turn)
    box('ledge lip', (size + .2, .03, .03), base + turn.to_matrix() @ Vector((0, -.085, .088)), M_OAK, bevel=.008, rot=turn)
    foot = base + Vector((0, .0, .076))
    body = box('sleeve', (size, .04, size), foot + R @ Vector((0, 0, size / 2)), M_CARD, bevel=.006, rot=(tilt, 0, yaw))
    cover_corners = [foot + R @ Vector((sx * (size / 2 - .006), -.0215, sz)) for sx, sz in [(-1, .006), (1, .006), (1, size - .006), (-1, size - .006)]]
    M_COVER = image_mat('cover', COVER, .34, .45)
    quad('cover face', cover_corners, M_COVER)

# turntable
BEFORE_DECK = set(scene.collection.objects)
if DISCO:   # silver deck on a black base
    M_WALNUT, M_CREAM = grainy('black base', (.012, .010, .011), .3, 200, .1, Coat_Weight=.3), metal('silver deck', (.48, .44, .43), .3)
tc = on_table(255, 205); tc.z = 0
for dx in (-.55, .55):
    for dy in (-.40, .40):
        cyl('foot', .06, .035, tc + Vector((dx, dy, 0)), M_RUBBER)
box('plinth', (1.40, 1.08, .115), tc + Vector((0, 0, .09)), M_WALNUT, bevel=.022)
box('deck plate', (1.39, 1.07, .04), tc + Vector((0, 0, .168)), M_CREAM, bevel=.014)
DECK = .188
R_REC = .455
MARGIN = (1.07 - 2 * (R_REC + .022)) / 2
rc = Vector((tc.x - 1.39 / 2 + MARGIN + R_REC + .022, tc.y, DECK))
cyl('platter', R_REC + .022, .045, Vector((rc.x, rc.y, DECK)), M_ALU, bevel=.008, steps=160)
for i in range(110):   # strobe dots round the platter edge
    a = 2 * math.pi * i / 110
    cyl('dot', .0055, .004, Vector((rc.x + (R_REC + .021) * math.cos(a), rc.y + (R_REC + .021) * math.sin(a), DECK + .022)), M_BLACK, bevel=0, steps=8)

def vinyl():
    m = mat('vinyl', (.0045, .0042, .004), .2, Specular_IOR_Level=.6)
    nt, b = nodes(m); c = obj_coord(nt)
    ln = nt.nodes.new('ShaderNodeVectorMath'); ln.operation = 'LENGTH'; nt.links.new(c, ln.inputs[0])
    wave = nt.nodes.new('ShaderNodeMath'); wave.operation = 'MULTIPLY'; wave.inputs[1].default_value = 620
    nt.links.new(ln.outputs['Value'], wave.inputs[0])
    sn = nt.nodes.new('ShaderNodeMath'); sn.operation = 'SINE'; nt.links.new(wave.outputs[0], sn.inputs[0])
    bump(nt, b, sn.outputs[0], .22, .003)
    band = nt.nodes.new('ShaderNodeCombineXYZ'); nt.links.new(ln.outputs['Value'], band.inputs['X'])
    nt.links.new(ramp(nt, noise(nt, band.outputs[0], 55, 3), [(.35, .15), (.65, .33)]), b.inputs['Roughness'])
    tg = nt.nodes.new('ShaderNodeTangent'); tg.direction_type = 'RADIAL'; tg.axis = 'Z'
    nt.links.new(tg.outputs['Tangent'], b.inputs['Tangent'])
    b.inputs['Anisotropic'].default_value = .85
    return m
top = DECK + .062
lathe('record', [(0, 0), (R_REC - .006, 0), (R_REC, .006), (R_REC - .006, .012), (.17, .012), (0, .012)], Vector((rc.x, rc.y, top - .012)), vinyl(), 240)
R_LAB = .158
M_LABEL = grainy('label', (.035, .075, .03), .55, 300, .12)
cyl('label', R_LAB, .0016, Vector((rc.x, rc.y, top)), M_LABEL, bevel=0, steps=128)
lathe('spindle', [(0, 0), (.0125, 0), (.0125, .045), (.009, .058), (0, .062)], Vector((rc.x, rc.y, top)), M_CHROME, 40)

# tonearm
pv = Vector((rc.x + .65, rc.y + .24, DECK))
cyl('arm base', .085, .035, pv, M_ALU, bevel=.008)
cyl('arm collar', .06, .03, pv + Vector((0, 0, .035)), M_BLACK)
cyl('arm post', .026, .1, pv + Vector((0, 0, .06)), M_CHROME)
hub = pv + Vector((0, 0, .175))
box('gimbal', (.085, .075, .05), hub, M_ALU, bevel=.014)
tip = Vector((rc.x + .31, rc.y - .17, top + .045))
mid = hub.lerp(tip, .55) + Vector((.045, -.01, .012))
tube('arm', [hub, mid, tip], .0135, M_CHROME)
back = (hub - mid).normalized()
stub = hub + back * .11
tube('arm stub', [hub, stub], .011, M_CHROME, smooth=False)
tube('counterweight', [hub + back * .065, hub + back * .14], .048, M_BLACK, smooth=False)
tube('weight ring', [hub + back * .082, hub + back * .094], .0505, M_ALU, smooth=False)
d = (tip - mid); d.z = 0; d.normalize()
yawa = math.atan2(d.y, d.x)
box('headshell', (.105, .052, .016), tip + d * .035 + Vector((0, 0, -.004)), M_BLACK, bevel=.006, rot=(0, 0, yawa))
box('cartridge', (.06, .044, .026), tip + d * .04 + Vector((0, 0, -.026)), M_ALU, bevel=.005, rot=(0, 0, yawa))
tube('stylus', [tip + d * .058 + Vector((0, 0, -.038)), Vector((*(tip + d * .066).xy, top + .001))], .0024, M_CHROME, smooth=False)
tube('finger lift', [tip + d * .07, tip + d * .085 + Vector((.022, -.02, .012))], .004, M_CHROME)
tube('arm rest', [pv + Vector((-.02, -.14, 0)), pv + Vector((-.02, -.14, .13))], .012, M_CHROME, smooth=False)

# The parts that swing with the needle. They are left out of the room picture and rendered on their own (below),
# so the app can move the arm along the record as the song plays.
ARM_NAMES = ('gimbal', 'arm', 'arm stub', 'counterweight', 'weight ring', 'headshell', 'cartridge', 'stylus', 'finger lift')
ARM = [o for o in scene.collection.objects if o.name in ARM_NAMES]
arm_pivot = link(bpy.data.objects.new('arm pivot', None)); arm_pivot.location = pv
for o in ARM:
    o.parent = arm_pivot; o.matrix_parent_inverse = Matrix.Translation(-pv)

# controls on the deck
k = Vector((tc.x + .46, tc.y - .41, DECK))
lathe('knob', [(0, 0), (.05, 0), (.05, .035), (.045, .043), (0, .045)], k, M_BRASS, 120, ribs=60, rib_depth=.025)
box('knob mark', (.006, .03, .003), k + Vector((0, -.022, .046)), M_BLACK, bevel=0)
led = mat('led', (0, 0, 0), .3, Emission_Color=(1, .42, .08, 1), Emission_Strength=18.0)
l = Vector((tc.x + .33, tc.y - .45, DECK))
cyl('led', .0095, .007, l, led, bevel=.002, steps=24)
for i, u in enumerate((327, 338)):
    p = Vector((tc.x + (.57 if i == 0 else .64), tc.y - .42, DECK))
    cyl('button', .019, .016, p, M_ALU, bevel=.004, steps=40)

DECK_MATRIX = Matrix()
if DISCO:   # move the whole turntable to where the booth wants it, a little smaller
    deck_root = link(bpy.data.objects.new('turntable', None))
    DECK_SCALE = Vector((.86, .74, .86))
    deck_root.scale = DECK_SCALE
    deck_root.location = Vector((-.62, -.56, 0)) - Vector((tc.x * DECK_SCALE.x, tc.y * DECK_SCALE.y, 0))
    for o in set(scene.collection.objects) - BEFORE_DECK - {deck_root}:
        if o.parent is None: o.parent = deck_root
    DECK_MATRIX = Matrix.LocRotScale(deck_root.location, None, DECK_SCALE)

M_LEAF = [grainy(f'leaf{i}', c, .42, 60, .25, Coat_Weight=.25) for i, c in enumerate([(.030, .085, .018), (.055, .125, .022), (.018, .052, .016)])]
M_STEM = grainy('stem', (.055, .06, .018), .6, 80, .2)
M_TERRA = grainy('terracotta', (.21, .075, .032), .7, 70, .5)
M_JUTE = grainy('jute', (.12, .075, .035), .9, 300, .6)

def leaf(p, s, rz, rx, ry, m):
    outline = [(0, 0), (.34, -.12), (.62, .12), (.46, .36), (.56, .58), (.24, .68), (0, 1.05), (-.24, .68), (-.56, .58), (-.46, .36), (-.62, .12), (-.34, -.12)]
    verts = [(0, -.07, .42)] + [(x * .9, .05 * abs(x), z) for x, z in outline]   # cupped around a raised midrib
    faces = [(0, 1 + i, 1 + (i + 1) % len(outline)) for i in range(len(outline))]
    me = bpy.data.meshes.new('leaf'); me.from_pydata([(x * s, y * s, (z - .1) * s) for x, y, z in verts], [], faces)
    o = link(bpy.data.objects.new('leaf', me)); o.location = p; o.rotation_euler = (rx, ry, rz)
    return finish(o, m)

if THEME == 'warm':
    # magazines: page blocks with covers
    for i, (col, w, dp, rz, dx, dy) in enumerate([((.07, .13, .15), .9, .6, .12, .01, .01), ((.42, .31, .17), .87, .57, -.05, -.02, -.01), (None, .83, .54, .075, .015, 0)]):
        c = on_table(389, 224); z = .006 + i * .04
        Rm = Euler((0, 0, rz)).to_matrix(); c = c + Vector((dx, dy, 0))
        box('pages', (w - .014, dp - .012, .032), c + Vector((0, 0, z + .016)), M_PAPER, bevel=.004, rot=(0, 0, rz))
        cm = image_mat('mag cover', MAG, .4, .25) if col is None else grainy('mag', col, .42, 200, .08, Coat_Weight=.25)
        box('back', (w, dp, .004), c + Vector((0, 0, z - .001)), cm, bevel=.0015, rot=(0, 0, rz))
        if col is None:
            quad('mag top', [c + Rm @ Vector((sx * w / 2, sy * dp / 2, 0)) + Vector((0, 0, z + .035)) for sx, sy in [(-1, -1), (1, -1), (1, 1), (-1, 1)]], cm)
        else:
            box('front', (w, dp, .004), c + Vector((0, 0, z + .034)), cm, bevel=.0015, rot=(0, 0, rz))

    txt = bpy.data.curves.new('title', 'FONT'); txt.body = 'LATE NIGHT NOTES'; txt.size = .066; txt.align_x = 'CENTER'; txt.align_y = 'CENTER'
    to = link(bpy.data.objects.new('title', txt)); to.data.materials.append(M_PAPER)
    tp = on_table(389, 224) + Vector((.015, 0, 0))
    to.location = tp + Euler((0, 0, .075)).to_matrix() @ Vector((0, .175, 0)) + Vector((0, 0, .124)); to.rotation_euler = (0, 0, .075)

    # lamp: turned brass base, socket, ribbed glass, coiled filament
    lb = on_table(412, 192); lb.z = 0
    lathe('lamp base', [(0, 0), (.155, 0), (.16, .012), (.158, .03), (.135, .042), (.128, .055), (.075, .082), (.04, .11), (.028, .15),
                        (.028, .215), (.045, .228), (.045, .24), (.03, .25), (.03, .27), (.066, .285), (.072, .36), (.078, .372), (.06, .38), (0, .38)], lb, M_BRASS, 120)
    glass = mat('glass', (1, .80, .42), .035, Transmission_Weight=1.0, IOR=1.46)
    prof = [(.082, .375), (.1, .41), (.17, .49), (.212, .6), (.225, .74), (.213, .88), (.175, .98), (.11, 1.045), (.045, 1.07), (.001, 1.075)]
    shade = lathe('shade', prof, lb, glass, 384, ribs=44, rib_depth=.03)
    sm = shade.modifiers.new('thick', 'SOLIDIFY'); sm.thickness = .007
    shade.visible_shadow = False
    BULB = lb + Vector((0, 0, .66))
    filament = mat('filament', (0, 0, 0), .5, Emission_Color=(1, .48, .09, 1), Emission_Strength=80.0)
    for j, a0 in enumerate((0, math.pi / 2, math.pi, 3 * math.pi / 2)):
        ox, oy = .045 * math.cos(a0 + .6), .045 * math.sin(a0 + .6)
        pts = [lb + Vector((ox + .011 * math.cos(t * 2 * math.pi * 20), oy + .011 * math.sin(t * 2 * math.pi * 20), .53 + .28 * t)) for t in np.linspace(0, 1, 500)]
        f = tube('filament', pts, .0022, filament, smooth=False); f.visible_shadow = False
        tube('lead', [lb + Vector((0, 0, .38)), lb + Vector((ox * .5, oy * .5, .47)), pts[0]], .0022, M_BRASS)
    tube('glass stem', [lb + Vector((0, 0, .38)), lb + Vector((0, 0, .8))], .006, M_BRASS, smooth=False).visible_shadow = False
    cord = [lb + Vector((.11, .04, .012)), lb + Vector((.3, .1, .009)), lb + Vector((.55, -.02, .009)), lb + Vector((.95, .06, .009))]
    tube('cord', cord, .009, M_BLACK)

    # ---------------------------------------------------------------- trailing plant on a hanging pot, over two books
    pr = random.Random(21)
    pot = on_wall(3, 66, .25)
    lathe('pot', [(0, -.11), (.085, -.11), (.105, -.07), (.135, .07), (.148, .075), (.148, .105), (.122, .105), (.115, .08), (0, .08)], pot, M_TERRA, 80, bevel=.006)
    hook = pot + Vector((0, .1, .62))
    cyl('wall peg', .018, .14, hook + Vector((0, 0, -.02)), M_BRASS)
    for a in (math.pi * 1.5, math.pi * .17, math.pi * .83):
        rim = pot + Vector((.147 * math.cos(a), .147 * math.sin(a), .09))
        tube('cord', [hook, rim, pot + Vector((0, 0, -.15))], .0065, M_JUTE, smooth=False)

    def leaves_at(p, size, spread):
        leaf(p + Vector((pr.uniform(-spread, spread), pr.uniform(-.035, .02), pr.uniform(-spread, spread))), size * pr.uniform(.75, 1.2),
             pr.uniform(-.8, .8), pr.uniform(-.7, .35), pr.uniform(-2.6, 2.6), M_LEAF[pr.randrange(3)])
    for _ in range(95):   # crown of the plant
        a, rr = pr.uniform(0, 2 * math.pi), pr.uniform(0, .17)
        leaves_at(pot + Vector((rr * math.cos(a) * 1.25, rr * math.sin(a) * .8 - .02, .13 + pr.uniform(0, .13) * (1 - rr * 3))), .09, .03)
    for j, (dx, length) in enumerate([(-.19, .82), (-.11, 1.15), (-.03, .55), (.07, .98), (.14, .70), (.19, .40), (-.15, .42), (.02, .86)]):
        start = pot + Vector((dx * .7, -.1 - .02 * (j % 3), .1))
        pts = [start, pot + Vector((dx * 1.15, -.17 - .015 * (j % 3), .03))]
        for i in range(1, 6):
            t = i / 5
            pts.append(pot + Vector((dx * 1.2 + pr.uniform(-.045, .045), -.17 + pr.uniform(-.03, .03), .03 - length * t)))
        pts = [Vector((p.x, p.y, max(p.z, .2))) for p in pts]
        tube('vine', pts, .0045, M_STEM)
        for a, b in zip(pts[1:], pts[2:]):
            for i in range(4):
                leaves_at(a.lerp(b, (i + .5) / 4), .072, .032)
    bk = on_table(10, 192); bk.z = 0
    for i, (col, w, dp, rz) in enumerate([((.20, .055, .030), .52, .34, .10), ((.045, .075, .075), .46, .31, -.08)]):
        z = i * .072
        box('book pages', (w - .02, dp - .02, .052), bk + Vector((.008, 0, z + .036)), M_PAPER, bevel=.003, rot=(0, 0, rz))
        for dz in (.006, .066):
            box('book board', (w, dp, .012), bk + Vector((0, 0, z + dz)), grainy('book', col, .55, 220, .2), bevel=.004, rot=(0, 0, rz))

# ---------------------------------------------------------------- sunburst electric guitar on a wall hanger (no brand)
def spline(points, steps=8):
    out, n = [], len(points)
    for i in range(n):
        p0, p1, p2, p3 = (Vector((*points[(i + k - 1) % n], 0)) for k in range(4))
        for s in range(steps):
            t = s / steps
            q = .5 * (2 * p1 + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t + (-p0 + 3 * p1 - 3 * p2 + p3) * t ** 3)
            out.append((q.x, q.y))
    return out

GW = .60                                    # body width; everything below is in body widths
g0 = on_wall(487 if RAINY else 483, 171, WALL_Y - .1)         # bottom of the body, on the centre line
def gpt(x, z, depth=0.0): return g0 + Vector((x * GW, -depth * GW, z * GW))

def slab(name, outline, front, thick, material, bevel=.008, uv_box=None):
    n = len(outline)
    verts = [gpt(x, z, front) for x, z in outline] + [gpt(x, z, front - thick) for x, z in outline]
    faces = [tuple(range(n)), tuple(range(2 * n - 1, n - 1, -1))] + [(i, i + n, (i + 1) % n + n, (i + 1) % n) for i in range(n)]
    me = bpy.data.meshes.new(name); me.from_pydata([tuple(v) for v in verts], [], faces)
    bm = bmesh.new(); bm.from_mesh(me); bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bm.to_mesh(me); bm.free()
    if uv_box:
        x0, x1, z0, z1 = uv_box; uv = me.uv_layers.new()
        for poly in me.polygons:
            for li in poly.loop_indices:
                v = me.vertices[me.loops[li].vertex_index].co
                uv.data[li].uv = (((v.x - g0.x) / GW - x0) / (x1 - x0), ((v.z - g0.z) / GW - z0) / (z1 - z0))
    o = link(bpy.data.objects.new(name, me))
    return finish(o, material, bevel)

BODY = spline([(0, 0), (.24, .02), (.42, .13), (.48, .30), (.44, .47), (.36, .62), (.37, .74), (.45, .88), (.47, 1.00), (.41, 1.05), (.31, .98), (.21, .86),
               (0, .83), (-.13, .90), (-.22, 1.10), (-.33, 1.23), (-.43, 1.22), (-.47, 1.08), (-.43, .90), (-.36, .72), (-.40, .57), (-.50, .37), (-.47, .17), (-.30, .03)])

def sunburst():
    w, h = 400, 520; y, x = np.mgrid[0:h, 0:w]
    x = -.5 + x / (w - 1); z = 1.28 * (1 - y / (h - 1))
    d = np.full((h, w), 9.0)
    for px_, pz in BODY[::2]:
        d = np.minimum(d, np.hypot(x - px_, z - pz))
    stops = [0, .035, .09, .17, .5]
    cols = np.array([[.035, .012, .006], [.06, .018, .007], [.22, .065, .012], [.48, .20, .030], [.60, .28, .045]])
    img = np.stack([np.interp(d, stops, cols[:, i]) for i in range(3)], -1)
    img *= (.86 + .28 * fbm(h, w, 2)[..., None]) * (1 + .09 * np.sin(x * 150 + fbm(h, w, 3) * 14))[..., None]
    return save_png('guitar_art', img)

M_BURST = mat('black lacquer', (.006, .006, .007), .12, Coat_Weight=.8) if RAINY else image_mat('sunburst', sunburst(), .16, .7)
M_GUARD = grainy('pickguard', (.66, .60, .45), .24, 200, .05, Coat_Weight=.4)
M_MAPLE = wood('maple', (.20, .085, .022), (.38, .19, .052), (.55, .31, .10), 3.0, coat=.5, rough=(.16, .3))
M_ROSE = wood('rosewood', (.012, .005, .003), (.035, .015, .007), (.075, .032, .014), 4.0, coat=.1)
slab('guitar body', BODY, .14, .14, M_BURST, .012, uv_box=(-.5, .5, 0, 1.28))
slab('pickguard', spline([(-.02, .22), (.14, .26), (.29, .34), (.30, .47), (.22, .58), (.23, .72), (.32, .85), (.22, .84), (.09, .80), (-.09, .82),
                          (-.20, .99), (-.30, 1.07), (-.31, .90), (-.26, .72), (-.27, .57), (-.33, .42), (-.24, .28)], 5), .152, .014, M_GUARD, .003)
def gbox(name, x, z, w, h, depth, t, m, rz=0.0, bevel=.003):
    return box(name, (w * GW, t * GW, h * GW), gpt(x, z, depth), m, bevel=bevel, rot=(0, rz, 0))
for z, tl in ((.47, -.12), (.62, 0), (.77, 0)):
    gbox('pickup', 0, z, .27, .058, .165, .03, M_CREAM, tl, .006)
    for i in range(6):
        gbox('pole', -.09 + i * .036, z + (i - 2.5) * .036 * tl, .016, .016, .183, .008, M_CHROME)
gbox('bridge plate', 0, .29, .30, .14, .16, .02, M_CHROME)
for i in range(6):
    gbox('saddle', -.088 + i * .0352, .30, .026, .055, .18, .02, M_CHROME)
for x, z in ((.25, .40), (.31, .29), (.34, .18)):
    tube('knob', [gpt(x, z, .15), gpt(x, z, .20)], .033 * GW, M_CREAM, smooth=False)
gbox('switch', .19, .50, .016, .075, .175, .03, M_BLACK, -.5)
# neck, fretboard, frets and dots
TOP = 2.50
def strip(name, z0, z1, w0, w1, front, t, m, bevel=.004):
    return slab(name, [(-w0 / 2, z0), (w0 / 2, z0), (w1 / 2, z1), (-w1 / 2, z1)], front, t, m, bevel)
strip('neck', .80, TOP, .185, .148, .185, .09, M_MAPLE, .012)
strip('fretboard', .84, TOP - .01, .176, .140, .202, .02, M_ROSE)
scale = TOP - .28
for i in range(1, 22):
    z = TOP - scale * (1 - 2 ** (-i / 12))
    if z > .86:
        gbox('fret', 0, z, .17 - .036 * (z - .84) / 1.66, .006, .206, .006, M_CHROME, bevel=.001)
    if i in (3, 5, 7, 9, 12, 15, 17):
        dz = TOP - scale * (1 - 2 ** (-(i - .5) / 12))
        tube('inlay', [gpt(0, dz, .2), gpt(0, dz, .205)], .011 * GW, M_GUARD, smooth=False)
slab('headstock', spline([(-.074, TOP - .03), (.074, TOP - .03), (.078, 2.66), (.13, 2.78), (.15, 2.90), (.10, 2.96), (.02, 2.92), (-.055, 2.80), (-.07, 2.64)], 6), .18, .07, M_MAPLE, .008)
gbox('nut', 0, TOP, .15, .018, .208, .012, M_GUARD)
for i in range(6):
    z = 2.56 + i * .062; px_ = -.035 + i * .017
    tube('post', [gpt(px_, z, .18), gpt(px_, z, .235)], .012 * GW, M_CHROME, smooth=False)
    tube('key shaft', [gpt(px_, z, .14), gpt(-.135 + i * .012, z, .14)], .009 * GW, M_CHROME, smooth=False)
    gbox('key', -.155 + i * .012, z, .042, .04, .14, .025, M_CHROME, bevel=.006)
    xb = -.088 + i * .0352
    tube('string', [gpt(xb, .30, .197), gpt(xb * .72, TOP, .217), gpt(px_, z, .228)], (.0042 - i * .0004) * GW, M_CHROME, smooth=False)
# hanger yoke under the headstock
gbox('hanger plate', 0, 2.40, .17, .17, -.11, .04, M_WALNUT, bevel=.008)
for sx in (-1, 1):
    tube('hanger', [gpt(0, 2.40, -.09), gpt(sx * .12, 2.42, .05), gpt(sx * .11, 2.46, .22)], .018 * GW, M_BLACK)

# ---------------------------------------------------------------- clear dust cover, standing open on its hinges
M_ACRYLIC = None
LID = []
if THEME == 'warm':
    M_ACRYLIC = mat('acrylic', (.93, .96, .97), .02, Transmission_Weight=1.0, IOR=1.49)
    LID_W, LID_D, LID_H, T = 1.38, 1.0, .11, .012
    hinge = Vector((tc.x, tc.y + .475, .19))
    tip_ = math.radians(-2)                     # leaning a hair forward, clear of the wall
    Rl = Euler((tip_, 0, 0)).to_matrix()
    def lid_part(name, size, local, m=M_ACRYLIC):
        o = box(name, size, hinge + Rl @ Vector(local), m, bevel=.004, rot=(tip_, 0, 0))
        o.visible_shadow = False
        return o
    LID = [lid_part('lid top', (LID_W, T, LID_D), (0, LID_H, LID_D / 2)),
           lid_part('lid front', (LID_W, LID_H, T), (0, LID_H / 2, LID_D)),
           lid_part('lid left', (T, LID_H, LID_D), (-LID_W / 2, LID_H / 2, LID_D / 2)),
           lid_part('lid right', (T, LID_H, LID_D), (LID_W / 2, LID_H / 2, LID_D / 2))]
    for sx in (-.45, .45):
        cyl('hinge', .022, .06, hinge + Vector((sx, .005, -.04)), M_CHROME)

# ---------------------------------------------------------------- light
def light(kind, loc, color, energy, **kw):
    l = bpy.data.lights.new(kind, kind); l.color = color; l.energy = energy
    for key, v in kw.items(): setattr(l, key, v)
    o = link(bpy.data.objects.new(kind, l)); o.location = loc
    return o

def aim(o, target):
    o.rotation_euler = (Vector(target) - o.location).to_track_quat('-Z', 'Y').to_euler()

if THEME == 'warm':
    lamp = light('POINT', BULB, (1.0, .46, .075), 50, shadow_soft_size=.075); lamp.visible_camera = False
    key = light('AREA', (-3.0, -3.4, 3.7), (1.0, .72, .50), 52, size=1.5); aim(key, (-.3, 0, .4))
    fill = light('AREA', (2.0, -5.0, 2.2), (.75, .62, .60), 9, size=4.0); aim(fill, (0, 0, .5))
    card_light = light('AREA', (-2.9, -2.6, 1.2), (1.0, .78, .6), 9, size=1.2); aim(card_light, (-1.3, -.1, .6))

    wash = light('AREA', (-2.8, -1.7, 3.1), (1.0, .70, .47), 15, size=1.3); aim(wash, (-1.35, .5, 1.6))
    behind = Vector((base.x - size / 2 + .05, base.y + .17, .40))
    glow_l = light('AREA', behind, (1.0, .31, .03), 42, shape='RECTANGLE', size=.16, size_y=.7)
    aim(glow_l, behind + Vector((-1.0, .45, -.04))); glow_l.visible_camera = False
    # the pool it throws on the wall beside the sleeve
    spill = light('POINT', Vector((base.x - size / 2 - .22, WALL_Y - .2, .42)), (1.0, .31, .03), 26, shadow_soft_size=.16)
    spill.visible_camera = False
world = bpy.data.worlds.new('w'); scene.world = world; world.use_nodes = True
bg = world.node_tree.nodes['Background']; bg.inputs['Color'].default_value = (.16, .085, .05, 1); bg.inputs['Strength'].default_value = .5

if RAINY:
    exec(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'rainy.py')).read())
CLUB = None
if DISCO:
    CLUB = dict(globals())
    exec(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'disco.py')).read(), CLUB)

# ---------------------------------------------------------------- camera and render
cam = bpy.data.cameras.new('cam'); cam.lens = F * 36 / VIEW_W; cam.sensor_width = 36; cam.sensor_fit = 'HORIZONTAL'
cam.shift_y = -(150 - HOR) / VIEW_W
cam.dof.use_dof = True; cam.dof.focus_distance = rc.y - CAM_Y; cam.dof.aperture_fstop = .55
if DISCO: cam.dof.focus_distance = 5.4
co = link(bpy.data.objects.new('cam', cam)); co.location = (0, CAM_Y, H); co.rotation_euler = (math.radians(90), 0, 0); scene.camera = co

scene.render.engine = 'CYCLES'
cy = scene.cycles
cy.device = 'CPU'; cy.samples = SAMPLES; cy.use_adaptive_sampling = True; cy.adaptive_threshold = .02
cy.use_denoising = True; cy.denoiser = 'OPENIMAGEDENOISE'; cy.max_bounces = 10; cy.transmission_bounces = 12
cy.sample_clamp_indirect = 6; cy.filter_width = 1.3
scene.render.resolution_x, scene.render.resolution_y = WIDTH, WIDTH * 9 // 16
scene.render.image_settings.file_format = 'PNG'
scene.view_settings.view_transform = 'AgX'
scene.view_settings.look = 'AgX - Medium High Contrast'
scene.view_settings.exposure = .55 if RAINY else .25
bpy.context.view_layer.update()

def px(p):
    c = world_to_camera_view(scene, co, p)
    return [c.x * VIEW_W - PAD, (1 - c.y) * 300]

def render(name):
    scene.render.filepath = os.path.join(OUT, name); bpy.ops.render.render(write_still=True)

GLASS_ONLY = '--glass-only' in args           # redo just the lid layer, reusing OUT/plate.png and OUT/wall.png
SWING = [float(a) for a in np.linspace(40, 9.5, 12)][:-1]
PLAY = [float(a) for a in np.linspace(9.5, -18.6, 29)]
ARM_ANGLES = SWING + PLAY

def arm_frames(cols=8, finish='post.py'):
    """arm.png: one cell per angle, transparent except where the arm, or its shadow, changes the picture."""
    import subprocess
    from PIL import Image, ImageFilter
    def pose(deg):
        arm_pivot.rotation_euler = (0, 0, math.radians(deg)); bpy.context.view_layer.update()
    pts = []
    for a in ARM_ANGLES:
        pose(a)
        pts += [px(o.matrix_world @ Vector(c)) for o in ARM for c in o.bound_box]
    W_, H_ = WIDTH, WIDTH * 9 // 16
    k = W_ / VIEW_W
    x0, x1 = int((min(p[0] for p in pts) + PAD - 9) * k), int((max(p[0] for p in pts) + PAD + 9) * k)
    y0, y1 = int((min(p[1] for p in pts) - 7) * k), int((max(p[1] for p in pts) + 11) * k)
    finish_ = os.path.join(os.path.dirname(os.path.abspath(__file__)), finish)
    def post(src, dst):
        subprocess.run([sys.executable, finish_, src, dst], check=True)
        return Image.open(dst).convert('RGB').crop((x0, y0, x1, y1))
    plate = Image.open(os.path.join(OUT, 'plate.png')).convert('RGB')
    r = scene.render; r.use_border = True; r.use_crop_to_border = False
    r.border_min_x, r.border_max_x, r.border_min_y, r.border_max_y = x0 / W_, x1 / W_, 1 - y1 / H_, 1 - y0 / H_
    for o in ARM: o.hide_render = False
    base = np.asarray(post(os.path.join(OUT, 'plate.png'), os.path.join(OUT, 'arm_base.png')), np.float32) / 255
    cw, ch, rows = x1 - x0, y1 - y0, -(-len(ARM_ANGLES) // cols)
    atlas = Image.new('RGBA', (cw * cols, ch * rows))
    for i, a in enumerate(ARM_ANGLES):
        pose(a); render('arm_frame.png')
        full = plate.copy()
        inner = (x0 + 1, y0 + 1, x1 - 1, y1 - 1)
        full.paste(Image.open(os.path.join(OUT, 'arm_frame.png')).convert('RGB').crop(inner), inner[:2])
        full.save(os.path.join(OUT, 'arm_full.png'))
        cell = post(os.path.join(OUT, 'arm_full.png'), os.path.join(OUT, 'arm_post.png'))
        diff = np.abs(np.asarray(cell, np.float32) / 255 - base).max(-1)
        soft = Image.fromarray((np.clip(diff, 0, 1) * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(1.2))
        alpha = np.clip((np.asarray(soft, np.float32) / 255 - .018) / .05, 0, 1)
        rgba = cell.convert('RGBA'); rgba.putalpha(Image.fromarray((alpha * 255).astype(np.uint8)))
        atlas.paste(rgba, ((i % cols) * cw, (i // cols) * ch))
    atlas.save(os.path.join(OUT, 'arm.webp'), quality=92, alpha_quality=100, method=6)
    r.use_border = False; pose(0)
    return {'box': [x0 / W_, y0 / H_, cw / W_, ch / H_], 'cols': cols, 'rows': rows, 'angles': ARM_ANGLES, 'swing': len(SWING)}

label_quad = [DECK_MATRIX @ Vector((rc.x + sx * R_LAB, rc.y + sy * R_LAB, top + .0017)) for sx, sy in [(-1, -1), (1, -1), (1, 1), (-1, 1)]]

def homography(dst):
    """Screen (reference px) -> texture uv, for a quad given bottom-left, bottom-right, top-right, top-left."""
    A, b = [], []
    for (x, y), (u, v) in zip(dst, [(0, 1), (1, 1), (1, 0), (0, 0)]):
        A.append([x, y, 1, 0, 0, 0, -u * x, -u * y]); b.append(u)
        A.append([0, 0, 0, x, y, 1, -v * x, -v * y]); b.append(v)
    h = np.append(np.linalg.solve(A, b), 1).reshape(3, 3)
    return [float(v) for v in h.T.ravel()]   # column-major for WebGL

if DISCO:
    for name in ('px', 'render', 'arm_frames', 'homography', 'cy', 'scene', 'world', 'cam', 'label_quad'):
        CLUB[name] = globals()[name]
    CLUB['render_all']()
    sys.exit(0)

if not (GLASS_ONLY or DRAFT):
    for o in ARM: o.hide_render = True
if not GLASS_ONLY: render('plate.png')
if '--plate-only' in args:
    sys.exit(0)
ARM_LAYOUT = None
if not (GLASS_ONLY or DRAFT or '--plate-only' in args):
    ARM_LAYOUT = arm_frames()
    for o in ARM: o.hide_render = True
if DRAFT: sys.exit(0)

# The lid on its own, so the app can lay it back over pictures stuck on the wall behind it:
# noglass.png is the same view without the lid, and the green channel of wall.png marks where the lid is.
from PIL import Image

def emit(col):
    m = bpy.data.materials.new('matte'); m.use_nodes = True; nt = m.node_tree; nt.nodes.clear()
    e = nt.nodes.new('ShaderNodeEmission'); e.inputs['Color'].default_value = (*col, 1)
    o = nt.nodes.new('ShaderNodeOutputMaterial'); nt.links.new(e.outputs[0], o.inputs[0]); return m

def noglass():
    pts = [px(o.matrix_world @ Vector(c)) for o in LID for c in o.bound_box]
    x0, x1 = (min(p[0] for p in pts) + PAD) / VIEW_W - .01, (max(p[0] for p in pts) + PAD) / VIEW_W + .01
    y0, y1 = min(p[1] for p in pts) / 300 - .01, max(p[1] for p in pts) / 300 + .01     # from the top
    r = scene.render; r.use_border = True; r.use_crop_to_border = False
    r.border_min_x, r.border_max_x, r.border_min_y, r.border_max_y = x0, x1, 1 - y1, 1 - y0
    for o in LID: o.hide_render = True
    render('noglass.png')
    for o in LID: o.hide_render = False
    r.use_border = False
    full = Image.open(os.path.join(OUT, 'plate.png')).convert('RGB'); w, h = full.size
    box_ = (int(x0 * w) + 2, int(y0 * h) + 2, int(x1 * w) - 2, int(y1 * h) - 2)
    full.paste(Image.open(os.path.join(OUT, 'noglass.png')).convert('RGB').crop(box_), box_[:2])
    full.save(os.path.join(OUT, 'noglass.png'))

def lid_matte():
    black, white = emit((0, 0, 0)), emit((1, 1, 1))
    keep = [(o, i, s.material) for o in scene.collection.objects if o.type in ('MESH', 'CURVE') for i, s in enumerate(o.material_slots)]
    for o, i, m in keep: o.material_slots[i].material = white if m == M_ACRYLIC else black
    lights = [o for o in scene.collection.objects if o.type == 'LIGHT']
    for o in lights: o.hide_render = True
    bg_ = world.node_tree.nodes['Background'].inputs['Strength']; was = bg_.default_value; bg_.default_value = 0
    view = (scene.view_settings.view_transform, scene.view_settings.look, scene.view_settings.exposure)
    scene.view_settings.view_transform = 'Standard'; scene.view_settings.look = 'None'; scene.view_settings.exposure = 0
    samples = (cy.samples, cy.use_denoising, cy.use_adaptive_sampling)
    cy.samples = 24; cy.use_denoising = False; cy.use_adaptive_sampling = False
    render('lid.png')
    for o, i, m in keep: o.material_slots[i].material = m
    for o in lights: o.hide_render = False
    bg_.default_value = was
    scene.view_settings.view_transform, scene.view_settings.look, scene.view_settings.exposure = view
    cy.samples, cy.use_denoising, cy.use_adaptive_sampling = samples

def add_lid_to_wall_matte():
    path = os.path.join(OUT, 'wall.png')
    wall = Image.open(path).convert('RGB').getchannel('R')
    lid = Image.open(os.path.join(OUT, 'lid.png')).convert('RGB').getchannel('R')
    Image.merge('RGB', (wall, lid, wall)).save(path)

if LID:
    noglass(); lid_matte()
if GLASS_ONLY:
    add_lid_to_wall_matte(); sys.exit(0)

# Pass 2: how much light falls on the surfaces the app draws on (cover, label, wall), rendered white.
def whiten(m):
    nt, b = nodes(m)
    for l in list(b.inputs['Base Color'].links): nt.links.remove(l)
    b.inputs['Base Color'].default_value = (.8, .8, .8, 1); b.inputs['Coat Weight'].default_value = 0
    b.inputs['Roughness'].default_value = .8
for m in (M_COVER, M_LABEL, M_WALL): whiten(m)
for o in LID: o.hide_render = True
cy.samples = max(48, SAMPLES // 3)
scene.view_settings.view_transform = 'Standard'; scene.view_settings.look = 'None'; scene.view_settings.exposure = 0
render('light.png')

# Pass 3: mattes. mask: red = visible cover, green = label. wall: white where bare wall shows.
black, red, green, white = (emit(c) for c in [(0, 0, 0), (1, 0, 0), (0, 1, 0), (1, 1, 1)])
slots = [(o, i, s.material) for o in scene.collection.objects if o.type in ('MESH', 'CURVE') for i, s in enumerate(o.material_slots)]
def matte(name, colours):
    for o, i, m in slots: o.material_slots[i].material = colours.get(m, black)
    render(name)
world.node_tree.nodes['Background'].inputs['Strength'].default_value = 0
for o in scene.collection.objects:
    if o.type == 'LIGHT': o.hide_render = True
cy.samples = 24; cy.use_denoising = False; cy.use_adaptive_sampling = False
matte('wall.png', {M_WALL: white})          # the lamp shade stays in front of things stuck on the wall
if RAINY:
    for o in PANES: o.hide_render = True
    matte('window.png', {M_VIEW: white})    # where rain is animated
if shade: shade.hide_render = True
matte('mask.png', {M_COVER: red, M_LABEL: green})
if LID:
    add_lid_to_wall_matte()
else:                                       # no lid in this room: leave the lid channel empty
    wall = Image.open(os.path.join(OUT, 'wall.png')).convert('RGB').getchannel('R')
    Image.merge('RGB', (wall, Image.new('L', wall.size), wall)).save(os.path.join(OUT, 'wall.png'))

with open(os.path.join(OUT, 'layout.js'), 'w') as f:
    f.write('// Written by render/room.py\nexport default ' + json.dumps({
        'cover': homography([px(p) for p in cover_corners]), 'label': homography([px(p) for p in label_quad]),
        'arm': ARM_LAYOUT}) + ';\n')

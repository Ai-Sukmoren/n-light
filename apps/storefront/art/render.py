"""
N-light brand renders (Blender 5.x, Cycles). Every object is built here from primitives, so the
images are original and contain no third-party packaging, labels or logos.

  blender -b -P art/render.py -- <shot> <out.jpg> [samples]

Shots: hero-wide, hero-tall, cat-fnb, cat-accessories, cat-merch, ritual, store
"""
import bpy, bmesh, math, random, sys
from mathutils import Vector

args = sys.argv[sys.argv.index("--") + 1:]
SHOT, OUT = args[0], args[1]
SAMPLES = int(args[2]) if len(args) > 2 else 256
PERCENT = int(args[3]) if len(args) > 3 else 100
random.seed(7)

FOREST, IVORY, SAGE, CHARCOAL, CHAMPAGNE = "#193D2D", "#F7F4EC", "#A8B5A2", "#202420", "#C5AE80"


def rgb(h, a=1.0):
    h = h.lstrip("#")
    c = [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    lin = [x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4 for x in c]
    return (*lin, a)


# ---------- scene ----------
bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene
sc.render.engine = "CYCLES"
prefs = bpy.context.preferences.addons["cycles"].preferences
for kind in ("OPTIX", "CUDA"):
    try:
        prefs.compute_device_type = kind
        prefs.get_devices()
        if any(d.type == kind for d in prefs.devices):
            for d in prefs.devices:
                d.use = True
            sc.cycles.device = "GPU"
            break
    except Exception:
        pass
sc.cycles.samples = SAMPLES
sc.cycles.use_denoising = True
sc.cycles.max_bounces = 16
sc.cycles.transmission_bounces = 16
sc.cycles.caustics_reflective = False
sc.cycles.caustics_refractive = True
sc.cycles.blur_glossy = 0.6
sc.view_settings.view_transform = "AgX"
try:
    sc.view_settings.look = "AgX - Medium High Contrast"
except Exception:
    pass
sc.render.image_settings.file_format = "JPEG"
sc.render.image_settings.quality = 92
sc.render.film_transparent = False

world = bpy.data.worlds.new("w")
sc.world = world
world.use_nodes = True
bg = world.node_tree.nodes["Background"]
bg.inputs[0].default_value = rgb("#F3EEE2")
bg.inputs[1].default_value = 0.75


# ---------- materials ----------
def mat(name, color, rough=0.5, metal=0.0, **extra):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    p = m.node_tree.nodes["Principled BSDF"]
    p.inputs["Base Color"].default_value = rgb(color)
    p.inputs["Roughness"].default_value = rough
    p.inputs["Metallic"].default_value = metal
    for k, v in extra.items():
        if k in p.inputs:
            p.inputs[k].default_value = v
    return m


def textured(name, color_a, color_b, rough, scale, bump=0.15, kind="noise"):
    m = mat(name, color_a, rough)
    nt = m.node_tree
    p = nt.nodes["Principled BSDF"]
    if kind == "wave":
        t = nt.nodes.new("ShaderNodeTexWave")
        t.inputs["Scale"].default_value = scale
        t.inputs["Distortion"].default_value = 6
        t.inputs["Detail"].default_value = 4
    else:
        t = nt.nodes.new("ShaderNodeTexNoise")
        t.inputs["Scale"].default_value = scale
        t.inputs["Detail"].default_value = 12
    ramp = nt.nodes.new("ShaderNodeValToRGB")
    ramp.color_ramp.elements[0].color = rgb(color_a)
    ramp.color_ramp.elements[1].color = rgb(color_b)
    nt.links.new(t.outputs["Fac"], ramp.inputs["Fac"])
    nt.links.new(ramp.outputs["Color"], p.inputs["Base Color"])
    b = nt.nodes.new("ShaderNodeBump")
    b.inputs["Strength"].default_value = bump
    nt.links.new(t.outputs["Fac"], b.inputs["Height"])
    nt.links.new(b.outputs["Normal"], p.inputs["Normal"])
    return m


def glass(name, tint, density):
    """Clear glass whose colour comes from absorption inside the volume, like real tinted glass."""
    m = mat(name, "#FFFFFF", 0.02, 0, **{"Transmission Weight": 1.0, "IOR": 1.5, "Coat Weight": 0.0})
    nt = m.node_tree
    va = nt.nodes.new("ShaderNodeVolumeAbsorption")
    va.inputs["Color"].default_value = rgb(tint)
    va.inputs["Density"].default_value = density
    nt.links.new(va.outputs[0], nt.nodes["Material Output"].inputs["Volume"])
    return m


def liquid(name, tint, density):
    m = mat(name, "#FFFFFF", 0.0, 0, **{"Transmission Weight": 1.0, "IOR": 1.33})
    nt = m.node_tree
    va = nt.nodes.new("ShaderNodeVolumeAbsorption")
    va.inputs["Color"].default_value = rgb(tint)
    va.inputs["Density"].default_value = density
    nt.links.new(va.outputs[0], nt.nodes["Material Output"].inputs["Volume"])
    return m


M = {
    "plaster": textured("plaster", "#F1EBDE", "#E9E1D1", 0.92, 6, 0.05),
    "travertine": textured("travertine", "#E8DDC9", "#D8CAB0", 0.75, 3.5, 0.35),
    "oak": textured("oak", "#C9A57A", "#A98458", 0.55, 2.2, 0.08, "wave"),
    "champagne": mat("champagne", CHAMPAGNE, 0.32, 1.0),
    "sage": mat("sage", SAGE, 0.55),
    "forest": mat("forest", FOREST, 0.45),
    "ivory": mat("ivory", "#F4EFE4", 0.6),
    "charcoal": mat("charcoal", CHARCOAL, 0.5),
    "emerald": glass("emerald", "#139463", 3.4),
    "clearglass": glass("clearglass", "#DDEBE2", 0.15),
    "amberglass": glass("amberglass", "#9B5A1E", 2.2),
    "tea": liquid("tea", "#B0702A", 3.0),
    "leaf": mat("leaf", "#8E9E86", 0.6, **{"Subsurface Weight": 0.15}),
    "stem": mat("stem", "#7B6A52", 0.7),
    "cotton_forest": textured("cotton_forest", "#1E4433", "#183828", 0.95, 80, 0.25),
    "cotton_ivory": textured("cotton_ivory", "#EFE9DC", "#E3DBCB", 0.95, 80, 0.25),
    "aluminium": mat("aluminium", "#C9CCC6", 0.28, 1.0),
    "glow": None,
}


def obj(name, mesh_fn, material, loc=(0, 0, 0), rot=(0, 0, 0), scale=(1, 1, 1), smooth=True, bevel=0.0, subsurf=0):
    mesh_fn()
    o = bpy.context.active_object
    o.name = name
    o.location = loc
    o.rotation_euler = rot
    o.scale = scale
    if material:
        o.data.materials.append(material)
    if bevel:
        mod = o.modifiers.new("bevel", "BEVEL")
        mod.width = bevel
        mod.segments = 6
        mod.limit_method = "ANGLE"
    if subsurf:
        o.modifiers.new("sub", "SUBSURF").levels = subsurf
    if smooth:
        try:
            bpy.ops.object.shade_smooth_by_angle()
        except Exception:
            bpy.ops.object.shade_smooth()
    return o


def cyl(name, r, h, material, loc, bevel=0.02, verts=96):
    return obj(name, lambda: bpy.ops.mesh.primitive_cylinder_add(vertices=verts, radius=r, depth=h), material,
               (loc[0], loc[1], loc[2] + h / 2), bevel=bevel)


def sphere(name, r, material, loc, scale=(1, 1, 1)):
    return obj(name, lambda: bpy.ops.mesh.primitive_uv_sphere_add(radius=r, segments=64, ring_count=32), material, loc, scale=scale)


def box(name, size, material, loc, rot=(0, 0, 0), bevel=0.02):
    return obj(name, lambda: bpy.ops.mesh.primitive_cube_add(size=1), material, loc, rot, size, bevel=bevel)


# ---------- the N (same outline as the web sculpture) ----------
def letter_n(height=2.4, depth=0.5, material=None, loc=(0, 0, 0), rot_z=-0.32):
    W, H, s, k = 2.7, 2.4, 0.56, 0.82
    pts = [(0, 0), (s, 0), (s, H - k), (W - s, 0), (W, 0), (W, H), (W - s, H), (W - s, k), (s, H), (0, H)]
    cu = bpy.data.curves.new("N", "CURVE")
    cu.dimensions = "2D"
    cu.fill_mode = "BOTH"
    cu.extrude = depth / 2
    cu.bevel_depth = 0.16
    cu.bevel_resolution = 8
    cu.offset = -0.16
    sp = cu.splines.new("POLY")
    sp.points.add(len(pts) - 1)
    for i, (x, y) in enumerate(pts):
        sp.points[i].co = (x - W / 2, y, 0, 1)
    sp.use_cyclic_u = True
    o = bpy.data.objects.new("N", cu)
    bpy.context.collection.objects.link(o)
    f = height / H
    o.scale = (f, f, f)
    o.rotation_euler = (math.pi / 2, 0, rot_z)
    o.location = (loc[0], loc[1], loc[2] - 0.005)
    o.data.materials.append(material or M["emerald"])
    return o


# ---------- set pieces ----------
def cyclorama(width=30, depth=16, height=12, radius=3.0, material=None):
    """Seamless floor-to-wall backdrop with no horizon line."""
    bm = bmesh.new()
    prof = [(-depth, 0.0)] + [(radius * math.sin(i / 24 * math.pi / 2), radius - radius * math.cos(i / 24 * math.pi / 2)) for i in range(25)] + [(radius, height)]
    rows = []
    for x in (-width / 2, width / 2):
        rows.append([bm.verts.new((x, y + 3, z)) for y, z in prof])
    for i in range(len(prof) - 1):
        bm.faces.new((rows[0][i], rows[0][i + 1], rows[1][i + 1], rows[1][i]))
    me = bpy.data.meshes.new("cyc")
    bm.to_mesh(me)
    o = bpy.data.objects.new("cyc", me)
    bpy.context.collection.objects.link(o)
    o.data.materials.append(material or M["plaster"])
    for p in o.data.polygons:
        p.use_smooth = True
    return o


def hide_from_camera(o):
    o.visible_camera = False
    o.visible_glossy = False
    o.visible_transmission = False


def leaf_gobo(center, count=70, spread=(3.0, 2.2), seed=3, size=0.34):
    """Branches of leaves between the sun and the set: they only cast the dappled shadow."""
    rnd = random.Random(seed)
    for i in range(count):
        x = center[0] + rnd.uniform(-spread[0], spread[0])
        z = center[2] + rnd.uniform(-spread[1], spread[1])
        y = center[1] + rnd.uniform(-0.6, 0.6)
        o = obj(f"gobo{i}", lambda: bpy.ops.mesh.primitive_uv_sphere_add(radius=1, segments=16, ring_count=8), M["leaf"],
                (x, y, z), (rnd.uniform(0, 3), rnd.uniform(0, 3), rnd.uniform(0, 3)),
                (size * rnd.uniform(0.6, 1.3), size * 0.42, 0.02), smooth=False)
        hide_from_camera(o)
    for i in range(10):
        a = (center[0] + rnd.uniform(-spread[0], spread[0]), center[1], center[2] + rnd.uniform(-spread[1], spread[1]))
        o = obj(f"twig{i}", lambda: bpy.ops.mesh.primitive_cylinder_add(radius=0.025, depth=rnd.uniform(1.5, 3.5), vertices=8), M["stem"],
                a, (rnd.uniform(0, 3), rnd.uniform(0, 3), 0), smooth=False)
        hide_from_camera(o)


def eucalyptus(base, height=1.6, seed=5, leaves=22, lean=0.12):
    """A dried eucalyptus stem: a thin bent stalk with paired round leaves."""
    rnd = random.Random(seed)
    cu = bpy.data.curves.new("stalk", "CURVE")
    cu.dimensions = "3D"
    cu.bevel_depth = 0.012
    sp = cu.splines.new("BEZIER")
    sp.bezier_points.add(2)
    pts = [Vector(base), Vector((base[0] + lean * 0.4, base[1], base[2] + height * 0.55)), Vector((base[0] + lean, base[1] + 0.05, base[2] + height))]
    for bp, p in zip(sp.bezier_points, pts):
        bp.co = p
        bp.handle_left_type = bp.handle_right_type = "AUTO"
    o = bpy.data.objects.new("stalk", cu)
    bpy.context.collection.objects.link(o)
    o.data.materials.append(M["stem"])
    for i in range(leaves):
        t = 0.25 + 0.75 * i / leaves
        p = pts[0].lerp(pts[1], min(1, t * 2)) if t < 0.5 else pts[1].lerp(pts[2], (t - 0.5) * 2)
        side = 1 if i % 2 else -1
        r = 0.07 * (1.2 - t * 0.6)
        obj(f"euc{i}", lambda: bpy.ops.mesh.primitive_uv_sphere_add(radius=1, segments=24, ring_count=12), M["leaf"],
            (p.x + side * r * 1.1, p.y + rnd.uniform(-0.03, 0.03), p.z), (rnd.uniform(-0.4, 0.4), side * 0.5, rnd.uniform(0, 3)),
            (r, r * 0.95, 0.006))


def vase(loc, h=0.55, r=0.2, material=None):
    def build():
        bpy.ops.mesh.primitive_uv_sphere_add(radius=1, segments=64, ring_count=32)
    o = obj("vase", build, material or M["sage"], (loc[0], loc[1], loc[2] + h * 0.45), scale=(r, r, h * 0.5))
    neck = cyl("neck", r * 0.35, h * 0.35, material or M["sage"], (loc[0], loc[1], loc[2] + h * 0.7), 0.01)
    return o


def bottle(loc, h=0.9, r=0.16, material=None, fill=None, cap=None):
    """Plain glass bottle (no label)."""
    body = cyl("bottle", r, h * 0.68, material or M["clearglass"], loc, 0.05)
    shoulder = obj("shoulder", lambda: bpy.ops.mesh.primitive_cone_add(vertices=96, radius1=r, radius2=r * 0.36, depth=h * 0.18),
                   material or M["clearglass"], (loc[0], loc[1], loc[2] + h * 0.68 + h * 0.09))
    neck = cyl("neck", r * 0.36, h * 0.14, material or M["clearglass"], (loc[0], loc[1], loc[2] + h * 0.86), 0.01)
    if cap:
        cyl("cap", r * 0.4, h * 0.07, cap, (loc[0], loc[1], loc[2] + h * 0.97), 0.01)
    if fill:
        cyl("fill", r * 0.93, h * 0.55, fill, (loc[0], loc[1], loc[2] + 0.02), 0.03)
    return body


def can(loc, h=0.62, r=0.17, paint=None):
    """Plain aluminium can, painted, no artwork."""
    body = cyl("can", r, h, paint or M["sage"], loc, 0.03)
    cyl("lid", r * 0.92, 0.03, M["aluminium"], (loc[0], loc[1], loc[2] + h), 0.01)
    return body


def cup(loc, r=0.22, h=0.26, material=None):
    o = cyl("cup", r, h, material or M["ivory"], loc, 0.03)
    s = o.modifiers.new("hollow", "SOLIDIFY")
    return o


def folded_tee(loc, size=(1.3, 0.95, 0.12), material=None, rot=0.0):
    o = box("tee", size, material or M["cotton_forest"], (loc[0], loc[1], loc[2] + size[2] / 2), (0, 0, rot), bevel=0.05)
    o.modifiers["bevel"].segments = 8
    return o


def lights(sun_dir=(0.9, 0.0, 0.55), sun_power=4.2, sun_angle=2.0, fill=180, fill_loc=(4, -6, 5)):
    sun = bpy.data.lights.new("sun", "SUN")
    sun.energy = sun_power
    sun.angle = math.radians(sun_angle)
    sun.color = (1.0, 0.86, 0.68)
    so = bpy.data.objects.new("sun", sun)
    bpy.context.collection.objects.link(so)
    so.rotation_euler = Vector(sun_dir).to_track_quat("Z", "Y").to_euler()
    a = bpy.data.lights.new("fill", "AREA")
    a.energy = fill
    a.size = 6
    a.color = (0.93, 0.96, 1.0)
    ao = bpy.data.objects.new("fill", a)
    bpy.context.collection.objects.link(ao)
    ao.location = fill_loc
    ao.rotation_euler = (Vector((0, 0, 1)) - Vector(fill_loc)).to_track_quat("-Z", "Y").to_euler()
    return so


def camera(loc, target, lens=50, res=(1600, 1200), dof=None):
    cam = bpy.data.cameras.new("cam")
    cam.lens = lens
    co = bpy.data.objects.new("cam", cam)
    bpy.context.collection.objects.link(co)
    co.location = loc
    co.rotation_euler = (Vector(target) - Vector(loc)).to_track_quat("-Z", "Y").to_euler()
    if dof:
        cam.dof.use_dof = True
        cam.dof.focus_distance = (Vector(target) - Vector(loc)).length
        cam.dof.aperture_fstop = dof
    sc.camera = co
    sc.render.resolution_x, sc.render.resolution_y = res
    sc.render.resolution_percentage = PERCENT


# ---------- shots ----------
def hero_set(x0=2.2):
    """Emerald glass N on a travertine plinth, champagne disc, sage sphere, eucalyptus in a vase,
    dappled window light. Objects sit right of centre, leaving calm space for the headline."""
    cyclorama()
    cyl("plinth", 1.55, 0.55, M["travertine"], (x0, 0.3, 0), 0.04)
    cyl("plinth2", 0.9, 0.95, M["travertine"], (x0 + 2.35, 0.9, 0), 0.04)
    letter_n(2.4, 0.5, M["emerald"], (x0 - 0.05, 0.3, 0.55), -0.32)
    disc = cyl("disc", 0.85, 0.07, M["champagne"], (0, 0, 0), 0.02)
    disc.rotation_euler = (math.radians(78), 0, math.radians(18))
    disc.location = (x0 + 1.55, 1.45, 0.92)
    sphere("sphere", 0.42, M["sage"], (x0 + 2.35, 0.9, 1.37))
    sphere("pebble", 0.2, M["forest"], (x0 - 1.15, -0.55, 0.69), (1, 1, 0.7))
    vase((x0 - 2.6, 0.9, 0), 0.75, 0.24, M["ivory"])
    eucalyptus((x0 - 2.6, 0.9, 0.7), 1.9, lean=-0.25)
    eucalyptus((x0 - 2.58, 0.92, 0.7), 1.5, seed=12, lean=-0.6)
    eucalyptus((x0 - 2.62, 0.88, 0.7), 1.2, seed=13, lean=0.35)
    leaf_gobo((-5.0, -6.5, 4.6), count=120, spread=(3.0, 2.0), size=0.3)
    lights(sun_dir=(-0.5, -0.7, 0.5), sun_power=5.4, sun_angle=1.2, fill=240, fill_loc=(6, -8, 4))


if SHOT == "hero-wide":
    hero_set(2.2)
    camera((0.6, -13.5, 2.5), (0.6, 0, 1.6), lens=55, res=(2560, 1440))
elif SHOT == "hero-tall":
    hero_set(0.0)
    camera((0.0, -12.5, 2.0), (-0.1, 0, 2.6), lens=46, res=(1200, 1600))
elif SHOT == "ritual":
    cyclorama()
    cyl("plinth", 1.2, 0.4, M["travertine"], (0, 0.2, 0), 0.04)
    letter_n(2.4, 0.5, M["emerald"], (0, 0.2, 0.4), 0.45)
    leaf_gobo((-6.0, -3.5, 6.0), count=110, spread=(3.0, 2.5), seed=11)
    lights(sun_dir=(-0.62, -0.38, 0.68), sun_power=5.0, sun_angle=1.2, fill=120)
    camera((2.4, -8.8, 1.9), (0.1, 0.2, 1.5), lens=72, res=(1400, 1750), dof=3.5)
elif SHOT == "cat-fnb":
    cyclorama(material=textured("plaster2", "#EEF0E8", "#E2E6DA", 0.9, 6, 0.05))
    board = box("board", (3.2, 1.6, 0.12), M["oak"], (0, 0.2, 0.06), (0, 0, math.radians(-6)))
    bottle((-0.7, 0.35, 0.12), 1.15, 0.2, M["clearglass"], M["tea"], M["champagne"])
    can((0.25, 0.05, 0.12), 0.66, 0.18, M["sage"])
    can((0.62, 0.6, 0.12), 0.66, 0.18, M["forest"])
    cyl("tumbler", 0.2, 0.36, M["clearglass"], (1.2, -0.2, 0.12), 0.02)
    cyl("tea_in_glass", 0.18, 0.24, M["tea"], (1.2, -0.2, 0.15), 0.01)
    sphere("lime", 0.13, mat("lime", "#9DB46A", 0.45), (-0.05, -0.45, 0.24))
    vase((-1.75, 0.75, 0), 0.5, 0.17, M["ivory"])
    eucalyptus((-1.75, 0.75, 0.45), 1.2, seed=9, lean=0.3)
    leaf_gobo((-4.5, -5.5, 4.2), size=0.26, count=60, seed=4)
    lights(sun_dir=(-0.5, -0.7, 0.5), sun_power=4.8, sun_angle=1.4, fill=220, fill_loc=(5, -7, 4))
    camera((0.05, -6.6, 2.2), (0.0, 0.25, 0.6), lens=68, res=(1600, 1200), dof=4.0)
elif SHOT == "cat-accessories":
    cyclorama(material=textured("plaster3", "#F2ECE0", "#E7DECD", 0.9, 6, 0.05))
    tray = box("tray", (2.6, 1.5, 0.1), M["oak"], (0, 0.2, 0.05), (0, 0, math.radians(8)), bevel=0.04)
    tin = cyl("tin", 0.42, 0.18, M["champagne"], (-0.55, 0.15, 0.1), 0.03)
    cyl("tin_lid", 0.44, 0.06, M["forest"], (-0.55, 0.15, 0.28), 0.02)
    bottle((0.35, 0.4, 0.1), 0.7, 0.13, M["amberglass"], None, M["charcoal"])
    cyl("dropper", 0.03, 0.18, M["charcoal"], (0.35, 0.4, 0.78), 0.01)
    box("lighter", (0.16, 0.08, 0.42), M["sage"], (0.95, -0.05, 0.31), (0, 0, math.radians(20)), bevel=0.03)
    sphere("stone1", 0.22, M["charcoal"], (0.75, 0.55, 0.18), (1.3, 1, 0.55))
    sphere("stone2", 0.16, M["ivory"], (-1.25, -0.25, 0.15), (1.2, 1, 0.6))
    leaf_gobo((-4.5, -5.5, 4.2), size=0.26, count=70, seed=8)
    lights(sun_dir=(-0.5, -0.7, 0.5), sun_power=4.8, sun_angle=1.4, fill=220, fill_loc=(5, -7, 4))
    camera((0.1, -5.4, 2.9), (0.0, 0.2, 0.3), lens=66, res=(1600, 1200), dof=4.0)
elif SHOT == "cat-merch":
    cyclorama(material=textured("plaster4", "#F4EFE5", "#EAE2D2", 0.9, 6, 0.05))
    folded_tee((-0.2, 0.2, 0.0), (1.4, 1.0, 0.14), M["cotton_ivory"], math.radians(-8))
    folded_tee((-0.15, 0.22, 0.14), (1.38, 0.98, 0.14), M["cotton_forest"], math.radians(-4))
    folded_tee((-0.18, 0.18, 0.28), (1.36, 0.96, 0.14), textured("cotton_sage", "#A8B5A2", "#9CAA96", 0.95, 80, 0.25), math.radians(-10))
    mug = cyl("mug", 0.28, 0.55, M["forest"], (1.25, 0.35, 0), 0.04)
    handle = obj("handle", lambda: bpy.ops.mesh.primitive_torus_add(major_radius=0.15, minor_radius=0.04), M["forest"],
                 (1.56, 0.35, 0.28), (math.pi / 2, 0, 0))
    letter_n(0.22, 0.03, M["champagne"], (1.25, 0.06, 0.18), 0.0)
    eucalyptus((-1.7, 0.6, 0), 1.3, seed=2, lean=0.35)
    leaf_gobo((-4.5, -5.5, 4.2), size=0.26, count=70, seed=6)
    lights(sun_dir=(-0.5, -0.7, 0.5), sun_power=4.8, sun_angle=1.4, fill=220, fill_loc=(5, -7, 4))
    camera((0.2, -5.6, 2.7), (0.0, 0.25, 0.4), lens=62, res=(1600, 1200), dof=4.0)
elif SHOT == "store":
    # Concept interior: sage plaster room, arched niches with plain bottles, an organic oak table.
    wall_m = textured("sagewall", "#C9D3C3", "#BFCAB9", 0.9, 5, 0.04)
    floor_m = textured("floor", "#B89D7E", "#A88E70", 0.85, 30, 0.1)
    box("floor", (20, 20, 0.1), floor_m, (0, 0, -0.05), bevel=0)
    back = box("back", (16, 0.4, 7), wall_m, (0, 6, 3.5), bevel=0)
    for side in (-1, 1):
        box(f"side{side}", (0.4, 14, 7), wall_m, (side * 7.5, 0, 3.5), bevel=0)
    box("ceiling", (16, 14, 0.2), M["plaster"], (0, 0, 7.0), bevel=0)
    # Arched niches cut into the back wall.
    for i, x in enumerate((-4.6, -1.6, 1.6, 4.6)):
        cutter = obj(f"cut{i}", lambda: bpy.ops.mesh.primitive_cylinder_add(radius=1.0, depth=1.0, vertices=96), None,
                     (x, 5.95, 3.6), (math.pi / 2, 0, 0), (1.0, 1.55, 1.0), smooth=False)
        mod = back.modifiers.new(f"b{i}", "BOOLEAN")
        mod.object = cutter
        mod.operation = "DIFFERENCE"
        cutter.hide_render = True
        cutter.hide_viewport = True
        box(f"niche_back{i}", (2.1, 0.05, 3.2), M["ivory"], (x, 6.18, 3.6), bevel=0)
        for j, z in enumerate((2.75, 3.6, 4.45)):
            box(f"shelf{i}{j}", (1.6, 0.35, 0.04), M["clearglass"], (x, 6.0, z), bevel=0.005)
            for k in range(4):
                bm = [M["amberglass"], M["clearglass"], M["amberglass"], M["clearglass"]][(k + j + i) % 4]
                bottle((x - 0.54 + k * 0.36, 6.0, z + 0.02), 0.38, 0.07, bm, None, M["charcoal"])
        light = bpy.data.lights.new(f"nl{i}", "AREA")
        light.energy = 60
        light.size = 1.2
        light.color = (1.0, 0.85, 0.65)
        lo = bpy.data.objects.new(f"nl{i}", light)
        bpy.context.collection.objects.link(lo)
        lo.location = (x, 5.6, 5.3)
        lo.rotation_euler = (math.radians(20), 0, 0)
    # Organic oak table on a white pedestal.
    bpy.ops.mesh.primitive_cylinder_add(vertices=128, radius=1, depth=0.12)
    top = bpy.context.active_object
    top.scale = (2.6, 1.4, 1)
    top.location = (0, 1.2, 1.0)
    top.data.materials.append(M["oak"])
    bm_ = bmesh.new()
    bm_.from_mesh(top.data)
    for v in bm_.verts:
        a = math.atan2(v.co.y, v.co.x)
        f = 1 + 0.12 * math.sin(3 * a) + 0.06 * math.cos(5 * a)
        v.co.x *= f
        v.co.y *= f
    bm_.to_mesh(top.data)
    top.modifiers.new("bv", "BEVEL").width = 0.04
    bpy.ops.object.shade_smooth()
    cyl("pedestal", 0.55, 0.95, M["ivory"], (0, 1.2, 0), 0.03)
    for k, (dx, dy) in enumerate(((-1.4, 0.1), (-0.6, -0.4), (0.4, 0.3), (1.3, -0.2), (1.9, 0.4))):
        cup((dx, 1.2 + dy, 1.06), 0.12, 0.16, M["ivory"])
        bottle((dx + 0.2, 1.2 + dy + 0.15, 1.06), 0.34, 0.06, M["amberglass"] if k % 2 else M["clearglass"], None, M["charcoal"])
    vase((0.0, 1.35, 1.06), 0.9, 0.22, M["ivory"])
    rnd = random.Random(4)
    for b in range(7):
        eucalyptus((rnd.uniform(-0.05, 0.05), 1.35, 1.8), rnd.uniform(1.6, 2.6), seed=20 + b, leaves=26, lean=rnd.uniform(-0.9, 0.9))
    # Cove light around the ceiling.
    strip = box("cove", (14, 0.2, 0.08), mat("cove", "#FFFFFF", 0.5), (0, 5.4, 6.7), bevel=0)
    em = strip.data.materials[0]
    em.node_tree.nodes["Principled BSDF"].inputs["Emission Color"].default_value = rgb("#FFE2B8")
    em.node_tree.nodes["Principled BSDF"].inputs["Emission Strength"].default_value = 12
    a = bpy.data.lights.new("room", "AREA")
    a.energy = 900
    a.size = 8
    a.color = (1.0, 0.92, 0.8)
    ao = bpy.data.objects.new("room", a)
    bpy.context.collection.objects.link(ao)
    ao.location = (0, 0, 6.8)
    bg.inputs[1].default_value = 0.2
    camera((0.9, -3.2, 2.1), (-0.2, 3.0, 2.0), lens=24, res=(2400, 1600))
else:
    raise SystemExit(f"unknown shot {SHOT}")

sc.render.filepath = OUT
bpy.ops.render.render(write_still=True)
print("RENDERED", OUT)

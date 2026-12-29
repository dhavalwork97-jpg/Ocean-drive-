# Run: blender -b -P tools/make_props.py  (writes public/models/coast_props.glb)
import bpy, bmesh, math
from mathutils import Vector
bpy.ops.wm.read_factory_settings(use_empty=True)
def mat(name, rgb, glow=0.0):
    m = bpy.data.materials.new(name); m.use_nodes = True
    b = m.node_tree.nodes['Principled BSDF']
    lin = [c ** 2.2 for c in rgb] + [1]
    b.inputs['Base Color'].default_value = lin; b.inputs['Roughness'].default_value = 0.6
    if glow:
        b.inputs['Emission Color'].default_value = lin; b.inputs['Emission Strength'].default_value = glow
    return m
white, wood, red = mat('white', (.93,.94,.96)), mat('wood', (.52,.36,.24)), mat('red', (.9,.22,.27))
pink, teal, gold = mat('pink', (1,.3,.55), .5), mat('teal', (.1,.83,.8), .5), mat('gold', (1,.8,.25), .5)
def mesh(name, verts, faces, m, parent=None):
    d = bpy.data.meshes.new(name); d.from_pydata(verts, [], faces); d.materials.append(m)
    o = bpy.data.objects.new(name, d); bpy.context.scene.collection.objects.link(o); o.parent = parent
    return o
def box(c, s, m, parent=None):
    v = [(c[0]+i*s[0]/2, c[1]+j*s[1]/2, c[2]+k*s[2]/2) for i in (-1,1) for j in (-1,1) for k in (-1,1)]
    f = [(0,1,3,2),(4,6,7,5),(0,4,5,1),(2,3,7,6),(0,2,6,4),(1,5,7,3)]
    return mesh('box', v, f, m, parent)
def beam(a, b, t, m, parent=None):
    a, b = Vector(a), Vector(b); d = b - a
    o = box((0,0,0), (t, t, d.length), m, parent)
    o.location = (a+b)/2; o.rotation_mode = 'QUATERNION'; o.rotation_quaternion = d.to_track_quat('Z','Y')
    return o
def join(objs, name):
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs: o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]; bpy.ops.object.join()
    objs[0].name = name; return objs[0]
def empty(name, loc=(0,0,0), parent=None):
    o = bpy.data.objects.new(name, None); bpy.context.scene.collection.objects.link(o)
    o.location = loc; o.parent = parent; return o
def apply(o):
    bpy.ops.object.select_all(action='DESELECT'); o.select_set(True)
    bpy.context.view_layer.objects.active = o
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)

# Ferris wheel on a pier
ferris = empty('Ferris'); R, H, N = 11, 13.5, 12
base = [box((0,0,.3), (16,8,.6), wood)]
base += [box((x,y,-1), (.6,.6,2.2), wood) for x in (-7,0,7) for y in (-3,3)]
base += [beam((x,y,.5), (0,y*.5,H), .55, white) for x in (-5,5) for y in (-3,3)]
base += [beam((0,-1.6,H), (0,1.6,H), .8, red)]
for o in base: apply(o)
join(base, 'base').parent = ferris
wheel = empty('Wheel', (0,0,H), ferris)
pts = [(R*math.cos(2*math.pi*i/N), 0, R*math.sin(2*math.pi*i/N)) for i in range(N)]
rim = []
for i, p in enumerate(pts):
    rim += [beam(p, pts[(i+1)%N], .32, pink), beam((0,0,0), p, .16, white)]
for o in rim: apply(o)
join(rim, 'rim').parent = wheel
for i, p in enumerate(pts):
    g = empty(f'Gondola{i}', p, wheel)
    m = (teal, gold, pink)[i%3]
    parts = [box((0,0,-1.3), (1.6,1.4,1.0), m), box((0,0,-.45), (1.8,1.6,.18), white),
             beam((0,0,0), (0,0,-.45), .1, white)]
    for o in parts: apply(o)
    join(parts, f'cabin{i}').parent = g

# Sailboat
boat = empty('Boat')
hull = [(-3,0,.7),(-1.5,-1,.7),(2.2,-.8,.7),(2.2,.8,.7),(-1.5,1,.7),(-2,0,-.2),(1.8,0,-.2)]
parts = [mesh('hull', hull, [(0,1,2,3,4),(0,5,1),(1,5,6,2),(2,6,3),(3,6,5,4),(4,5,0)], white),
         box((0,0,3.6), (.14,.14,5.8), wood),
         mesh('main', [(.15,0,1.4),(2.4,0,1.4),(.15,0,6.4)], [(0,1,2),(0,2,1)], white),
         mesh('jib', [(-.15,0,1.3),(-2.6,0,1.0),(-.15,0,5.4)], [(0,1,2),(0,2,1)], red)]
for o in parts: apply(o)
join(parts, 'sailboat').parent = boat
bpy.ops.export_scene.gltf(filepath='public/models/coast_props.glb', export_format='GLB')

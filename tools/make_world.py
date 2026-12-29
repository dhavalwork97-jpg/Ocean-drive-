# Run: blender -b -P tools/make_world.py  (writes public/models/world_kit.glb)
import bpy, bmesh, math, random
from mathutils import Vector
bpy.ops.wm.read_factory_settings(use_empty=True)
random.seed(7)
M = bpy.data.materials.new('kit'); M.use_nodes = True
a = M.node_tree.nodes.new('ShaderNodeVertexColor'); a.layer_name = 'Col'
M.node_tree.links.new(a.outputs['Color'], M.node_tree.nodes['Principled BSDF'].inputs['Base Color'])
BOX = [(0,1,3,2),(4,6,7,5),(0,4,5,1),(2,3,7,6),(0,2,6,4),(1,5,7,3)]
def rgb(h): return [int(h[i:i+2],16)/255 for i in (0,2,4)]
def box(c, s, col):
    return ([(c[0]+i*s[0]/2, c[1]+j*s[1]/2, c[2]+k*s[2]/2) for i in (-1,1) for j in (-1,1) for k in (-1,1)], BOX, col)
def beam(p, q, t, col):
    p, q = Vector(p), Vector(q); d = q-p; r = d.to_track_quat('Z','Y'); v,f,_ = box((0,0,0),(t,t,d.length),col)
    return ([tuple(r @ Vector(x) + (p+q)/2) for x in v], f, col)
def ball(c, r, col, top=None, noise=0.0, squash=1.0):
    bm = bmesh.new(); bmesh.ops.create_icosphere(bm, subdivisions=2, radius=r)
    for v in bm.verts: v.co *= 1 + random.uniform(-noise, noise); v.co.z *= squash
    bm.normal_update(); out = []
    for f in bm.faces:
        out.append(([tuple(v.co + Vector(c)) for v in f.verts], [(0,1,2)], top if top and f.normal.z > .4 else col))
    bm.free(); return out
def build(name, parts, shade=True, parent=None, loc=(0,0,0)):
    V, F, C = [], [], []
    for v,f,col in parts:
        n = len(V); V += v
        for face in f:
            F.append([n+i for i in face]); C.append([V[n+i] for i in face] and col)
    d = bpy.data.meshes.new(name); d.from_pydata(V, [], F); d.materials.append(M)
    ca = d.color_attributes.new('Col','FLOAT_COLOR','CORNER'); k = 0
    for poly, col in zip(d.polygons, C):
        for vi in poly.vertices:
            s = .6 + .4*min(1, max(0, V[vi][2])/4) if shade else 1
            ca.data[k].color = [(x*s)**2.2 for x in rgb(col)] + [1]; k += 1
    o = bpy.data.objects.new(name, d); bpy.context.scene.collection.objects.link(o)
    o.parent = parent; o.location = loc; return o

for n,(body,trim) in enumerate([('f6efe2','ff5d8f'),('ffe0d4','19d4c4'),('d8f1ea','ff9b42'),('e8ebff','9d6dff')]):
    P, z = [], 0
    for w,dp,h in [(11,15,7),(9,12,5.5),(6.5,8,4)]:
        P.append(box((0,0,z+h/2),(w,dp,h),body))
        fl = z+1.6
        while fl < z+h-.5:
            P += [box((w/2+.05,0,fl),(.15,dp*.84,1.1),'27435e'), box((w/2+.45,0,fl-.75),(.9,dp*.9,.18),'ffffff')]
            P += [box((w/2+.12,y,fl),(.2,.2,1.1),body) for y in (-dp/4,0,dp/4)]
            fl += 2.3
        z += h; P.append(box((0,0,z),(w+.6,dp+.6,.35),trim))
    P += [box((6.4,0,3),(1.8,8,.25),trim), box((3.4,0,z-1),(.6,1,6),trim), box((0,0,z+1.2),(.4,6,1.4),trim)]
    build(f'Hotel{n}', P)
for n in range(3):
    build(f'Rock{n}', ball((0,0,.3), 2.2, '7d8591', 'eef4fa', .22, .85))

P = []
for x in (-7,7):
    P += [beam((x+dx,0,0),(x+dx,0,8.2),.22,'c9d3dd') for dx in (-.4,.4)]
    P += [beam((x-.4,0,z),(x+.4,0,z+1),.1,'8a96a3') for z in range(8)]
P += [beam((-7,0,z),(7,0,z),.22,'c9d3dd') for z in (7.2,8.2)]
P += [beam((x,0,7.2),(x+1,0,8.2),.1,'8a96a3') for x in range(-7,7)]
P += [box((x*.8,-.35,7.7),(.5,.2,.5),'ff3030') for x in range(-2,3)]
build('Gantry', P, False)

mill = build('Windmill', [beam((x,y,0),(x*.15,y*.15,9),.25,'8b5a3c') for x in (-2,2) for y in (-2,2)])
build('Blades', [beam((0,0,0),(3.6*math.cos(i*math.pi/4),0,3.6*math.sin(i*math.pi/4)),.5,'e9dcc3') for i in range(8)], False, mill, (0,-.5,9))
P = ball((0,0,6), 4, 'ff6b4a', 'ffd23f', 0, 1.15) + [box((0,0,0),(1.6,1.6,1.2),'8b5a3c')]
P += [beam((x,y,.5),(x*3,y*3,3.5),.08,'4a3a30') for x in (-.7,.7) for y in (-.7,.7)]
build('Balloon', P, False)
P = [beam((x,0,0),(x,0,17),.7,'59636e') for x in (-24,24)] + [beam((-24,0,17),(24,0,17),.12,'2a313a')]
cable = build('Cable', P)
build('Cabin', [box((0,0,-2.4),(2.6,2,2),'e63946'), box((0,0,-2.1),(2.7,2.1,.8),'bfe3ff'), box((0,0,-.7),(.15,.15,1.4),'2a313a')], False, cable, (0,0,17))
P = [box((x,0,4.5),(1.2,2.4,9),'8a4b32') for x in (-10,10)] + [box((0,0,9.3),(22,3,.6),'6e4e35')]
P += [beam((x,y,9.5),(x,y,11),.2,'6e4e35') for x in range(-10,11,4) for y in (-1.4,1.4)]
P += [beam((-10,y,11),(10,y,11),.15,'9c7858') for y in (-1.4,1.4)] + [beam((s*10,0,4),(s*5,0,9),.5,'6e4e35') for s in (-1,1)]
build('Bridge', P)
H = [box((0,0,2),(5,6,4),'9c6b45'), box((2.55,0,1.1),(.1,1.2,2.2),'4a2f20')]
H += [box((2.56,y,2.4),(.1,1.1,1.1),'ffd98a') for y in (-2,2)]
H += [beam((s*3.2,y/2,3.8),(0,y/2,6.6),.55,'eef4fa') for s in (-1,1) for y in range(-6,7)]
build('House', H)
bpy.ops.export_scene.gltf(filepath='public/models/world_kit.glb', export_format='GLB')

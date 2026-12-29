# blender -b -P tools/make_cars.py  -> public/models/cars.glb  (front +Y, ground Z=0)
import bpy, bmesh, math
from mathutils import Vector
bpy.ops.wm.read_factory_settings(use_empty=True)
def mat(n, col, rough, metal=0.0, **extra):
    m = bpy.data.materials.new(n); m.use_nodes = True; i = m.node_tree.nodes['Principled BSDF'].inputs
    vals = {'Base Color': (*col,1), 'Roughness': rough, 'Metallic': metal, **{k.replace('_',' '): v for k,v in extra.items()}}
    for k, v in vals.items():
        if k in i: i[k].default_value = v
    if n == 'Glass': m.blend_method = 'BLEND'
    return m
MATS = [mat('Paint',(.5,.5,.5),.3,.6,Coat_Weight=1.0,Coat_Roughness=.05), mat('Glass',(.01,.02,.03),.05,.3,Alpha=.6),
 mat('Trim',(.025,.027,.032),.55,.3), mat('Head',(1,1,1),.2,Emission_Color=(1,.96,.88,1),Emission_Strength=3.0),
 mat('Tail',(.3,0,.01),.25,Emission_Color=(1,.01,.02,1),Emission_Strength=3.0), mat('Rubber',(.008,.008,.009),.85),
 mat('Alloy',(.55,.58,.62),.3,1.0), mat('Chrome',(.9,.92,.95),.07,1.0)]
M = {m.name: m for m in MATS}
def link(o): bpy.context.scene.collection.objects.link(o); return o
def mesh(c, k, V, F):
    d = bpy.data.meshes.new(k); d.from_pydata(V, [], F); d.materials.append(M[k])
    b = bmesh.new(); b.from_mesh(d); bmesh.ops.recalc_face_normals(b, faces=b.faces); b.to_mesh(d); b.free()
    o = link(bpy.data.objects.new(k, d)); o.parent = c; return o
def prism(c, k, side, w, x=0):
    n = len(side); V = [(x+s*w/2, y, z) for s in (-1,1) for y,z in side]
    return mesh(c, k, V, [tuple(range(n)), tuple(range(n,2*n))] + [(i,(i+1)%n,(i+1)%n+n,i+n) for i in range(n)])
def box(c, k, p, s):
    y, z = p[1], p[2]
    return prism(c, k, [(y-s[1]/2,z-s[2]/2),(y+s[1]/2,z-s[2]/2),(y+s[1]/2,z+s[2]/2),(y-s[1]/2,z+s[2]/2)], s[0], p[0])
def loft(c, k, rings, caps=True):
    n = len(rings[0]); V = [p for r in rings for p in r]
    F = [(i*n+j, i*n+(j+1)%n, (i+1)*n+(j+1)%n, (i+1)*n+j) for i in range(len(rings)-1) for j in range(n)]
    if caps: F += [tuple(range(n)), tuple(range(len(V)-n, len(V)))]
    return mesh(c, k, V, F)
def rod(c, k, p, q, r, n=8):
    p, q = Vector(p), Vector(q); rot = (q-p).to_track_quat('Z','Y')
    ring = [rot @ Vector((r*math.cos(i*math.tau/n), r*math.sin(i*math.tau/n), 0)) for i in range(n)]
    loft(c, k, [[p+v for v in ring], [q+v for v in ring]])
def path(c, k, pts, r):
    for p, q in zip(pts, pts[1:]): rod(c, k, p, q, r)
def tip(c, x, y, z, r=.085):
    prof = [(0,r*.7),(-.02,r),(-.2,r),(-.2,r*.7)]
    loop = [[(x+rr*math.cos(i*math.tau/10), y+dy, z+rr*math.sin(i*math.tau/10)) for dy,rr in prof] for i in range(10)]
    loft(c, 'Chrome', loop+loop[:1], False)
def cut(o, p, s):
    before = o.data.copy()
    for tries in range(4):
        k = box(None, 'Trim', (p[0]+.003*tries, p[1], p[2]+.002*tries), [v*(1+.013*tries) for v in s])
        mod = o.modifiers.new('cut','BOOLEAN'); mod.object = k; mod.use_self = tries > 1
        bpy.context.view_layer.objects.active = o; bpy.ops.object.modifier_apply(modifier=mod.name)
        bpy.data.objects.remove(k)
        if len(o.data.polygons) >= len(before.polygons): return
        o.data = before.copy()
    print('CUT FAILED', o.parent.name, p)
def lerp(pts, y):
    if y <= pts[0][0]: return pts[0][1]
    for (a,u),(b,v) in zip(pts, pts[1:]):
        if y <= b: return u+(v-u)*(y-a)/(b-a)
    return pts[-1][1]
ARCH = [(-.58,.34),(-.54,.62),(-.42,.84),(-.22,.97),(0,1.01),(.22,.97),(.42,.84),(.54,.62),(.58,.34)]
def fender(c, x, wy, thick, grow=1.15):
    outer = [(wy+dy*grow, z+.08 if z > .4 else z) for dy,z in ARCH]
    prism(c, 'Paint', outer+[(wy+dy,z) for dy,z in ARCH[::-1]], thick, x)

def car(name, front, rear, nose, deck, cab, w=2.1, pipes=2, tail_w=None):
    c = link(bpy.data.objects.new(name, None))
    top = [(rear,deck),(-1.55,deck+.1),(-1.0,1.1),(.95,1.04),(1.6,nose+.2),(front-.25,nose),(front,nose-.12)]
    wid = [(rear,tail_w or w-.22),(-1.55,w+.04),(-.4,w-.16),(.6,w-.16),(1.52,w+.02),(front-.3,w-.14),(front,w-.5)]
    ys = {rear, front, front-.3, rear+.25} | {y+d for y in (-1.52,1.52) for d,z in ARCH} | {i*.3 for i in range(-3,4)}
    rings = []
    for y in sorted(v for v in ys if rear <= v <= front):
        bot = .3
        for wy in (-1.52,1.52):
            if abs(y-wy) < .58: bot = lerp([(wy+d,z) for d,z in ARCH], y)
        h = lerp(wid,y)/2; t = max(lerp(top,y), bot+.2); mid = bot+(t-bot)*.6
        half = [(h*.84,bot),(h*.95,bot+.05),(h,bot+.13),(h,mid),(h*.93,mid+.025),(h*.9,t-.05),(h*.74,t),(h*.35,t+.025),(h*.04,t+.03)]
        rings.append([(x,y,z) for x,z in half]+[(-x,y,z) for x,z in half[::-1]])
    body = loft(c, 'Paint', rings)
    ft = max(lerp(top,front), .52); hz = ft-.08; gz = .3+(ft-.3)*.36
    cut(body, (0,front,gz), (.56,.24,(ft-.3)*.3))
    for s in (-1,1):
        cut(body, (s*.53,front,hz), (.36,.2,.09)); cut(body, (s*.56,rear,deck-.15), (.48,.18,.12))
    cut(body, (0,rear,.68), (.6,.1,.18))
    box(c,'Chrome',(0,rear+.04,.68),(.46,.02,.12))
    for i in range(3): box(c,'Chrome',(0,front-.08,gz-.04+i*.04),(.52,.02,.008))
    for s in (-1,1):
        x = s*.53
        box(c,'Trim',(x,front-.09,hz),(.36,.02,.09))
        for dx in (-.09,.07): rod(c,'Head',(x+s*dx,front-.09,hz),(x+s*dx,front-.035,hz),.033)
        box(c,'Head',(x,front-.04,hz+.036),(.32,.02,.012))
        box(c,'Trim',(s*.56,rear+.08,deck-.15),(.48,.02,.12))
        box(c,'Tail',(s*.56,rear+.04,deck-.12),(.44,.05,.025)); box(c,'Tail',(s*.56,rear+.05,deck-.18),(.34,.05,.018))
        for wy in (-1.52,1.52): fender(c, s*(w/2-.01), wy, .1)
        box(c,'Trim',(s*(w/2-.11),0,.34),(.14,1.9,.12))
        box(c,'Chrome',(s*(w/2-.075),-.28,.9),(.02,.2,.035))
        for y0,y1 in ((1.05,front-.3),(rear+.1,-1.55)):
            path(c,'Trim',[(s*(w/2-.42), y, lerp(top,y)+.028) for y in (y0,(y0+y1)/2,y1)],.007)
        for i in range(pipes//2): tip(c, s*(.42+i*.2), rear-.01, .43)
    box(c,'Trim',(0,rear+.02,deck-.12),(w-1.6,.06,.02)); box(c,'Tail',(0,rear-.015,deck-.12),(w-1.6,.02,.012))
    prism(c,'Trim',[(rear+.5,.28),(rear-.03,.38),(rear-.03,.42),(rear+.5,.32)],w-.55)
    for i in range(6): prism(c,'Trim',[(rear+.4,.22),(rear-.1,.3),(rear-.1,.42),(rear+.4,.32)],.035,-.62+i*.248)
    box(c,'Trim',(0,front-.08,.29),(w-.45,.34,.045))
    a,b,d,e,h = cab; cw = w-.34
    def ring(y,t,k): return [(x,y,z) for x,z in ((cw/2,1.02),(cw/2*k,t),(cw/2*k*.6,t+.04),(-cw/2*k*.6,t+.04),(-cw/2*k,t),(-cw/2,1.02))]
    loft(c,'Glass',[ring(e,1.09,.96),ring(d,h-.03,.74),ring((b+d)/2,h+.01,.76),ring(b,h-.04,.74),ring(a,1.07,.96)])
    loft(c,'Paint',[[(x,y,z+dz) for x,dz in ((cw*.37,0),(cw*.22,.06),(-cw*.22,.06),(-cw*.37,0))] for y,z in ((d,h-.02),((b+d)/2,h+.02),(b,h-.03))])
    for s in (-1,1):
        lo, hi = s*cw/2*.97, s*cw/2*.75
        for p,q in (((lo,a,1.07),(hi,b,h-.03)),((lo,e,1.09),(hi,d,h-.02)),((lo,(a+e)/2,1.07),(hi,(b+d)/2,h))): rod(c,'Trim',p,q,.032,6)
        rod(c,'Trim',(lo,a-.1,1.1),(s*(w/2+.03),a-.16,1.17),.025,6)
        loft(c,'Paint',[[(s*(w/2+.04)+s*i*r, a-.16+dy, 1.19+k*r) for i,k in ((-1,-.5),(1,-.7),(1.2,.4),(0,.8),(-1,.5))] for dy,r in ((.09,.04),(0,.1),(-.08,.09))])
        sx = s*cw*.23
        box(c,'Trim',(sx,(b+d)/2-.2,1.2),(.34,.14,.3)); box(c,'Trim',(sx,(b+d)/2-.2,1.39),(.18,.1,.09))
    box(c,'Trim',(0,a-.18,1.11),(cw*.8,.22,.1)); box(c,'Trim',(0,a+.06,1.07),(cw*.95,.14,.035))
    return c

c = car('R0',2.4,-2.3,.92,1.1,(.7,.05,-.9,-1.6,1.55),2.2,4)
for s in (-1,1):
    path(c,'Trim',[(s*.75,2.38,.36),(s*.75,2.55,.55),(s*.66,2.56,.88),(0,2.57,.92)],.045)
    rod(c,'Head',(s*.34,2.52,.56),(s*.34,2.6,.56),.09)
rod(c,'Trim',(-.75,2.55,.56),(.75,2.55,.56),.04)
prism(c,'Trim',[(1.0,1.04),(1.95,1.04),(1.85,1.27),(1.3,1.3)],.66); box(c,'Chrome',(0,1.9,1.19),(.5,.04,.09))
for i in range(4): box(c,'Trim',(0,-1.05-i*.15,1.47-i*.1),(1.35,.1,.03))
c = car('R1',2.45,-2.15,.66,1.0,(.9,.05,-.6,-1.5,1.42))
prism(c,'Paint',[(-1.85,1.68),(-1.95,1.73),(-2.15,1.72),(-2.42,1.65),(-2.15,1.66),(-1.95,1.65)],2.2)
for s in (-1,1):
    prism(c,'Trim',[(-1.8,1.56),(-1.8,1.78),(-2.45,1.78),(-2.5,1.52)],.04,s*1.12)
    path(c,'Trim',[(s*.55,-1.8,1.05),(s*.55,-1.78,1.6),(s*.55,-1.9,1.82),(s*.55,-2.08,1.73)],.035)
box(c,'Trim',(0,2.48,.27),(2.1,.3,.04))
c = car('R2',2.3,-2.7,.72,.92,(.95,.2,-.5,-2.0,1.45),tail_w=1.45)
prism(c,'Paint',[(-.9,1.4),(-1.35,1.62),(-1.8,1.8),(-2.15,1.86),(-2.1,1.55),(-2.35,1.0),(-1.6,1.1)],.07)
for s in (-1,1):
    for i in range(4): box(c,'Trim',(s*1.01,-.45-i*.14,.82),(.08,.06,.3-i*.03))
c = car('R3',2.3,-2.25,.82,1.2,(.75,.1,-.8,-1.45,1.5),2.34,4)
for s in (-1,1):
    for wy in (-1.52,1.52):
        fender(c,s*1.23,wy,.14,1.24)
        for dy,z in ((-.62,.72),(-.3,1.11),(.3,1.11),(.62,.72)): rod(c,'Chrome',(s*1.29,wy+dy,z),(s*1.32,wy+dy,z),.028,6)
    prism(c,'Paint',[(-1.25,1.14),(-2.0,1.72),(-2.35,1.76),(-2.22,1.15)],.08,s*.98)
box(c,'Tail',(0,-1.5,1.47),(.9,.04,.04))
c = car('R4',2.55,-2.2,.6,.95,(1.0,.15,-.55,-1.7,1.34),pipes=4)
loft(c,'Paint',[[(x*r,y,z+k*r) for x,k in ((-.28,0),(-.2,.17),(0,.23),(.2,.17),(.28,0))] for y,z,r in ((.05,1.38,1),(-.4,1.4,1.05),(-1.0,1.36,.6),(-1.6,1.12,.15))])
box(c,'Trim',(0,.07,1.47),(.32,.03,.1)); box(c,'Trim',(0,2.48,.27),(2.14,.36,.04))
for s in (-1,1): box(c,'Trim',(s*1.07,2.48,.36),(.035,.4,.2))
for i in range(5): box(c,'Trim',(0,-1.72-i*.09,1.065-i*.018),(.9,.045,.02))
car('coupe',2.25,-2.2,.8,1.02,(.8,.15,-.75,-1.45,1.55),2.0)
c = car('suv',2.25,-2.3,.98,1.15,(.95,.6,-2.0,-2.22,1.95),2.05)
for s in (-.65,.65): path(c,'Trim',[(s,.4,2.0),(s,.3,2.12),(s,-1.8,2.12),(s,-1.9,2.0)],.035)
c = car('truck',2.5,-2.6,1.02,1.1,(.95,.55,-.35,-.55,1.95),2.1)
for s in (-.98,.98): box(c,'Paint',(s,-1.6,1.25),(.14,2.0,.34))
box(c,'Paint',(0,-2.55,1.25),(2.0,.12,.34)); box(c,'Trim',(-.3,-1.6,1.3),(.9,.85,.45))

W = link(bpy.data.objects.new('wheel', None))
def lathe(k, prof, n):
    loops = [[(x, r*math.cos(t*math.tau/n), r*math.sin(t*math.tau/n)) for x,r in prof] for t in range(n)]
    loft(W, k, loops+loops[:1], False)
lathe('Rubber',[(-.14,.32),(-.175,.34),(-.178,.375),(-.19,.385),(-.18,.42),(-.14,.447),(-.06,.45),(.06,.45),(.14,.447),(.18,.42),(.19,.385),(.178,.375),(.175,.34),(.14,.32)],28)
lathe('Alloy',[(-.16,.3),(-.17,.33),(-.14,.325),(-.1,.29),(.1,.29),(.14,.325),(.17,.33),(.16,.3),(.08,.275),(-.08,.275),(-.16,.3)],24)
lathe('Trim',[(-.045,.08),(-.045,.23),(-.02,.23),(-.02,.08)],18); lathe('Trim',[(.02,.08),(.02,.23),(.045,.23),(.045,.08)],18)
for i in range(10): rod(W,'Trim',(0,.1*math.cos(i*.628),.1*math.sin(i*.628)),(0,.22*math.cos(i*.628),.22*math.sin(i*.628)),.018,4)
for s in (-1,1):
    lathe('Alloy',[(s*.03,.01),(s*.07,.085),(s*.1,.06),(s*.1,.01)],10)
    for i in range(5):
        for off in (-.11,.11):
            t = i*math.tau/5
            path(W,'Alloy',[(s*.085,.06*math.cos(t+off),.06*math.sin(t+off)),(s*.07,.17*math.cos(t+off*.8),.17*math.sin(t+off*.8)),(s*.15,.29*math.cos(t+off*1.1),.29*math.sin(t+off*1.1))],.018)
    rod(W,'Chrome',(s*.09,0,0),(s*.14,0,0),.05,6)

total = 0
for root in [o for o in bpy.data.objects if o.type == 'EMPTY']:
    groups = {m: [o for o in root.children if o.data.materials[0] == m] for m in MATS}
    for m in MATS:
        group = groups[m]
        if not group: continue
        b = bmesh.new()
        for o in group: b.from_mesh(o.data)
        for f in b.faces: f.smooth = True; f.material_index = 0
        sharp = [e for e in b.edges if len(e.link_faces) == 2 and e.calc_face_angle(0) > math.radians(38)]
        bmesh.ops.split_edges(b, edges=sharp); b.normal_update()
        uv = b.loops.layers.uv.new('UVMap')
        for f in b.faces:
            ax = max(range(3), key=lambda i: abs(f.normal[i]))
            for l in f.loops: l[uv].uv = [l.vert.co[i]*4 for i in range(3) if i != ax]
        total += sum(len(f.verts)-2 for f in b.faces)
        d = bpy.data.meshes.new(f'{root.name}_{m.name}'); b.to_mesh(d); b.free(); d.materials.append(m)
        for o in group: bpy.data.objects.remove(o)
        o = link(bpy.data.objects.new(f'{root.name}_{m.name}', d)); o.parent = root
bpy.ops.export_scene.gltf(filepath='public/models/cars.glb', export_format='GLB', export_apply=True)
print('TRIS', total)

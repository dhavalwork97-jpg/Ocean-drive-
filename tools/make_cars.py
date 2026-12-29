# Run: blender -b -P tools/make_cars.py  (writes public/models/cars.glb; front is +Y)
import bpy
bpy.ops.wm.read_factory_settings(use_empty=True)
mats = {n: bpy.data.materials.new(n) for n in ('Paint','Glass','Trim','Head','Tail','Rubber','Alloy','Chrome')}
def link(o): bpy.context.scene.collection.objects.link(o); return o
def prism(car, kind, side, w, top_w=None, x=0):
    """side = [(y, z)] outline extruded across width w, narrowing to top_w at the top."""
    n = len(side); lo = min(p[1] for p in side); hi = max(p[1] for p in side)
    def half(z): return (w if top_w is None else w + (top_w-w)*(z-lo)/(hi-lo))/2
    V = [(x+s*half(z), y, z) for s in (-1,1) for y,z in side]
    F = [tuple(range(n)), tuple(range(2*n-1, n-1, -1))] + [(i, i+n, (i+1)%n+n, (i+1)%n) for i in range(n)]
    d = bpy.data.meshes.new(kind); d.from_pydata(V, [], F); d.materials.append(mats[kind])
    o = link(bpy.data.objects.new(kind, d)); o.parent = car
    if kind == 'Paint':
        b = o.modifiers.new('b', 'BEVEL'); b.width = .09; b.segments = 2; b.limit_method = 'ANGLE'
    return o
def box(car, kind, c, s):
    y, z = c[1], c[2]
    prism(car, kind, [(y-s[1]/2, z-s[2]/2), (y+s[1]/2, z-s[2]/2), (y+s[1]/2, z+s[2]/2), (y-s[1]/2, z+s[2]/2)], s[0], None, c[0])
import math
def mesh(car, kind, V, F):
    d = bpy.data.meshes.new(kind); d.from_pydata(V, [], F); d.materials.append(mats[kind])
    o = link(bpy.data.objects.new(kind, d)); o.parent = car; return o
def lerp(pts, y):
    if y <= pts[0][0]: return pts[0][1]
    for (a,u),(b,v) in zip(pts, pts[1:]):
        if y <= b: return u + (v-u)*(y-a)/(b-a)
    return pts[-1][1]
def loft(car, kind, rings):
    n = len(rings[0]); V = [p for r in rings for p in r]
    F = [(i*n+j, i*n+(j+1)%n, (i+1)*n+(j+1)%n, (i+1)*n+j) for i in range(len(rings)-1) for j in range(n)]
    return mesh(car, kind, V, F + [tuple(range(n-1,-1,-1)), tuple(range(len(V)-n, len(V)))])
ARCH = [(-.56,.34),(-.5,.7),(-.3,.93),(0,1.0),(.3,.93),(.5,.7),(.56,.34)]
def car(name, front, rear, nose, deck, cab, w=2.1):
    c = link(bpy.data.objects.new(name, None))
    top = [(rear,deck),(-1.55,deck+.1),(-1.0,1.1),(.95,1.04),(1.6,nose+.2),(front-.25,nose),(front,nose-.14)]
    wid = [(rear,w-.22),(-1.55,w+.04),(-.4,w-.14),(.6,w-.14),(1.52,w+.02),(front-.3,w-.14),(front,w-.55)]
    arches = [(y+dy, z) for y in (-1.52,1.52) for dy,z in ARCH]
    ys = sorted({rear, front, front-.3, rear+.2, -.5, .1, .7} | {y for y,z in arches if rear < y < front})
    rings = []
    for y in ys:
        bot = .34
        for wy in (-1.52,1.52):
            if abs(y-wy) <= .56: bot = lerp([(wy+dy,z) for dy,z in ARCH], y)
        h = lerp(wid,y)/2; t = max(lerp(top,y), bot+.16); mid = bot+(t-bot)*.55
        half = [(h*.9,bot),(h,bot+.1),(h*.98,mid),(h*.88,t-.06),(h*.55,t),(h*.2,t+.03)]
        rings.append([(x,y,z) for x,z in half] + [(-x,y,z) for x,z in half[::-1]])
    loft(c, 'Paint', rings)
    a, b, d, e, h = cab  # windscreen base, roof front, roof rear, rear base, roof height
    cw = w-.34
    def ring(y, t, k): return [(x,y,z) for x,z in ((cw/2,1.0),(cw/2*k,t),(cw/2*k*.6,t+.05),(-cw/2*k*.6,t+.05),(-cw/2*k,t),(-cw/2,1.0))]
    loft(c, 'Glass', [ring(e,1.08,.96), ring(d,h-.03,.74), ring((b+d)/2,h+.02,.76), ring(b,h-.04,.74), ring(a,1.06,.96)])
    roof = lambda y,z: [(x,y,z+dz) for x,dz in ((cw*.36,0),(cw*.22,.07),(-cw*.22,.07),(-cw*.36,0))]
    loft(c, 'Paint', [roof(d,h-.02), roof((b+d)/2,h+.03), roof(b,h-.03)])
    for s in (-1,1):
        x = s*(w/2-.02)
        for wy in (-1.52,1.52):
            outer = [(wy+dy*1.14, z+.07 if z > .4 else z) for dy,z in ARCH]
            prism(c, 'Trim', outer + [(wy+dy,z) for dy,z in ARCH[::-1]], .12, None, x)
        box(c,'Trim',(s*(w/2-.09),0,.38),(.14,1.95,.14))
        box(c,'Trim',(s*(w/2-.11),-.75,.74),(.05,.5,.2))
        box(c,'Chrome',(s*(w/2-.09),-.25,.93),(.04,.22,.05))
        box(c,'Trim',(s*(cw/2*.86),(b+d)/2-.1,(1.04+h)/2),(.07,.14,h-1.04))
        box(c,'Paint',(s*(w/2+.02),a-.12,1.16),(.26,.18,.13))
        box(c,'Head',(s*(w/2-.52),front+.01,nose-.22),(.4,.07,.09))
        box(c,'Tail',(s*(w/2-.42),rear-.02,deck-.14),(.52,.06,.09))
        box(c,'Chrome',(s*.5,rear-.04,.46),(.22,.16,.13))
    box(c,'Trim',(0,front,.43),(w-.7,.14,.2)); box(c,'Trim',(0,front+.06,.33),(w-.4,.3,.05))
    box(c,'Trim',(0,rear,.46),(w-.6,.16,.22))
    for x in (-.45,-.15,.15,.45): box(c,'Trim',(x,rear-.02,.36),(.04,.32,.16))
    box(c,'Tail',(0,rear-.02,deck-.14),(w-1.3,.04,.035))
    return c
c = car('R0', 2.4, -2.3, .92, 1.1, (.7,.05,-.9,-1.6,1.55), 2.2)   # Bruno: bull bar, hood scoop
box(c,'Trim',(0,2.52,.72),(1.9,.1,.5)); box(c,'Trim',(0,1.45,1.12),(.8,.8,.24))
c = car('R1', 2.45, -2.15, .66, 1.0, (.9,.05,-.6,-1.5,1.42))      # Sunny: tall wing
box(c,'Paint',(0,-2.05,1.66),(2.3,.55,.09))
for s in (-.8,.8): box(c,'Trim',(s,-2.05,1.3),(.1,.3,.7))
c = car('R2', 2.3, -2.7, .72, .92, (.95,.2,-.5,-2.0,1.45))        # Mako: long tail, shark fin
prism(c,'Trim',[(-2.2,1.0),(-.9,1.4),(-1.9,1.85)],.09)
c = car('R3', 2.3, -2.25, .82, 1.2, (.75,.1,-.8,-1.45,1.5), 2.34) # Vex: wide, twin fins
for s in (-1.05,1.05): prism(c,'Paint',[(-2.25,1.1),(-1.3,1.12),(-2.3,1.75)],.1,None,s)
c = car('R4', 2.55, -2.2, .6, .95, (1.0,.15,-.55,-1.7,1.34))      # Ace: low nose, roof scoop
box(c,'Trim',(0,-.25,1.51),(.5,.6,.16)); box(c,'Trim',(0,2.55,.36),(2.1,.35,.08))
car('coupe', 2.25, -2.2, .8, 1.02, (.8,.15,-.75,-1.45,1.55), 2.0)
c = car('suv', 2.25, -2.3, .98, 1.15, (.95,.6,-2.0,-2.22,1.95), 2.05)
for s in (-.65,.65): box(c,'Trim',(s,-.7,2.1),(.09,2.3,.08))
c = car('truck', 2.5, -2.6, 1.02, 1.1, (.95,.55,-.35,-.55,1.95), 2.1)
for s in (-.98,.98): box(c,'Paint',(s,-1.6,1.25),(.14,2.0,.34))
box(c,'Paint',(0,-2.55,1.25),(2.0,.12,.34)); box(c,'Trim',(-.3,-1.6,1.3),(.9,.85,.45))
wheel = link(bpy.data.objects.new('wheel', None))
def lathe(kind, prof, n=24):
    V = [(x, r*math.cos(t*math.tau/n), r*math.sin(t*math.tau/n)) for t in range(n) for x,r in prof]; m = len(prof)
    mesh(wheel, kind, V, [(t*m+i, ((t+1)%n)*m+i, ((t+1)%n)*m+(i+1)%m, t*m+(i+1)%m) for t in range(n) for i in range(m)])
lathe('Rubber', [(-.17,.31),(-.18,.4),(-.12,.45),(.12,.45),(.18,.4),(.17,.31)])
lathe('Alloy', [(-.17,.27),(-.17,.32),(.17,.32),(.17,.27)])
lathe('Trim', [(-.04,.05),(-.04,.24),(.04,.24),(.04,.05)])
for s_ in (-.15,.15):
    for i in range(5):
        t = i*math.tau/5; u, v = math.cos(t), math.sin(t)
        P = [(.04,-.05),(.29,-.035),(.29,.035),(.04,.05)]
        V = [(s_+dx, r*u-o*v, r*v+o*u) for dx in (-.025,.025) for r,o in P]
        mesh(wheel, 'Alloy', V, [(0,1,2,3),(7,6,5,4),(0,4,5,1),(1,5,6,2),(2,6,7,3),(3,7,4,0)])
    prism(wheel,'Chrome',[(.08*math.cos(i*math.tau/8), .08*math.sin(i*math.tau/8)) for i in range(8)],.05,None,s_*1.18)
# one mesh per car and material keeps draw calls low
for root in [o for o in bpy.data.objects if o.type == 'EMPTY']:
    for kind in mats:
        group = [o for o in root.children if o.data.materials[0] == mats[kind]]
        bpy.ops.object.select_all(action='DESELECT')
        for o in group:
            bpy.context.view_layer.objects.active = o; o.select_set(True)
            for m in list(o.modifiers): bpy.ops.object.modifier_apply(modifier=m.name)
        if not group: continue
        bpy.ops.object.join(); o = bpy.context.view_layer.objects.active; o.name = f'{root.name}_{kind}'
        d = o.data; bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT')
        bpy.ops.mesh.normals_make_consistent(inside=False); bpy.ops.object.mode_set(mode='OBJECT')
        d.use_auto_smooth = True; d.auto_smooth_angle = math.radians(38)
        uv = d.uv_layers.new(name='UVMap')
        for p in d.polygons:
            p.use_smooth = True; ax = max(range(3), key=lambda i: abs(p.normal[i]))
            for li in p.loop_indices:
                co = d.vertices[d.loops[li].vertex_index].co
                uv.data[li].uv = [co[i]*4 for i in range(3) if i != ax]
bpy.ops.export_scene.gltf(filepath='public/models/cars.glb', export_format='GLB')

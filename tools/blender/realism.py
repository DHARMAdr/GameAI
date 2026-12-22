"""
tools/blender/realism.py - "realism pass" for the 3D-PACK models, done with real Blender (bpy)
-----------------------------------------------------------------------------------------
WHY: the pack's models are low-poly with flat, plain materials. This script makes them look more realistic
     WITHOUT changing their skeleton (part names such as Arm_L, Leg_FR, Wing_L, Tail_2 must stay, because
     the game animates the parts by name).
HOW (for each .glb):
  1. import into Blender, 2. add a tiny bevel on hard edges so light catches them (like real edges),
  3. smooth shading by angle (round surfaces look round, hard edges stay sharp),
  4. tune each material: metal for armour/gold accents, glossy wet eyes, rough cloth/skin/fur, a faint
     sheen on cloth; 5. export a new .glb in the same place (same name, same hierarchy).
USAGE:  python3 realism.py <in_models_dir> <out_models_dir> [limit]
IMPROVE: bake ambient-occlusion into vertex colours, add normal-map textures from CC0 sets (ambientCG),
         subdivision on organic parts (heads, torsos) for a softer silhouette, LOD versions for far creatures.
"""
import bpy, sys, os, math

def tune(mat, kind):
    """Give one material a believable physical look. kind = lower-case material name."""
    nt = mat.node_tree
    b = nt.nodes.get('Principled BSDF')
    if not b: return
    i = b.inputs
    if 'eye' in kind:                              # wet, glassy eyes
        i['Roughness'].default_value = 0.05; i['Specular IOR Level'].default_value = 1.0; i['Coat Weight'].default_value = 1.0
    elif kind == 'accent':                         # gold / trim / buckles: metal
        i['Metallic'].default_value = 0.4; i['Roughness'].default_value = 0.32   # kept moderate: the game has no reflection map yet, strong metal would look black
    elif kind == 'detail':                         # leather, straps, claws: slightly shiny, rough
        i['Roughness'].default_value = 0.55; i['Metallic'].default_value = 0.1
    else:                                          # primary / secondary: cloth, skin, fur - soft sheen, rough
        i['Roughness'].default_value = max(0.6, i['Roughness'].default_value); i['Metallic'].default_value = 0.0
        i['Sheen Weight'].default_value = 0.35; i['Sheen Roughness'].default_value = 0.5

def process(src, dst):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=src)
    meshes = [o for o in bpy.data.objects if o.type == 'MESH']
    size = max([max(o.dimensions) for o in meshes] + [0.1])
    for o in meshes:
        bpy.context.view_layer.objects.active = o
        for p in o.data.polygons: p.use_smooth = True
        if len(o.data.polygons) < 4000:             # skip the bevel on very dense meshes (keeps files small)
            m = o.modifiers.new('bevel', 'BEVEL'); m.width = 0.004 * max(1.0, size); m.segments = 2; m.limit_method = 'ANGLE'; m.angle_limit = math.radians(35); m.harden_normals = True
            bpy.ops.object.modifier_apply(modifier=m.name)
        o.data.set_sharp_from_angle(angle=math.radians(40)) if hasattr(o.data, 'set_sharp_from_angle') else None
    for mat in bpy.data.materials: tune(mat, mat.name.lower())
    os.makedirs(os.path.dirname(dst), exist_ok=True)
    bpy.ops.export_scene.gltf(filepath=dst, export_format='GLB', export_animations=True, export_apply=False, export_yup=True, export_image_format='AUTO')

if __name__ == '__main__':
    a = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else sys.argv[1:]
    src_dir, dst_dir = a[0], a[1]; limit = int(a[2]) if len(a) > 2 else 10 ** 9
    n = 0
    for root, _, files in os.walk(src_dir):
        for f in sorted(files):
            if not f.endswith('.glb'): continue
            s = os.path.join(root, f); d = os.path.join(dst_dir, os.path.relpath(s, src_dir))
            try: process(s, d); n += 1
            except Exception as e: print('FAILED', s, e); import shutil; os.makedirs(os.path.dirname(d), exist_ok=True); shutil.copy(s, d)
            if n >= limit: break
        if n >= limit: break
    print('processed', n)

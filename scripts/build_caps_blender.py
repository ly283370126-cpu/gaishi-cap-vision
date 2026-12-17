import os
import sys
import json
import math
import bpy
import bmesh
from mathutils import Vector, Matrix

TEX_META = r"C:\Users\李闫\.gemini\antigravity\scratch\gaizi_modeling\processed_tex\cap_meta.json"
OUT_ROOT = r"C:\Users\李闫\.gemini\antigravity\scratch\gaizi_modeling\output"
OUT_GLB = os.path.join(OUT_ROOT, "glb")
OUT_BLEND = os.path.join(OUT_ROOT, "blend")
OUT_RENDER = os.path.join(OUT_ROOT, "renders")
for d in (OUT_ROOT, OUT_GLB, OUT_BLEND, OUT_RENDER):
    os.makedirs(d, exist_ok=True)


def srgb_to_linear(c):
    c = max(0.0, min(1.0, c / 255.0))
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4


def rgb_lin(rgb):
    return (srgb_to_linear(rgb[0]), srgb_to_linear(rgb[1]), srgb_to_linear(rgb[2]), 1.0)


def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def setup_render(scene, width=960, height=720, samples=48):
    scene.render.engine = "BLENDER_EEVEE"
    scene.render.resolution_x = width
    scene.render.resolution_y = height
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = "PNG"
    scene.render.film_transparent = False
    if hasattr(scene, "eevee"):
        if hasattr(scene.eevee, "taa_render_samples"):
            scene.eevee.taa_render_samples = samples
        if hasattr(scene.eevee, "use_raytracing"):
            scene.eevee.use_raytracing = True
        if hasattr(scene.eevee, "use_shadows"):
            scene.eevee.use_shadows = True
    # 色彩管理: AgX
    try:
        scene.view_settings.view_transform = "AgX"
        scene.view_settings.look = "AgX - Medium High Contrast"
    except Exception:
        pass
    scene.view_settings.exposure = -1.05


def build_studio_world(scene, bg_val=0.46):
    world = bpy.data.worlds.new("StudioWorld")
    scene.world = world
    nt = world.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputWorld")
    bg = nt.nodes.new("ShaderNodeBackground")
    bg.inputs["Color"].default_value = (bg_val, bg_val, bg_val * 0.985, 1.0)
    bg.inputs["Strength"].default_value = 0.30
    nt.links.new(bg.outputs["Background"], out.inputs["Surface"])


def add_area_light(name, location, target, energy, size_x, size_y, color=(1.0, 0.99, 0.97)):
    ld = bpy.data.lights.new(name=name, type="AREA")
    ld.energy = energy
    ld.shape = "RECTANGLE"
    ld.size = size_x
    ld.size_y = size_y
    ld.color = color
    lo = bpy.data.objects.new(name, ld)
    bpy.context.collection.objects.link(lo)
    lo.location = Vector(location)
    direction = Vector(target) - lo.location
    lo.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()
    return lo


def add_studio_floor(name="StudioFloor", size=0.8, color=(0.86, 0.86, 0.84, 1.0)):
    bm = bmesh.new()
    bmesh.ops.create_grid(bm, x_segments=1, y_segments=1, size=size * 0.5)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    obj.location = (0, 0, 0)
    mat = bpy.data.materials.new("StudioFloorMat")
    nt = mat.node_tree
    bsdf = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED")
    bsdf.inputs["Base Color"].default_value = color
    bsdf.inputs["Roughness"].default_value = 0.62
    bsdf.inputs["Specular IOR Level"].default_value = 0.25
    obj.data.materials.append(mat)
    return obj


def add_camera(name, location, target, lens=72.0):
    cd = bpy.data.cameras.new(name)
    cd.lens = lens
    cd.clip_start = 0.001
    cd.clip_end = 10.0
    co = bpy.data.objects.new(name, cd)
    bpy.context.collection.objects.link(co)
    co.location = Vector(location)
    direction = Vector(target) - co.location
    co.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()
    bpy.context.scene.camera = co
    return co


def make_plastic_material(name, rgb, roughness=0.28, coat=0.22, sss=0.06, trans=0.0, bump_path=None):
    mat = bpy.data.materials.new(name)
    nt = mat.node_tree
    bsdf = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED")
    bsdf.inputs["Base Color"].default_value = rgb_lin(rgb)
    bsdf.inputs["Metallic"].default_value = 0.0
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["IOR"].default_value = 1.50
    bsdf.inputs["Specular IOR Level"].default_value = 0.52
    bsdf.inputs["Coat Weight"].default_value = coat
    bsdf.inputs["Coat Roughness"].default_value = 0.16
    if sss > 0:
        bsdf.inputs["Subsurface Weight"].default_value = sss
        bsdf.inputs["Subsurface Scale"].default_value = 0.002
    if trans > 0:
        bsdf.inputs["Transmission Weight"].default_value = trans
    if bump_path and os.path.exists(bump_path):
        tex = nt.nodes.new("ShaderNodeTexImage")
        tex.image = bpy.data.images.load(bump_path, check_existing=True)
        tex.image.colorspace_settings.name = "Non-Color"
        tex.extension = "EXTEND"
        uvn = nt.nodes.new("ShaderNodeUVMap"); uvn.uv_map = "UVMap"
        bump = nt.nodes.new("ShaderNodeBump")
        bump.inputs["Strength"].default_value = 0.78
        bump.inputs["Distance"].default_value = 0.00055
        nt.links.new(uvn.outputs["UV"], tex.inputs["Vector"])
        nt.links.new(tex.outputs["Color"], bump.inputs["Height"])
        nt.links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])
    return mat


def make_textured_face_material(name, img_path, metallic=0.0, roughness=0.25, coat=0.35, sss=0.0):
    mat = bpy.data.materials.new(name)
    nt = mat.node_tree
    bsdf = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED")
    tex = nt.nodes.new("ShaderNodeTexImage")
    tex.image = bpy.data.images.load(img_path, check_existing=True)
    tex.extension = "EXTEND"
    uvn = nt.nodes.new("ShaderNodeUVMap"); uvn.uv_map = "UVMap"
    nt.links.new(uvn.outputs["UV"], tex.inputs["Vector"])
    nt.links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])
    bsdf.inputs["Metallic"].default_value = metallic
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["IOR"].default_value = 1.50
    bsdf.inputs["Specular IOR Level"].default_value = 0.55
    bsdf.inputs["Coat Weight"].default_value = coat
    bsdf.inputs["Coat Roughness"].default_value = 0.14
    if sss > 0:
        bsdf.inputs["Subsurface Weight"].default_value = sss
        bsdf.inputs["Subsurface Scale"].default_value = 0.002
    return mat


def make_liner_material(name="CrownLiner"):
    mat = bpy.data.materials.new(name)
    nt = mat.node_tree
    bsdf = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED")
    bsdf.inputs["Base Color"].default_value = rgb_lin([236, 234, 224])
    bsdf.inputs["Roughness"].default_value = 0.65
    return mat


def build_crown_cap(info):
    """构建标准 21 齿皇冠金属盖 (GB/T 13521 典型外观比例)"""
    cid = info["id"]
    teeth = info["extra"].get("teeth", 21)
    segs = teeth * 12  # 252周向段，波浪齿极其光滑
    h = 0.0066
    r_top = 0.0131
    r_outer_base = 0.0149
    amp_max = 0.00125  # 外缘总半径 ~ 16.15 mm (直径32.3mm)
    thick = 0.00028

    # 外表面轮廓: (r_base, z, wave_factor) 从中心平面向外到翻边底缘，再卷回内壁
    profile_outer = [
        (0.0004, h, 0.0),
        (0.0065, h, 0.0),
        (0.0114, h, 0.0),
        (0.0124, h - 0.00005, 0.0),
        (0.0129, h - 0.00020, 0.0),
        (0.0133, h - 0.00050, 0.04),
        (0.0136, h - 0.00095, 0.14),
        (0.0138, h - 0.00155, 0.30),
        (0.01395, h - 0.00230, 0.50),
        (0.01415, h - 0.00320, 0.70),
        (0.01438, h - 0.00415, 0.86),
        (0.01462, h - 0.00510, 0.96),
        (0.01482, 0.00075, 1.00),
        (0.01495, 0.00028, 1.00),
        (0.01490, 0.00005, 0.98),
        (0.01468, 0.00000, 0.94),
        (0.01446, 0.00022, 0.92),
    ]
    # 内壁回到中心形成闭壳
    profile_inner = [
        (0.01436, 0.00080, 0.90),
        (0.01385, h - 0.00250, 0.45),
        (0.01325, h - 0.00090, 0.08),
        (0.01255, h - thick - 0.00010, 0.0),
        (0.0004, h - thick, 0.0),
    ]
    profile = profile_outer + profile_inner

    bm = bmesh.new()
    rings = []
    for r_b, z, wf in profile:
        ring = []
        for s in range(segs):
            ang = 2.0 * math.pi * s / segs
            wave = math.cos(teeth * ang)
            # 略带尖圆混合波浪更贴合真实冲压模具齿形
            w_shape = 0.55 * wave + 0.45 * math.copysign(abs(wave) ** 0.82, wave)
            r = r_b + wf * amp_max * w_shape
            # 底部微微随齿瓣起伏一点点更真实
            dz = 0.0
            if z < 0.0012 and wf > 0.8:
                dz = (1.0 - max(0.0, z / 0.0012)) * 0.00022 * (-w_shape)
            v = bm.verts.new((r * math.cos(ang), r * math.sin(ang), max(0.0, z + dz)))
            ring.append(v)
        rings.append(ring)

    # 封中心顶/底
    v_top = bm.verts.new((0, 0, h))
    v_bot = bm.verts.new((0, 0, h - thick))
    for s in range(segs):
        sn = (s + 1) % segs
        bm.faces.new((v_top, rings[0][s], rings[0][sn]))
        bm.faces.new((v_bot, rings[-1][sn], rings[-1][s]))

    for i in range(len(rings) - 1):
        for s in range(segs):
            sn = (s + 1) % segs
            bm.faces.new((rings[i][s], rings[i + 1][s], rings[i + 1][sn], rings[i][sn]))

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)

    # 材质槽0: 印刷金属外皮 (top_tex); 材质槽1: 内部银白铁皮/PE内衬
    uv_layer = bm.loops.layers.uv.new("UVMap")
    r_uv = r_outer_base + amp_max  # ~0.01615m
    outer_end_idx = len(profile_outer) - 1
    for f in bm.faces:
        fc = f.calc_center_median()
        if fc.z >= h - thick - 0.00008 and f.normal.z < -0.5:
            f.material_index = 1
        elif fc.z < h - 0.0006 and (fc.x * f.normal.x + fc.y * f.normal.y) < -0.00001:
            f.material_index = 1
        else:
            f.material_index = 0
        for loop in f.loops:
            co = loop.vert.co
            u = 0.5 + co.x / (2.0 * r_uv)
            v = 0.5 + co.y / (2.0 * r_uv)
            loop[uv_layer].uv = (u, v)

    mesh = bpy.data.meshes.new(f"Mesh_{cid}")
    bm.to_mesh(mesh)
    bm.free()

    # 平滑着色
    mesh.polygons.foreach_set("use_smooth", [True] * len(mesh.polygons))
    mesh.update()

    obj = bpy.data.objects.new(info["label"], mesh)
    bpy.context.collection.objects.link(obj)

    metallic = 0.56 if cid == "rb_fanta" else 0.36
    rough = 0.24 if cid == "rb_fanta" else 0.26
    mat_outer = make_textured_face_material(f"Mat_{cid}_Crown", info["top_tex"], metallic=metallic, roughness=rough, coat=0.68)
    mat_inner = make_liner_material(f"Mat_{cid}_Liner")
    obj.data.materials.append(mat_outer)
    obj.data.materials.append(mat_inner)

    # 额外加一圈底内白 PE 密封圈 (增加底视/斜底视真实度)
    bm_l = bmesh.new()
    bmesh.ops.create_cone(bm_l, cap_ends=True, cap_tris=False, segments=64, radius1=0.0124, radius2=0.0124, depth=0.0007)
    lm = bpy.data.meshes.new(f"Mesh_{cid}_Liner")
    bm_l.to_mesh(lm)
    bm_l.free()
    lo = bpy.data.objects.new(f"{info['label']}_内垫", lm)
    lo.location = (0, 0, h - thick - 0.00038)
    lo.data.materials.append(mat_inner)
    lo.parent = obj
    bpy.context.collection.objects.link(lo)

    return obj


def build_plastic_cap(info):
    """构建水盖(轻量短盖+模压浮雕) / 碳酸饮料旋盖(PCO1881+防盗环+细密竖棱+顶面丝印)"""
    cid = info["id"]
    ctype = info["type"]
    ex = info["extra"]
    is_water = (ctype == "water")

    h = ex.get("height_mm", 11.8 if is_water else 14.8) / 1000.0
    ribs = ex.get("ribs", 84 if is_water else 96)
    segs = ribs * 3

    if is_water:
        r_body = 0.01455
        rib_h = 0.00048
        band_h = 0.0020
        gap_bot = 0.0020
        gap_top = 0.0026
        rib_bot = 0.0028
        rib_top = h - 0.0017
        r_top_flat = 0.0114
        wall = 0.00125
    else:
        r_body = 0.01480
        rib_h = 0.00046
        band_h = 0.0031
        gap_bot = 0.0031
        gap_top = 0.0038
        rib_bot = 0.0040
        rib_top = h - 0.0019
        r_top_flat = 0.0119
        wall = 0.00135

    # (r, z, rib_factor)
    profile_outer = [
        (r_body - 0.00045, 0.0000, 0.0),
        (r_body - 0.00005, 0.00025, 0.0),
        (r_body + 0.00008, band_h * 0.45, 0.0),
        (r_body + 0.00005, band_h - 0.00018, 0.0),
        (r_body - 0.00022, gap_bot, 0.0),
        (r_body - 0.00068, (gap_bot + gap_top) * 0.5, 0.0),   # 防盗环断桥缝隙
        (r_body - 0.00020, gap_top, 0.0),
        (r_body,           rib_bot, 0.20),
        (r_body,           rib_bot + 0.00045, 0.90),
        (r_body,           rib_bot + 0.0010, 1.00),
        (r_body,           (rib_bot + rib_top) * 0.5, 1.00),
        (r_body,           rib_top - 0.0009, 1.00),
        (r_body - 0.00008, rib_top - 0.0002, 0.85),
        (r_body - 0.00032, rib_top + 0.00035, 0.30),
        (r_body - 0.00078, h - 0.00105, 0.0),
        (r_body - 0.00145, h - 0.00042, 0.0),
        (r_top_flat + 0.00085, h - 0.00012, 0.0),
        (r_top_flat,       h, 0.0),
        (r_top_flat * 0.55, h + 0.00003, 0.0),
        (0.0005,           h + 0.00004, 0.0),
    ]
    # 内腔 (带简易内密封塞环)
    r_in = r_body - wall
    profile_inner = [
        (0.0005,        h - 0.00155, 0.0),
        (r_in - 0.0022, h - 0.00155, 0.0),
        (r_in - 0.0019, h - 0.00310, 0.0),  # 内密封环凸起
        (r_in - 0.0014, h - 0.00310, 0.0),
        (r_in - 0.0012, h - 0.00165, 0.0),
        (r_in,          h - 0.00165, 0.0),
        (r_in,          h * 0.62, 0.0),
        (r_in - 0.00025, h * 0.56, 0.0),
        (r_in,          h * 0.50, 0.0),
        (r_in,          h * 0.34, 0.0),
        (r_in - 0.00025, h * 0.28, 0.0),
        (r_in,          h * 0.22, 0.0),
        (r_in,          0.00035, 0.0),
        (r_in + 0.00035, 0.0000, 0.0),
    ]
    # 顺序: 从顶中心 -> 外壁 -> 外底缘 -> 内底缘 -> 内壁 -> 内顶中心
    profile = list(reversed(profile_outer)) + list(reversed(profile_inner))

    bm = bmesh.new()
    rings = []
    for r_b, z, rf in profile:
        ring = []
        for s in range(segs):
            ang = 2.0 * math.pi * s / segs
            if rf > 0.0:
                w = math.cos(ribs * ang)
                # 挺拔微圆梯形竖棱，光影棱角清晰
                rib_val = 0.5 + 0.5 * w
                rib_val = rib_val ** 0.58
                r = r_b + rf * rib_h * rib_val
            else:
                r = r_b
            v = bm.verts.new((r * math.cos(ang), r * math.sin(ang), z))
            ring.append(v)
        rings.append(ring)

    v_top = bm.verts.new((0, 0, h + 0.00004))
    v_in_top = bm.verts.new((0, 0, h - 0.00155))
    for s in range(segs):
        sn = (s + 1) % segs
        bm.faces.new((v_top, rings[0][s], rings[0][sn]))
        bm.faces.new((v_in_top, rings[-1][sn], rings[-1][s]))

    for i in range(len(rings) - 1):
        for s in range(segs):
            sn = (s + 1) % segs
            bm.faces.new((rings[i][s], rings[i + 1][s], rings[i + 1][sn], rings[i][sn]))

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)

    # UV 与材质分配
    uv_layer = bm.loops.layers.uv.new("UVMap")
    ir = ex.get("inner_ratio", 0.78)
    # 贴图圆盘 r_uv 使得 贴图中的 inner_ratio*1.0 精确对齐模型顶面平面半径 r_top_flat
    r_uv = r_top_flat / ir
    for f in bm.faces:
        fc = f.calc_center_median()
        is_top_disc = (fc.z >= h - 0.00009 and math.hypot(fc.x, fc.y) <= r_top_flat + 0.00005 and f.normal.z > 0.7)
        if is_water:
            f.material_index = 0
        else:
            f.material_index = 1 if is_top_disc else 0
        for loop in f.loops:
            co = loop.vert.co
            u = 0.5 + co.x / (2.0 * r_uv)
            v = 0.5 + co.y / (2.0 * r_uv)
            loop[uv_layer].uv = (u, v)

    mesh = bpy.data.meshes.new(f"Mesh_{cid}")
    bm.to_mesh(mesh)
    bm.free()

    # 对于锐利防滑竖棱，全部平滑会在棱角处略糊；设为平滑后 Blender 5.2 配合密段效果非常好
    mesh.polygons.foreach_set("use_smooth", [True] * len(mesh.polygons))
    mesh.update()

    obj = bpy.data.objects.new(info["label"], mesh)
    bpy.context.collection.objects.link(obj)

    rgb = ex.get("base_rgb", [200, 200, 200])
    # 黑盖坚持用纯正深炭黑，防止实拍灰雾
    if cid in ("cola_zero", "fanta_zero_utc", "sprite_zero_utc", "sprite_zero_std"):
        body_rgb = [28, 30, 34]
        mat_body = make_plastic_material(f"Mat_{cid}_Body", body_rgb, roughness=0.28, coat=0.24, sss=0.02, trans=0.0)
    elif is_water:
        trans = ex.get("trans", 0.2)
        mat_body = make_plastic_material(f"Mat_{cid}_Body", rgb, roughness=0.30, coat=0.18, sss=0.18, trans=trans, bump_path=info["bump_tex"])
    else:
        # 碳酸彩色盖优先采用校准后的纯净基色
        s_rgb = ex.get("sampled_rgb", rgb)
        use_rgb = [int(round(0.45 * s_rgb[i] + 0.55 * rgb[i])) for i in range(3)]
        mat_body = make_plastic_material(f"Mat_{cid}_Body", use_rgb, roughness=0.26, coat=0.22, sss=0.08, trans=0.0)

    obj.data.materials.append(mat_body)

    if not is_water and info.get("face_tex"):
        # 顶面丝印层: 哑光细颗粒防镜面白雾，文字色彩浓实饱满！
        mat_face = make_textured_face_material(f"Mat_{cid}_TopFace", info["face_tex"], metallic=0.0, roughness=0.40, coat=0.03, sss=0.02)
        bf = next(n for n in mat_face.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
        bf.inputs["Specular IOR Level"].default_value = 0.30
        obj.data.materials.append(mat_face)

    return obj


def build_one_cap(info):
    if info["type"] == "crown":
        return build_crown_cap(info)
    return build_plastic_cap(info)


def select_hierarchy(root_obj):
    bpy.ops.object.select_all(action="DESELECT")
    root_obj.select_set(True)
    for ch in root_obj.children_recursive:
        ch.select_set(True)


def run_all():
    with open(TEX_META, "r", encoding="utf-8") as f:
        meta = json.load(f)

    ordered = sorted(meta.values(), key=lambda x: x["seq"])
    if "--" in sys.argv:
        after_args = sys.argv[sys.argv.index("--") + 1:]
        mode = after_args[0] if after_args else "all"
    else:
        mode = "all"

    # 1) 逐款独立建模 -> 导出 GLB & BLEND -> 棚拍单款渲染图
    if mode in ("all", "singles"):
        for info in ordered:
            clear_scene()
            scene = bpy.context.scene
            setup_render(scene, width=960, height=720, samples=36)
            build_studio_world(scene, bg_val=0.46)
            add_studio_floor(size=0.55, color=(0.78, 0.775, 0.755, 1.0))

            obj = build_one_cap(info)
            is_crown = (info["type"] == "crown")
            z_mid = 0.0033 if is_crown else 0.0068

            # Apple 风格三点柔和棚拍灯光（准确曝光，立体接触阴影）
            add_area_light("KeyLight", (-0.078, -0.068, 0.112), (0, 0, z_mid), energy=0.48, size_x=0.072, size_y=0.072, color=(1.0, 0.99, 0.96))
            add_area_light("FillLight", (0.092, -0.042, 0.068), (0, 0, z_mid), energy=0.14, size_x=0.095, size_y=0.075, color=(0.94, 0.97, 1.0))
            # 轮廓光移至侧后低位，勾勒锯齿与竖棱而不打白平坦顶面！
            add_area_light("RimLight", (0.065, 0.088, 0.040), (0, 0, z_mid), energy=0.28, size_x=0.095, size_y=0.040, color=(1.0, 1.0, 1.0))

            # 3/4 俯视角完整露出全部齿边/防盗环及底部柔和投影
            cam_dist_y = -0.058 if is_crown else -0.069
            cam_z = 0.056 if is_crown else 0.057
            add_camera("StudioCam", (0.0, cam_dist_y, cam_z), (0.0, 0.0, z_mid * 0.92), lens=70.0)

            seq = info["seq"]
            cid = info["id"]
            label = info["label"].replace(" ", "_").replace("/", "_")

            # 先导出纯瓶盖 GLB (不含地面和灯光)
            select_hierarchy(obj)
            glb_path = os.path.join(OUT_GLB, f"{seq}_{cid}_{label}.glb")
            bpy.ops.export_scene.gltf(
                filepath=glb_path,
                use_selection=True,
                export_format="GLB",
                export_apply=True,
                export_yup=True,
                export_materials="EXPORT",
            )

            # 打包贴图保存独立 blend
            try:
                bpy.ops.file.pack_all()
            except Exception:
                pass
            blend_path = os.path.join(OUT_BLEND, f"{seq}_{cid}_{label}.blend")
            bpy.ops.wm.save_as_mainfile(filepath=blend_path)

            # 渲染单款棚拍预览图
            ren_path = os.path.join(OUT_RENDER, f"{seq}_{cid}.png")
            scene.render.filepath = ren_path
            bpy.ops.render.render(write_still=True)
            print(f"[DONE] {seq} {cid} -> GLB/BLEND/PNG", flush=True)

    # 2) 构建 18 款 6x3 棚拍全家福总装场景
    if mode in ("all", "assembly"):
        clear_scene()
        scene = bpy.context.scene
        setup_render(scene, width=2400, height=1350, samples=48)
        build_studio_world(scene, bg_val=0.46)
        add_studio_floor(size=1.8, color=(0.78, 0.775, 0.755, 1.0))

        cols, rows = 6, 3
        dx, dy = 0.050, 0.048
        objs = []
        for idx, info in enumerate(ordered):
            r, c = divmod(idx, cols)
            x = (c - (cols - 1) * 0.5) * dx
            y = ((rows - 1) * 0.5 - r) * dy
            obj = build_one_cap(info)
            obj.location = (x, y, 0.0)
            objs.append(obj)

        add_area_light("KeyLight", (-0.34, -0.28, 0.48), (0, 0, 0.008), energy=5.8, size_x=0.34, size_y=0.28, color=(1.0, 0.99, 0.96))
        add_area_light("FillLight", (0.38, -0.20, 0.30), (0, 0, 0.008), energy=1.6, size_x=0.38, size_y=0.26, color=(0.94, 0.97, 1.0))
        add_area_light("RimLight", (0.28, 0.40, 0.18), (0, 0, 0.008), energy=3.0, size_x=0.46, size_y=0.18, color=(1.0, 1.0, 1.0))
        add_camera("HeroCam", (0.0, -0.455, 0.420), (0.0, -0.002, 0.006), lens=64.0)

        # 导出全家福总装 GLB
        bpy.ops.object.select_all(action="DESELECT")
        for o in objs:
            o.select_set(True)
            for ch in o.children_recursive:
                ch.select_set(True)
        bpy.ops.export_scene.gltf(
            filepath=os.path.join(OUT_ROOT, "可口可乐系列18款瓶盖_总装.glb"),
            use_selection=True,
            export_format="GLB",
            export_apply=True,
            export_yup=True,
            export_materials="EXPORT",
        )

        try:
            bpy.ops.file.pack_all()
        except Exception:
            pass
        bpy.ops.wm.save_as_mainfile(filepath=os.path.join(OUT_ROOT, "可口可乐系列18款瓶盖_总装.blend"))

        scene.render.filepath = os.path.join(OUT_RENDER, "00_全家福总览.png")
        bpy.ops.render.render(write_still=True)
        print("[DONE] ASSEMBLY -> GLB/BLEND/PNG", flush=True)


if __name__ == "__main__":
    run_all()

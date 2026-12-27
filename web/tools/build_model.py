"""Assemble the ISS Mimic print parts into one glTF for the web viewer.

The STLs in 3D_Printing/ are each in their own print orientation (long axis on +Z,
standing on z=0, millimetres at roughly 1:100). This script places them in the
viewer's station frame (+X starboard, +Y zenith, +Z aft, metres), decimates them,
and writes web/tools/iss-raw.glb with these nodes:

  modules_us   US/international pressurised modules
  modules_rs   Russian segment modules
  solar_wing / solar_wing_frame   one solar array wing in its own frame, cloned
               onto each beta gimbal by the viewer (blanket + structure split)

Run from web/:  npm run model   (or python tools/build_model.py, then gltfpack)
Needs: pip install trimesh fast-simplification numpy scipy networkx pillow
"""
from pathlib import Path

import fast_simplification
import numpy as np
import trimesh

ROOT = Path(__file__).resolve().parents[2]
PARTS = ROOT / '3D_Printing'
# Raw output; `npm run model` compresses it into public/models/iss.glb with gltfpack.
OUT = ROOT / 'web' / 'tools' / 'iss-raw.glb'

MM = 0.1  # print millimetres -> viewer metres (1:100)
Y = -5.2  # module centreline sits below the truss
NODE_R = 2.3  # radius of a node, where side ports start

# Unit vectors in the viewer frame
X, Yv, Z = np.eye(3)


def load(rel):
    mesh = trimesh.load_mesh(PARTS / rel)
    mesh.merge_vertices()
    return mesh


def decimate(mesh, keep):
    if keep >= 1 or len(mesh.faces) < 4000:
        return mesh
    v, f = fast_simplification.simplify(mesh.vertices.astype(np.float32), mesh.faces.astype(np.int32), 1 - keep)
    return trimesh.Trimesh(v, f, process=True)


def frame_for(axis):
    """Rotation taking local +Z to `axis` (a signed unit vector)."""
    axis = np.asarray(axis, float)
    rot = trimesh.geometry.align_vectors([0, 0, 1], axis)
    return rot


def place(rel, axis, base, keep=0.3, spin=0.0, long_axis=2):
    """Put a part's base (its z=0 end, centred in x/y) at `base`, long axis along `axis`."""
    mesh = load(rel)
    mesh = decimate(mesh, keep)
    lo, hi = mesh.bounds
    shift = -(lo + hi) / 2
    shift[long_axis] = -lo[long_axis]
    mesh.apply_translation(shift)
    if long_axis != 2:
        # Bring the part's own long axis onto local +Z first.
        src = np.eye(3)[long_axis]
        mesh.apply_transform(trimesh.geometry.align_vectors(src, [0, 0, 1]))
    if spin:
        mesh.apply_transform(trimesh.transformations.rotation_matrix(np.radians(spin), [0, 0, 1]))
    mesh.apply_scale(MM)
    mesh.apply_transform(frame_for(axis))
    mesh.apply_translation(base)
    return mesh


def length(rel, long_axis=2):
    lo, hi = load(rel).bounds
    return (hi - lo)[long_axis] * MM


def build_us():
    parts = []
    # Main stack along Z (aft is +Z): PMA2 - Node 2 - Destiny - Node 1 (+PMA1)
    n2 = length('Node_2_Harmony/HiFi_Node2.stl')
    lab_lo, lab_hi = -5.47, 3.32
    n2_base = lab_lo - n2
    n2_mid = n2_base + n2 / 2
    parts.append(place('Node_2_Harmony/HiFi_Node2.stl', Z, [0, Y, n2_base]))
    parts.append(place('PMA/HiFi_PMA_wIDA.stl', -Z, [0, Y, n2_base]))  # PMA-2 forward
    parts.append(place('PMA/HiFi_PMA_wIDA.stl', Yv, [0, Y + NODE_R, n2_mid]))  # PMA-3 zenith

    # Destiny is printed in two halves split across its length (long axis = x).
    for half in ('HiFi-DestinyLab-1.stl', 'HiFi-DestinyLab-2.stl'):
        m = decimate(load(f'US_Lab_Destiny/{half}'), 0.35)
        m.apply_transform(trimesh.geometry.align_vectors([1, 0, 0], [0, 0, 1]))
        m.apply_scale(MM)
        m.apply_translation([0, Y, (lab_lo + lab_hi) / 2])
        parts.append(m)

    n1_len = length('Node_1_Unity/HiFi_Node1_wPMA1.stl')
    parts.append(place('Node_1_Unity/HiFi_Node1_wPMA1.stl', Z, [0, Y, lab_hi], keep=0.22))
    n1_mid = lab_hi + 3.0

    # Off Node 2: Columbus starboard, Kibo port with ELM-PS on top and the EF at the end
    col = length('Columbus/HiFi_Columbus.stl')
    parts.append(place('Columbus/HiFi_Columbus.stl', -X, [NODE_R + col, Y, n2_mid]))
    jem = length('JEM_Kibo/HiFi_JEM.stl')
    parts.append(place('JEM_Kibo/HiFi_JEM.stl', -X, [-NODE_R, Y, n2_mid], keep=0.22))
    parts.append(place('JEM_ELM_PS/HiFi_JEM_JLP.stl', Yv, [-NODE_R - 3.6, Y + 2.3, n2_mid], keep=0.25))
    ef = load('JEM_EF/HiFi_JEM_EF.stl')
    ef = decimate(ef, 0.25)
    lo, hi = ef.bounds
    ef.apply_translation(-(lo + hi) / 2)
    ef.apply_transform(trimesh.geometry.align_vectors([0, 0, 1], [0, 1, 0]))  # thickness -> up
    ef.apply_scale(MM)
    ef.apply_translation([-NODE_R - jem - 2.7, Y, n2_mid])
    parts.append(ef)

    # Off Node 1: Tranquility port (Cupola below, PMM forward), Quest starboard
    n3 = length('Node_3_Tranquility/HiFi_Node3.stl')
    parts.append(place('Node_3_Tranquility/HiFi_Node3.stl', -X, [-NODE_R, Y, n1_mid], keep=0.25))
    n3_mid = -NODE_R - n3 / 2
    parts.append(place('Cupola/HiFi_Cupola.stl', -Yv, [n3_mid, Y - NODE_R, n1_mid], keep=0.4))
    parts.append(place('PMM/HiFi_PMM.stl', -Z, [n3_mid, Y, n1_mid - NODE_R]))
    parts.append(place('US_Airlock_Quest/HiFi_US_Airlock.stl', X, [NODE_R, Y, n1_mid], keep=0.4))
    return trimesh.util.concatenate(parts), lab_hi + n1_len


def build_rs(fgb_fwd):
    parts = []
    fgb = length('FGB_Zarya/HiFi_FGB.stl')
    fgb_aft = fgb_fwd + fgb
    # The FGB's narrow docking end faces Node 1, so its print base sits aft.
    parts.append(place('FGB_Zarya/HiFi_FGB.stl', -Z, [0, Y, fgb_aft], keep=0.3))
    zv = length('SM_Zvezda/LoFi_Zvezda.stl')
    zv_aft = fgb_aft + zv
    parts.append(place('SM_Zvezda/LoFi_Zvezda.stl', -Z, [0, Y, zv_aft], keep=1))
    parts.append(place('SM_Zvezda/LoFi_Zvezda_End.stl', Z, [0, Y, zv_aft], keep=1))
    # Nauka hangs from Zvezda's forward nadir port, Prichal below it
    mlm = length('MLM_Nauka/HiFi_MLM.stl')
    nadir_z = fgb_aft + 1.2
    mlm_base = Y - 2.1 - mlm
    parts.append(place('MLM_Nauka/HiFi_MLM.stl', Yv, [0, mlm_base, nadir_z], keep=0.3))
    parts.append(place('RS_Node_Prichal/HiFi_RS_Node.stl', -Yv, [0, mlm_base, nadir_z], keep=0.2))
    return trimesh.util.concatenate(parts), {'fgb_aft': fgb_aft, 'zv_aft': zv_aft, 'nauka_z': nadir_z}


def build_wing():
    """One solar array wing in its print frame (root at x=0, extends +x), metres."""
    m = decimate(load('Solar_Array_Wing/HiFi_Solar_Array_Wing.stl'), 0.5)
    lo, hi = m.bounds
    m.apply_translation([-lo[0], -(lo[1] + hi[1]) / 2, -(lo[2] + hi[2]) / 2])
    m.apply_scale(MM)
    # Split flat blanket faces (they get the solar-cell texture) from the mast and boxes.
    nz = np.abs(m.face_normals[:, 2])
    blanket = m.submesh([np.where(nz > 0.95)[0]], append=True)
    frame = m.submesh([np.where(nz <= 0.95)[0]], append=True)
    # Planar UVs over the blanket: u along the wing, v across it.
    lo, hi = blanket.bounds
    uv = np.stack([(blanket.vertices[:, 0] - lo[0]) / (hi[0] - lo[0]), (blanket.vertices[:, 1] - lo[1]) / (hi[1] - lo[1])], 1)
    blanket.visual = trimesh.visual.TextureVisuals(uv=uv)
    return blanket, frame


def main():
    us, fgb_fwd = build_us()
    rs, rs_info = build_rs(fgb_fwd)
    blanket, frame = build_wing()
    scene = trimesh.Scene()
    for name, mesh in [('modules_us', us), ('modules_rs', rs), ('solar_wing', blanket), ('solar_wing_frame', frame)]:
        if name.startswith('modules'):
            mesh = mesh.smooth_shaded  # split normals at hard edges so cylinders shade smoothly
        scene.add_geometry(mesh, node_name=name, geom_name=name)
        print(f'{name:18s} {len(mesh.faces):7d} tris  bounds {np.round(mesh.bounds, 1).tolist()}')
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_bytes(trimesh.exchange.gltf.export_glb(scene, include_normals=True))
    print(f'wrote {OUT.relative_to(ROOT)} ({OUT.stat().st_size / 1e6:.1f} MB)', rs_info)


if __name__ == '__main__':
    main()

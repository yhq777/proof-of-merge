"""Turn two black-on-white PNG silhouettes into one orthographic sculpture."""
import os
for name in ('OMP_NUM_THREADS', 'VECLIB_MAXIMUM_THREADS', 'OPENBLAS_NUM_THREADS'):
    os.environ[name] = '1'

import argparse
import json
import struct
import sys
from pathlib import Path

import numpy as np
from PIL import Image
from scipy import ndimage as ndi
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components
from skimage.measure import marching_cubes

from proof import projection, proof_sheet


def read_mask(path):
    with Image.open(path, formats=['PNG']) as image:
        if max(image.size) > 128 or image.n_frames != 1:
            raise ValueError(f'{path} must be a still PNG, at most 128 pixels on either axis')
        # Transparent areas count as paper, including transparent black.
        paper = Image.new('RGBA', image.size, 'white')
        paper.alpha_composite(image.convert('RGBA'))
        mask = np.asarray(paper.convert('L')) < 128
        if not mask.any():
            raise ValueError(f'{path} has no dark pixels')
        return mask


def build(front, side):
    # Array axes are X, Y (up), Z. Pad so even edge pixels have an outside surface.
    voxels = front[::-1].T[:, :, None] & side[::-1][None, :, :]
    block = np.pad(voxels, 1)
    transitions = sum(np.count_nonzero(np.diff(block, axis=k)) for k in range(3))
    if transitions > 145_000:
        raise ValueError('Very complex boundary. Simplify the contours or shrink both inputs.')
    if not transitions:
        return None
    # Smooth each extrusion but preserve the sign at every input pixel center.
    def blur(mask):
        return ndi.gaussian_filter(np.pad(mask, 1).astype('f'), 1.4) - .5
    a,b = blur(front[::-1].T)[:,:,None], blur(side[::-1])[None,:,:]
    field = np.minimum(a,b) - np.maximum(0, .19-np.abs(a-b))**2/.76
    field = np.where(block, np.maximum(field,.007), np.minimum(field,-.007))
    vertices, faces, raw, _ = marching_cubes(field, 0, allow_degenerate=False)
    field = ndi.gaussian_filter(field, 1.35)
    normals = -np.stack([ndi.map_coordinates(g, vertices.T, order=1)
                         for g in np.gradient(field)], axis=1)
    bad = (normals * raw).sum(1) < 1e-5
    normals[bad] = raw[bad]
    normals /= np.linalg.norm(normals, axis=1, keepdims=True)
    vertices -= (np.array(voxels.shape, dtype='f')+1)/2
    vertices *= 2 / max(voxels.shape)
    a,b,c = vertices[faces].transpose(1,0,2)
    if np.sum(a * np.cross(b-a, c-a)) < 0:
        faces = faces[:, [0,2,1]]
    return tuple(np.ascontiguousarray(x) for x in (vertices, normals, faces))


def topology(mesh):
    if mesh is None:
        return dict(vertices=0, triangles=0, components=0, closed_edges=False, handles=None)
    vertices, _, triangles = mesh
    size = len(vertices)
    a,b = triangles.ravel().astype(np.int64), triangles[:, [1,2,0]].ravel()
    edges = np.unique(np.minimum(a,b)*size+np.maximum(a,b), return_counts=True)
    closed = bool(np.all(edges[1] == 2) and len(np.unique(a*size+b)) == len(a))
    graph = coo_matrix((np.ones(len(a), dtype=bool), (a,b)), shape=(size,size))
    parts = connected_components(graph, directed=False, return_labels=False)
    chi = size - len(edges[0]) + len(triangles)
    return dict(vertices=size, triangles=len(triangles), components=parts, closed_edges=closed,
                handles=parts-chi//2 if closed and chi%2 == 0 else None)


def glb(mesh):
    vertices, normals, faces = mesh
    views, accessors, binary = [], [], bytearray()
    for i, arr in enumerate((vertices, normals, faces.ravel())):
        data = arr.astype('<u4' if i == 2 else '<f4', copy=False).tobytes()
        views.append(dict(buffer=0, byteOffset=len(binary), byteLength=len(data),
                          target=34963 if i==2 else 34962))
        accessors.append(dict(bufferView=i, componentType=5125 if i==2 else 5126,
                              count=len(arr), type='SCALAR' if i==2 else 'VEC3'))
        binary.extend(data)
    accessors[0].update(min=vertices.min(0).tolist(), max=vertices.max(0).tolist())
    meta = dict(asset=dict(version='2.0', generator='Shape Lab'), scene=0,
                scenes=[dict(nodes=[0])], nodes=[dict(mesh=0)],
                meshes=[dict(primitives=[dict(attributes=dict(POSITION=0, NORMAL=1),
                                              indices=2, material=0)])],
                materials=[dict(name='Copper', pbrMetallicRoughness=dict(
                    baseColorFactor=[.91, .27, .055, 1], metallicFactor=.42, roughnessFactor=.36))],
                buffers=[dict(byteLength=len(binary))], bufferViews=views, accessors=accessors)
    header = json.dumps(meta, separators=(',',':')).encode('ascii')
    header += b' ' * (-len(header)%4)
    return (struct.pack('<4sIII4s', b'glTF', 2, 28+len(header)+len(binary), len(header), b'JSON')
            + header + struct.pack('<I4s',len(binary),b'BIN\0') + binary)


def analyze(front, side):
    if len(front) != len(side):
        raise ValueError('Heights differ. Align the PNGs on canvases of the same height.')
    mesh = build(front, side)
    stats = topology(mesh)
    report = dict(mesh=stats, warnings=[], errors=[])
    if stats['components'] == 0:
        report['errors'].append('The silhouettes have no occupied rows in common.')
    elif not stats['closed_edges'] or stats['handles'] is None:
        report['errors'].append('The boundary failed the edge or winding check.')
    elif stats['components'] != 1:
        report['errors'].append(f"{stats['components']} separate surfaces. Connect the strokes.")
    elif stats['handles']:
        count = stats['handles']
        report['warnings'].append(f"{count} through-hole{'s' if count > 1 else ''}. Check bridges before printing.")

    masks = []
    for label, target, other in [('front', front, side), ('side', side, front)]:
        missing = np.flatnonzero(target.any(1) & ~other.any(1)) + 1
        if len(missing):
            report['errors'].append(f'Rows only in {label} (1-based, top down) {missing.tolist()}')
        got = projection(mesh, target.shape, max(*front.shape,*side.shape), label)
        holes = ndi.label(ndi.binary_fill_holes(target) & ~target)[1]
        score = float(np.count_nonzero(got & target)/np.count_nonzero(got | target))
        report[label] = dict(unmatched_rows=missing.tolist(), input_holes=holes, iou=score,
                             missing_pixels=int((target & ~got).sum()),
                             extra_pixels=int((got & ~target).sum()))
        if score < 1 and not len(missing):
            report['errors'].append(f'The {label} mesh projection missed the target.')
        masks.append((target, got))
    report['exported'] = not report['errors']
    return mesh, report, masks


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('front', type=Path)
    parser.add_argument('side', type=Path)
    parser.add_argument('-o', '--out', required=True, type=Path, help='New or empty output directory')
    args = parser.parse_args()
    try:
        if args.out.exists() and (not args.out.is_dir() or any(args.out.iterdir())):
            raise ValueError('Choose a new or empty output directory to avoid stale models.')
        mesh, report, masks = analyze(read_mask(args.front), read_mask(args.side))
        args.out.mkdir(parents=True, exist_ok=True)
        proof_sheet(mesh, masks, report).save(args.out/'proof.png')
        if report['exported']:
            (args.out/'shape.glb').write_bytes(glb(mesh))
        text = json.dumps(report, indent=2)
        (args.out/'report.json').write_text(text+'\n')
        print(text)
        return 0 if report['exported'] else 1
    except (OSError, ValueError, Image.DecompressionBombError) as exc:
        parser.error(str(exc))


if __name__ == '__main__':
    sys.exit(main())

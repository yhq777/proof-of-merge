"""An orthographic sculpture cut from the intersection of two extruded signs."""
import json
import struct
from pathlib import Path

import numpy as np
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components
from skimage.measure import marching_cubes


def segment(x, y, p, q, radius):
    dx, dy = q[0]-p[0], q[1]-p[1]
    a, b = x-p[0], y-p[1]
    t = ((dx*a + dy*b) / (dx*dx + dy*dy)).clip(0, 1)
    return np.hypot(a-t*dx, b-t*dy) - radius


def union(a, b, r):
    return np.minimum(a, b) - np.maximum(0, r-np.abs(a-b))**2 / (4*r)


def fork(x, y):
    """A running branch, a curved diverging arm, and three open nodes."""
    left, right, top = -.466, .466, .735
    trunk = segment(x, y, (left, -.58), (left, .58), .117)
    # Two tangent quarter-circles maintain a constant width through the junction.
    arm = np.where(x <= 0,
                   abs(np.hypot(x, np.maximum(y+.366, 0)) - right),
                   abs(np.hypot(x, np.minimum(y-.566, 0)) - right)) - .117
    arm = np.maximum(arm, np.maximum(-.366-y, y-.566))
    blend = .001 + .054*((y+.30)/.18).clip(0,1)
    body = union(trunk, arm, blend)
    rings = np.minimum(np.hypot(x-left, abs(y)-top), np.hypot(x-right, y-top))
    return np.maximum(union(body, rings-.265, .050), .116-rings)


def check(x, y):
    """A hand-tuned check mark with tangent caps and a round crotch."""
    corner = (-.185, -.813)
    down = segment(x, y, (-.783, -.092), corner, .187)
    up = segment(x, y, corner, (.783, .813), .187)
    rounding = ((y + .80) / .12).clip(0, 1)
    return np.minimum(down, up) - rounding * np.maximum(0, .055 - np.abs(down-up))**2 / .22


def bevel(y):
    # A narrow bevel at the common tips avoids shortening the two projections.
    return .004 + .066*((1-abs(y))/.17).clip(0,1)


def field(x, y, z):
    # Rounded intersection in 3D, preserving each outline away from the bevel.
    return -union(-fork(x, y), -check(z, y), bevel(y))


def mesh(n=165):
    t = np.linspace(-1.055, 1.055, n, dtype=np.float32)
    xy = fork(t[:, None], t[None, :])
    zy = check(t[:, None], t[None, :])
    support = (xy < 0).any(axis=0)
    assert np.array_equal(support, (zy < 0).any(axis=0))
    volume = -union(-xy[:, :, None], -zy.T[None, :, :], bevel(t)[None, :, None])
    verts, faces, _, _ = marching_cubes(volume, 0, allow_degenerate=False)
    verts = np.ascontiguousarray(verts * (t[-1]-t[0])/(n-1) + t[0])
    faces = np.ascontiguousarray(faces, dtype='<i4')
    # Accurate smooth normals at the actual surface, not interpolated voxel normals.
    grad = []
    for v in np.eye(3, dtype=np.float32)*.005:
        grad.append(field(*(verts+v).T)-field(*(verts-v).T))
    normals = np.ascontiguousarray(np.stack(grad, axis=1), dtype='<f4')
    normals /= np.linalg.norm(normals, axis=1, keepdims=True)
    a, b, c = verts[faces].transpose(1, 0, 2)
    if np.sum(a * np.cross(b-a, c-a)) < 0:
        faces = faces[:, [0, 2, 1]].copy()
    return verts, faces, normals


def audit(verts, faces):
    edges = np.concatenate([faces[:, [0, 1]], faces[:, [1, 2]], faces[:, [2, 0]]])
    a, b = edges.T
    unique, counts = np.unique(np.minimum(a,b).astype(np.int64)*len(verts)+np.maximum(a,b),
                               return_counts=True)
    assert (counts == 2).all(), 'open or non-manifold edge'
    assert len(np.unique(a.astype(np.int64)*len(verts)+b)) == len(a), 'bad winding'
    graph = coo_matrix((np.ones(len(a), dtype=bool), (a,b)), shape=(len(verts),)*2)
    parts = connected_components(graph, directed=False, return_labels=False)
    assert parts == 1
    return dict(vertices=len(verts), triangles=len(faces), components=parts,
                edges=len(unique), genus=(2-len(verts)+len(unique)-len(faces))//2)


def export(path, verts, faces, normals, ao):
    # glTF vertex colors use linear RGB.
    color = (.40 + .60*ao[:, None]) * np.array([[.024, .099, .77]], np.float32)
    arrays = [verts, normals, color, faces.view('<u4').ravel()]
    views, accessors, payload = [], [], bytearray()
    for i, arr in enumerate(arrays):
        views.append(dict(buffer=0, byteOffset=len(payload), byteLength=arr.nbytes,
                          target=34963 if i==3 else 34962))
        accessors.append(dict(bufferView=i, componentType=5125 if i==3 else 5126,
                              count=len(arr), type='SCALAR' if i==3 else 'VEC3'))
        payload.extend(arr.tobytes())
    accessors[0].update(min=verts.min(0).tolist(), max=verts.max(0).tolist())
    desc = dict(asset=dict(version='2.0',generator='Proof of Merge'),
                scene=0, scenes=[dict(nodes=[0])], nodes=[dict(mesh=0, name='Proof of Merge')],
                meshes=[dict(primitives=[dict(attributes=dict(POSITION=0,NORMAL=1,COLOR_0=2),
                                              indices=3,material=0)])],
                materials=[dict(name='Ultramarine', pbrMetallicRoughness=dict(
                    metallicFactor=.19, roughnessFactor=.39))],
                buffers=[dict(byteLength=len(payload))], bufferViews=views, accessors=accessors)
    meta = json.dumps(desc, separators=(',', ':')).encode('ascii')
    meta += b' ' * (-len(meta)%4)
    Path(path).write_bytes(struct.pack('<4sIII4s', b'glTF', 2, 28+len(meta)+len(payload),
                                       len(meta), b'JSON')+meta+
                           struct.pack('<I4s', len(payload), b'BIN\0')+payload)

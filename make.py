"""Build the mesh, print, and short loop with a single CPU renderer."""
import os
for key in ('OMP_NUM_THREADS', 'VECLIB_MAXIMUM_THREADS', 'OPENBLAS_NUM_THREADS'):
    os.environ[key] = '1'

import ctypes as ct
import json
import math
from pathlib import Path
import subprocess
import sys
import tempfile

import cv2
import numpy as np
from PIL import Image, ImageDraw, ImageFont

from geometry import audit, check, export, fork, mesh

cv2.setNumThreads(1)
ROOT = Path(__file__).resolve().parent
OUT = ROOT / 'out'


class Model:
    def __init__(self):
        # Build in a temporary directory, leaving just the reproducible sources.
        with tempfile.TemporaryDirectory(dir=ROOT) as d:
            lib = Path(d)/'raster.so'
            subprocess.run(['c++', '-O3', '-std=c++17', '-fPIC', '-shared',
                            str(ROOT/'raster.cpp'), '-o', str(lib)], check=True)
            self.raster = ct.CDLL(str(lib))
        self.verts, self.faces, self.normals = mesh()
        self.ao = np.empty(len(self.verts), dtype=np.float32)
        self.args = [len(self.verts), ct.c_void_p(self.verts.ctypes.data),
                     ct.c_void_p(self.normals.ctypes.data), len(self.faces),
                     ct.c_void_p(self.faces.ctypes.data)]
        self.raster.bake.restype = self.raster.render.restype = None
        self.raster.bake(*self.args, 128, ct.c_void_p(self.ao.ctypes.data))

    def view(self, yaw, pitch=0, w=1440, h=1440, scale=500):
        pixels = np.zeros((h,w,4), np.uint8)
        self.raster.render(*self.args, ct.c_void_p(self.ao.ctypes.data),
                           ct.c_float(math.radians(yaw)), ct.c_float(math.radians(pitch)),
                           w, h, ct.c_float(scale), ct.c_void_p(pixels.ctypes.data))
        return Image.fromarray(pixels)

    def verify(self):
        result = audit(self.verts, self.faces)
        result['projection_iou'] = {}
        t = (np.arange(1100)+.5-550)/500
        for angle, sign in [(0, fork), (90, check)]:
            desired = sign(t[None, :], -t[:, None]) < 0
            actual = np.asarray(self.view(angle, w=1100, h=1100))[:,:,3] > 0
            iou = (desired & actual).sum() / (desired | actual).sum()
            assert iou > .995, (angle, iou)
            result['projection_iou'][sign.__name__] = float(iou)
        return result

    def write(self):
        export(OUT/'proof-of-merge.glb', self.verts, self.faces, self.normals, self.ao)


INK = (33, 34, 37)
GRAY = (83, 82, 82)
RULE = (173, 168, 155)
ORANGE = (244, 78, 18)


def font(size, style='regular'):
    fonts = Path('/System/Library/Fonts')
    name, index = {'regular': ('HelveticaNeue.ttc', 0), 'medium': ('HelveticaNeue.ttc', 10),
                   'serif': ('Supplemental/Baskerville.ttc', 0),
                   'italic': ('Supplemental/Baskerville.ttc', 2), 'mono': ('Menlo.ttc', 0)}[style]
    if not (fonts/name).exists():
        name = {'serif': 'DejaVuSerif.ttf', 'italic': 'DejaVuSerif-Italic.ttf',
                'mono': 'DejaVuSansMono.ttf'}.get(style, 'DejaVuSans.ttf')
        return ImageFont.truetype(name, size)
    return ImageFont.truetype(str(fonts/name), size, index=index)


def title(draw, x, bottom, size):
    for s, style in [('Proof ', 'serif'), ('of ', 'italic'), ('Merge', 'serif')]:
        face = font(size, style)
        draw.text((x, bottom), s, font=face, anchor='ls', fill=INK)
        x += face.getlength(s)


def paper(w, h):
    # One piece of still, subtly fibrous stock across the entire shot.
    y, x = np.linspace(-1, 1, h, dtype='f')[:, None], np.linspace(-1, 1, w, dtype='f')[None, :]
    light = np.exp(-.77*((x+.2)**2+(y+.08)**2))
    grain = np.random.default_rng(312).standard_normal((h,w), dtype='f')*2.35
    base = 232+14*light+grain
    rgb = np.empty((h,w,3),np.uint8)
    for i, c in enumerate((4, 2, -6)):
        rgb[:,:,i] = np.clip(base+c,0,255)
    return Image.fromarray(rgb)


def object_view(page, model, center, width, height, size, angle, pitch):
    view = model.view(angle, pitch, width, height, size)
    box = view.getbbox()
    assert box[0] > 0 and box[1] > 0 and box[2] < width and box[3] < height
    x = round(center[0]-(box[0]+box[2])/2)
    y = round(center[1]-(box[1]+box[3])/2)
    page.paste(view,(x,y),view)


def shadow(page, cx, cy, radius, density=.19):
    # Soft pool of light lost beneath the floating object.
    w, h = int(radius*2), int(radius*.39)
    x = np.linspace(-1,1,w,dtype='f')[None,:]
    y = np.linspace(-1,1,h,dtype='f')[:,None]
    shade = np.exp(-4*x*x-4*y*y)*density
    alpha = Image.fromarray((shade*255).astype('uint8'))
    page.paste((29,32,61), (round(cx-w/2),round(cy-h/2),round(cx-w/2)+w,round(cy-h/2)+h),alpha)


def cross(draw, cx, cy, r=10, color=RULE, weight=2):
    draw.line((cx-r,cy,cx+r,cy), color, weight)
    draw.line((cx,cy-r,cx,cy+r), color, weight)


def cover(model):
    page = paper(1800, 1020)
    d = ImageDraw.Draw(page)
    title(d, 86, 150, 113)
    d.text((1710,113), 'One mesh. Two silhouettes.', font=font(32,'medium'), anchor='rs', fill=INK)
    d.text((1710,151), 'An orthographic sculpture', font=font(27), anchor='rs', fill=GRAY)
    d.line((90,206,1710,206), RULE, 2)
    for x in (90,630,1170,1710):
        for y in (206,854):
            cross(d,x,y,9,INK)
    for i, (angle, pitch, label) in enumerate([(0,0,'Branch'), (45,15,'Intersection'), (90,0,'Check')]):
        center = 360+i*540
        size = 203
        shadow(page,center,782,238,.18)
        object_view(page,model,(center,500),650,640,size,angle,pitch)
        x = center-218
        d.text((x,935), label, font=font(39,'medium'),fill=INK,anchor='ls')
        d.text((center+217,935), f'{angle:02d}°', font=font(30,'mono'),fill=GRAY,anchor='rs')
        d.line((center-270,854,center+270,854),RULE,2)
        d.ellipse((center-9,845,center+9,863),fill=ORANGE)
    page.save(OUT/'cover.jpg', quality=95, subsampling=0)


def film_background():
    page = paper(1728,2160)
    d = ImageDraw.Draw(page)
    title(d, 122, 252, 160)
    d.line((130,342,1598,342),RULE,3)
    for x in (130,1598):
        cross(d,x,342,15,INK,3)
        cross(d,x,1822,15,INK,3)
    d.line((130,1822,1598,1822),RULE,3)
    for ix in range(19):
        x = round(130+ix*1468/18)
        d.line((x,1822,x,1822+(24 if ix%3==0 else 10)),INK if ix%3==0 else RULE,3)
    return page


def pose(frame, nframes):
    t = frame*2/nframes
    sweep = np.clip(((t if t<1 else 2-t)-.12)/.76,0,1)
    p = sweep*sweep*(3-2*sweep)
    return 90*p, math.sin(math.pi*p)*(19 if t<1 else -11)


def frame_image(model, bg, angle, tilt):
    page = bg.copy()
    d = ImageDraw.Draw(page)
    shadow(page,864,1638,565,.21)
    size=463 - 28*math.sin(math.pi*angle/90)
    object_view(page,model,(864,1015),1640,1400,size,angle,tilt)
    x = round(130+1468*angle/90)
    d.ellipse((x-19,1803,x+19,1841),fill=ORANGE)
    d.text((130,2008),'One mesh. Two silhouettes.',font=font(62), anchor='ls',fill=INK)
    d.text((1598,2008), f'{angle:04.1f}°',font=font(61,'mono'),anchor='rs',fill=INK)
    return page.resize((864,1080), Image.Resampling.LANCZOS)


def film(model, path):
    frames, fps = 192, 24
    bg = film_background()
    # Avoid the long frame lookahead and high memory use of desktop x264 on macOS.
    backend = cv2.CAP_AVFOUNDATION if sys.platform == 'darwin' else cv2.CAP_ANY
    writer = cv2.VideoWriter(path, backend, cv2.VideoWriter_fourcc(*'avc1'), fps, (864,1080))
    if not writer.isOpened():
        raise RuntimeError('Install an OpenCV build with H.264 writing support.')
    assert pose(0,frames) == pose(frames-1,frames)
    try:
        last = None
        for frame in range(frames):
            now = pose(frame, frames)
            if now != last:
                image = frame_image(model, bg, *now)
                bgr = cv2.cvtColor(np.asarray(image), cv2.COLOR_RGB2BGR)
                last = now
            writer.write(bgr)
    finally:
        writer.release()
    clip = cv2.VideoCapture(path, cv2.CAP_FFMPEG, [cv2.CAP_PROP_N_THREADS,1])
    try:
        assert clip.get(cv2.CAP_PROP_FPS) == fps
        for frame in range(frames):
            valid, img = clip.read()
            assert valid and img.shape == (1080,864,3)
            if frame == 0:
                first = img.copy()
        assert not clip.read()[0]
        # Allow two digital levels for independent, lossy I- and P-frame compression.
        delta = cv2.absdiff(first,img).mean()
        print(f'Loop seam, decoded mean absolute error: {delta:.3f} / 255')
        assert delta < 2
    finally:
        clip.release()


if __name__ == '__main__':
    OUT.mkdir(exist_ok=True)
    model = Model()
    stats = json.dumps(model.verify(), indent=2)
    print(stats, flush=True)
    (OUT/'measurements.json').write_text(stats+'\n')
    model.write()
    cover(model)
    with tempfile.TemporaryDirectory(dir=OUT) as d:
        movie = Path(d)/'proof-of-merge.mp4'
        # AVFoundation asks that finalization run off the main thread.
        from concurrent.futures import ThreadPoolExecutor
        with ThreadPoolExecutor(max_workers=1) as pool:
            pool.submit(film, model, str(movie)).result()
        movie.replace(OUT/movie.name)

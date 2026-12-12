"""Orthographic checks and a proof sheet, rendered directly from the output mesh."""
import math
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFont


def raster(mesh, camera, width, height, scale, lit=False):
    """Scan triangles against pixel centers. Bound temporary arrays per tile."""
    output = np.zeros((height,width,4), np.uint8) if lit else np.zeros((height,width),bool)
    if mesh is None:
        return output
    v,n,f = mesh
    xyz = v @ camera.T
    xyz[:,:2] = xyz[:,:2]*[scale,-scale] + [(width-1)/2,(height-1)/2]
    a,b,c = xyz[f].transpose(1,0,2)
    u,v = b-a,c-a
    det = u[:,0]*v[:,1] - v[:,0]*u[:,1]
    if lit:
        depth = np.full((height,width), -np.inf)
        normals = n @ camera.T
    span = np.ceil(np.maximum.reduce([a,b,c])-np.minimum.reduce([a,b,c])).astype(int)
    nx,ny = span[:,:2].max(0)+1
    iy,ix = np.mgrid[:ny,:nx].reshape(2,-1)
    chunk = max(1, 90000//len(ix))
    visible = np.flatnonzero(det < -1e-9)
    for offset in range(0,len(visible),chunk):
        face = visible[offset:offset+chunk]
        start = np.minimum.reduce([a[face],b[face],c[face]])
        x = np.ceil(start[:,0:1]-1e-7).astype(int)+ix
        y = np.ceil(start[:,1:2]-1e-7).astype(int)+iy
        dx,dy = x-a[face,0:1],y-a[face,1:2]
        s = (dx*v[face,1:2]-dy*v[face,0:1])/det[face,None]
        t = (u[face,0:1]*dy-u[face,1:2]*dx)/det[face,None]
        i,p = np.where((s>=-1e-6)&(t>=-1e-6)&(s+t<=1.000001)&
                       (x>=0)&(x<width)&(y>=0)&(y<height))
        x,y = x[i,p],y[i,p]
        if not lit:
            output[y,x] = True
            continue
        s,t,face = s[i,p],t[i,p],face[i]
        z = a[face,2]+u[face,2]*s+v[face,2]*t
        np.maximum.at(depth,(y,x),z)
        keep = z==depth[y,x]
        weights = np.stack((1-s-t,s,t),1)
        normal = (normals[f[face[keep]]] * weights[keep,:,None]).sum(1)
        output[y[keep],x[keep],:3] = copper(normal)
        output[y[keep],x[keep],3] = 255
    return output


def copper(n):
    n /= np.maximum(np.linalg.norm(n,axis=1,keepdims=True),1e-6)
    key = (n @ [-.52,.74,.43]).clip(0,1)
    fill = (n @ [.58,-.11,.81]).clip(0,1)
    shine = (n @ [-.32,.44,.839]).clip(0,1)**26
    rim = (1-n[:,2].clip(0,1))**3
    light = (.10+.78*key+.33*fill)[:,None]
    color = light*[.97,.24,.056] + shine[:,None]*[1,.76,.56] + rim[:,None]*[.60,.43,.28]
    return (255*np.sqrt(color.clip(0,1))).astype(np.uint8)


def projection(mesh, shape, extent, label):
    camera = np.eye(3) if label=='front' else np.array([[0,0,1],[0,1,0],[-1,0,0]])
    return raster(mesh, camera, shape[1], shape[0], extent/2)


def angled(mesh):
    yaw,pitch = math.radians(52),math.radians(14)
    c,s,h,k = math.cos(yaw),math.sin(yaw),math.cos(pitch),math.sin(pitch)
    camera = np.array([[c,0,s],[k*s,h,-k*c],[-h*s,k,h*c]])
    points = mesh[0] @ camera[:2].T
    center = (points.min(0)+points.max(0))/2
    width = np.ptp(points,axis=0).max()
    moved = (mesh[0]-center@camera[:2], *mesh[1:])
    # Supersample when triangles are small enough for a bounded working set.
    factor = 2 if len(mesh[0]) > 512 else 1
    side = factor*650
    image = Image.fromarray(raster(moved,camera,side,side,562*factor/width,True))
    return image.resize((650,650), Image.Resampling.LANCZOS)


def font(size, mono=False):
    fonts = Path('/System/Library/Fonts')
    path = fonts/('Menlo.ttc' if mono else 'HelveticaNeue.ttc')
    fallback = 'DejaVuSansMono.ttf' if mono else 'DejaVuSans.ttf'
    try:
        return ImageFont.truetype(str(path) if path.exists() else fallback,size)
    except OSError:
        return ImageFont.load_default(size=size)


def proof_sheet(mesh, masks, report):
    paper, ink, dim = (13,20,31), (248,239,214), (170,179,193)
    amber, red = (255,158,73), (255,93,87)
    page = Image.new('RGB',(1600,940),paper)
    d = ImageDraw.Draw(page)
    def label(x,y,s,size,color=ink,anchor='mm',mono=False):
        d.text((x,y),s,fill=color,font=font(size,mono),anchor=anchor)
    label(66,81,'Shape Lab',62,anchor='lm')
    label(1534,80,'ONE SOLID' if report['exported'] else 'EXPORT BLOCKED',28,
          amber if report['exported'] else red,'rm',True)
    for y in (152,803):
        d.line((66,y,1534,y),(67,75,86),2)
    if mesh is not None:
        obj = angled(mesh)
        page.paste(obj,(475,151),obj)
    else:
        label(800,476,'No common rows',36,red)
    for x,name,(original,actual) in zip((232,1368),('Front','Side'),masks):
        label(x,211,name+' input',27,dim)
        for y,mask,shade in ((361,original,ink),(626,actual,amber)):
            pixels = np.zeros((*mask.shape,3),np.uint8)
            pixels[:] = paper
            pixels[mask] = shade
            if y==626:
                pixels[original^actual] = red
            w,h = np.maximum(1,np.rint(np.array(mask.shape[::-1])*206/max(mask.shape)).astype(int))
            page.paste(Image.fromarray(pixels).resize((w,h),Image.Resampling.NEAREST),(x-w//2,y-h//2))
        label(x,757,f"Projection IoU  {report[name.lower()]['iou']:.2%}",25,ink)
    stats = report['mesh']
    count = stats['components']
    label(66,869, f"{stats['triangles']:,} triangles    /    {count} surface{'s' if count != 1 else ''}",
          27,dim,'lm')
    rows = report['front']['unmatched_rows']+report['side']['unmatched_rows']
    message = f"{len(rows)} unmatched row{'s' if len(rows) != 1 else ''}" if rows else 'All rows align'
    if stats['handles']:
        holes = stats['handles']
        message += f"    /    {holes} through-hole{'s' if holes != 1 else ''}"
    label(1534,869,message,27,red if rows else dim,'rm')
    return page

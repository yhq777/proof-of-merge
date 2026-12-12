// Single-threaded orthographic rasterizer. No window, GL context, or textures.
#include <algorithm>
#include <cmath>
#include <vector>
using std::min;
using std::max;

struct Vec {
    float x, y, z;
    Vec operator+(Vec b) const { return {x+b.x,y+b.y,z+b.z}; }
    Vec operator-(Vec b) const { return {x-b.x,y-b.y,z-b.z}; }
    Vec operator*(float k) const { return {x*k,y*k,z*k}; }
    float dot(Vec b) const { return x*b.x+y*b.y+z*b.z; }
    Vec normalized() const { return *this*(1.f/sqrtf(dot(*this))); }
};
struct Face { int a,b,c; };
struct Pixel { unsigned char r, g, b, a; };

struct Camera {
    Vec right, up, eye;
    Camera(float yaw, float pitch) {
        float c=cosf(yaw),s=sinf(yaw),u=cosf(pitch),v=sinf(pitch);
        right={c,0,s}; up={s*v,u,-c*v}; eye={-s*u,v,c*u};
    }
    Vec project(Vec a) const { return {right.dot(a), up.dot(a), eye.dot(a)}; }
};

static float clamp(float x) { return max(0.f,min(1.f,x)); }
static float lobe(Vec normal, Vec dir, int power) {
    float x=clamp(normal.dot(dir));
    for(; power>1; power/=2) x*=x;
    return x;
}
static Vec shade(Vec n, float ao) {
    // A blue lacquer under a softbox and two long strip lights.
    static Vec key=Vec{-.57f,.75f,.73f}.normalized();
    static Vec fill=Vec{.85f,.35f,.23f}.normalized();
    static Vec half=Vec{-.35f,.55f,.92f}.normalized();
    static Vec strip=Vec{.78f,.22f,.53f}.normalized();
    static Vec edge=Vec{-.84f,.50f,.13f}.normalized();
    float light=.20f+.65f*clamp(n.dot(key))+.12f*clamp(n.dot(fill))+.09f*n.y;
    float shine=.43f*lobe(n,half,32)+.27f*lobe(n,strip,32)+.51f*lobe(n,edge,16);
    float fresnel=1-clamp(n.z);
    float rim=fresnel*fresnel*fresnel*(.38f+.15f*n.y);
    Vec base=Vec{.006f,.043f,1.13f}*light + Vec{.91f,.98f,1.f}*shine
             + Vec{.28f,.68f,1.f}*rim + Vec{.008f,.003f,.005f};
    base=base*(.13f+.87f*ao);
    // Small spin toward cyan on surfaces catching the skylight.
    base.y+=.078f*light*light*ao;
    return {255*sqrtf(clamp(base.x)),255*sqrtf(clamp(base.y)),255*sqrtf(clamp(base.z))};
}

struct Surface {
    int w,h;
    float scale;
    std::vector<Vec> pos,rgb;
    std::vector<float> depth;
    Pixel *image;
    Surface(int n,int w,int h,float scale,Pixel* img):
      w(w),h(h),scale(scale),pos(n),rgb(img?n:0),depth(w*h),image(img) {}
    void project(const Vec* v, const Vec* normals, const float* ao, const Camera& camera) {
        std::fill(depth.begin(),depth.end(),-100.f);
        for(size_t i=0;i<pos.size();++i) {
            Vec p=camera.project(v[i]);
            pos[i]={w*.5f-.5f+p.x*scale,h*.5f-.5f-p.y*scale,p.z};
            if(image) rgb[i]=shade(camera.project(normals[i]),ao[i]);
        }
    }
    void raster(const Face* faces,int m) {
        for(int i=0;i<m;++i) {
            Face f=faces[i];
            Vec p=pos[f.a],q=pos[f.b],r=pos[f.c], u=q-p,v=r-p;
            float det=u.x*v.y-u.y*v.x;
            if(det>=-1e-8f)continue;
            int x0=max(0,(int)ceilf(min(p.x,min(q.x,r.x)))),
                x1=min(w-1,(int)floorf(max(p.x,max(q.x,r.x)))),
                y0=max(0,(int)ceilf(min(p.y,min(q.y,r.y)))),
                y1=min(h-1,(int)floorf(max(p.y,max(q.y,r.y))));
            float inv=1/det;
            for(int y=y0;y<=y1;++y) for(int x=x0;x<=x1;++x) {
                float dx=x-p.x,dy=y-p.y;
                float a=(dx*v.y-dy*v.x)*inv,b=(u.x*dy-u.y*dx)*inv,c=1-a-b;
                if(min(a,min(b,c))<-.00001f) continue;
                float z=a*q.z+b*r.z+c*p.z;
                int index=y*w+x;
                if(z<=depth[index]) continue;
                depth[index]=z;
                if(image) {
                    Vec col=rgb[f.a]*c+rgb[f.b]*a+rgb[f.c]*b;
                    image[index]={(unsigned char)(col.x+.5f),(unsigned char)(col.y+.5f),
                                  (unsigned char)(col.z+.5f),255};
                }
            }
        }
    }
};

extern "C" void bake(int n,const Vec* v, const Vec* normals, int m,const Face *f,
                     int count, float *ao) {
    Surface s(n,600,600,174,nullptr);
    std::vector<float> weights(n);
    std::fill(ao,ao+n,0.f);
    for(int k=0;k<count;++k) {
        Camera camera(k*2.39996323f,asinf((k+.5f)*2/count-1));
        s.project(v,nullptr,nullptr,camera);
        s.raster(f,m);
        for(int i=0;i<n;++i) {
            float weight=normals[i].dot(camera.eye);
            if(weight<=0)continue;
            Vec p=s.pos[i];
            int x=int(p.x+.5f),y=int(p.y+.5f);
            if(x<0 || x>=s.w || y<0 || y>=s.h)continue;
            float diff=s.depth[y*s.w+x]-p.z;
            if(diff*weight<.005f)ao[i]+=weight;
            weights[i]+=weight;
        }
    }
    for(int i=0;i<n;++i)ao[i]/=max(weights[i],.0001f);
}

extern "C" void render(int n,const Vec* v,const Vec* normals,int m,const Face* f,
                       const float* ao,float yaw,float pitch,int w,int h,float scale,
                       Pixel* pixels) {
    Surface s(n,w,h,scale,pixels);
    s.project(v,normals,ao,Camera(yaw,pitch));
    s.raster(f,m);
}

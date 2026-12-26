"""Makes the page's three textures: hammered enamel, cast iron and ground steel.

  python3 tools/textures.py      writes src/page/textures/; needs NumPy and Pillow
"""
from pathlib import Path
import os

os.chdir(Path(__file__).resolve().parents[1] / "src/page/textures")
import numpy as np
from PIL import Image
rng=np.random.default_rng(7)
def light(h,k,L=(-.55,-.45,.7)):
    gy=(np.roll(h,-1,0)-np.roll(h,1,0))*k; gx=(np.roll(h,-1,1)-np.roll(h,1,1))*k
    nz=1/np.sqrt(gx*gx+gy*gy+1); L=np.array(L)/np.linalg.norm(L)
    dif=(-gx*L[1]-gy*L[0]+L[2])*nz
    H=L+np.array([0,0,1]); H/=np.linalg.norm(H)
    sp=np.clip((-gx*H[1]-gy*H[0]+H[2])*nz,0,1)**28
    return dif,sp
def blur(a,r):
    f=np.fft.fft2(a); n=a.shape[0]; k=np.fft.fftfreq(n)
    g=np.exp(-2*(np.pi*r)**2*(k[:,None]**2+k[None,:]**2)); return np.real(np.fft.ifft2(f*g))
# hammertone: glossy flat cells that pulled apart as the paint dried, darker in the valleys between
n=420;cells=38
g=n/cells
pts=np.stack(np.meshgrid(np.arange(cells),np.arange(cells),indexing='ij'),-1)+.5+rng.uniform(-.55,.55,(cells,cells,2))
pts[:,::2,0]+=.5
pts=pts.reshape(-1,2)*g; tone=rng.normal(size=len(pts))
yy,xx=np.mgrid[0:n,0:n]; d1=np.full((n,n),1e9);d2=d1.copy();T=np.zeros((n,n))
for dx in(-1,0,1):
  for dy in(-1,0,1):
    for p,t in zip(pts+np.array([dx,dy])*n,tone):
        if p[0]<-3*g or p[1]<-3*g or p[0]>n+3*g or p[1]>n+3*g: continue
        d=np.hypot(yy-p[0],xx-p[1]); c=d<d1
        d2=np.where(c,d1,np.minimum(d2,d)); T=np.where(c,t,T); d1=np.minimum(d1,d)
e=(d2-d1)/g
q=np.clip(e/.42,0,1); q=q*q*(3-2*q)
h=blur(q,1.6); dif,sp=light(h*2.6,1.0,(-.45,-.3,1.0))
m=blur(rng.normal(size=(n,n)),30); m/=m.std()
flake=blur(rng.normal(size=(n,n)),.6); flake/=flake.std()
base=np.array([69,87,81.])
img=base*(.85+.17*blur(q,1.2)+.045*blur(T,1.0)+.02*m+.018*flake)[...,None]
img+=np.array([190,212,204.])*(.21*(dif-dif.mean()))[...,None]
Image.fromarray(np.clip(img,0,255).astype('uint8')).save('hammer.webp',quality=60)
# cast iron, sand cast and painted
n=256
a=blur(rng.normal(size=(n,n)),1.1); a/=a.std(); b=blur(rng.normal(size=(n,n)),5); b/=b.std()
dif,sp=light(a*.16+b*.5,1.0)
img=np.array([33,45,42.])*(1+.75*(dif-dif.mean()))[...,None]+np.array([120,140,132.])*(.05*(sp-sp.mean()))[...,None]
Image.fromarray(np.clip(img,0,255).astype('uint8')).save('iron.webp',quality=60)
# ground steel: long fine streaks, alpha overlay via grey
h_,w_=96,512
s=rng.normal(size=(h_,w_)); f=np.fft.fft(s,axis=1); k=np.fft.fftfreq(w_)
s=np.real(np.fft.ifft(f*np.exp(-2*(np.pi*34)**2*k**2),axis=1)); s/=s.std()
row=rng.normal(size=(h_,1))
img=np.array([196,202,199.])+ (s*5+row*3)[...,None]
Image.fromarray(np.clip(img,0,255).astype('uint8')).save('steel.webp',quality=70)

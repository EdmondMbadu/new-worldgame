from timing import *
from PIL import Image, ImageDraw, ImageFont, ImageFilter
from functools import lru_cache
from math import sin,cos,pi
import subprocess as sp
W,H=1920,1080
def clamp(x):return min(1.,max(0.,x))
def smooth(x):
    x=clamp(x)
    return x*x*(3-2*x)
def out(x):return 1-(1-clamp(x))**3
def color(a,b,f):
    return tuple(round(c+(d-c)*f) for c,d in zip(a,b))
@lru_cache(None)
def font(size,f='d'):
    name={'d':'dm-sans-500','s':'instrument-serif-400','i':'instrument-serif-400-italic'}[f]
    return ImageFont.truetype(str(FONTS/(name+'.woff2')),size)
def readframe(t):
    b=sp.check_output([FF,'-loglevel','error','-ss',str(t),'-i',str(SOURCE),'-frames:v','1','-vf','scale=1920:1080:in_color_matrix=bt709:out_range=full,format=rgb24','-f','rawvideo','-'])
    return Image.frombytes('RGB',(W,H),b)
def paste(im,ov,pos=(0,0),op=1):
    if op<=0:return
    mask=ov.getchannel('A')
    if op<1:mask=mask.point(lambda v:round(v*op))
    im.paste(ov,pos,mask)
# Compact version of the existing step guide. Use a clean frame for the light backdrop.
clean=readframe(17.5)
baseband=clean.crop((1100,0,1920,111))
mask=Image.new('L',baseband.size)
ImageDraw.Draw(mask).rectangle((11,-10,830,103),fill=255)
mask=mask.filter(ImageFilter.GaussianBlur(2))
askmask=mask.copy()
ImageDraw.Draw(askmask).rectangle((0,86,126,112),fill=0)
logo=clean.crop((60,44,393,102))
arr=np.array(logo).astype(float)
data=np.zeros((logo.height,logo.width,4),np.uint8)
data[:,:,3]=np.clip((247-arr[:,:,0])*1.14,0,255)
data[:,:,:3]=[251,251,245];data[:,278:,:3]=[159,237,216]
data[:,:63,:3]=arr[:,:63,:]
data[:,:63,3]=np.clip((247-arr[:,:63,0])*2.75,0,255)
data[:,:,3][data[:,:,3]<23]=0
lightlogo=Image.fromarray(data)
labels=['1  Choose','2  Team up','3  Ask','4  Build','5  Share','6  Make solutions real']
S=3
sf=font(26*S)
widths=[round(sf.getlength(s)/S)+43 for s in labels]
navw=sum(widths)+5*5+20
xpos=1868-navw
xs=[10+sum(widths[:i])+5*i for i in range(6)]
@lru_cache(128)
def makebar(index,dark,phase=10):
    # Only the active capsule moves between steps.
    a=Image.new('RGBA',(navw*S,74*S));d=ImageDraw.Draw(a)
    if dark:
        d.rounded_rectangle((1,1,navw*S-2,74*S-2),radius=37*S,fill=(12,39,40,255),outline=(79,109,106),width=2)
    prev=max(0,index-1)
    frac=smooth(phase/10)
    x=xs[prev]+(xs[index]-xs[prev])*frac
    w=widths[prev]+(widths[index]-widths[prev])*frac
    active=((255,199,91) if index==5 else (159,237,216)) if dark else (11,102,90)
    d.rounded_rectangle((x*S,12*S,(x+w)*S,62*S),25*S,fill=active)
    for i,s in enumerate(labels):
        c=((203,232,224) if i<index else (236,241,239)) if dark else ((11,103,90) if i<index else (68,89,83))
        hot=(10,45,42) if dark else (255,255,255)
        if i==index:c=color(c,hot,frac if prev!=index else 1)
        elif i==prev:c=color(hot,c,frac)
        d.text((round((xs[i]+widths[i]/2)*S),46*S),s,font=sf,anchor='ms',fill=c)
    return a.resize((navw,74),Image.Resampling.LANCZOS)
def nav(im,k):
    dark=720<=k<840
    if not dark:im.paste(baseband,(1100,0),askmask if 870<=k<1020 else mask)
    ix=0;phase=10
    for idx,anchor in enumerate([720,840,1020,1200],1):
        if k>=anchor:ix=idx;phase=min(10,k-anchor)
    op=min(smooth((k-539)/6),smooth((1322-k)/5))
    y=36 if dark else 31-19*smooth((k-875)/16)*smooth((1027-k)/13)
    paste(im,makebar(ix,dark,phase),(xpos,round(y-20*(1-op))),op)
    return im
# The project at the center of the gallery opens directly onto the unlit clinic.
clinic=readframe(46.8)
darkening=Image.new('RGBA',(1920,1080),(4,17,25,0))
al=np.interp(np.arange(H),[0,160,490,650,785,1080],[60,0,0,32,116,141])
darkening.putalpha(Image.fromarray(np.broadcast_to(al[:,None],(H,W)).astype(np.uint8)))
cream=(252,251,246); gold=(255,197,81);mint=(157,237,216)
def titlepart(s,f,clr):
    a=Image.new('RGBA',(int(f.getlength(s)+80),240))
    ImageDraw.Draw(a).text((30,194),s,font=f,anchor='ls',fill=clr)
    return a
big=font(166,'s'); italic=font(170,'i')
txt1=titlepart('Make',big,cream);txt2=titlepart('solutions',big,cream)
txt3=[titlepart('real.'[:k],italic,gold) for k in range(6)]
def location():
    a=Image.new('RGBA',(1600,150));d=ImageDraw.Draw(a)
    x,y=38,65
    d.polygon([(x-24,y+13),(x+24,y+13),(x,y+50)],fill=mint)
    d.ellipse((x-29,y-29,x+29,y+29),fill=mint)
    d.ellipse((x-11,y-11,x+11,y+11),fill=(13,38,44))
    d.text((106,100),'Ndingi Clinic, DR Congo',fill=cream,font=font(87),anchor='ls')
    return a.resize((800,75),Image.Resampling.LANCZOS)
loc=location()
def arrow():
    im=Image.new('RGBA',(300,320));d=ImageDraw.Draw(im)
    pts=[(51,49),(212,184),(139,185),(175,257),(135,275),(101,202),(51,247)]
    d.polygon(pts,fill=(8,26,29))
    d.line(pts+[pts[0]],fill=cream,width=13,joint='curve')
    a=Image.new('RGBA',im.size)
    a.putalpha(im.getchannel('A').filter(ImageFilter.GaussianBlur(13)))
    a.alpha_composite(im)
    return a.resize((75,80),Image.Resampling.LANCZOS)
pointer=arrow()
# Switch state, pointer, and press ring are driven by the click rather than source speed.
def switch(q):
    # q == 0 on the first bright frame
    m=Image.new('RGBA',(960,720));d=ImageDraw.Draw(m)
    u=smooth((q+.154)/.183)
    press=sin(pi*clamp((q+.223)/.21))
    k=1-.062*press
    cx,cy=480,360
    bg=color((24,56,62),gold,u)
    d.rounded_rectangle((cx-402*k,cy-213*k,cx+402*k,cy+213*k),213*k,fill=bg,outline=color((154,204,193),gold,u),width=9)
    x=cx+k*(-186+372*u)
    sunx=645
    for a in np.arange(8)*pi/4:
        d.line((sunx+79*cos(a),cy+79*sin(a),sunx+116*cos(a),cy+116*sin(a)),fill=color(gold,bg,u),width=12)
    d.ellipse((sunx-58,cy-58,sunx+58,cy+58),outline=color(gold,bg,u),width=12)
    d.ellipse((x-165*k,cy-165*k,x+165*k,cy+165*k),fill=cream)
    if 0<u<=1:
        for a in np.arange(8)*pi/4:
            d.line((316+80*cos(a),cy+80*sin(a),316+112*cos(a),cy+112*sin(a)),fill=(22,57,58,round(255*u)),width=12)
        d.ellipse((260,cy-56,372,cy+56),fill=(22,57,58,round(255*u)))
    return m.resize((240,180),Image.Resampling.LANCZOS)
def chapter(j,frame=None):
    t=j/30; a=t-first[1404]/30; q=t-100
    if frame is None:
        z=1+.031*clamp(a/5.37)
        im=clinic.resize((W,H),Image.Resampling.BICUBIC,box=(960-960/z,540-540/z,960+960/z,540+540/z))
    else:im=frame
    fade=1-smooth((q+.048)/.338)
    paste(im,darkening,op=fade)
    header=smooth((a-.03)/.38)*fade
    paste(im,lightlogo,(60,44),header)
    paste(im,makebar(5,True),(xpos,36),header)
    v=out((a-.19)/.46)
    paste(im,loc,(108,round(648+(1-v)*26)),v*fade)
    baseline=884
    x1=110
    x2=round(x1+big.getlength('Make '))
    x3=round(x1+big.getlength('Make solutions '))+3
    for obj,step,x in [(txt1,.45,x1),(txt2,.8,x2)]:
        r=out((a-step)/.5)
        paste(im,obj,(x-30,round(baseline-194+39*(1-r))),r*fade)
    if a>1.13:
        n=sum(a>=at for at in (1.34,1.46,1.57,1.70,1.85))
        paste(im,txt3[n],(x3-30,baseline-194),fade)
        if a<2.20 or 2.5<a<2.85:
            end=round(x3+italic.getlength('real.'[:n])+12)
            sel=Image.new('RGBA',(5,134),gold)
            paste(im,sel,(end,baseline-128),fade)
    r=out((a-2.11)/.44)
    tx=x3+round(italic.getlength('real.'))+165
    ty=827
    if r:
        paste(im,switch(q),(tx-120,round(ty-90+(1-r)*26)),r*fade)
    if q>-1.55 and fade>0:
        u=smooth((q+1.55)/.94)
        px=tx-42+round(452*(1-u));py=ty+21+round(280*(1-u)-58*sin(u*pi))
        p=smooth((q+.155)/.32)
        if 0<p<1:
            halo=Image.new('RGBA',(248,248))
            radius=14+round(p*98)
            ImageDraw.Draw(halo).ellipse((124-radius,124-radius,124+radius,124+radius),outline=gold,width=4)
            paste(im,halo,(px-124,py-124),(1-p)*fade)
        paste(im,pointer,(px-13,py-12),smooth((q+1.54)/.26)*fade)
    return im
if __name__=='__main__':
    print('nav',navw,xpos)
    for sec in [23.483,25.63,33.71,36.57,41.36,42.74]:
        im=nav(readframe(sec),round(sec*30))
        im.resize((950,534),Image.Resampling.LANCZOS).save(DIR/f'check{sec}.png')
    for sec in [95.86,97.8,99.7,99.97,100.07]:
        j=round(sec*30)
        im=chapter(j,readframe(50+j/30-100) if j>=3000 else None)
        im.resize((960,540),Image.Resampling.LANCZOS).save(DIR/f'check{sec}.png')


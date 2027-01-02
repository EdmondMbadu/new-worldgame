from design import *
import sys,time
# Keep each transition at its source frame rate and use the settled states as reading frames.
times=time.time()
dest=DIR/'picture.mp4'
dec=sp.Popen([FF,'-nostdin','-v','error','-threads','4','-i',str(SOURCE),'-an','-vf','scale=1920:1080:in_color_matrix=bt709:out_range=full,format=rgb24','-f','rawvideo','-'],stdout=sp.PIPE)
enc=sp.Popen([FF,'-nostdin','-v','error','-y','-f','rawvideo','-pix_fmt','rgb24','-s','1920x1080','-r','30','-i','-','-an','-vf','scale=out_color_matrix=bt709:in_range=full:out_range=tv,format=yuv420p','-colorspace','bt709','-color_trc','bt709','-color_primaries','bt709','-threads','6','-c:v','libx264','-crf','15','-preset','veryfast','-g','90','-movflags','+faststart',str(dest)],stdin=sp.PIPE)
def grab():
    a=dec.stdout.read(W*H*3)
    if not a:return None
    return Image.frombytes('RGB',(W,H),a)
def send(im,times=1):
    global written
    b=im.tobytes()
    for _ in range(times):enc.stdin.write(b)
    written+=times
written=0
im=grab()
for n in range(FRAMECOUNT):
    nxt=grab()
    count=int(reps[n])
    j=int(first[n])
    if n%150==0: print(n,written,round(time.time()-times,2),flush=True)
    if 1404<=n<1500:
        for i in range(count):send(chapter(j+i))
    elif 1500<=n<1509:
        send(chapter(j,im),count)
    elif count>1 and (72<=n<80 or 328<=n<333 or 353<=n<360 or 766<=n<775 or 815<=n<835 or 897<=n<1016 or 1374<=n<1382 or 1598<=n<1614):
        for i in range(count):
            u=Image.blend(im,nxt,i/count) if i else im.copy()
            if 539<=n<=1321:nav(u,n)
            send(u)
    elif 539<=n<=1321:
        send(nav(im,n),count)
    else:send(im,count)
    im=nxt
dec.stdout.close()
enc.stdin.close()
assert dec.wait()==enc.wait()==0
assert written==N
print('finished',written,round(time.time()-times,2))


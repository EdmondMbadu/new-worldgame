from pathlib import Path
import wave, math, numpy as np
R=48000
D=Path(__file__).resolve().parent
from timing import T, ROOT, N, FF
import subprocess as sp
P=ROOT
def read(path):
    with wave.open(str(path),'rb') as f:
        assert (f.getsampwidth(),f.getframerate(),f.getnchannels())==(2,R,2)
        return np.frombuffer(f.readframes(f.getnframes()),'<i2').reshape(-1,2)/32768.
def write(name,a):
    with wave.open(str(D/name),'wb') as f:
        f.setparams((2,2,R,0,'NONE',''))
        f.writeframes(np.round(32767*np.clip(a,-1,1)).astype('<i2').tobytes())
def snip(x,start,stop):
    return x[round(R*start):round(R*stop)].copy()
def db(x):
    return 10**(x/20)
def peak(x):
    return 20*np.log10(1e-10+max(abs(x.ravel())))
rng=np.random.default_rng(812)
pre=read(P/'A-Brighter-World.wav')
filters="aformat=sample_fmts=fltp,pan=stereo|c0=0.76*c0+0.24*c1|c1=0.24*c0+0.76*c1,bass=g=1.8:f=155:t=q:w=0.707,equalizer=f=440:t=q:w=0.85:g=-0.6,treble=f=3800:g=1.0:t=q:w=0.7,volume=3.75dB"
s=sp.check_output([FF,'-v','error','-i',str(P/'.source'/'music-57.5s-1b33d795fa65.wav'),'-af',filters,'-f','f32le','-'])
post=np.frombuffer(s,'<f4').reshape(-1,2).astype(float)
# Crossfade just the room tone in the 0.8 second overlap.
offset=round(61.7*R)
mus=np.zeros((N*R//30,2),dtype=float)
overlap=len(pre)-offset
pre[offset:]*=np.cos(np.linspace(0,np.pi/2,overlap))[:,None]**2
post[:int(0.16*R)]*=np.sin(np.linspace(0,np.pi/2,int(0.16*R)))[:,None]**2
mus[:len(pre)]+=pre
mus[offset:]+=post
mus[-int(.22*R):]*=np.linspace(1,0,int(.22*R))[:,None]
del pre,post
absolute=False
def cue(t):
    return t if absolute else T(t)

fx=np.zeros_like(mus)
ducks=np.zeros(len(mus))
time=np.arange(len(mus))/R
raw,keys,air=[read(P/'.source'/n).mean(axis=1) for n in ['music-12s-d1081543fee0.wav','music-3.5s-0b7b83d05235.wav','music-4.5s-bed638bedf98.wav']]
def shape(x,hp=50,lp=18000):
    n=len(x)+2048; freq=np.fft.rfftfreq(n,1/R)
    band=((1+(hp/np.maximum(freq,.001))**4)*(1+(freq/lp)**6))**-.5
    return np.fft.irfft(np.fft.rfft(x,n)*band,n)[:len(x)]
def playrate(x,v):
    if v==1:return x
    return np.interp(np.arange(0,len(x)-1,v),np.arange(len(x)),x)
def norm(x):
    return x/(np.max(abs(x))+1e-10)
def add(t,x,d,pan=0,speed=1,f=0.0007,tail=.006,lead=0):
    a=playrate(x,speed)
    n=len(a)
    a=norm(a*np.minimum(1,np.arange(n)/(R*f))*np.minimum(1,np.arange(n)[::-1]/(R*tail)))*db(d)
    i=round((cue(t)-lead)*R);j=max(0,-i);u=min(n,len(fx)-i)
    if u<=j:return
    fx[i+j:i+u]+=a[j:u,None]*np.sqrt([1-pan,1+pan])
def duck(t,d=2,before=.038,hold=.055,after=.17):
    t=cue(t)
    i=max(0,int((t-before)*R));j=min(len(mus),int((t+hold+after)*R))
    u=time[i:j]-t
    env=np.clip(np.minimum(1+u/before,1-(u-hold)/after),0,1)
    ducks[i:j]=np.maximum(ducks[i:j],d*(.5-.5*np.cos(np.pi*env)))
def noise(n,lo,hi):
    return norm(shape(rng.normal(size=n),lo,hi))
def tonecurve(t,f1,f2,tau):
    return np.sin(2*np.pi*(f2*t+(f1-f2)*tau*(1-np.exp(-t/tau))))
# Soft pneumatic displacement, a short pitched rubber body and a small fingertip contact.
def pop(at,d=-13,pitch=1,pan=0,sz=1):
    sz*=1.14
    t=np.arange(int(.22*sz*R))/R
    body=tonecurve(t,318*pitch,128*pitch,.017*sz)+.24*tonecurve(t,680*pitch,254*pitch,.013*sz)
    body*=np.exp(-t/(.035*sz))*(1-np.exp(-t/.002))
    breath=noise(len(t),560,3800)*np.exp(-t/.017)*.59+noise(len(t),110,1100)*np.exp(-t/.036)*.46
    add(at,body+breath,d,pan)
    add(at-.002,clicks[0],d-6.5,pan,1.33*pitch)
clicks=[shape(snip(raw,a,b),200,11500) for a,b in [(.487,.590),(.985,1.095),(1.495,1.68)]]
paper=shape(snip(raw,10.016,10.247),200,4800)
paper=norm(paper)*.51+norm(snip(keys,1.216,1.447))*.55
snap=shape(snip(raw,8.55,8.79),160,11500)
bubble=shape(snip(raw,4.0,4.21),170,7900)
swipes=[shape(snip(air,a,b),lo,hi) for a,b,lo,hi in [(.105,.52,140,11800),(.99,1.62,70,10000),(3.045,3.85,50,10800)]]
def swipe(at,d=-19,typ=0,speed=1,pan=0,rev=False):
    x=swipes[typ]; pk=(.22,.37,.49)[typ]
    if rev:x=x[::-1];pk=len(x)/R-pk
    add(at,x,d-1.9,pan,speed,lead=pk/speed)
def spark(at,d=-20,pan=0,v=1):
    v*=.79
    first=bubble[:int(.123*R)].copy()
    first*=np.interp(np.arange(len(first))/R,[0,.064,.08,.096,.112,.123],[1,1,1,.38,.22,0])
    add(at,first,d-4.7,pan,v,tail=.012,lead=.062/v)
def tick(at,d=-16,v=1,pan=0,idx=1):
    add(at,clicks[idx],d,pan,v,lead=.011/v)
def press(at,pan=0,d=-7.8,p=1):
    duck(at,2.8,.052,.108,.22)
    pop(at,d-4.1,p*.91,pan,.87)
    tick(at,d-.7,p,pan,1)
    tick(at+.078,d-2.4,p*1.22,pan,0)
def bits(at,period,count,d,pan=0):
    for k in range(count):
        progress=k/(count-1)
        tick(at+period*progress**1.55,d+rng.uniform(-3,1),rng.uniform(1.34,1.74),pan,idx=k%2)
def scatter(a,b,n,d):
    for t in np.sort(rng.uniform(a,b,n)):
        v=rng.uniform(1.4,3.5); pan=rng.uniform(-.42,.42)
        add(t,paper if rng.random()<.45 else snap,d+rng.uniform(-7,1),pan,v)
def card(t,d=-14,p=1,pan=0):
    add(t,paper,d-4.8,pan,p,lead=.081/p)
    pop(t,d,p*.98,pan,.72)
def puff(t,sec,d,lo,hi):
    x=np.arange(round(sec*R))/R/sec
    add(t,noise(len(x),lo,hi)*(np.sin(np.pi*x)**1.7),d)

# The question and the unfolding globe
swipe(.089,-22,1,1.68)
pop(.065,-14.5,1.1,-.04,.92)
pop(.602,-13.8,1.23,0,.88)
pop(1.085,-12.8,.97,.05)
swipe(2.058,-17,0,1.23)
pop(2.135,-13.8,1.17,0)
add(2.211,snap,-23,-.03,.83)
scatter(2.83,3.54,16,-23.3)
puff(2.85,.86,-28,3100,11100)
swipe(3.376,-14.7,2,1.04)
duck(3.36,1.1)
swipe(5.035,-16,1,.76)
for i in range(4):add(4.799+i*.112,paper,-22+i*.6,-.13+.08*i,.92+i*.093)
pop(5.365,-15,.83,0,1.18)
# Count-up and statistic changes
bits(6.015,.435,8,-17.5,-.12)
pop(6.49,-16.5,1.36,-.09,.66)
for k,stamp in enumerate((7.51,9.015)):
    swipe(stamp,-21,0,1.61,rev=bool(k))
    pop(stamp+.055,-14.6,1.24-.16*k,-.1,.8)
    tick(stamp+.143,-16,1.23,-.08)
swipe(10.44,-18.5,1,1.1)
pop(10.639,-14,1.02)
swipe(11.32,-17,0,1.43)
pop(11.475,-13.4,1.15)
# Paper globe closes and wordmark lands
swipe(12.22,-19.8,1,1.31)
swipe(12.816,-15.2,2,1.06)
for i in range(6):
    add(12.403+.108*i,paper,-17.1+.75*i,.16-i*.05,.9+i*.084)
tick(13.08,-12,.84)
pop(13.127,-13,.78,0,1.11)
swipe(14.007,-17,0,1,-.07)
pop(14.216,-14.3,1.08,-.08,.94)
tick(14.644,-19,1.18)
swipe(15.608,-15.4,1,1.02)
# Short groups of key strikes for phrase reveals.
strikes=[shape(snip(keys,a,b),100,12200) for a,b in [(.042,.13),(.255,.345),(.39,.475),(.565,.645),(.7,.78),(.829,.904),(1.091,1.16),(1.284,1.37),(1.409,1.495),(1.572,1.64),(1.65,1.747),(2.13,2.21),(2.25,2.328),(2.463,2.532),(2.699,2.817),(2.91,3.014)]]
def tap(t,i,vol=-15.5,v=1,pan=0):
    add(t,strikes[i%len(strikes)],vol,pan,v,lead=.012)
def phrase(t,n,step,d):
    for i in range(n):
        tap(t+step*i+rng.uniform(-.008,.008),int(rng.integers(16)),d+rng.uniform(-3,1),rng.uniform(1.03,1.3),i*.038-.1)
phrase(15.735,5,.074,-16.9)
phrase(16.66,6,.082,-16.5)
pop(17.118,-17.5,1.3,0,.57)
swipe(17.961,-17.4,2,1.45)
pop(18.083,-13.5,1.05)
# Cards, selection and challenge entry
swipe(19.076,-18.5,0,1.25)
for k in range(6):
    t=19.215+.064*k
    pop(t,-18+.52*k,1.03+.117*k,(k%3-1)*.155,.58)
    tap(t,k,-17.1+.1*k,1.03+.072*k)
swipe(20.075,-25.4,0,1.8,.11)
press(20.50,.122,-6.9,.99)
spark(20.592,-14.2,.12,1.52)
swipe(21.14,-16.8,1,1.36)
card(21.324,-16.1,.94,.03)
tick(21.413,-14.7,1.21,-.07)
# The two text fields have separate entry bursts and a brief tab between them.
duck(21.466,2.35,.045,T(23.26)-T(21.466),.16)
for i,t in enumerate((21.467,21.542,21.606,21.69,21.75,21.843,21.905,21.965,22.029,22.109,22.188,22.26,22.337,22.396,22.464,22.544,22.60,22.68,22.744,22.834,22.905,22.963,23.043,23.125,23.185,23.257)):
    tap(t+.011*np.sin(5.48*i),(i*7)%16,(-9.3 if i in [0,9,10,25] else -12.5)+rng.uniform(-1.7,1.4),rng.uniform(.93,1.17),rng.uniform(-.084,.084))
    if i in (0,4,9,10,16,19,25):pop(t,-20,rng.uniform(.84,1.21),0,.51)
for i,t in enumerate([23.053,23.19]):
    spark(t,-16.1,-.11+.09*i,1.47+.18*i)
press(23.675,.08,-7.4,1.06)
swipe(23.996,-14.6,2,1.67)
# Team pointers then shared tools
card(24.294,-14.8,.92,-.05)
card(25.13,-15.4,1.125,.09)
for t,v,pan in [(25.085,1.18,.17),(25.271,1.05,-.17),(25.684,1.39,0)]:
    spark(t,-15.4,pan,v)
    tick(t,-15.4,v,pan)
swipe(26.054,-18.9,0,1.28)
for i in range(5):
    t=26.37+.101*i
    pop(t,-16.55,1.08+.147*i,-.19+.09*i,.69)
    add(t-.045,paper,-18.8,-.19+.09*i,1.75+.05*i)
swipe(27.982,-15.6,2,1.68)
pop(28.112,-14.3,.96)
pop(28.648,-12.5,1.29)
# Portraits, chat bubbles, decisions
swipe(29.13,-17.4,1,1.37,.064)
scatter(29.05,29.445,9,-21.3)
phrase(29.392,4,.094,-18)
for i,(t,pan,v) in enumerate([(30.067,-.021,1.19),(30.604,.16,1.39),(31.072,.15,1.06)]):
    duck(t,1.4)
    pop(t,-14.1,v,pan,.82)
    spark(t+.009,-13.1,pan,1.18+.226*i)
swipe(31.972,-19,0,1.35)
phrase(32.103,4,.085,-18.1)
for i,t in enumerate((32.552,32.79)):
    tick(t,-10.25,1.06+.16*i,.1*i)
    pop(t,-15,1.36+.24*i,.1*i,.64)
    spark(t+.018,-17,.1*i,1.56+.2*i)
swipe(33.143,-20,0,2.04,.09,True)
# Step-by-step carousel, physical swipes and a little latch at each stop
swipe(34.002,-15.9,2,1.4)
pop(34.188,-14.6,1.15)
swipe(34.478,-19.5,1,1.22)
for i in range(5):
    t=35.036+i
    if i:swipe(t-.034,-19.5+i*.22,i%2,1.62 if i%2 else 1.3,-.046)
    duck(t,1.65,.09,.036,.14)
    pop(t+.037,-14.5+.26*i,.95+.092*i,0,.89)
    tick(t+.048,-11.35,1+.066*i,.02)
    add(t+.204,strikes[[1,4,6,10,9][i]],-18,.064,1.14+.12*i)
spark(39.387,-14.7,0,1.34)

# Publishing, the two approvals, and the gallery
swipe(40.005,-17,1,1.33)
for i,t in enumerate([40.558,41.009,41.536]):
    swipe(t-.014,-18,0,1.56+.2*i,.087)
    card(t+.087,-13.8+i*.5,1.04+i*.104,.104)
swipe(42.026,-18.6,0,1.46,.074,True)
for t,i in [(42.148,0),(42.279,1)]:
    pop(t,-16,1.19+.19*i,.1,.72)
for t,i in [(42.436,0),(42.563,1)]:
    tick(t,-10.9,1.07+.17*i,.087)
    spark(t+.018,-14.7,.067,1.43+.22*i)
swipe(43.037,-18.9,0,1.49,.09)
card(43.196,-15,.99,.076)
press(43.514,.097,-7.4,.956)
spark(43.646,-15,.083,1.44)
swipe(43.987,-14.7,2,1.375)
scatter(44.054,44.59,24,-18.7)
bits(44.1,.51,9,-16.5)
swipe(44.506,-16.7,1,.99,rev=True)
pop(44.795,-15,1.12)
swipe(45.497,-18,0,1.43)
card(45.729,-11.7,.79,.023)
tick(45.755,-10.2,.985)
# The sixth chapter is timed against the new frames.
absolute=True
swipe(94.59,-14.5,2,.88)
duck(94.61,1.35,.18,.14,.45)
puff(94.67,5.74,-40.5,420,4500)
pop(94.967,-15.4,1.23,-.1,.69)
pop(95.166,-16.7,.98,-.055,.88)
pop(95.525,-16.6,1.12,.012,.83)
for i,tt in enumerate([96.0,96.1,96.233,96.333,96.5]):
    tap(tt,[3,6,10,1,7][i],-15-i%3,1.08+.07*(i%3),.053)
swipe(96.873,-22.5,0,1.59,.09)
pop(96.98,-14.4,1.11,.098,.86)
swipe(98.856,-24.2,0,1.46,.083)
puff(99.22,1.19,-32.6,1400,7100)
press(99.846,.09,-9.7,.994)
duck(99.976,1.4,.041,.045,.195)
add(99.951,clicks[2],-11.3,0,.91)
pop(100.001,-10.8,.74,0,1.46)
add(100.028,paper,-21,.04,.79)
absolute=False
# Real photographs and world illumination
for k,(t,p) in enumerate([(51.814,-.115),(52.326,.027),(52.827,.16)]):
    swipe(t-.108,-22,0,1.95,p)
    add(t-.045,clicks[2],-13.9+k*.23,p,1.07+k*.09)
    card(t,-16.3,1.21-.115*k,p)
swipe(54.034,-16.6,1,1.015,.08,True)
spark(54.177,-17,.14,1.33)
puff(54.11,2.73,-33,2900,12000)
scatter(54.195,56.802,40,-23.9)
for i,t in enumerate([54.26,54.982,55.8,56.512]):
    pop(t,-18.7,1.3+.125*i,.15-i*.104,.55)
swipe(57.44,-18.6,1,1.08)
swipe(58.234,-15.3,2,1.1)
for i in range(5):
    add(57.871+.105*i,paper,-20.25+.68*i,.13-i*.045,.83+i*.083)
pop(58.54,-14,.74,0,1.2)
swipe(59.019,-17.1,0,1.12,-.06)
pop(59.515,-12.7,1.27,0,.97)
tick(59.778,-16,1.22)
# Button and the last ripple, against the orchestral tail
swipe(60.549,-30.5,0,1.85,.039)
press(61,.047,-10.6,.981)
spark(61.041,-17.5,.045,1.38)
# A few very quiet early reflections soften the edges of the dry impacts.
dry=fx.copy()
for delay,level in [(.013,-23),(.024,-24),(.039,-27),(.057,-29),(.071,-32),(.083,-36)]:
    k=int(R*delay);fx[k:]+=db(level)*dry[:-k,::-1]
# Dynamic balance, leave orchestral phrasing intact
master=np.interp(time,[0,5.3,12,18,30,35,37,44,46,52,58,62,67,78,87,92,94,97,99.5,100,104,108,112,116,119.2],
                  [-1.25,-1.35,-1.5,-1.32,-1.70,-1.8,-1.95,-1.5,-1.45,-1.65,-1.56,-1.26,-1.55,-1.65,-1.78,-1.35,-.86,-.4,-.25,.2,.04,-.4,-.42,-.51,-.55])
bed=mus*(10**((master-ducks)/20))[:,None]
out=bed+fx
print('peaks dB',peak(mus),peak(bed),peak(fx),peak(out))
# Transparent linked peak control, short lookahead.
ceiling=db(-1.6)
env=np.ones(len(out))
m=np.max(abs(out),axis=1)
for i in np.flatnonzero(m>ceiling):
    a=max(0,i-240);b=min(len(out),i+2400)
    u=np.arange(a,b)-i
    e=np.clip(np.where(u<0,1+u/240,1-u/2400),0,1)
    env[a:b]=np.minimum(env[a:b],1-(1-ceiling/m[i])*(.5-.5*np.cos(np.pi*e)))
out*=env[:,None]
print('peak control, frames affected',np.sum(env<1))
write('mix.wav',out)
print('done',len(out)/R)
write('fx.wav',fx)




from pathlib import Path
import numpy as np
DIR=Path(__file__).resolve().parent
ROOT=Path('/Users/edmondmbadu/repo/new-worldgame/output/Global-Solutions-Lab')
FF='/Users/edmondmbadu/repo/living-wiki/functions/node_modules/ffmpeg-static/ffmpeg'
SOURCE=ROOT/'Global-Solutions-Lab-Orchestral-with-Clicks.mp4'
FONTS=ROOT.parent.parent/'src/assets/fonts/solution-reader'
FRAMECOUNT=1875
# Amount of additional reading time in frames of the original (30 fps) sequence.
holds=dict([[74,34],[215,55],[260,52],[303,58],[332,27],[358,35],[456,40],[530,64],[564,30],[594,30],[627,12],[665,11],[704,108],[773,29],[829,64],[865,32],[899,16],[913,17],[928,16],[950,35],[1011,44],[1045,16],[1067,48],[1098,55],[1127,52],[1160,52],[1191,53],[1227,50],[1242,48],[1256,54],[1283,71],[1303,39],[1379,57],[1610,99],[1707,30],[1805,42],[1860,36]])
holds[899]-=4
holds[1011]-=4
holds[829]-=5
holds[1860]-=6
reps=np.ones(FRAMECOUNT,dtype=int)
for k,v in holds.items():reps[k]+=v
# Spread the pauses over the subtle movement left in live frames.
for h,l,r in [(74,72,80),(332,328,333),(358,353,360),(829,815,835),(773,766,775),(899,897,901),(913,907,915),(928,923,931),(950,939,952),(1011,1000,1016),(1379,1374,1382),(1610,1598,1614)]:
    reps[h]-=holds[h]
    reps[l:r]+=np.diff(np.rint(np.linspace(0,holds[h],r-l+1))).astype(int)
# Field by field, keep the keystrokes legible.
reps[645:665]+=1
reps[671:701]+=np.diff(np.rint(np.linspace(0,24,31))).astype(int)
# The clinic shot is a new chapter. Cue the power switch to the orchestra.
reps[1404:1500]=np.diff(np.rint(np.linspace(0,3000-sum(reps[:1404]),97))).astype(int)
first=np.r_[0,np.cumsum(reps)]
def T(t):
    return float(np.interp(t*30,np.arange(FRAMECOUNT+1),first)/30)
N=int(first[-1])
if __name__=="__main__":
    print(N,'frames,',N/30,'s')
    for i in (0,3.4,6,7.5,9,10.5,12.2,15.6,18,19,20.5,21.5,22.25,23.23,23.667,24,26,28,29.1,30.05,30.55,31.06,32,34,35,36,37,38,39,40,40.5,41,41.5,42,43,43.514,44,46.8,50,51.8,52.3,52.8,54.1,57.5,59,61,62.5):
        print(i,'->',round(T(i),3))


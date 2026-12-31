import csv,glob,sys
from collections import defaultdict
from multiprocessing import Pool
def ip(x):
    try: v=float(x)
    except: return 0.0
    w=int(v); return w+round((v-w)*10)/3
def fl(x):
    try: return float(x)
    except: return 0.0
def one(f):
    T=defaultdict(list)
    r=csv.reader(open(f,encoding='utf-8-sig',errors='replace')); h=next(r); ix={}
    for i,c in enumerate(h): ix.setdefault(c,i)
    if 'IP_1' not in ix or 'ORG' not in ix: return None
    for a in r:
        if len(a)<len(h)-2: continue
        T[a[ix['ORG']]].append(a)
    out=[]
    for org,rows in T.items():
        tip=sum(ip(a[ix['IP']]) for a in rows)
        bats=[a for a in rows if a[ix['POS']] not in('SP','RP','CL','P')]
        pa=sum(fl(a[ix['PA']]) for a in bats)
        if tip<60 or not pa or not(18<=len(rows)<=30): continue
        slot=pa/9
        b=[a for a in bats if fl(a[ix['PA']])<.25*slot]
        nc=[a for a in b if a[ix['POS']]!='C']; ct=[a for a in b if a[ix['POS']]=='C']
        field=sum(ip(a[ix['IP_1']]) for a in bats)
        row=[tip,field/(8*tip),len(b),sum(fl(a[ix['PA']]) for a in b)/slot,sum(fl(a[ix['PA']]) for a in nc)/slot,sum(ip(a[ix['IP_1']]) for a in nc)/tip,sum(ip(a[ix['IP_1']]) for a in ct)/tip,
             sum(fl(a[ix['PA']]) for a in ct)/slot]
        # regulars: share of non-C field innings by bats with 25%-60% of a slot
        mid=[a for a in bats if .25*slot<=fl(a[ix['PA']])<.6*slot and a[ix['POS']]!='C']
        row.append(sum(ip(a[ix['IP_1']]) for a in mid)/tip)
        by=defaultdict(float)
        for a in nc: by[a[ix['POS']]]+=ip(a[ix['IP_1']])/tip
        best=0
        out.append((row,dict(by)))
    return f,out
fs=sorted(glob.glob('Tourney Data/Cap Exports/*.csv'))+sorted(f for f in glob.glob('Tourney Data/PTCS7 Championship/*_all.csv'))
with Pool(3) as p: R=[x for x in p.map(one,fs) if x]
A=[o for _,o in R for o in o]
n=len(A); w=sum(r[0] for r,_ in A)
print('files',len(R),'teams',n)
names=['teamIP','field coverage','bench bats','bench PA slots','nonC bench PA slots','nonC bench field slots','C bench field slots','C bench PA slots','part-timers nonC field slots']
for i,nm in enumerate(names): print(f"{nm:32s} mean {sum(r[i] for r,_ in A)/n:.3f}  IP-weighted {sum(r[i]*r[0] for r,_ in A)/w:.3f}")
P=defaultdict(float)
for r,by in A:
    for k,v in by.items(): P[k]+=v*r[0]
print({k:round(v/w,4) for k,v in sorted(P.items())})
for lo,hi in ((60,150),(150,300),(300,9999)):
    B=[r for r,_ in A if lo<=r[0]<hi]
    if B: print(lo,hi,len(B),'nonC field slots',round(sum(r[5]*r[0] for r in B)/sum(r[0] for r in B),3),'nonC PA slots',round(sum(r[4]*r[0] for r in B)/sum(r[0] for r in B),3))

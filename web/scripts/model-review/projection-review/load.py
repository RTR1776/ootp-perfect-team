import json, numpy as np, pandas as pd, sys
H=.0
VS={'R':.5,'L':.14,'S':.32}
rows=[]; days=[]
keys=None
for k,l in enumerate(open('panel.jsonl')):
    r=json.loads(l); rat=r.pop('rat'); d=r.pop('d'); park=r.pop('park'); era=r.pop('era')
    for nm in ('m','mp','mo','mr'):
        a=r.pop(nm); r[nm+'R'],r[nm+'L']=a
    for a,b in (park or {}).items():
        if isinstance(b,(int,float)): r['pk_'+a]=b
    for a,b in era.items(): r['era_'+a]=b
    for a,b in rat.items():
        if isinstance(b,(int,float)): r['r_'+a]=b
    r['i']=k; rows.append(r)
    for x in d or []: days.append((k,x[0],x[1],x[2]))
df=pd.DataFrame(rows); dd=pd.DataFrame(days,columns=['i','day','n','dev'])
df.to_parquet('lines.parquet'); dd.to_parquet('days.parquet')
print(df.shape, dd.shape, dd.day.min(), dd.day.max()); print([c for c in df.columns if not c.startswith('r_')]); print([c for c in df.columns if c.startswith('r_')])

from base import *
# who does each side of the plate face? BF-weighted ratings by pitcher hand
a=pd.read_parquet('a.parquet'); a=a[a.n>=20]
for h in 'RL':
    g=a[a.throws==h]; W=g.n.values
    print('throws',h,'BF share %.2f'%(W.sum()/a.n.sum()),{k:(round(np.average(g[f'r_{k} vL'],weights=W),1),round(np.average(g[f'r_{k} vR'],weights=W),1)) for k in ('Stuff','Control','pHR','pBABIP')},'(vL, vR)')
# Live cards: today's ratings against the ratings they played with
for side in 'ba':
    q=pd.read_parquet(f'{side}.parquet'); q=q[q.n>=100].copy(); y=q.y if side=='b' else q.yra-4*q.rel
    w=(1/(25+(290**2)/q.n)).values; s=q.s.values; L=(q.ct==1).values
    for m in ('m','mp'):
        r=(y-q[m]).values; r=r-wmean(r,w,s); print(side,m,'Live residual %+.2f (n %d)  all r %.4f  Live-only r %.4f'%(np.average(r[L],weights=w[L]),L.sum(),corr(y.values,q[m].values,w,s)[0],corr(y.values[L],q[m].values[L],w[L],s[L])[0]), 'moved >2 runs: %d'%((q.m-q.mp).abs()>2).sum())
    ch=((q.m-q.mp).abs()>1).values; print('   lines where as-played price differs by 1+:',ch.sum(),'of them Live',(ch&L).sum(),' r today %.4f as played %.4f'%(corr(y.values[ch],q.m.values[ch],w[ch],s[ch])[0],corr(y.values[ch],q.mp.values[ch],w[ch],s[ch])[0]))

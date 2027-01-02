from base import *
# Live cards: should the record compare results with the ratings the card had then?
for side in 'ba':
    q=pd.read_parquet(f'{side}.parquet').reset_index(drop=True); q=q[q.n>=20].reset_index(drop=True); y=(q.y if side=='b' else q.yra-4*q.rel).values; K=3000 if side=='b' else 10000
    w=1/(25+(290**2)/q.n.values); s=q.s.values; e=(q.y_env if 'y_env' in q else pd.read_parquet('lines.parquet',columns=['i','y']).set_index('i').y.reindex(q.i)).values<1946 if side=='a' else pd.read_parquet('lines.parquet',columns=['i','y']).set_index('i').y.reindex(q.i).values<1946
    r={m:(y-q[m].values)-wmean(y-q[m].values,w,s) for m in ('m','mp')}
    ix=pd.DataFrame({'c':q.id,'j':np.arange(len(q)),'sl':q.slug}); T=ix[(q.ct==1).values&(q.n>=150).values]; P=T.merge(ix,on='c',suffixes=('','2')); P=P[P.sl!=P.sl2]; I,J=P.j.values,P.j2.values; wt=.5*np.where(e[I]==e[J],1,.25)*q.n.values[J]
    N=np.bincount(I,wt,len(q)); t=np.unique(I)
    for m in ('m','mp'):
        x=(q.mp.values+np.bincount(I,wt*r[m][J],len(q))/(N+K)); print(side,'Live lines',len(t),'record against',{'m':"today's ratings",'mp':'as-played ratings'}[m],'r %.4f slope %.2f'%corr(y[t],x[t],w[t],s[t]))
    print(side,'  no record r %.4f'%corr(y[t],q.mp.values[t],w[t],s[t])[0])

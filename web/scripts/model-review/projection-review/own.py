import sys; from base import *
side=sys.argv[1]; isp=side=='a'; rng=np.random.default_rng(5)
df,dd=load(); q=pd.read_parquet('b.parquet' if side=='b' else 'a.parquet').drop_duplicates('i').set_index('i')
K=3000. if side=='b' else 10000.; NV=(287. if side=='b' else 297.)**2
d=dd[(dd.p==isp)&dd.i.isin(q.index)].copy()
d['fm']=(d.m*d.n).groupby([d.s,d.day]).transform('sum')/d.n.groupby([d.s,d.day]).transform('sum')
for c in ('slug','id','var','y'): d[c]=q[c].reindex(d.i).values
# daily residual runs (not rate): observed deviation less the model's own deviation from that day's field
d['r']=d.dev-(d.n/700)*(d.m-d.fm)
d['key']=d.id.astype(str)+'|'+d['var'].astype(str); d['k'],_=pd.factorize(d.key)
res=[]
for cut in (20730,20750,20770,20790,20800,20810):
    hi=cut+20
    past=d[d.day<cut]; fut=d[(d.day>=cut)&(d.day<hi)]
    F=fut.groupby(['k','slug','s']).agg(n=('n','sum'),r=('r','sum'),dev=('dev','sum'),fm=('fm','mean'),m=('m','first'),y=('y','first')).reset_index(); F=F[F.n>=100]
    own=past.groupby(['k','slug']).agg(no=('n','sum'),ro=('r','sum')).reset_index()
    past=past.assign(e=past.y<1946); al=past.groupby(['k','e']).agg(n=('n','sum'),r=('r','sum')).unstack('e').fillna(0)
    F=F.merge(own,on=['k','slug'],how='left').fillna({'no':0,'ro':0})
    for e in (False,True):
        for c in 'nr': F[f'{c}{int(e)}']=al[(c,e)].reindex(F.k).fillna(0).values if (c,e) in al.columns else 0.
    F['cut']=cut; res.append(F)
F=pd.concat(res,ignore_index=True); F.to_parquet(f'own_{side}.parquet')
early=(F.y<1946).values; F['n_s']=np.where(early,F.n1,F.n0)-F.no; F['r_s']=np.where(early,F.r1,F.r0)-F.ro; F['n_x']=np.where(early,F.n0,F.n1); F['r_x']=np.where(early,F.r0,F.r1)
g=(F.s.astype(str)+F.cut.astype(str)).values; w=(1/(25+NV/F.n)).values; yy=(700*F.dev/F.n+F.fm).values
us=F.slug.unique(); H=[F.slug.isin(rng.choice(us,len(us)//2,replace=False)).values for _ in range(40)]
def pred(wo,ws=.5,wx=.125,K=K): N=wo*F.no+ws*F.n_s+wx*F.n_x; R=700*(wo*F.ro+ws*F.r_s+wx*F.r_x); return (F.m+R/(N+K)).values
base=pred(1)
def show(t,x):
    a=corr(yy,x,w,g); e=yy-wmean(yy,w,g)-x+wmean(x,w,g); b=sum(corr(yy[h],x[h],w[h],g[h])[0]>corr(yy[h],base[h],w[h],g[h])[0] for h in H)
    k=F.no.values>=1000; a2=corr(yy[k],x[k],w[k],g[k])[0]
    print(f'{t:44s} r {a[0]:.4f} slope {a[1]:.2f} sqerr {(w*e*e).sum()/w.sum():.2f} {b}/40  | own event 1000+: r {a2:.4f}',flush=True)
print(side,'future lines',len(F),'with own record',(F.no>0).sum())
show('ratings only',F.m.values); show('production: own 1, other .5, K %d'%K,base); show('no own event',pred(0))
for wo in (1.5,2,3,5,8): show(f'own x{wo}',pred(wo))
# two-stage: shrink card record first, then the own event's leftover on top with its own K
c0=pred(1)-F.m.values
for K2 in (2000,4000,8000,16000,32000):
    o=F.no.values; left=np.where(o>0,700*F.ro/np.maximum(o,1),0)-c0; show(f'production + own leftover, K2 {K2}',base+np.where(o>0,o/(o+K2)*left,0))

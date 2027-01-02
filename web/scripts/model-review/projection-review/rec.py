import sys; from base import *
rng=np.random.default_rng(3)
side=sys.argv[1]
q=pd.read_parquet('b.parquet' if side=='b' else 'a.parquet').reset_index(drop=True); NV=287**2 if side=='b' else 297**2
if side=='a': q['y']=q.yra-4*q.rel
q=q[q.n>=20].reset_index(drop=True)
env=pd.read_parquet('lines.parquet',columns=['i','y']).set_index('i').y.reindex(q.i).values; q['env']=env
s=q.s.values; w0=1/(25+NV/q.n.values)
slug,_=pd.factorize(q.slug); card=q.id.values
# pairs: target line i (n>=300) x record line j of the same card, other event
ix=pd.DataFrame({'c':card,'j':np.arange(len(q)),'sl':slug}); T=ix[q.n.values>=300]
P=T.merge(ix,on='c',suffixes=('','2')); P=P[P.sl!=P.sl2]; I,J=P.j.values,P.j2.values
n=q.n.values.astype(float); early=env<1946; same=(early[I]==early[J]); dy=np.abs(np.log((np.minimum(env[I],2012)-1870)/(np.minimum(env[J],2012)-1870)))
tgt=np.unique(I); series=q.s.values[tgt]; us=np.unique(series)
HM=[set(rng.choice(us,len(us)//2,replace=False)) for _ in range(40)]; HK=[np.array([x in h for x in series]) for h in HM]
def resid(m): r=q.y.values-m; return r-wmean(r,w0,s)
def ev(pred,base=None):
    y=q.y.values[tgt]; w=w0[tgt]; g=series; r=corr(y,pred[tgt],w,g)[0]; sl=corr(y,pred[tgt],w,g)[1]
    yy=y-wmean(y,w,g); p=pred[tgt]-wmean(pred[tgt],w,g); mse=(w*(yy-p)**2).sum()/w.sum()
    win='' if base is None else f"{sum(corr(y[k],pred[tgt][k],w[k],g[k])[0]>corr(y[k],base[tgt][k],w[k],g[k])[0] for k in HK)}/40"
    return r,sl,mse,win
def shift_prod(res,K,oth=.5,acr=.25):
    wt=oth*np.where(same,1,acr)*n[J]; N=np.bincount(I,wt,len(q)); G=np.bincount(I,wt*res[J],len(q)); return G/(N+K)
def shift_re(res,su,sv,L=None,acr=1.):
    # random effects: card effect var su, event-specific var sv, noise NV/n; kernel on environment distance inflates sv
    v=sv+NV/n[J]; 
    if L is not None: v=v*np.exp(dy/L)
    v=v*np.where(same,1,acr); wt=1/v; N=np.bincount(I,wt,len(q)); G=np.bincount(I,wt*res[J],len(q)); return G/(N+1/su)
if __name__=='__main__':
    m=q.m.values; res=resid(m); nz=(NV/n[tgt]*w0[tgt]).sum()/w0[tgt].sum()
    K=3000 if side=='b' else 10000
    b0=m+shift_prod(res,K); print(side,'lines',len(tgt),'noise part of sq err %.1f'%nz); f=lambda t,x,b=None:print(f'{t:46s} r %.4f slope %.2f sq err %.2f  better than production %s'%ev(x,b),flush=True)
    f('ratings only',m,b0); f('production record (K %d)'%K,b0)
    for K2 in ((1000,2000,5000,10000) if side=='b' else (3000,5000,20000)): f(f'  K {K2}',m+shift_prod(res,K2),b0)
    f('  across-1946 weight .5',m+shift_prod(res,K,.5,.5),b0); f('  across-1946 weight .1',m+shift_prod(res,K,.5,.1),b0)
    for su,sv in ((20,20),(20,40),(15,40),(20,80),(15,80),(10,40),(10,80)) if side=='b' else ((10,20),(10,40),(5,20),(5,40),(10,80),(3,40)):
        f(f'random effects su {su} sv {sv}',m+shift_re(res,su,sv),b0)
    su,sv=(20,40) if side=='b' else (10,40)
    for L in (2,1,.5,.25): f(f'  + environment kernel {L}',m+shift_re(res,su,sv,L),b0)
    for a in (2,4): f(f'  + across 1946 x{a}',m+shift_re(res,su,sv,None,a),b0)

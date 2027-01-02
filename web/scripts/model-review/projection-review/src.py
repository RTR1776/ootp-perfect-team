from base import *
b=pd.read_parquet('b.parquet'); a=pd.read_parquet('a.parquet')
def eff(q,y,x,label,NV=290**2):
    k=(q.n>=100).values&np.isfinite(np.asarray(x,float)); w=(1/(25+NV/q.n)).values[k]; s=q.s.values[k]; r=np.asarray(y-q.m,float)[k]; r=r-wmean(r,w,s); xx=np.asarray(x,float)[k]; xx=xx-wmean(xx,w,s)
    be=(w*xx*r).sum()/(w*xx*xx).sum(); sc=pd.Series(w*xx*(r-be*xx)).groupby(q.id.values[k]).sum(); print(f'{label:58s} {be:+.2f} ± {np.sqrt((sc**2).sum())/(w*xx*xx).sum():.2f}')
ya=a.yra-4*a.rel
eff(b,b.y,b['var'],'bats: variant, wOBA'); eff(a,ya,a['var'],'arms: variant, runs allowed'); eff(a,a.yf-4*a.rel,a['var'],'arms: variant, FIP (no gloves behind him)')
eff(b,b.y,b.ct==1,'bats: Live'); eff(a,ya,a.ct==1,'arms: Live, runs allowed'); eff(a,a.yf-4*a.rel,a.ct==1,'arms: Live, FIP')
# same card, both forms, same series: base v variant residual, so card identity drops out
for q,y,l in ((b,b.y,'bats'),(a,ya,'arms RA'),(a,a.yf-4*a.rel,'arms FIP')):
    t=q.assign(r=np.asarray(y-q.m,float))[q.n>=300]; p=t[t['var']].merge(t[~t['var'].astype(bool)],on=['s','id'],suffixes=('','0')); w=1/(290**2*(1/p.n+1/p.n0)+25); d=p.r-p.r0; m=np.average(d,weights=w); g=pd.Series(w*(d-m)).groupby(p.id.values).sum(); print(f'{l}: variant minus base of the SAME card, same series: {m:+.2f} ± {np.sqrt((g**2).sum())/w.sum():.2f} ({len(p)} pairs)')
# the league's published hand term, unfitted
HP={'L':(1.82,-1.58),'S':(1.95,-1.05),'R':(0,0)}
h=b.bats.map(VS).fillna(.32).values; t=np.array([(1-x)*HP.get(k,(0,0))[0]+x*HP.get(k,(0,0))[1] for k,x in zip(b.bats,h)])
b['t']=t; rng=np.random.default_rng(1); us=b.s.unique()
for lo in (100,300,1000):
    k=(b.n>=lo).values; q=b[k]; w=(1/(25+287**2/q.n)).values; s=q.s.values; r0=corr(q.y.values,q.m.values,w,s); r1=corr(q.y.values,(q.m+q.t).values,w,s)
    win=0
    for _ in range(40):
        z=q.s.isin(rng.choice(us,len(us)//2,replace=False)).values; win+=corr(q.y.values[z],(q.m+q.t).values[z],w[z],s[z])[0]>corr(q.y.values[z],q.m.values[z],w[z],s[z])[0]
    print(f'hand term at league size, lines {lo}+: r {r0[0]:.4f} -> {r1[0]:.4f}, {win}/40')

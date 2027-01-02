from base import *
df,dd=load(); df=target(df,dd)
b=df[~df.p & df.ydev.notna()].copy(); a=df[df.p].copy()
b['y']=b.ydev+b.fmean   # on the series' scale
# check by-day dev against plain wOBA
b['yw']=560*(b.woba-wmean(b.woba,b.n,b.s)); print('dated vs plain bat target r', np.round(corr(b.y,b.yw,b.n,b.s),3))
a['rel']=1-np.minimum(a.gs/np.maximum(a.gp,1),1)
a['yra']=-700*(a.ra/a.n); a['yf']=a.ydev+a.fmean
af=a[a.yf.notna()]
print('arms: dated fip dev vs -fip', np.round(corr(af.yf,-af.fip,af.n,af.s),3))
for mn in (300,1000,3000):
    q=b[b.n>=mn]; print('BATS n>=',mn,len(q),{m:tuple(np.round(corr(q.y,q[m],q.n,q.s),3)) for m in ('m','mp','mo','mr')})
for mn in (300,1000,3000):
    q=a[a.n>=mn]; y=q.yra-4*q.rel; qf=q[q.yf.notna()]
    print('ARMS RA',mn,len(q),{m:tuple(np.round(corr(y,q[m],q.n,q.s),3)) for m in ('m','mp','mo','mr')}); print('   FIP',{m:tuple(np.round(corr(qf.yf,qf[m],qf.n,qf.s),3)) for m in ('m','mp','mo','mr')})
b.to_parquet('b.parquet'); a.to_parquet('a.parquet')

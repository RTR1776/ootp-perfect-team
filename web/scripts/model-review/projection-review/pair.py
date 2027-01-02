from base import *
b=pd.read_parquet('b.parquet'); a=pd.read_parquet('a.parquet')
for q,y,l in ((b,b.y,'bats'),(a,a.yra-4*a.rel,'arms RA')):
    t=q.assign(y_=np.asarray(y,float)).query('n>=300'); p=t[t['var'].astype(bool)].merge(t[~t['var'].astype(bool)],on=['s','id'],suffixes=('','0')); w=1/(290**2*(1/p.n+1/p.n0)+16); dy=p.y_-p.y_0; dm=p.m-p.m0; dr=p.mr-p.mr0
    X=np.column_stack([np.ones(len(p)),dm]); V=np.linalg.inv((X*w.values[:,None]).T@X); be=V@((X*w.values[:,None]).T@dy.values); e=dy-X@be; sc=pd.DataFrame(X*(w*e).values[:,None]).groupby(p.id.values).sum().values; se=np.sqrt(np.diag(V@(sc.T@sc)@V))
    print(l,f'pairs {len(p)}: engine says the variant is worth {np.average(dm,weights=w):+.2f}, results say {np.average(dy,weights=w):+.2f}; raw (uncalibrated) {np.average(dr,weights=w):+.2f}; fit: {be[0]:+.2f}±{se[0]:.2f} + {be[1]:.2f}±{se[1]:.2f} x engine edge')
    en=pd.read_parquet('lines.parquet',columns=['i','y']).set_index('i').y.reindex(p.i).values
    for lo,hi in ((0,1945),(1946,1976),(1977,1993),(1994,2009),(2010,3000)):
        k=(en>=lo)&(en<=hi); print('   ',lo,hi,k.sum(),'engine %+.2f results %+.2f'%(np.average(dm[k],weights=w[k]),np.average(dy[k],weights=w[k])))
    sb=p.val; 
    for lo,hi in ((0,69),(70,79),(80,89),(90,101)):
        k=((p.val>=lo)&(p.val<=hi)).values; print('    value',lo,hi,k.sum(),'engine %+.2f results %+.2f'%(np.average(dm[k],weights=w[k]),np.average(dy[k],weights=w[k])))

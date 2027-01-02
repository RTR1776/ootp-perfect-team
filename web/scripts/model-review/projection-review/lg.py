import pandas as pd, numpy as np
d=pd.read_csv('league.csv'); d=d[(d.isP==0)&(d.PA>=30)&d.m_cal.notna()&d.bats.isin(list('RLS'))].copy()
ubb=d.BB-d.IBB.fillna(0); wo=(.69*ubb+.72*d.HP+.88*d['1B_1']+1.25*d['2B_1']+1.58*d['3B_1']+2.03*d.HR)/d.PA
d['y']=wo/1.2*700; d['g']=d.week+d.league+d.split
def wm(x,w,g): t=pd.DataFrame({'a':x*w,'w':w,'g':g}).groupby('g').transform('sum'); return x-t.a/t.w
for themed in (None,0,1):
  for sp in ('vR','vL'):
    q=d[(d.split==sp)&((d.themed==themed) if themed is not None else True)]; w=q.PA.values.astype(float)
    lg=lambda k:np.log(np.maximum(q[f'{k}_{sp}'],10))
    cols={'S':(q.bats=='S')*1.,'L':(q.bats=='L')*1.,'m':q.m_cal}|{k:lg(k) for k in ('K','BA','GAP','POW','EYE')}|{'SPE':q.SPE/10.}
    X=np.column_stack([wm(v.astype(float),w,q.g) for v in cols.values()]); y=wm(q.y,w,q.g).values
    V=np.linalg.inv((X*w[:,None]).T@X); b=V@((X*w[:,None]).T@y); e=y-X@b; sc=pd.DataFrame(X*(w*e)[:,None]).groupby(q.cid.values).sum().values; se=np.sqrt(np.diag(V@(sc.T@sc)@V))
    print('themed',themed,sp,f'PA {w.sum()/1e6:.1f}M cards S {q[q.bats=="S"].cid.nunique()}', 'S %+.2f ± %.2f   L %+.2f ± %.2f'%(b[0],se[0],b[1],se[1]), ' slope on app %.2f'%b[2],' speed/10 %+.2f ± %.2f'%(b[-1],se[-1]))

import pandas as pd, numpy as np
d=pd.read_csv('league.csv'); d=d[(d.isP==0)&(d.PA>=30)&d.m_cal.notna()&d.bats.isin(list('RLS'))].copy(); d['g']=d.week+d.league+d.split
def wm(x,w,g): t=pd.DataFrame({'a':x*w,'w':w,'g':g}).groupby('g').transform('sum'); return x-t.a/t.w
for sp in ('vR','vL'):
  q=d[d.split==sp]
  for lab,num,den in (('K',q.K,q.PA),('BB',q.BB-q.IBB.fillna(0),q.PA),('HR',q.HR,q.AB-q.K),('BABIP',q.H-q.HR,q.AB-q.K-q.HR+q.SF.fillna(0))):
    den=den.astype(float).clip(lower=1); sm=num.groupby(q.g).transform('sum')/den.groupby(q.g).transform('sum'); y=(num/den)/sm; w=den*sm/(1-sm)
    cols=[(q.bats=='S')*1.,(q.bats=='L')*1.]
    for k in ('K','BA','GAP','POW','EYE'):
        x=np.log(np.maximum(q[f'{k}_{sp}'],10)); cols+=[x,x**2]
    cols.append(q.SPE/50)
    X=np.column_stack([wm(c.astype(float),w,q.g) for c in cols]); yy=wm(y,w,q.g).values; ww=w.values
    V=np.linalg.inv((X*ww[:,None]).T@X+1e-9*np.eye(X.shape[1])); b=V@((X*ww[:,None]).T@yy); e=yy-X@b; sc=pd.DataFrame(X*(ww*e)[:,None]).groupby(q.cid.values).sum().values; se=np.sqrt(np.diag(V@(sc.T@sc)@V))
    print(f'{sp} {lab:6s} switch {100*b[0]:+.1f}% ± {100*se[0]:.1f}   lefty {100*b[1]:+.1f}% ± {100*se[1]:.1f}')

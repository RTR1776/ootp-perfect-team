import numpy as np, pandas as pd
VS={'R':.5,'L':.14,'S':.32}
def wmean(x,w,g):
    d=pd.DataFrame({'a':x*w,'w':w,'g':g}).groupby('g')[['a','w']].transform('sum'); return (d.a/d.w).values
def load():
    df=pd.read_parquet('lines.parquet'); dd=pd.read_parquet('days.parquet')
    df=df.set_index('i',drop=False)
    h=df.bats.map(VS).fillna(.32)
    for m in ('m','mp','mo','mr'):
        df[m]=np.where(df.p,df[m+'R'],df[m+'R']*(1-h)+df[m+'L']*h)
    df['n']=np.where(df.p,df.bf,df.pa)
    df=df[(df.n>=20)&df.m.notna()].copy()
    dd=dd[dd.i.isin(df.index)&(dd.n>0)].copy()
    dd['s']=df.s.reindex(dd.i).values; dd['p']=df.p.reindex(dd.i).values; dd['m']=df.m.reindex(dd.i).values
    return df,dd
def target(df,dd):
    """runs per 700 above the field of its days, carried to the series' average field by the engine's own field means"""
    g=dd.groupby(['s','p','day']); dd['fm']=(dd.m*dd.n).groupby([dd.s,dd.p,dd.day]).transform('sum')/g.n.transform('sum')
    a=pd.DataFrame({'n':dd.n,'dev':dd.dev,'f':dd.fm*dd.n}).groupby(dd.i).sum()
    df['dn']=a.n.reindex(df.index); df['ydev']=(700*a.dev/a.n).reindex(df.index); df['fmean']=(a.f/a.n).reindex(df.index)
    return df
def corr(y,x,w,g):
    y=y-wmean(y,w,g); x=x-wmean(x,w,g); sxy=(w*x*y).sum(); return sxy/np.sqrt((w*x*x).sum()*(w*y*y).sum()), sxy/(w*x*x).sum()

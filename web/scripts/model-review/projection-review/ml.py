import sys; from base import *
import lightgbm as lgb
from sklearn.linear_model import Ridge
side,tgt=sys.argv[1],sys.argv[2]
rng=np.random.default_rng(1)
if side=='b':
    q=pd.read_parquet('b.parquet'); q=q[q.n>=100]; NV=380**2
    R=['Power','Eye','Avoid Ks','BABIP','Gap','Speed','Stealing','Baserunning','Steal Rate','Contact','Bunt for hit','Sac bunt','BattedBallType','GB Hitter Type','FB Hitter Type','Height','Pos Rating C','Pos Rating SS','Pos Rating CF','Pos Rating 1B','Infield Range','OF Range','Infield Arm','OF Arm','CatcherFrame']+[f'{k} {s}' for k in ('Power','Eye','Avoid K','BABIP','Gap') for s in ('vL','vR')]
else:
    q=pd.read_parquet('a.parquet'); q=q[q.n>=100]; NV=(297 if tgt=='ra' else 196)**2
    R=['Stuff','Control','pHR','pBABIP','Movement','Stamina','GB','Hold','Arm Slot','Height','Pos Rating P','Fastball','Slider','Curveball','Changeup','Cutter','Sinker','Splitter','Forkball','Circlechange','Screwball','Knuckleball','Knucklecurve']+[f'{k} {s}' for k in ('Stuff','Control','pHR','pBABIP') for s in ('vL','vR')]
    q['y']=(q.yra-4*q.rel) if tgt=='ra' else q.yf; q=q[q.y.notna()]
w=1/(25+NV/q.n).values
q['bL']=(q.bats=='L')*1.;q['bS']=(q.bats=='S')*1.;q['tL']=(q.throws=='L')*1.;q['rp']=q.role.isin(['RP','CL'])*1.;q['vr']=q['var']*1.
X=q[[f'r_{r}' for r in R if f'r_{r}' in q]].astype(float).copy()
for c in list(X): X['d_'+c]=X[c]-wmean(X[c].fillna(X[c].mean()).values,w,q.s)
for c in ['m','y','lhb','val','yr','ct','vr','bL','bS','tL','rp','pk_avgL','pk_avgR','pk_hrL','pk_hrR','era_K','era_BB','era_HR','era_B2','era_B3','era_BABIP']: X['x_'+c]=q[c].astype(float) if c!='y' else q.y if False else q['yr']*0
yr_env=pd.read_parquet('lines.parquet',columns=['y']).y.reindex(q.index).astype(float); X['x_env']=yr_env.values
X['x_m']=q.m; X['x_dm']=q.m-wmean(q.m,w,q.s)
Y=q.y.values-wmean(q.y.values,w,q.s); M=q.m.values-wmean(q.m.values,w,q.s); res=Y-M
cards=q.id.astype(int).values; series=q.slug.values
cf=pd.Series(cards).map(dict(zip(np.unique(cards),rng.integers(0,5,len(np.unique(cards)))))).values
sf=pd.Series(series).map(dict(zip(np.unique(series),rng.integers(0,4,len(np.unique(series)))))).values
def run(train_mask_fn,name):
    P=np.zeros(len(q))
    for i in range(5):
        for j in range(4):
            te=(cf==i)&(sf==j)
            tr=train_mask_fn(i,j)
            m=lgb.LGBMRegressor(n_estimators=350,learning_rate=.03,num_leaves=15,min_child_samples=150,subsample=.7,subsample_freq=1,colsample_bytree=.4,reg_lambda=20,verbose=-1,n_jobs=4)
            m.fit(X[tr],res[tr],sample_weight=w[tr]); P[te]=m.predict(X[te])
    r0=corr(Y,M,w,q.s)[0]; r1=corr(Y,M+P,w,q.s)[0]; b=corr(res,P,w,q.s)
    mse=lambda e:(w*(e-wmean(e,w,q.s))**2).sum()/w.sum()
    noise=(w*(NV/q.n.values)).sum()/w.sum()
    # half sample wins by series
    u=np.unique(series); win=0
    for k in range(40):
        pick=set(rng.choice(u,len(u)//2,replace=False)); mk=np.array([s in pick for s in series])
        win+=corr(Y[mk],(M+P)[mk],w[mk],q.s[mk])[0]>corr(Y[mk],M[mk],w[mk],q.s[mk])[0]
    print(f'{side} {tgt} {name}: engine r {r0:.4f} -> +ML {r1:.4f}  slope of ML corr {b[1]:.2f}  better {win}/40 | sq err {mse(Y-M):.1f} -> {mse(Y-M-P):.1f} (noise {noise:.1f})',flush=True)
    return P
P=run(lambda i,j:(cf!=i)&(sf!=j),'new card AND new event')
run(lambda i,j:(cf!=i),'new card, event seen')
q['P']=P; q['res']=res; q['w']=w; q.to_parquet(f'ml_{side}_{tgt}.parquet')
m=lgb.LGBMRegressor(n_estimators=350,learning_rate=.03,num_leaves=15,min_child_samples=150,subsample=.7,subsample_freq=1,colsample_bytree=.4,reg_lambda=20,verbose=-1,n_jobs=4).fit(X,res,sample_weight=w)
print(pd.Series(m.booster_.feature_importance('gain'),X.columns).sort_values(ascending=False).head(14).round(0).to_dict())

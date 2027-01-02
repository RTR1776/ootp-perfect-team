import sys; sys.argv=['x',sys.argv[1]]
exec(open('rec.py').read().split("if __name__")[0])
K=3000 if side=='b' else 10000; m=q.m.values; B0=m+shift_prod(resid(m),K)
ml=pd.read_parquet('ml_b_w.parquet' if side=='b' else 'ml_a_ra.parquet')[['s','id','var','P']]
P=q[['s','id','var']].merge(ml.drop_duplicates(['s','id','var']),on=['s','id','var'],how='left').P.fillna(0).values
for k in (1,1.4): mm=m+k*P; print(f'ML x{k}: ratings-only r %.4f (%s)  full engine r %.4f sq err %.2f (%s)'%(ev(mm,m)[0],ev(mm,m)[3],*[ev(mm+shift_prod(resid(mm),K),B0)[i] for i in (0,2,3)]))
# what is left after the full engine: does a card's miss in one event repeat in another?
r1=resid(B0); k=(n[I]>=1000)&(n[J]>=1000)&(I<J); a,b=r1[I[k]],r1[J[k]]
r00=resid(m); a0,b0=r00[I[k]],r00[J[k]]
print('same card, two events, both 1000+: pairs',k.sum(),' repeat of the miss: ratings only r %.2f cov %.1f'%(np.corrcoef(a0,b0)[0,1],np.cov(a0,b0)[0,1]),' full engine r %.2f'%np.corrcoef(a,b)[0,1])
nz=NV/n; big=n>=1000; v=np.average(r1[big]**2,weights=w0[big]); print('sq err 1000+ %.1f, noise %.1f, left %.1f => typical miss %.1f runs/700'%(v,np.average(nz[big],weights=w0[big]),v-np.average(nz[big],weights=w0[big]),np.sqrt(max(0,v-np.average(nz[big],weights=w0[big])))))
# own-event share: same slug earlier format
pr=ix.merge(ix,on=['c','sl'],suffixes=('','2')); pr=pr[pr.j<pr.j2]; x,y=pr.j.values,pr.j2.values; kk=(n[x]>=1000)&(n[y]>=1000)&(q['var'].values[x]==q['var'].values[y])&(q.s.values[x]!=q.s.values[y]); print('same card same event, earlier and later format:',kk.sum(),'full engine miss repeats r %.2f (cov %.1f)'%(np.corrcoef(r1[x[kk]],r1[y[kk]])[0,1],np.cov(r1[x[kk]],r1[y[kk]])[0,1]))
# by sample of record: how good are prices for new cards?
N=np.bincount(I,.5*np.where(same,1,.25)*n[J],len(q)); t=tgt
for lo,hi in ((0,500),(500,3000),(3000,15000),(15000,1e9)):
    z=t[(N[t]>=lo)&(N[t]<hi)]
    if len(z)>50: print(f'record {lo}-{hi:.0f}: lines {len(z)}  ratings-only r %.3f  full r %.3f'%(corr(q.y.values[z],m[z],w0[z],s[z])[0],corr(q.y.values[z],B0[z],w0[z],s[z])[0]))

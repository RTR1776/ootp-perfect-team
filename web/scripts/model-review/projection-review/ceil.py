import sys; sys.argv=['x',sys.argv[1]]
exec(open('rec.py').read().split("if __name__")[0])
# noise measured from the lines themselves: squared miss = a + b/n
K=3000 if side=='b' else 10000; B0=q.m.values+shift_prod(resid(q.m.values),K); e2=resid(B0)**2; k=(n>=100)&(n<=8000)
x=1/n[k]; z=e2[k]; ww=1/(20+300**2*x)**2; X=np.column_stack([np.ones(k.sum()),x]); V=np.linalg.inv((X*ww[:,None]).T@X); be=V@((X*ww[:,None]).T@z)
bs=[]
for h in range(30):
    c=rng.choice(us,len(us)); i=np.concatenate([np.flatnonzero(s[k]==u) for u in c]); A=(X[i]*ww[i,None]).T@X[i]; bs.append(np.linalg.solve(A,(X[i]*ww[i,None]).T@z[i]))
bs=np.array(bs); print(side,'left-over sd %.1f runs/700 (%.1f-%.1f), noise sd %.0f/sqrt(n) (%.0f-%.0f)'%(be[0]**.5,*np.percentile(bs[:,0],[5,95])**.5,be[1]**.5,*np.percentile(bs[:,1],[5,95])**.5))
y=q.y.values[tgt]; w=w0[tgt]; g=s[tgt]; yy=y-wmean(y,w,g); tv=(w*yy**2).sum()/w.sum(); nz=(w*be[1]/n[tgt]).sum()/w.sum(); r=ev(B0)[0]; r0=ev(q.m.values)[0]
print(side,'lines 300+: most any engine could reach r %.3f; now %.3f (%.0f%%), ratings only %.3f'%((1-nz/tv)**.5,r,100*r/(1-nz/tv)**.5,r0))

import sys; sys.argv=['x',sys.argv[1]]
exec(open('rec.py').read().split("if __name__")[0])
K=3000 if side=='b' else 10000; V=q['var'].values.astype(float)
HP={'L':(1.82,-1.58),'S':(1.95,-1.05),'R':(0,0)}
H=np.array([(1-VS.get(k,.32))*HP.get(k,(0,0))[0]+VS.get(k,.32)*HP.get(k,(0,0))[1] for k in q.bats]) if side=='b' else np.zeros(len(q))
rec=np.zeros(len(q)); m,mp=q.m.values,q.mp.values; B0=m+shift_prod(resid(m),K)
N=np.bincount(I,.5*np.where(same,1,.25)*n[J],len(q)); new=tgt[N[tgt]<3000]; live=q.ct.values==1
def line(t,x):
    e=ev(x,B0); w=w0; y=q.y.values
    f=lambda z:corr(y[z],x[z],w[z],s[z])[0]
    print(f'{t:44s} r {e[0]:.4f} slope {e[1]:.2f} sq err {e[2]:.2f} {e[3]} | little record r {f(new):.4f} | variants v rest gap {np.average((resid(x))[tgt][V[tgt]>0],weights=w[tgt][V[tgt]>0]):+.2f}',flush=True)
add=lambda t:(lambda mm:mm+shift_prod(resid(mm),K))(t)
va=1.2 if side=='b' else .9
print(side,'lines',len(tgt),'little record',len(new)); line('now',B0)
if side=='b': line('+ hand',add(m+H))
# the record is pooled over both copies, so the variant term must come off the record too: add() does that
line('+ variant',add(m+va*V)); line('+ as-played record',mp+shift_prod(resid(mp),K)); line('+ all',add(mp+H+va*V))

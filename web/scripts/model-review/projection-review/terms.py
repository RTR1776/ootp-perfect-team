import sys; sys.argv=['x',sys.argv[1]]
exec(open('rec.py').read().split("if __name__")[0])
K=3000 if side=='b' else 10000
q['ev']=q.env; Z=lambda x:np.nan_to_num(np.asarray(x,float))
h=q.bats.map(VS).fillna(.32).values
LS=q.bats.isin(['L','S'])
post=(q.env>=1946).values
if side=='b':
    lg=lambda k:np.log(np.clip((1-h)*q[f'r_{k} vR']+h*q[f'r_{k} vL'],15,None)/100)
    G={'hand: left side vs RHP':{'a':LS*(1-h)},
       'hand: + left on left':{'a':LS*(1-h),'b':(q.bats=='L')*h},
       'hand: free S and L':{'S':q.bats=='S','L':q.bats=='L'},
       'ratings':{k:lg(k) for k in ('Power','Eye','Avoid K','BABIP','Gap')},
       'ratings 2010+ / rest':{k+e:lg(k)*((q.env>=2010) if e=='n' else (q.env<2010)) for k in ('Power','Eye','Avoid K','BABIP','Gap') for e in 'no'},
       'catcher':{'C':q.pos=='C'},'variant':{'v':q['var']},'Live':{'l':q.ct==1},'LE':{'le':q.st=='LE'},
       'split gaps':{k:(q[f'r_{k} vL']-q[f'r_{k} vR']).abs()/10 for k in ('Power','BABIP','Eye','Avoid K')},'speed deadball':{'sp':(q.r_Speed-65)/10*(q.env<1946)},
       'card year':{'yr':q.yr/50}}
else:
    G={'throws L':{'L':q.throws=='L'},'variant':{'v':q['var']},'Live':{'l':q.ct==1},'hold':{'h':q.r_Hold/10},'GB':{'g':q.r_GB},'pHR split':{'p':(q['r_pHR vL']-q['r_pHR vR']).abs()/10},
       'ratings':{k:np.log(np.clip(q['r_'+k],15,None)/100) for k in ('Stuff','Control','pHR','pBABIP')},'LE':{'le':q.st=='LE'},'role':{'rp':q.role=='RP','cl':q.role=='CL'},'stamina':{'s':q.r_Stamina/10}}
S0=q.slug.values; us=np.unique(S0); fold=pd.Series(S0).map(dict(zip(us,rng.permutation(len(us))%6))).values
m=q.m.values; w=w0; s=q.s.values
def run(names,show=True,label=None):
    F={}; [F.update({n+'|'+k:Z(v) for k,v in G[n].items()}) for n in names]
    X=np.column_stack(list(F.values())); out=np.full(len(q),np.nan); rat=np.full(len(q),np.nan)
    Xc=np.column_stack([X[:,j]-wmean(X[:,j],w,s) for j in range(X.shape[1])]); r0=resid(m); big=q.n.values>=100
    for k in range(6):
        tr=(fold!=k)&big; A=(Xc[tr]*w[tr,None]).T@Xc[tr]; b=np.linalg.solve(A+np.eye(len(A))*1e-3*np.trace(A)/len(A),(Xc[tr]*w[tr,None]).T@r0[tr])
        mm=m+Xc@b; te=fold==k; rat[te]=mm[te]; out[te]=(mm+shift_prod(resid(mm),K))[te]
    A=(Xc[big]*w[big,None]).T@Xc[big]; b=np.linalg.solve(A,(Xc[big]*w[big,None]).T@r0[big])
    e1=ev(rat,m); e2=ev(out,B0); print(f"{(label or '+'.join(names))[:60]:60s} ratings-only r {e1[0]:.4f} {e1[3]} | full engine r {e2[0]:.4f} sq err {e2[2]:.2f} {e2[3]}   coef "+' '.join(f'{k.split("|")[1]} {x:+.2f}' for k,x in zip(F,b)),flush=True); return rat,out
B0=m+shift_prod(resid(m),K); print('now: ratings only %.4f %.2f %.2f'%ev(m)[:3],' full engine r %.4f slope %.2f sq err %.2f'%ev(B0)[:3])
for g in G: run([g])
if side=='b':
    run(['hand: free S and L','ratings']); run(['hand: free S and L','ratings','catcher','variant','Live','LE'],label='hand+ratings+C+variant+Live+LE'); run(['hand: free S and L','ratings 2010+ / rest','catcher','variant','Live','LE','split gaps'],label='everything linear')
else: run(['throws L','variant','Live','hold','GB']); run(list(G),label='everything linear')

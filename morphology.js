'use strict';
// 2.1 s windows, reconstructed on the research time grid. Interpolation adds no bandwidth.
const columns=(m,fn=avg)=>seq(m[0].length,k=>fn(m.map(r=>r[k])))
function grid(x,rate){
 const [up,down,h]=signalParams[rate],mean=avg(x),n=x.length
 return seq(2100,i=>{
  let v=0,p=i*down,base=Math.floor(p/up)
  for(let j=base-10;j<=base+10;j++){
   const k=p-j*up+10*up
   if(k<h.length)v+=h[k]*(x[j<0?-j:j>=n?2*n-2-j:j]-mean)
  }
  return v
 })
}
function detrend(x){
 const m=avg(x),c=(x.length-1)/2,s=sum(x.map((v,i)=>(v-m)*(i-c)))*12/(x.length*(x.length*x.length-1))
 return x.map((v,i)=>v-m-(i-c)*s)
}
function peaks(x,distance,prom,height=-Infinity){
 const candidates=[],used=new Uint8Array(x.length),out=[]
 for(let i=1;i<x.length-1;i++)if(x[i]>=height&&x[i]>x[i-1]&&x[i]>=x[i+1])candidates.push(i)
 for(const i of candidates.sort((a,b)=>x[b]-x[a])){
  if(used[i])continue
  used.fill(1,Math.max(0,i-distance+1),i+distance)
  let l=x[i],r=l
  for(let j=i-1;j>=0&&x[j]<=x[i];j--)l=Math.min(l,x[j])
  for(let j=i+1;j<x.length&&x[j]<=x[i];j++)r=Math.min(r,x[j])
  if(x[i]-Math.max(l,r)>=prom)out.push(i)
 }
 return out.sort((a,b)=>a-b)
}
function shape(x){
 const b=detrend(x),dyn=[],waves=[]
 for(const sigma of [6,16,32]){
  const rad=sigma*4,g=seq(2*rad+1,k=>Math.exp(-.5*((k-rad)/sigma)**2)),c=[]
  let y=seq(525,i=>{
   let a=0
   for(let j=0;j<g.length;j++){
    const k=i*4+j-rad
    a+=g[j]*b[k<0?-1-k:k>=2100?4199-k:k]
   }
   return a
  })
  const scale=sd(y)||1;y=y.map(v=>v/scale)
  for(let k=0;k<4;k++){
   const v=y.slice(15,-15),s=sd(v),u=v.map(a=>a/(s+1e-8)),sort=u.slice().sort((a,b)=>a-b)
   dyn.push(Math.log(s+1e-9),...[1,5,10,25,50,75,90,95,99].map(q=>interp(sort,q*4.94)),
    avg(u.map(a=>a**3)),avg(u.map(a=>a**4)),avg(u.map(a=>+(a>0))),
    ...[5,10,20,30,40,50,60,80].map(l=>avg(u.slice(l).map((a,i)=>a*u[i]))))
   c.push(u);y=grad(y)
  }
  let ids=peaks(c[1],80,1.4,.65).filter(i=>i>=38&&i<384)
  if(!ids.length){let v=c[1].slice(38,384);ids=[38+v.indexOf(Math.max(...v))]}
  waves.push(seq(300,j=>avg(ids.map(i=>c[j%4][i-38+2*Math.floor(j/4)]))))
 }
 return {dyn,waves:waves.flat()}
}
function localFeatures(w){
 const ans=[]
 let ix=0
 for(let sig=0;sig<3;sig++)for(const scale of [1,3,6]){
  const p=signalParams.local[ix++],n=75-8*scale
  const mx=Array(48).fill(-Infinity),s=Array(48).fill(0),s2=s.slice(),pos=s.slice()
  for(let i=0;i<n;i++){
   const z=new Float64Array(48)
   for(let j=0;j<36;j++){
    const a=w[sig*300+4*(i+(j%9)*scale)+Math.floor(j/9)],row=p[j]
    for(let k=0;k<48;k++)z[k]+=a*row[k]
   }
   for(let k=0;k<48;k++){
    mx[k]=Math.max(mx[k],z[k]);s[k]+=z[k];s2[k]+=z[k]*z[k];pos[k]+=Math.max(z[k],0)
   }
  }
  ans.push(...mx,...s.map((a,k)=>Math.sqrt(Math.max(0,s2[k]/n-(a/n)**2))),...pos.map(a=>a/n))
 }
 return ans
}
function bpBand(x,idx){
 let z=[...seq(21,i=>2*x[0]-x[21-i]),...x,...seq(21,i=>2*x.at(-1)-x.at(-2-i))]
 for(let j=0;j<2;j++){
  for(const [b,c,d,_,e,f] of signalParams.filters[idx]){
   let last=z[0],first=last*(b+c+d)/(1+e+f),one=first-b*last,two=d*last-f*first
   z=z.map(v=>{const a=b*v+one;one=c*v-e*a+two;two=d*v-f*a;return a})
  }
  z.reverse()
 }
 return z.slice(21,-21)
}
function pulseSegments(x,beats,rr,changes){
 let y=bpBand(x,1),t=diff(peaks(y,360,1.15*sd(y)))
 const ok=v=>v>=360&&v<=1550
 rr.push(...t.filter(ok))
 for(let i=1;i<t.length;i++)if(ok(t[i])&&ok(t[i-1]))changes.push(t[i]-t[i-1])
 y=bpBand(x,0)
 let a=seq(263,i=>{
  let v=0
  for(let k=-80;k<=80;k++)v+=signalParams.dec[k+80]*(y[8*i+k]||0)
  return v
 })
 const s=sd(a)||1;a=a.map(v=>v/s)
 const u=peaks(a.map(v=>-v),39,.4)
 for(let i=1;i<u.length;i++){
  const l=u[i-1],r=u[i],d=r-l
  if(l<4||r>a.length-5||d<45||d>193)continue
  const part=detrend(a.slice(l,r+1)),mx=Math.max(...part),pk=part.indexOf(mx)
  if(mx<.4||pk<5||pk>68||pk/d>.65)continue
  const v=part.map((e,j)=>e-part[0]-(part[d]-part[0])*j/d),m=Math.max(...v)
  if(m>1e-9)beats.push({ms:d*8,y:seq(128,j=>Math.fround(interp(v,j*d/127)/m))})
 }
}
// Reflective trust-region least squares with bounded amplitudes, peak times and widths.
function solve9(a){
 for(let k=0;k<9;k++){
  for(let i=k+1;i<9;i++)if(Math.abs(a[i][k])>Math.abs(a[k][k]))[a[i],a[k]]=[a[k],a[i]]
  const q=a[k][k]
  for(let j=k;j<10;j++)a[k][j]/=q
  for(let i=0;i<9;i++)if(i!==k){
   const v=a[i][k];for(let j=k;j<10;j++)a[i][j]-=v*a[k][j]
  }
 }
 return a.map(r=>r[9])
}
function threePeaks({ms,y}){
 const lo=[.01,.01,.01,.04,.20,.42,.022,.022,.022],hi=[1.4,1.4,1.4,.37,.68,.96,.31,.31,.31]
 function loss(p,M){
  let err=0
  const v=new Float64Array(9)
  for(let i=0;i<128;i++){
   let e=y[i]
   for(let j=0;j<3;j++){
    const s=p[j+6],h=(i/127-p[j+3])/s,f=Math.exp(-h*h/2)
    e-=p[j]*f
    if(M){v[j]=f;v[j+3]=p[j]*f*h/s;v[j+6]=v[j+3]*h}
   }
   err+=e*e
   if(M)for(let j=0;j<9;j++){
    M[j][9]+=v[j]*e
    for(let k=0;k<=j;k++)M[j][k]+=v[j]*v[k]
   }
  }
  return err
 }
 let best=Infinity,p
 for(let a of [[.85,.48,.25,.17,.36,.66,.07,.11,.13],[.48,.83,.38,.12,.265,.55,.05,.09,.19]]){
  let radius,done=false,nev=1
  while(nev<120&&!done){
   const m=seq(9,()=>new Float64Array(10)),cost=loss(a,m)/2
   const d=a.map((v,k)=>Math.sqrt(m[k][9]>0?hi[k]-v:m[k][9]<0?v-lo[k]:1))
   const b=d.map((s,k)=>s*m[k][9]),gn=Math.max(...b.map((v,i)=>Math.abs(v*d[i])))
   if(gn<1e-8){done=true;break}
   if(radius===undefined)radius=Math.hypot(...a.map((v,k)=>v/d[k]))||1
   const H=seq(9,i=>seq(9,j=>d[i]*d[j]*m[Math.max(i,j)][Math.min(i,j)]+(i===j?Math.abs(m[i][9]):0)))
   const dot=(u,v)=>{let q=0;for(let j=0;j<9;j++)q+=u[j]*v[j];return q}
   const scale=(u,k)=>u.map(v=>v*k)
   const gain=u=>dot(u,b)-.5*dot(u,H.map(row=>dot(row,u)))
   const bound=(u,x)=>u.map((v,i)=>v===0?Infinity:((v>0?hi:lo)[i]-x[i])/(d[i]*v))
   const theta=Math.max(.995,1-gn)
   const solve=l=>solve9(H.map((row,i)=>{const r=row.slice();r[i]+=l;r.push(b[i]);return r}))
   const free=solve(0)
   while(nev<120){
    let u=free,norm=Math.hypot(...u)
    if(!(norm<=radius)){
     let low=0,high=Math.hypot(...b)/radius
     for(let it=0;it<22;it++){
      const mid=(low+high)/2
      u=solve(mid);norm=Math.hypot(...u)
      if(Math.abs(norm-radius)<.001*radius)break
      if(norm>radius)low=mid;else high=mid
     }
     u=scale(u,radius/norm)
    }
    const bounds=bound(u,a),hit=Math.min(...bounds)
    if(hit<1){
     const edge=scale(u,hit),ref=u.map((v,i)=>bounds[i]===hit?-v:v)
     const pos=a.map((v,i)=>v+edge[i]*d[i])
     const limit=Math.min(...bound(ref,pos)),cross=dot(ref,edge),square=dot(ref,ref)
     const tr=(Math.sqrt(Math.max(0,cross*cross+square*(radius*radius-dot(edge,edge))))-cross)/square
     const end=Math.min(limit,tr),lb=(1-theta)*hit/end,ub=limit<tr?theta*limit:tr
     u=scale(edge,theta)
     if(end>0&&lb<=ub){
      const t=(dot(b,ref)-dot(edge,H.map(row=>dot(row,ref))))/dot(ref,H.map(row=>dot(row,ref)))
      const r=edge.map((v,i)=>v+ref[i]*Math.min(ub,Math.max(lb,t)))
      if(gain(r)>gain(u))u=r
     }
     const lim=Math.min(...bound(b,a)),maxStep=radius/Math.hypot(...b)
     const c=scale(b,Math.min(lim<maxStep?lim*theta:maxStep,dot(b,b)/dot(b,H.map(row=>dot(row,b)))))
     if(gain(c)>gain(u))u=c
    }
    const step=u.map((v,i)=>v*d[i]),trial=a.map((v,i)=>Math.max(lo[i]+1e-16,Math.min(hi[i]-1e-16,v+step[i])))
    const change=cost-loss(trial)/2,expected=gain(u),ratio=expected>0?change/expected:0
    nev++
    const len=Math.hypot(...u)
    if(ratio<.25)radius=.25*len
    else if(ratio>.75&&len>.9*radius)radius*=2
    done=(change<1e-8*cost&&ratio>.25)||Math.hypot(...step)<1e-8*(1e-8+Math.hypot(...a))
    if(change>0)a=trial
    if(done||change>0)break
   }
  }
  const err=loss(a)
  if(err<best){best=err;p=done?a:null}
 }
 if(!p)return null
 const ids=[0,1,2].sort((i,j)=>p[i+3]-p[j+3]),out=[ms],k=ids[0]
 let ref
 for(const i of ids){
  const a=p[i],m=p[i+3],s=p[i+6]
  let area=0
  for(let j=0;j<128;j++)area+=(j===0||j===127?.5:1)*a*Math.exp(-.5*((j/127-m)/s)**2)/127
  out.push(a,m*ms,s*ms,area*ms)
  if(i===k)ref=area
  else out.push((m-p[k+3])*ms,m-p[k+3],a/p[k],area/ref)
 }
 return out
}
function extractWindows(windows,rate){
 const dyn=[],waves=[],beats=[],rr=[],changes=[]
 for(const x of windows){
  const a=grid(x,rate),q=shape(a)
  dyn.push(q.dyn);waves.push(q.waves);pulseSegments(a,beats,rr,changes)
 }
 if(!beats.length)return null
 const up=columns(waves),gs=beats.map(threePeaks).filter(Boolean)
 if(!gs.length)return null
 const stats=[rr.length>1?sd(rr)*Math.sqrt(rr.length/(rr.length-1)):null,changes.length?Math.sqrt(avg(changes.map(a=>a*a))):null,changes.length?med(changes.map(Math.abs)):null]
 return {blocks:[columns(dyn),up,localFeatures(up)],gauss:columns(gs,med),stats:stats.map(a=>a==null?null:Math.log1p(a)),hr:60000/avg(beats.map(b=>b.ms))}
}
function measurementFeatures(raw,rate,inv){
 const n=Math.round(rate*2.1)
 if(raw.length<3*n)return null
 const windows=seq(3,i=>{
  const start=Math.round((raw.length-n)*(.2+.3*i))
  return raw.slice(start,start+n).map(x=>x*inv)
 })
 return extractWindows(windows,rate)
}
// Explicit features of truncated Gaussian kernels. No participant vectors shipped.
function predictPair(q,rate,profile){
 const model=regressors[rate],active=profile.active
 const g=q.gauss,s=[...g,...q.stats]
 const inputs=[...q.blocks,g,s]
 if(active)inputs.push([...s,(profile.data[0]-50)*(g[9]-100)],[...profile.data,q.hr])
 const xs=inputs.map((v,i)=>{
  const [mu,scale,missing]=model.pars[i]
  return v.map((x,j)=>Math.max(-4,Math.min(4,((x??missing[j])-mu[j])/scale[j]))/Math.sqrt(v.length))
 })
 const h=xs.map((x,i)=>Math.exp(-(i===6?2.4:.4)*sum(x.map(v=>v*v))))
 function part(id){
  const ids=id===0||id===3?[0,1,2]:[id===1?3:id===2?4:5],w=model.models[id]
  let [sys,dia]=model.mean,j=0
  function add(a){sys+=a*w[j++];dia+=a*w[j++]}
  // Unique monomials in lexicographic order. Multiplicities are in the coefficients.
  function terms(x,left,first,v){
   if(!left){add(v);return}
   for(let k=first;k<x.length;k++)terms(x,left-1,k,v*x[k])
  }
  for(const i of ids){
   const x=xs[i]
   for(const a of x)add(a)
   add(h[i])
   for(const a of x)add(a*h[i])
   if(i>=3){terms(x,2,0,h[i]);terms(x,3,0,h[i])}
   if(id>=3){
    for(const a of x)add(a*h[6])
    for(const a of x)for(const b of xs[6])add(a*h[6]*b)
   }
  }
  if(id>=3){
   for(const a of xs[6])add(a)
   add(h[6])
   for(let k=1;k<=6;k++)terms(xs[6],k,0,h[6])
  }
  if(j!==w.length)throw Error('推定係数と入力の長さが一致しません。')
  return [sys-dia,(sys+2*dia)/3]
 }
 const z=(active?[3,2,4]:[0,1,2]).map(part)
 const [pp,map]=model.mix[+active].map((w,k)=>sum(w.map((a,i)=>a*z[i][k])))
 return [map+2*pp/3,map-pp/3]
}

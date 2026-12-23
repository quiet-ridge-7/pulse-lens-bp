'use strict'
// Input channels: PPG, velocity and acceleration. Scale derivatives after interpolation.
function cnnInput(b){
 const x=b.v.map(v=>v/Math.max(...b.v)),v=grad(x)
 return [x,v,grad(v)].map((a,k)=>{
  const z=seq(128,i=>interp(a,i*(a.length-1)/127)),scale=k?sd(z)+1e-9:1
  return z.map(n=>n/scale)
 })
}
function dense(x,w,b){
 const y=b.slice()
 for(let i=0;i<x.length;i++)for(let j=0;j<y.length;j++)y[j]+=x[i]*w[i][j]
 return y
}
function forwardCNN(net,ch,seconds){
 const pooled=Array(64).fill(0)
 for(let i=0;i<56;i++){
  const out=net.p1.slice()
  for(let k=0;k<39;k++){
   const v=ch[Math.floor(k/13)][i*2+k%13],row=net.p0[k]
   for(let j=0;j<16;j++)out[j]+=row[j]*v
  }
  for(let j=0;j<16;j++)pooled[16*Math.floor(i/14)+j]+=Math.max(0,out[j])/14
 }
 pooled.push((seconds-net.center[0])/net.scale[0])
 const h=dense(pooled,net.p2,net.p3).map(v=>Math.max(0,v))
 return dense(h,net.p4,net.p5).map((v,k)=>net.mu[k]+net.sd[k]*v)
}
function measurementFeatures(raw,rate,inv){
 const w=raw.map(x=>x*inv),x=grid(w,rate),bs=[]
 pulseSegments(x,bs,[],[])
 if(bs.length<5)return null
 const ref=columns(bs.map(b=>b.y),med),m=avg(ref),d=med(bs.map(b=>b.ms))
 const ok=bs.filter(b=>Math.abs(b.ms-d)<.22*d&&avg(b.y.map((v,i)=>v*(ref[i]-m)))/(sd(ref)*sd(b.y))>=.9)
 if(ok.length<5)return null
 const g=[],dyn=[],waves=[],rr=[],delta=[]
 let prev
 for(const b of ok){
  const fit=threePeaks(b)
  if(fit)g.push(fit)
  const speed=grad(b.y).slice(0,65),loc=b.l*8+Math.round(speed.indexOf(Math.max(...speed))*b.ms/127)
  const base=Math.min(x.length-2100,Math.max(0,loc-1000))
  const s=shape(x.slice(base,base+2100),Math.max(38,Math.min(383,Math.round((loc-base)/4)-15)))
  dyn.push(s.dyn);waves.push(s.waves)
  rr.push(b.ms);if(prev&&prev.r===b.l)delta.push(b.ms-prev.ms);prev=b
 }
 if(!g.length)return null
 const up=columns(waves)
 const stats=[sd(rr)*Math.sqrt(rr.length/(rr.length-1)),delta.length?Math.sqrt(avg(delta.map(a=>a*a))):null,delta.length?med(delta.map(Math.abs)):null]
 const all={blocks:[columns(dyn),up,localFeatures(up)],gauss:columns(g,med),stats:stats.map(a=>a==null?null:Math.log1p(a)),hr:60000/avg(rr)}
 let cachedCNN,cachedCCC
 function getCNN(){
  if(cachedCNN)return cachedCNN
  const inputs=ok.map(cnnInput)
  return cachedCNN=cnnModels[rate].map(f=>columns(f.nets.map(net=>columns(inputs.map((ch,i)=>forwardCNN(net,ch,rr[i]/1000))))))
 }
 return {all,ptt:pttFeatures(ok),get cnn(){return getCNN()},get ccc(){return cachedCCC||(cachedCCC=columns(ccc10.nets.map(net=>columns(ok.map((b,i)=>forwardCNN(net,cnnInput(b),rr[i]/1000))))))},count:ok.length,windowSignal:w}
}
function estimateBlend(f,rate,p,mode){
 // CNN (5 networks, ccc10.js). With a profile, a ridge step on [CNN output, profile] follows.
 if(mode==='ccc10'){
  if(!p.active)return f.ccc
  const m=ccc10.profile,[age,bmi,sex,height,mass]=p.data
  const z=[...f.ccc,age,sex,height,mass,bmi].map((v,i)=>Math.max(-3,Math.min(3,(v-m.mu[i])/m.scale[i])))
  return m.bias.map((b,j)=>b+sum(z.map((v,i)=>v*m.beta[i][j])))
 }
 if(mode==='ptt22'){
  const model=ptt22[rate]?.[p.active?'profile':'wave']
  if(!model||!f.ptt)return [null,null]
  const x=p.active?[...f.ptt,...p.data]:f.ptt
  const z=x.map((v,i)=>Math.max(-3,Math.min(3,(v-model.mu[i])/model.scale[i])))
  return model.bias.map((b,j)=>b+sum(z.map((v,i)=>v*model.beta[i][j])))
 }
 const all=predictPair(f.all,rate,p)
 if(mode==='all')return all
 const cnn=columns(f.cnn.map((pair,i)=>{
  if(!p.active)return pair
  const z=[1,...pair,...p.data,f.all.hr]
  return cnnModels[rate][i].ridge.map(row=>sum(row.map((v,k)=>v*z[k])))
 }))
 if(mode==='triple'){
  const w=f.windowSignal,n=Math.round(rate*2.1),a=Math.floor((w.length-6*n)/2)
  if(a<0)return [null,null]
  if(f.six===undefined)f.six=extractWindows(seq(6,i=>w.slice(a+n*i,a+n*(i+1))),rate)
  if(!f.six)return [null,null]
  const six=predictPair(f.six,rate,p)
  return [.35*six[0]+.05*all[0]+.60*cnn[0],.05*six[1]+.90*all[1]+.05*cnn[1]]
 }
 return [.50*all[0]+.50*cnn[0],.75*all[1]+.25*cnn[1]]
}

function pttFeatures(beats){
 const wave=seq(128,i=>med(beats.map(b=>b.y[i])))
 const ms=med(beats.map(b=>b.ms)),slope=grad(wave)
 return [60000/ms,wave.indexOf(Math.max(...wave))/127,avg(wave),
  ...[.25,.5,.75].map(a=>wave.filter(v=>v>=a).length/128),
  Math.max(...slope),Math.min(...slope),...([32,48,64,80,96].map(i=>wave[i]))]
}

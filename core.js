'use strict';
const sum=a=>a.reduce((x,y)=>x+y,0),avg=a=>sum(a)/a.length,sd=a=>{let m=avg(a);return Math.sqrt(avg(a.map(x=>(x-m)**2)))},med=a=>{let b=a.slice().sort((x,y)=>x-y);return (b[b.length>>1]+b[(b.length-1)>>1])/2},seq=(n,f)=>Array.from({length:n},(_,i)=>f(i)),diff=a=>a.slice(1).map((v,i)=>v-a[i]),grad=a=>a.map((x,i)=>i==0?a[1]-x:i==a.length-1?x-a[i-1]:(a[i+1]-a[i-1])/2);
function filter(x){
 let m=avg(x),a=x.map(v=>v-m),n=Math.min(125,x.length-1)
 a=[...a.slice(1,n+1).reverse(),...a,...a.slice(-n-1,-1).reverse()]
 for(let k=0;k<2;k++){
 for(let [b,c,d,_,e,f] of signalParams.sos){
 let z=0,y=0;a=a.map(v=>{let o=b*v+z;z=c*v-e*o+y;y=d*v-f*o;return o})
 }a.reverse()
 }
 return a.slice(n,-n)
}
function interp(a,u){let k=Math.floor(u);return k<0?a[0]:k>=a.length-1?a.at(-1):a[k]+(a[k+1]-a[k])*(u-k)}
function regular(rows,channel,rate){
 let j=0,t0=rows[0][0]
 return seq(Math.floor((rows.at(-1)[0]-t0)*rate)+1,i=>{
 let t=t0+i/rate;while(j+2<rows.length&&rows[j+1][0]<t)j++
 let a=rows[j],b=rows[j+1];return a[channel]+(b[channel]-a[channel])*(t-a[0])/(b[0]-a[0])
 })
}
function resample(a,src,dst){
 if(src==dst)return a.slice()
 let frac=Math.min(1,dst/src),span=Math.ceil(9/frac)
 return seq(Math.floor((a.length-1)*dst/src)+1,i=>{
 let u=i*src/dst,v=0,total=0
 for(let k=Math.max(0,Math.ceil(u-span));k<=Math.min(a.length-1,u+span);k++){
 let z=(k-u)*Math.PI*frac,w=(z?Math.sin(z)/z:1)*(.5+.5*Math.cos(Math.PI*(k-u)/span));v+=w*a[k];total+=w
 }return v/total})
}
function analyze(raw,rate,flip=-1){
 let a=filter(resample(raw,rate,125).map(x=>x*flip)),st=sd(a)||1;a=a.map(v=>v/st)
 let trough=[]
 for(let i=5;i<a.length-5;i++){
 if(a[i]>=a[i-1]||a[i]>a[i+1])continue
 let l=Math.max(...a.slice(Math.max(0,i-72),i)),r=Math.max(...a.slice(i+1,i+73))
 if(Math.min(l,r)-a[i] < .52)continue
 if(i-(trough.at(-1)??-100)<39){if(a[i]<a[trough.at(-1)])trough.pop();else continue}
 trough.push(i)
 }
 let beats=[]
 for(let j=1;j<trough.length;j++){
 let l=trough[j-1],r=trough[j],d=(r-l)/125
 if(d<.36||d>1.55)continue
 let b=a.slice(l,r+1).map((x,i)=>x-a[l]-(a[r]-a[l])*i/(r-l)),mx=Math.max(...b),pk=b.indexOf(mx)
 if(mx<.4||pk<5||pk>69||pk/(r-l)>.65)continue
 b=b.map(x=>x/mx);let g=grad(b),ch=[b,g,grad(g)].map((v,k)=>{let y=seq(128,i=>interp(v,i*(v.length-1)/127));let s=k?sd(y)||1:1;return y.map(x=>x/s)})
 beats.push({d,ch})
 }
 let period=med(beats.map(h=>h.d)),good=beats.filter(h=>Math.abs(h.d-period)<period*.22)
 let sim=0
 if(good.length){
 let template=seq(128,i=>avg(good.map(h=>h.ch[0][i])))
 sim=avg(good.map(h=>{let v=h.ch[0],m=avg(v);return avg(v.map((x,i)=>(x-m)*template[i]))/(sd(v)*sd(template)||1)}))
 }
 let coverage=sum(good.map(h=>h.d))/(a.length/125),score=sim*Math.min(1,coverage)
 let valid=good.length>=5&&coverage>.53&&sim>.86&&sd(raw)>.08
 return {a,score,valid,n:good.length,sim,hr:good.length?60/avg(good.map(h=>h.d)):0,coverage}
}

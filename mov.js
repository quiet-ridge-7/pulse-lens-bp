// MOV / MP4 with sample tables or movie fragments. Parse only sample tables; stream compressed bytes from File slices.
async function movieIndex(file){
 let read=async(a,n)=>new DataView(await file.slice(a,a+n).arrayBuffer())
 const word=(d,i)=>String.fromCharCode(...new Uint8Array(d.buffer,i,4))
 function box(d,i,end){
 let n=d.getUint32(i),name=word(d,i+4),p=i+8
 if(n==1){n=Number(d.getBigUint64(p));p+=8}
 if(n==0)n=end-i
 if(n<p-i||i+n>end)throw Error('動画の構造を読み取れません')
 return {name,p,end:i+n}
 }
 let m
 for(let i=0;i+8<=file.size;){let b=box(await read(i,16),0,file.size-i)
 if(b.name=='moov'){if(b.end>33554432)throw Error('動画が長すぎます');m=await read(i,b.end);break}i+=b.end}
 if(!m)throw Error('通常のMOVまたはMP4を選んでください')
 let u=i=>m.getUint32(i),list=b=>{let a=[];for(let i=b.p;i+8<=b.end;){let c=box(m,i,b.end);a.push(c);i=c.end}return a}
 let get=(b,n)=>list(b).find(x=>x.name==n)
 let root=box(m,0,m.byteLength),t=list(root).filter(x=>x.name=='trak').map(x=>get(x,'mdia')).find(x=>x&&word(m,get(x,'hdlr').p+8)=='vide')
 let h=get(t,'mdhd').p,scale=u(h+(m.getUint8(h)?20:12))
 let st=get(get(t,'minf'),'stbl'),table=n=>get(st,n)?.p
 let sample=box(m,table('stsd')+8,st.end)
 let cfg=list({p:sample.p+78,end:sample.end}).find(x=>['avcC','hvcC'].includes(x.name))
 if(!cfg)throw Error('H.264 / HEVC の動画が必要です')
 let description=new Uint8Array(m.buffer,cfg.p,cfg.end-cfg.p),hex=x=>x.toString(16).padStart(2,'0')
 let codec=sample.name
 if(cfg.name=='avcC')codec+='.'+[...description.slice(1,4)].map(hex).join('')
 else{
 let flags=u(cfg.p+2).toString(2).padStart(32,'0').split('').reverse().join('')
 let con=[...description.slice(6,12)];while(con.at(-1)===0)con.pop()
 codec+='.'+['','A','B','C'][description[1]>>6]+(description[1]&31)+'.'+parseInt(flags,2).toString(16)+'.'+(description[1]&32?'H':'L')+description[12]+con.map(x=>'.'+hex(x)).join('')
 }
 let sz=table('stsz'),fixed=u(sz+4),n=u(sz+8)
 let width=m.getUint16(sample.p+24),height=m.getUint16(sample.p+26)
 if(!n&&get(root,'mvex')){
 let track=list(root).find(a=>a.name==='trak'&&get(a,'mdia')?.p===t.p)
 let th=get(track,'tkhd').p,trackId=u(th+(m.getUint8(th)?20:12))
 let tx=list(get(root,'mvex')).find(a=>a.name==='trex'&&u(a.p+4)===trackId)?.p
 let dd=tx?u(tx+12):0,ds=tx?u(tx+16):0,df=tx?u(tx+20):0
 let samples=[],time=0
 for(let pos=0;pos+8<=file.size;){
 let blk=box(await read(pos,16),0,file.size-pos),base=pos;pos+=blk.end
 if(blk.name!='moof')continue
 if(blk.end>8388608)throw Error('fragment too large')
 m=await read(base,blk.end)
 for(let traf of list(blk).filter(a=>a.name==='traf')){
 let h=get(traf,'tfhd').p
 if(u(h+4)!==trackId)continue
 let flags=u(h),q=h+8,basis=base
 if(flags&1){basis=Number(m.getBigUint64(q));q+=8}
 if(flags&2)q+=4
 let dur=dd,size=ds,fl=df
 if(flags&8){dur=u(q);q+=4}
 if(flags&16){size=u(q);q+=4}
 if(flags&32)fl=u(q)
 let clock=get(traf,'tfdt')?.p
 if(clock)time=m.getUint8(clock)?Number(m.getBigUint64(clock+4)):u(clock+4)
 let off=pos+8
 for(let run of list(traf).filter(a=>a.name==='trun')){
 let p=run.p,f=u(p),count=u(p+4),cur=p+8,first=fl
 if(f&1){off=basis+m.getInt32(cur);cur+=4}
 if(f&4){first=u(cur);cur+=4}
 if(count+samples.length>15000)throw Error('録画が長すぎます')
 for(let j=0;j<count;j++){
 let dt=dur,sz=size,flag=j?fl:first,delta=0
 if(f&256){dt=u(cur);cur+=4}
 if(f&512){sz=u(cur);cur+=4}
 if(f&1024){flag=u(cur);cur+=4}
 if(f&2048){delta=m.getUint8(p)===1?m.getInt32(cur):u(cur);cur+=4}
 if(!sz||off<0||off+sz>file.size)throw Error('映像の位置が不明です')
 samples.push({off,size:sz,key:!(flag&65536)||!samples.length,ts:Math.round(1e6*(time+delta)/scale)})
 off+=sz;time+=dt
 }
 }
 }
 }
 if(samples.length<2)throw Error('録画が短すぎます')
 return {samples,config:{codec,description,codedWidth:width,codedHeight:height}}
 }
 if(n<2||n>150000||!scale)throw Error('短い通常動画を選択してください')
 let samples=seq(n,i=>({size:fixed||u(sz+12+4*i),cts:0}))
 let sc=table('stsc'),co=table('stco')||table('co64'),large=!table('stco'),j=0,k=0
 for(let i=0;i<u(co+4);i++){
 if(j+1<u(sc+4)&&u(sc+20+j*12)<=i+1)j++
 let off=large?Number(m.getBigUint64(co+8+i*8)):u(co+8+i*4)
 for(let z=0;z<u(sc+12+j*12);z++){let a=samples[k++];a.off=off;off+=a.size}
 }
 if(k!=n)throw Error('フレーム数が一致しません')
 for(let key of ['stts','ctts']){
 let p=table(key);if(!p)continue
 let idx=0,time=0
 for(let i=0;i<u(p+4);i++){
 let at=p+8+8*i,val=m.getUint8(p)==1?m.getInt32(at+4):u(at+4)
 for(let q=0;q<u(at);q++){
 let a=samples[idx++];if(key=='stts'){a.cts=time;time+=val}else a.cts+=val
 }
 }
 }
 let sync=table('stss')
 if(sync)for(let i=0;i<u(sync+4);i++)samples[u(sync+8+4*i)-1].key=true
 samples.forEach((a,i)=>{a.key=!!a.key||!sync||!i;a.ts=Math.round(1e6*a.cts/scale)})
 return {samples,config:{codec,description,codedWidth:m.getUint16(sample.p+24),codedHeight:m.getUint16(sample.p+26)}}
}
async function decodeMovie(file,index,take,progress,check){
 if(!window.VideoDecoder)throw Error('WebCodecs未対応')
 let {samples,config}=index,fail,count=0
 if(!(await VideoDecoder.isConfigSupported(config)).supported)throw Error('この端末で未対応の形式')
 let dec=new VideoDecoder({output:f=>{try{check();take(f,f.timestamp/1e6);count++}catch(e){fail=e}finally{f.close()}},error:e=>fail=e})
 try{
 dec.configure(config)
 let buf,start=-1,last=0
 for(let i=0;i<samples.length;i++){
 check();if(fail)throw fail
 let {key,ts,off,size}=samples[i]
 if(off<start||off+size>last){
 start=off;buf=await file.slice(off,off+Math.max(size,4194304)).arrayBuffer();last=off+buf.byteLength
 }
 dec.decode(new EncodedVideoChunk({type:key?'key':'delta',timestamp:ts,data:new Uint8Array(buf,off-start,size)}))
 while(dec.decodeQueueSize>8&&!fail){check();await new Promise(r=>setTimeout(r,5))}
 if(i%20===0)progress(count,samples.length)
 }
 await dec.flush();if(fail)throw fail
 if(count!=samples.length)throw Error('未取得フレームあり')
 }finally{if(dec.state!='closed')dec.close()}
}

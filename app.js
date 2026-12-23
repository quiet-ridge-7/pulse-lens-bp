'use strict';
const el=id=>document.getElementById(id),v=el('preview'),chart=el('chart'),ctx=chart.getContext('2d'),off=document.createElement('canvas'),cc=off.getContext('2d',{willReadFrequently:true})
off.width=off.height=32
const names=['自動','赤','緑','青'],colors=['#5bdfc1','#ff907f','#67e4ab','#7dbfff'],sleep=ms=>new Promise(r=>setTimeout(r,ms))
let mode=0,job=0,busy=false,stream=null,rows=[],view=0,record=null,url=null,lastPlot=0
function text(id,val){el(id).textContent=val}
function msg(val,warn=false){text('message',val);el('message').className=warn?'danger':''}
function draw(){
 let ratio=Math.min(2,devicePixelRatio||1),w=chart.clientWidth,h=chart.clientHeight
 chart.width=w*ratio;chart.height=h*ratio;ctx.scale(ratio,ratio)
 for(let i=0;i<=40;i++){ctx.fillStyle=i%5?'#1a3a40':'#26464c';ctx.fillRect(w*i/40,0,1,h)}
 for(let i=0;i<=12;i++){ctx.fillStyle=i%3?'#1a3a40':'#26464c';ctx.fillRect(0,h*i/12,w,1)}
 function line(a,c){
 if(a.length<2)return
 let lo=Math.min(...a),hi=Math.max(...a)
 ctx.strokeStyle=c;ctx.lineWidth=1.85;ctx.lineJoin='round';ctx.beginPath()
 a.forEach((p,i)=>ctx.lineTo(w*i/(a.length-1),h*(.5-.78*(p-(hi+lo)/2)/(hi-lo||1))));ctx.stroke()
 }
 if(!rows.length){
 ctx.strokeStyle='#50938e';ctx.beginPath();ctx.moveTo(0,h/2);ctx.lineTo(w,h/2);ctx.stroke()
 ctx.fillStyle='#102e35';ctx.fillRect(w/2-70,h/2-16,140,32);ctx.fillStyle='#b3d5d0';ctx.font='14px sans-serif';ctx.textAlign='center';ctx.fillText('信号を待っています',w/2,h/2+5)
 }else if(!record||view===1){
 let a=busy?rows.slice(-240):rows;[1,2,3].forEach(k=>line(a.map(r=>r[k]),colors[k]))
 }else{
 let a=record.wave;if(view>=2)a=grad(a);if(view===3)a=grad(a);line(a,colors[0])
 }
}
onresize=draw
function showPlot(n){
 view=n;Array.from(el('plots').children).forEach((b,i)=>b.classList.toggle('on',i===n))
 text('signal',['脈波モニター','RGB 波形','一次微分','二次微分'][n])
 text('legend',n===1?'赤・緑・青 ／ 各色を個別に拡大':record?names[record.ch]+' ／ 相対振幅':'')
 draw()
}
Array.from(el('plots').children).forEach((b,i)=>b.onclick=()=>showPlot(i))
function setBusy(flag){
 busy=flag;for(let k of ['live','movie','demo','channel','rate','torch','wbLock','speed','invert'])el(k).disabled=flag
 el('stop').hidden=el('progress').hidden=!flag;el('start').hidden=flag;el('progress').value=0;el('nativeBtn').hidden=flag||!!mode
 text('stop',mode?'解析を中止':'中止してカメラを閉じる')
}
function release(){
 if(stream)stream.getTracks().forEach(t=>t.stop())
 stream=null;v.pause();v.srcObject=null;v.removeAttribute('src');v.className='';v.load()
 if(url)URL.revokeObjectURL(url);url=null
}
function clear(){
 el('opt').checked=true
 rows=[];record=null;el('summary').hidden=el('result').hidden=el('plots').hidden=true;el('playbar').hidden=false;el('ref').value=el('refD').value='';text('delta','')
 text('count','0 フレーム');text('time','0.0');text('bpm','—');text('fps','—');text('quality','測定前');text('timeAxis','時間（秒）');showPlot(0)
}
function tab(n){
 if(busy)return
 mode=n;el('nativeBtn').hidden=!!n;el('live').setAttribute('aria-pressed',!n);el('movie').setAttribute('aria-pressed',!!n);el('guideLive').hidden=!!n;el('guideMovie').hidden=!n
 text('start',n?'動画を選択':'15秒の測定を開始')
 msg(n?'動画はアップロードされません。':'カメラの使用許可は開始時に求めます。')
 clear()
}
el('live').onclick=()=>tab(0);el('movie').onclick=()=>tab(1)
el('help').onclick=()=>el('modal').showModal();el('closeHelp').onclick=()=>el('modal').close()
function cancel(){job++;release();setBusy(false);clear();msg('中止しました。')}
el('stop').onclick=cancel;window.onpagehide=cancel
document.addEventListener('visibilitychange',()=>{if(busy&&document.hidden){cancel();msg('画面が非表示になったため中止しました。',true)}})
function take(frame,t){
 let w=frame.displayWidth||frame.videoWidth,h=frame.displayHeight||frame.videoHeight
 if(!w||!h||!Number.isFinite(t))throw Error('フレームを取得できません。')
 cc.drawImage(frame,w*.3,h*.3,w*.4,h*.4,0,0,32,32)
 let rgb=cc.getImageData(0,0,32,32).data,R=0,G=0,B=0
 for(let i=0;i<rgb.length;i+=4){R+=rgb[i];G+=rgb[i+1];B+=rgb[i+2]}
 rows.push([t,R/1024,G/1024,B/1024])
 if(performance.now()-lastPlot>110){lastPlot=performance.now();draw();text('count',rows.length+' フレーム')
 let d=t-rows[0][0];text('time',d.toFixed(1));if(d>.3)text('fps',((rows.length-1)/d).toFixed(1))}
}
async function lockWhiteBalance(track,enabled){
 if(!enabled)return 'off'
 try{
  const modes=track.getCapabilities?.().whiteBalanceMode||[]
  const current=track.getSettings()
  if(current.whiteBalanceMode==='manual')return 'manual'
  const mode=modes.includes('manual')?'manual':modes.includes('single-shot')?'single-shot':null
  if(!mode||!track.applyConstraints)return 'unsupported'
  const option={whiteBalanceMode:mode}
  if(mode==='manual'&&current.colorTemperature>0)option.colorTemperature=current.colorTemperature
  // Preserve the torch and capture constraints already selected for this stream.
  const constraints=track.getConstraints?.()||{}
  const advanced=[...(constraints.advanced||[]),option]
  if(current.torch)advanced.unshift({torch:true})
  const done=await Promise.race([track.applyConstraints({...constraints,advanced}).then(()=>true),sleep(1500).then(()=>false)])
  return done&&track.getSettings().whiteBalanceMode===mode?mode:'unconfirmed'
 }catch{return 'unconfirmed'}
}
function wbLabel(state){
 return {off:'WBロック OFF',manual:'WBロック ON','single-shot':'WB 単発自動調整',unsupported:'WBロック非対応',unconfirmed:'WBロック未確認'}[state]
}
async function live(check){
 if(!navigator.mediaDevices?.getUserMedia)throw Error('Safariでこのページを直接開き、カメラを許可してください。')
 let rate=+el('rate').value===30?30:60
 msg('背面カメラを準備しています…')
 let s,accepted=0
 for(let fps of [...new Set([rate,30,0])]){
 try{s=await navigator.mediaDevices.getUserMedia({audio:false,video:{facingMode:{ideal:'environment'},width:{ideal:640},height:{ideal:480},...(fps?{frameRate:{ideal:fps,min:fps*.93}}:{})}});accepted=fps;break}
 catch(e){check();if(e.name=='NotAllowedError')throw Error('カメラが許可されていません。Safariのサイト設定でカメラを許可してください。');if(!fps)throw Error('カメラを開けません。他のカメラアプリを閉じてください。')}
 }
 try{check()}catch(e){s.getTracks().forEach(t=>t.stop());throw e}
 stream=s;let track=s.getVideoTracks()[0]
 if(track.getSettings().facingMode==='user')throw Error('背面カメラが見つかりません。動画解析を使用してください。')
 v.muted=true;v.playsInline=true;v.autoplay=true;v.className='show';v.srcObject=s
 await Promise.race([v.play().catch(()=>{}),sleep(1800)]);check()
 let torch='ライト OFF'
 if(el('torch').checked){
 torch='ライト未確認・非対応'
 try{await Promise.race([track.applyConstraints({advanced:[{torch:true}]}),sleep(1500)]);if(track.getSettings().torch)torch='ライト ON'}catch{}
 }
 for(let i=3;i>0;i--){check();msg(torch+' ｜ 指を当ててください。'+i+'秒後に開始');await sleep(1000)}
 check()
 const wb=await lockWhiteBalance(track,el('wbLock').checked)
 check()
 const settings=track.getSettings(),setting=settings.frameRate
 if(el('torch').checked)torch=settings.torch?'ライト ON':'ライト未確認・非対応'
 torch+=' ／ '+wbLabel(wb)
 text('quality','測定中');window.scrollTo(0,0);text('legend','RGB ／ 直近240フレーム');msg(torch+' ｜ そのまま動かさないでください。')
 const meta=await collect(s,track,check,torch,setting)
 Object.assign(meta,{requested:rate,accepted,wb})
 return meta
}
function backup(s){
 if(typeof MediaRecorder==='undefined')return null
 try{
 let mime=['video/mp4','video/webm;codecs=vp8','video/webm'].find(t=>MediaRecorder.isTypeSupported(t))
 let rec=new MediaRecorder(s,mime?{mimeType:mime}:{}),parts=[],settle
 let finished=new Promise(resolve=>settle=resolve)
 rec.ondataavailable=e=>{if(e.data?.size)parts.push(e.data)}
 rec.onerror=()=>settle(null)
 rec.onstop=()=>settle(parts.length?new Blob(parts,{type:rec.mimeType||mime}):null)
 rec.start()
 return ()=>{if(rec.state!='inactive')rec.stop();return Promise.race([finished,sleep(3000).then(()=>null)])}
 }catch{return null}
}
async function collect(s,track,check,torch,setting){
 let t0=performance.now(),last=t0,previous=-Infinity,cb,raf,ended=false,polling=false,lastFrame=-1,fail=false
 let save=backup(s),lastPlay=0,origin=null
 function sample(now,meta){
 if(ended)return
 try{
 check()
 if(v.readyState<2||!v.videoWidth||!v.videoHeight)return
 let stamp=(now-t0)/1000
 if(Number.isFinite(meta?.mediaTime)){
 if(origin===null)origin=meta.mediaTime-stamp
 stamp=meta.mediaTime-origin
 }
 if(stamp<0||stamp<=previous)return
 if(!meta){
 let frames=v.getVideoPlaybackQuality?.().totalVideoFrames
 if(now-last<5||(frames>0&&frames===lastFrame))return
 lastFrame=frames
 }
 take(v,stamp)
 let cur=rows.at(-1),prev=rows.at(-2)
 if(!meta&&!(lastFrame>0)&&prev&&cur.slice(1).every((x,i)=>x===prev[i+1])){rows.pop();return}
 last=now;previous=stamp
 }catch{fail=true}
 }
 function step(now,m){
 if(ended||polling)return
 sample(performance.now(),m)
 if(!fail)cb=v.requestVideoFrameCallback(step)
 }
 function poll(){
 if(ended)return
 sample(performance.now(),null)
 if(!fail)raf=setTimeout(poll,8)
 }
 try{
 if(v.requestVideoFrameCallback)cb=v.requestVideoFrameCallback(step)
 else{polling=true;poll()}
 while(true){
 check()
 let now=performance.now(),elapsed=(now-t0)/1000
 el('progress').value=Math.min(1,elapsed/15)
 text('time',elapsed.toFixed(1));text('count',rows.length+' フレーム')
 let method=now-last>900||fail?(save?'一時録画中':'映像待ち'):polling?'画面取得':'直接取得'
 msg(torch+' ｜ '+method+' '+rows.length+' 枚 ／ 残り '+Math.max(0,Math.ceil(15-elapsed))+' 秒')
 if(elapsed>=15||track.readyState==='ended')break
 if(now-last>550&&!polling){polling=true;poll()}
 if(v.paused&&now-lastPlay>1000){lastPlay=now;v.play().catch(()=>{})}
 await sleep(100)
 }
 }finally{
 ended=true
 if(cb!=null)v.cancelVideoFrameCallback?.(cb)
 if(raf!=null)clearTimeout(raf)
 }
 check()
 let recorded=save?.()
 release()
 let span=rows.length?rows.at(-1)[0]-rows[0][0]:0
 let flat=rows.length&&[1,2,3].every(c=>sd(rows.map(a=>a[c]))<.01)
 let previewCount=rows.length,videoCount=null,videoFPS=null,decoded=null,recordState=save?"未確認":"録画非対応"
 let issue=span<14||rows.length<Math.max(410,(setting||30)*12)||flat||fail||polling||diff(rows.map(a=>a[0])).some(d=>d>.14)
 let partial=false;let label=polling?'画面取得':'直接取得'
 if(issue&&recorded){
 msg('端末内の一時録画からフレームを確認中…')
 let file=await recorded;check();recordState="録画取得不可"
 if(file?.size){
 let original=rows;rows=[];recordState="録画枚数不明"
 try{
 let index=await movieIndex(file);check()
 videoCount=index.samples.length
 let times=index.samples.map(x=>x.ts).sort((a,b)=>a-b)
 if(times.at(-1)>times[0])videoFPS=(videoCount-1)*1e6/(times.at(-1)-times[0])
 await decodeMovie(file,index,take,(i,n)=>{msg('一時録画を解析中　'+i+' / '+n);el('progress').value=i/n},check)
 check()
 decoded=rows.length
 if(rows.length>=3&&rows.at(-1)[0]-rows[0][0]>=8&&(flat||span<8||rows.length>=original.length))label='一時録画から復元'
 else rows=original
 }catch{
 check();if(videoCount!=null)decoded=rows.length;rows=original
 if(span<8||flat||original.length<27*span){
 rows=[];msg('一時録画を再生して解析中…')
 try{await fallback(file,check,1);check();if(rows.length<original.length&&!flat)rows=original;else{partial=true;label='再生復元（枚数未保証）'}}catch{check();rows=original}
 }
 }
 }
 }
 if(rows.length<3||rows.at(-1)[0]-rows[0][0]<2)throw Error('背面カメラから十分な映像が届きません。下の「標準カメラで撮影」を使うか、Safariで直接開いてください。')
 return {kind:'カメラ',previewCount,videoCount,videoFPS,decoded,recordState,partial,note:label+' ／ '+torch+' ／ カメラ設定 '+(setting?setting.toFixed(1):'不明')+' fps',setting}
}
async function fallback(file,check,speed=.25){
 if(!v.requestVideoFrameCallback)throw Error('動画の読み取りに未対応です。Safariを更新してください。')
 v.autoplay=false;v.src=url=URL.createObjectURL(file);v.className='show';v.muted=true
 await new Promise((ok,no)=>{v.onloadedmetadata=ok;v.onerror=()=>no(Error('動画を再生できません。H.264のMOV / MP4をお試しください。'))})
 check();if(speed!==1&&(!Number.isFinite(v.duration)||v.duration>65))throw Error('再生解析には65秒以内の動画を選んでください。')
 v.playbackRate=speed;await v.play();check()
 await new Promise((ok,no)=>{
 let last=-1,id,timeout=setTimeout(()=>finish(Error('再生を完了できませんでした。')),speed===1?22000:v.duration*5000+10000)
 function finish(e){clearTimeout(timeout);v.cancelVideoFrameCallback(id);v.onended=v.onerror=null;e?no(e):ok()}
 function cb(n,m){try{check();if(m.mediaTime>last){take(v,m.mediaTime);last=m.mediaTime}
 el('progress').value=v.currentTime/v.duration;id=v.requestVideoFrameCallback(cb)}catch(e){finish(e)}}
 v.onended=()=>finish();v.onerror=()=>finish(Error('動画再生エラー'));id=v.requestVideoFrameCallback(cb)
 })
}
async function movie(file,check){
 msg('動画形式を確認中…');let index,slow=+el('speed').value,partial=false,note=''
 try{
 index=await movieIndex(file);check()
 if(index.samples.length>15000)throw Error('15000')
 await decodeMovie(file,index,take,(i,n)=>{el('progress').value=i/n;msg('フレーム解析中　'+i+' / '+n)},check)
 note='全 '+index.samples.length+' 枚をデコード'
 }catch(e){
 check();if(index?.samples.length>15000)throw Error('15,000枚以下の短い動画を選択してください。')
 if(slow)throw Error('全フレーム取得に失敗しました。記録時刻を使用して再試行してください。')
 rows=[];partial=true;msg('全フレームの直接取得ができないため、低速再生で解析中です。',true)
 await fallback(file,check);note='再生解析・全枚数は未保証'+(index?'（原本 '+index.samples.length+' 枚）':'')
 }
 return {kind:'動画',note,slow,partial,expected:index?.samples.length}
}
async function run(file){
 let id=++job;function check(){if(id!==job)throw Error('キャンセル')}
 clear();setBusy(true);text('quality',file?'読み込み中':'準備中')
 try{let meta=file?await movie(file,check):await live(check);check();release();setBusy(false);finish(meta)}
 catch(e){if(id===job){release();setBusy(false);clear();msg(e.message||'取得に失敗しました。',true)}}
}
el('start').onclick=()=>{if(mode){el('file').value='';el('file').click()}else run()}
el('nativeBtn').onclick=()=>{el('native').value='';el('native').click()}
el('native').onchange=e=>{if(e.target.files[0]){el('speed').value='0';tab(1);run(e.target.files[0])}}
el('file').onchange=e=>{if(e.target.files[0])run(e.target.files[0])}
el('demo').onclick=()=>{
 clear();el('channel').value=0;el('invert').checked=true
 rows=seq(900,i=>{let t=i/60,x=t*2*Math.PI*1.2,a=Math.sin(x)+.4*Math.sin(2*x-.6)+.18*Math.cos(3*x);return [t,205-8*a,99-5*a,54-2*a]})
 finish({kind:'サンプル',note:'動作確認用の合成波形（72 bpm）。血圧は表示しません',demo:true})
}
function cameraReport(m,n,fps,seconds){
 const target=m.requested*15,delta=target-n
 const match=m.accepted===m.requested?'':(' → '+(m.accepted?m.accepted+' fps':'自動')+' に切替')
 const video=m.videoCount==null?m.recordState:m.videoCount+'枚'+(m.videoFPS?'（'+m.videoFPS.toFixed(1)+' fps）':'')+'、読取 '+m.decoded+'枚'
 return '希望 '+m.requested+' fps'+match+' ／ '+m.note+'。画面から '+m.previewCount+'枚、一時録画 '+video+'。解析 '+n+'枚（'+fps.toFixed(2)+' fps、'+seconds.toFixed(2)+'秒）。15秒の目標 '+target+'枚'+(delta>0?'に対し '+delta+'枚少ない':delta<0?'より '+(-delta)+'枚多い':'と一致')+'。'
}
function finish(meta){
 if(rows.length<3)throw Error('十分なフレームがありません。')
 rows.sort((a,b)=>a[0]-b[0]);let start=rows[0][0];rows.forEach(a=>a[0]-=start)
 let span=rows.at(-1)[0],rawFPS=(rows.length-1)/span
 if(!Number.isFinite(rawFPS)||span>600||span<=0)throw Error('時刻情報を確認できません。')
 rows=rows.filter((a,i,b)=>!i||a[0]>b[i-1][0])
 let originalTimes=rows.map(a=>a[0]);if(meta.slow)rows.forEach((a,i)=>{a[0]=i/meta.slow})
 let seconds=rows.at(-1)[0],actual=(rows.length-1)/seconds
 if(!Number.isFinite(actual)||actual>500||seconds>150)throw Error('動画の長さまたは撮影速度を確認してください。')
 let dt=diff(rows.map(a=>a[0])),period=med(dt),lost=dt.reduce((s,d)=>s+Math.max(0,d>1.65*period?Math.round(d/period)-1:0),0)
 let ok=seconds>=8&&actual>=27&&Math.max(...dt)<.15&&lost<rows.length*.06&&(!meta.partial||meta.expected===rows.length)
 record={...meta,originalTimes,seconds,actual,rawFPS,lost,ok}
 el('plots').hidden=el('result').hidden=false;text('source',meta.kind);text('count',rows.length+' フレーム')
 text('time',seconds.toFixed(1));text('fps',actual.toFixed(1));text('timeAxis','0 – '+seconds.toFixed(1)+' 秒')
 text('stats',meta.requested?cameraReport(meta,rows.length,actual,seconds)+' 取得時刻の空きから推定した欠落 '+lost+'枚（目標との差とは別）。':meta.note+'。'+(meta.slow?' 記録 '+rawFPS.toFixed(1)+' fpsを手動換算。欠落不明。':' 時刻間隔から推定した欠落 '+lost+' 枚。')+' 撮影時間 '+seconds.toFixed(2)+' 秒。')
 el('ref').disabled=el('refD').disabled=!!meta.demo
 compute()
 window.scrollTo(0,0)
}
function compute(){
 if(!record)return
 let {actual,seconds,ok,partial,slow}=record,src=Math.max(1,Math.round(actual)),inv=el('invert').checked?-1:1
 let eligible=[240,120,60,30].filter(r=>actual>=r*.93)
 let best,chosen=+el('channel').value
 if(seconds>=2&&eligible.length){
 for(let ch of chosen?[chosen]:[2,1,3]){
 let raw=regular(rows,ch,src),clipped=raw.filter(v=>v<3||v>252).length/raw.length
 let a=analyze(raw,src,inv),score=a.score-(clipped>.1?2:0)-(sd(raw)<.08?2:0)
 if(!best||score>best.score)best={raw,ch,score,clipped,a}
 }
 }
 record.ch=best?.ch||chosen||2;record.wave=best?.a.a||rows.map(a=>a[record.ch])
 record.series=best?eligible.map(rate=>{const signal=resample(best.raw,src,rate),out=analyze(signal,rate,inv)
 out.rate=rate;out.valid=out.valid&&ok&&best.clipped<=.1
 if(out.valid&&!record.demo&&!partial&&regressors[rate])out.features=measurementFeatures(signal,rate,inv)
 return out}):[]
 let a=record.series[0]
 record.main=record.series.find(s=>s.rate<=120);if(!a?.valid)for(let q of record.series)q.features=null
 text('bpm',a?.valid?Math.round(a.hr):'—')
 text('quality',record.demo?'合成波形':a?.valid?'有効 '+a.n+' 拍':'信号を確認')
 let status=record.demo?'サンプルを表示中です。':!ok?'8秒以上・実測27 fps以上で、欠落の少ない映像が必要です。':!a?.valid?'波形が不安定です。指の位置や解析色を変えてください。':partial?'再生解析のため血圧は非表示です。':slow?'撮影速度を手動指定しました。元の速度を確認してください。':'解析完了。'+names[record.ch]+'の信号を使用しました。'
 msg(status,!a?.valid||!!partial);showPlot(best?0:1);results()
}
function results(){
 if(!record)return
 let opt=el('opt').checked,p=profileData(),[est,low]=selectedBP(record.main,p)
 el('summary').hidden=false
 const triple=el('blend').value==='triple',noAttr=el('blend').value==='ccc10'
 el('mixBox').hidden=!opt||!!record.demo
 text('weights',noAttr?'約660人の公開データで学習 ／ 属性は使いません ／ 個人校正なし':el('blend').value==='ptt22'?'PTT 22人・座位の指先センサーで学習 ／ 個人校正なし':el('blend').value==='all'?'最高・最低ともに全拍解析 100%（CNN・6区間なし）':triple?'6区間 / 全拍 / CNN　最高 35 / 5 / 60%　最低 5 / 90 / 5%':'全拍 / CNN　最高 50 / 50%　最低 75 / 25%')
 const f=record.main?.features
 text('usedBeats',f?'解析採用 '+f.count+' 拍（波形相関 0.90 以上）':'')
 if(record.main&&record.main.valid&&!record.demo)text('quality','有効 '+record.main.n+' 拍')
 
 el('highCell').hidden=el('lowCell').hidden=document.querySelector('.bpcol').hidden=!opt
 el('quickAttr').hidden=!opt||noAttr
 text('highValue',opt&&est!=null?Math.round(est):'—')
 text('lowValue',opt&&est!=null?Math.round(low):'—')
 text('pulseValue',el('bpm').textContent)
 text('method',record.demo?'サンプル':!opt?'血圧非表示':est==null?'推定なし':(p.active&&!noAttr?'脈波 ＋ 属性':'脈波のみ')+'・'+record.main.rate+' Hz')
 text('quickAttr',useProfile?'属性 ON':'属性 OFF')
 el('quickAttr').setAttribute('aria-checked',String(useProfile))
 text('resultNotice',record.demo?'合成波形です。血圧は表示しません。':!opt?'血圧の表示は「詳細・CSV」で変更できます。':est==null?(triple&&f?'6区間分の有効な波形が不足しています。「全拍解析のみ」または「全拍解析 ＋ CNN」を選択してください。':f||!record.main?.valid?'血圧は推定できません。'+el('message').textContent:'推定に必要な波形が不足しています。指を安定させて再測定してください。'):(useProfile&&!p.active&&!noAttr?'属性が未入力または範囲外のため、脈波のみを使用。':'')+'研究用の推定値です。高い血圧を低く見積もる傾向があります。スマホでの精度は未検証です。診断・服薬判断には使用できません。')
 el('compare').innerHTML=record.series.map(q=>{const [s,d]=selectedBP(q,p);return '<tr><td>'+q.rate+'</td><td>'+q.n+'</td><td>'+(q.valid?Math.round(q.hr):'—')+'</td>'+(opt?'<td>'+(s==null?'—':Math.round(s)+' / '+Math.round(d))+'</td>':'')+'</tr>'}).join('')
 text('rateNote','同じ映像から帯域を制限して比較。'+(record.series.some(q=>q.rate===240)?'240 Hzは波形と脈拍のみ。':'')+(est!=null&&opt?'上の推定値は'+record.main.rate+' Hzの結果です。':''))
 const diffs=[]
 if(opt&&est!=null)for(const [id,label,val] of [['ref','最高',est],['refD','最低',low]]){
  const f=el(id)
  if(f.validity.valid&&f.value)diffs.push(label+' '+(val-f.valueAsNumber).toFixed(1)+' mmHg')
 }
 text('delta',diffs.length?'推定 − 実測　'+diffs.join('、'):'')

}
el('blend').onchange=updateProfile;el('channel').onchange=el('invert').onchange=compute;el('opt').onchange=el('ref').oninput=el('refD').oninput=results
el('save').onclick=()=>{
 if(!record)return
 let ref=el('ref');if(!ref.reportValidity()||!el('refD').reportValidity())return
 let labels=['frame','original_time_s','time_s','R','G','B','source','fps','file_fps','manual_fps','channel','polarity','reference_sbp','reference_dbp']
 let vals=[record.kind,record.actual.toFixed(4),record.rawFPS.toFixed(4),record.slow||'',names[record.ch],el('invert').checked?-1:1,ref.value,el('refD').value]
 if(record.requested){
 labels.push('requested_fps','accepted_fps','camera_fps','preview_frames','video_frames','video_rate','decoded_frames','used_frames','target_frames_15s')
 vals.push(record.requested,record.accepted||'auto',record.setting??'',record.previewCount,record.videoCount??'',record.videoFPS??'',record.decoded??'',rows.length,record.requested*15)
 }
 const p=profileData()
 labels.push('model_version','white_balance');vals.push(el('blend').value==='ccc10'?'v2.4_ccc10':el('blend').value==='ptt22'?'v2.3_ptt22':'v2.2_'+el('blend').value,record.wb||'not_applicable');labels.push('selected_beats','wave_threshold');vals.push(record.main?.features?.count??'',0.9);labels.push('bp_mode');vals.push(!el('opt').checked?'hidden':selectedBP(record.main,p)[0]==null?'unavailable':p.active&&el('blend').value!=='ccc10'?'pulse_profile':'pulse_only')
 for(let a of record.series){const [s,d]=selectedBP(a,p);labels.push('bpm_'+a.rate,'beats_'+a.rate,'research_sbp_'+a.rate,'research_dbp_'+a.rate);vals.push(a.valid?a.hr.toFixed(2):'',a.n,el('opt').checked&&s!=null?s.toFixed(2):'',el('opt').checked&&d!=null?d.toFixed(2):'')}
 let csv=[labels.join(','),...rows.map((r,i)=>[i,record.originalTimes[i].toFixed(6),...r.map(n=>n.toFixed(6)),...vals].join(','))].join('\r\n')
 let a=document.createElement('a');a.href=URL.createObjectURL(new Blob(['\ufeff'+csv],{type:'text/csv;charset=utf-8'}));a.download='pulse-'+Date.now()+'.csv';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),60000)
}
tab(0)

el('quickAttr').onclick=el('useAttr').onclick=()=>{useProfile=!useProfile;updateProfile()}
const profileKey='pulseLens.profile.v1',profileKeys=['age','sex','height','mass']
function restoreFields(){
 try{
  const raw=localStorage.getItem(profileKey)
  if(raw){
   const saved=JSON.parse(raw)
   if(!profileKeys.every(k=>typeof saved?.[k]==='string'))throw Error()
   for(const k of profileKeys)el(k).value=saved[k]
   if(!profileKeys.every(k=>el(k).value&&el(k).validity.valid))throw Error()
   text('savedState','保存した属性を読み込みました')
  }
 }catch{
  for(const k of profileKeys)el(k).value=''
  text('savedState','保存した属性を読み込めません。入力してお使いください。')
 }
 updateProfile()
}
function saveFields(){
 updateProfile()
 if(!profileKeys.every(k=>el(k).value&&el(k).validity.valid)){
  text('savedState','未保存です。以前の登録を消すには「入力・保存をクリア」を押してください。')
  return
 }
 try{
  localStorage.setItem(profileKey,JSON.stringify(Object.fromEntries(profileKeys.map(k=>[k,el(k).value]))))
  text('savedState','このブラウザに保存しました')
 }catch{ text('savedState','保存できませんでした。この画面では入力した属性を使用できます。') }
}
for(const k of profileKeys)el(k).oninput=el(k).onchange=saveFields
el('erase').onclick=()=>{
 for(const k of profileKeys)el(k).value=''
 try{localStorage.removeItem(profileKey);text('savedState','入力と保存内容を削除しました')}
 catch{text('savedState','入力を消しましたが、ブラウザの保存内容は削除できませんでした。')}
 updateProfile()
}
restoreFields()

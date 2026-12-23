let useProfile=true
function profileData(){
 const keys=['age','sex','height','mass'],fields=keys.map(el)
 const [age,sex,height,mass]=fields.map(f=>Number(f.value))
 const bmi=mass/(height/100)**2
 const complete=fields.every(f=>f.value!==''&&f.validity.valid)
 const bad=fields.some(f=>f.validity.badInput||(f.value!==''&&!f.validity.valid))
 return {active:useProfile&&complete,data:[age,bmi,sex,height,mass],bad,bmi:fields.slice(2).every(f=>f.value&&f.validity.valid)?bmi:null}
}
function updateProfile(){
 const p=profileData()
 el('useAttr').setAttribute('aria-checked',String(useProfile))
 text('useAttr',useProfile?'属性 ON':'属性 OFF')
 el('fields').hidden=el('profileFoot').hidden=!useProfile
 text('bmi','BMI '+(p.bmi?p.bmi.toFixed(1):'—'))
 text('hint',el('blend').value==='ccc10'?'選択中の推定モデル（CNN）は属性を使いません。':!useProfile?'脈波のみで推定します。':p.active?'属性と撮影時の脈拍を加えて推定します。':p.bad?'入力範囲を確認してください。現在は脈波のみです。':'4項目がそろうまでは脈波のみで推定します。')
 results()
}
function selectedBP(q,p){
 if(!q?.valid||!q.features)return [null,null]
 const [a,b]=estimateBlend(q.features,q.rate,p,el('blend').value)
 return Number.isFinite(a)&&Number.isFinite(b)&&b>0&&Math.round(a)>Math.round(b)?[a,b]:[null,null]
}

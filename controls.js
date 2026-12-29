'use strict'
const seek=$('#progress'),num=$('#num'),peek=$('#peek')
const seekRatio=i=>i/Math.max(1,pages.length-1)
function layoutProgress(){
 const ticks=$('.ticks'),placed=new Set()
 ticks.replaceChildren()
 for(const y of C.y){
  const p=pageAt([y[0],-1,0])
  if(!p||placed.has(p))continue
  const t=el('span');t.style.right=(100*seekRatio(p))+'%'
  ticks.append(t);placed.add(p)
 }
}
function pageDescription(p){
 const end=Math.min(p+step,pages.length)
 return '第 '+(p+1)+(end>p+1?' 至 '+end:'')+' 页，共 '+pages.length+' 页'
}
function syncSeek(p){
 const through=$('#through')
 through.hidden=step===1||!pages[p+1]
 through.textContent=through.hidden?'':'–'+(p+2)
 if(!scrubbing&&p>0&&p+step>=pages.length)seek.value=pages.length
 $('.seek').style.setProperty('--read',seekRatio(seek.valueAsNumber-1)*100+'%')
 seek.setAttribute('aria-valuetext',pageDescription(spreadStart(p)))
 seek.disabled=pages.length<2
}
function previewSeek(p){
 if(!B)return
 p=clamp(p,0,pages.length-1)
 const n=firstLocation(p)[0],y=atYear(n)
 peek.replaceChildren('第 '+(p+1)+' 页　'+period(y)+' · '+yearLabel(y[1]))
 const text=pages[p].flat().filter(r=>!r.h).map(r=>r.v).join('')
 if(text)peek.append(el('small','',trimRef(text)))
 peek.style.left=100*(1-seekRatio(p))+'%'
 peek.classList.add('visible')
 const box=peek.getBoundingClientRect()
 if(box.right>innerWidth-10||box.left<10){
  peek.style.left=clamp(box.x+box.width/2,10+box.width/2,innerWidth-10-box.width/2)-seek.getBoundingClientRect().left+'px'
 }
}
let scrubbing=false,seekPointer=null,editing
seek.onpointerdown=e=>{
 if(!e.isPrimary)return
 turn.stop();scrubbing=true;seekPointer=e.pointerId
}
seek.onpointermove=e=>{
 if(!B||e.pointerType==='touch'&&!scrubbing)return
 const b=seek.getBoundingClientRect()
 previewSeek(scrubbing?seek.valueAsNumber-1:Math.round((b.right-e.clientX-6)/(b.width-12)*(pages.length-1)))
}
function hidePreview(){peek.classList.remove('visible')}
seek.onpointerleave=()=>{if(!scrubbing)hidePreview()}
function scrubEnd(e){
 if(!scrubbing||e?.pointerId!=null&&e.pointerId!==seekPointer)return
 scrubbing=false;seekPointer=null;hidePreview()
 if(!B)return
 if(e?.type==='pointerup')jump(seek.valueAsNumber-1,false)
 else syncControls()
}
window.addEventListener('pointerup',scrubEnd)
window.addEventListener('pointercancel',scrubEnd)
window.addEventListener('blur',scrubEnd)
seek.oninput=()=>{
 if(!B)return
 const p=seek.valueAsNumber-1
 if(scrubbing){const face=spreadStart(p);syncSeek(face);num.value=face+1;previewSeek(p)}
 else jump(p,false)
}
seek.onkeydown=e=>{
 if(!B||!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(e.key))return
 e.preventDefault()
 jump(idx+step*(['ArrowLeft','ArrowUp'].includes(e.key)?1:-1),false)
}
// 数字键盘有时会压缩版心。用打开键盘前的页码表解释输入，再按原文位置落页。
num.onfocus=()=>{
 turn.stop()
 editing={v:V,pages,idx,mode:cfg.mode}
 num.select()
}
num.onchange=()=>{
 if(!B)return
 const n=num.valueAsNumber
 if(Number.isFinite(n)){
  if(editing&&editing.v===V&&editing.mode===cfg.mode&&pages!==editing.pages){
   const original=editing.pages[clamp(Math.round(n)-1,0,editing.pages.length-1)]
   layout(loc(original[0][0]))
  }else jump(Math.round(n)-1,false)
 }
 num.value=idx+1
}
num.onblur=()=>{editing=null;num.value=idx+1;num.max=pages.length}
num.onkeydown=e=>{
 if(e.key==='Escape'){num.value=(editing?.idx??idx)+1;num.blur()}
 else if(e.key==='Enter')num.blur()
}
const briefModes={
 原文:'仅看原文',胡注:'双行夹注 · 点击小字查看注译',点注:'点击注号查看原注与试译',
 对照:'原文与白话按段对照',白话:'横排白话试译 · 点击查看原文'
}
for(const m of modes){
 const b=btn(m,()=>{mode(m);if(m==='对照'&&phone())toast('点正文段落可展开白话')})
 b.title=briefModes[m];$('#modes').append(b)
}
function focusReading(yes){
 turn.stop()
 document.documentElement.toggleAttribute('data-quiet',yes)
 $('#unfocus').hidden=!yes
 layout()
}
$('#prefs').onclick=preferences;$('#save').onclick=bookmarks
$('#menu').onclick=()=>directory();$('#chapter').onclick=$('#when').onclick=()=>directory(true)
$('#intro').onclick=front;$('#notes').onclick=noteList;$('#mobile').onclick=mobileTranslation
$('#script').onclick=()=>{turn.stop();cfg.lang=1-cfg.lang;layout()}
$('#prev').onclick=()=>move(-1);$('#next').onclick=()=>move(1)
$('#forward').onclick=()=>openBook(V+1,null,false,null,1);$('#back').onclick=()=>openBook(V-1,null,false,null,-1)
$('#ribbon').onclick=()=>toggleMark()
$('#focus').onclick=()=>focusReading(true)
$('#unfocus').onclick=()=>focusReading(false)
document.addEventListener('keydown',e=>{
 if(!reading()||e.target.matches('input,textarea,select,[contenteditable]')||e.altKey||e.ctrlKey||e.metaKey||e.defaultPrevented)return
 const quiet=!$('#unfocus').hidden
 switch(e.key){
  case 'ArrowLeft':case 'PageDown':move(1);break
  case 'ArrowRight':case 'PageUp':move(-1);break
  case 'Home':jump(0,false);break
  case 'End':jump(pages.length-1,false);break
  case 'f':case 'F':if(!e.repeat)focusReading(!quiet);break
  case 'Escape':if(quiet)focusReading(false);break
  case ' ':if(e.target.closest('button,.parallel'))return;move(e.shiftKey?-1:1);break
  default:return
 }
 e.preventDefault()
})
function onResize(){
 turn.stop()
 clearTimeout(resize)
 resize=setTimeout(()=>{
  resize=0
  if(scrubbing)scrubEnd()
  hidePreview()
  saveTranslation()
  layout()
  if(ui.open&&ui.dataset.view==='translation')refreshTranslation()
  else if(!phone())restoreTranslation($('#left .parallel'))
 },85)
}
window.addEventListener('resize',onResize)
function updateZoom(){
 const zoomed=(window.visualViewport?.scale||1)>1.01
 if(zoomed)turn.stop()
 document.documentElement.toggleAttribute('data-zoomed',zoomed)
}
window.visualViewport?.addEventListener('resize',updateZoom)
updateZoom()
function start(){
 const route=location.hash.slice(1)
 // 旧站分享链接仍交给卷轴阅读器处理，不覆盖翻页版的阅读进度。
 let legacy
 try{legacy=decodeURIComponent(route.replace(/^\//,''))}catch{}
 if(/^(?:vol-\d{3}|sec-[a-z0-9-]+)$/.test(legacy)){
  location.replace(new URL('scroll.html'+location.hash,document.baseURI).href)
  return
 }
 const parts=route.split('/')
 // 兼容既有的卷、段、片、字深链接；试读清单可另附读法和注号。
 const routeModes={bare:'原文',hu:'胡注',point:'点注',pair:'对照',white:'白话'}
 const method=parts.findIndex(s=>Object.hasOwn(routeModes,s))
 const [v,...pos]=route?(method>=0?parts.slice(0,method):parts).map(Number):cfg.last||[1,10,0,0]
 if(catalog[v]&&Number.isInteger(v)){
  if(route)cfg.mode=method>=0?routeModes[parts[method]]:catalog[v].ready?'对照':'胡注'
  const noteId=method>=0&&/^\d+$/.test(parts[method+1])?parts[method+1]:null
  openBook(v,Number.isInteger(pos[0])&&pos[0]>=0?[pos[0],pos[1]||0,pos[2]||0]:null,false,noteId)
 }else openBook(1)
}
window.onhashchange=start
start()


// 在首屏呈现后再注册离线阅读支持。首次安装时，本页卷文件已在受控之前载入。
if('serviceWorker' in navigator && window.isSecureContext && location.protocol!=='file:'){
 const sw=navigator.serviceWorker
 sw.addEventListener('controllerchange',()=>{
  if(B&&sw.controller)fetch('book/'+V+'.js'+resourceVersion).catch(()=>{})
 })
 window.addEventListener('load',()=>sw.register('sw.js').catch(()=>{}),{once:true})
}

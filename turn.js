'use strict'
const reduced=matchMedia('(prefers-reduced-motion:reduce)')
function motionAllowed(){return cfg.fx!=='无动画'&&!reduced.matches}
// 划动时两张静止页分别垫在旧页正面和新页背面下方。书脊是定轴，纸面长度始终不变。
const turn=(()=>{
 let scene=null,hand=null,frame=0,shield=0,tapTimer
 let waiting=null,queueId=0
 function preflight(p){
  const next=makeSpread(p)
  next.classList.add('queued')
  next.inert=true;next.setAttribute('aria-hidden','true')
  next.style.visibility='hidden'
  book.append(next)
  const n=firstLocation(p)[0]
  highlight(next,n);alignParallel(next,p,n,true)
  return next
 }
 // 当前页显示之后才排相邻一面。手动拖动、连续快翻和直接跳转都不等待预排。
 function queue(dir=1){
  const id=++queueId
  waiting?.next.remove();waiting=null
  if(!motionAllowed()||cfg.fx!=='翻页')return
  let p=idx+dir*step
  if(!pages[p])p=idx-dir*step
  if(!pages[p])return
  const current=host.firstElementChild
  const warm=()=>{
   if(id!==queueId||scene||hand||document.hidden||current!==host.firstElementChild||!motionAllowed())return
   waiting={p,next:preflight(p),current,v:V}
  }
  setTimeout(()=>{
   if(id!==queueId)return
   if('requestIdleCallback' in window)requestIdleCallback(warm)
   else warm()
  },210)
 }
 function clean(){
  cancelAnimationFrame(frame);frame=0
  if(!scene)return
  const {layer,next,current,oldFace,backFace}=scene
  layer?.remove();next?.remove()
  current.style.transform=''
  current.classList.remove('moving')
  oldFace?.classList.remove('departed')
  backFace?.classList.remove('dest-back')
  next?.classList.remove('destination','moving')
  next?.removeAttribute('inert')
  next?.removeAttribute('aria-hidden')
  if(next)next.style.transform=''
  host.classList.remove('still');host.style.overflow=''
  scene=null
 }
 function finish(ok){
  if(!scene)return
  const {p,next,dir,boundary}=scene
  clean()
  if(!ok)return
  if(boundary){if(catalog[V+dir])openBook(V+dir,null,dir<0,null,dir);return}
  setPage(p,next,dir)
 }
 function release(){
  book.classList.remove('dragging')
  if(hand&&book.hasPointerCapture(hand.id))book.releasePointerCapture(hand.id)
  hand=null
 }
 function stop(){release();finish(!!scene?.commit)}
 function face(source,w){
  const base=source?source.cloneNode(true):el('div','leaf')
  base.removeAttribute('id');base.style.width=w+'px'
  // 所有切片共享同一译文滚动位置，在插入页面前一次定位，避免逐片强制排版。
  const text=$('.translated',base)
  if(text)text.style.top=-$('.parallel',source).scrollTop+'px'
  const g=$('.grid:not(.horizontal)',base),strips=[]
  // 竖排只复制与切片相交的栏，防止密注页随切片数反复排版。
  if(g){
   const origin=source.getBoundingClientRect().left
   for(const node of $$('.strip',source)){
    const box=node.getBoundingClientRect()
    strips.push({node,x0:box.left-origin-3,x1:box.right-origin+3})
   }
   g.replaceChildren()
  }
  return (x,d)=>{
   const l=base.cloneNode(true)
   l.style.left=-x+'px'
   if(g){
    const grid=$('.grid',l)
    for(const {node,x0,x1}of strips)if(x+d>=x0&&x<=x1)grid.append(node.cloneNode(true))
   }
   return l
  }
 }
 function prepare(p,dir,origin=.68){
  const single=phone(),slide=cfg.fx==='滑动'
  const {width,height:H,top}=book.getBoundingClientRect(),W=single?width:width/2
  const margin=Math.max(5,top-$('#mast').getBoundingClientRect().bottom-2)
  const boundary=p<0||p>=pages.length
  const current=host.firstElementChild
  scene={p,dir,boundary,current,single,slide,origin,W,H,margin,t:0,commit:false}
  if(boundary||!motionAllowed())return
  const cached=waiting?.p===p&&waiting.current===current&&waiting.v===V
  const next=cached?waiting.next:preflight(p)
  if(!cached)waiting?.next.remove()
  waiting=null;queueId++
  next.classList.replace('queued','destination')
  const layer=el('div','turning'+(single?' single':'')+(slide?' slide':''))
  layer.inert=true;layer.setAttribute('aria-hidden','true')
  host.classList.add('still')
  Object.assign(scene,{next,layer})
  if(slide){
   // 新旧两页沿水平方向同行，裁切限制在书边以内。
   next.classList.add('moving')
   current.classList.add('moving')
   host.style.overflow='hidden';host.append(next)
   next.style.visibility=''
   paint(0);return
  }
  const oldFace=$(single||dir<0?'.right':'.left',current)
  const backFace=single?null:$(dir>0?'.right':'.left',next)
  const shadow=el('div','falls'),veil=el('div','veil'+(dir<0?' reverse':''))
  veil.style.width=W+'px'
  shadow.append(veil);layer.append(shadow)
  const bands=[],obverse=face(oldFace,W),reverse=face(backFace,W)
  // 各纸片利用页内相同坐标取样，文字、版框和可滚动的译文都随纸一起弯曲。
  const N=single?10:clamp(Math.round(W/47),11,17)
  const d=W/N,lip=1.05
  for(let i=0;i<N;i++){
   const band=el('div','band')
   band.style.width=d+lip+'px'
   const front=obverse(dir===1?W-(i+1)*d:i*d,d+lip)
   const back=reverse(dir===1?i*d:W-(i+1)*d,d+lip)
   const glaze=el('div','glaze')
   back.style.visibility='hidden'
   band.append(front,back,glaze)
   band.style.zIndex=1+i;layer.append(band)
   bands.push({band,front,back,glaze,reverse:false})
  }
  Object.assign(scene,{oldFace,backFace,bands,veil,N,d})
  book.append(layer)
  oldFace.classList.add('departed')
  backFace?.classList.add('dest-back')
  next.style.visibility=''
  paint(0)
 }
 function paint(t){
  const s=scene
  if(!s)return
  s.t=t
  const {next,boundary,dir,current,single,slide,origin,W,H,bands,N,veil,d}=s
  if(boundary||!next)return
  if(slide){
   const dx=dir*t*100
   current.style.transform='translate3d('+dx+'%,0,0)'
   next.style.transform='translate3d('+(dx-dir*100)+'%,0,0)'
   return
  }
  const sin=Math.sin(Math.PI*t),base=(single?.635:1)*Math.PI*t
  const hinge=single?(dir>0?W:0):W
  const D=W*(single?12:11.7)
  let x=0,z=0,X=hinge,Y=0,k=1
  const angle=u=>base+sin*(1.47*(u-.39)-.13*Math.sin(u*3.14))
  function shade(u,reverse){
   const a=angle(u)*(reverse?-1:1)
   const f=(reverse?Math.PI+a:a)
   const light=sin*(.16*Math.sin(3.3*f-1.72)+.073*Math.cos(7.6*u+Math.PI*t)-.095)
   return light>0?'rgba(255,251,228,'+Math.min(.25,light*1.8)+')':'rgba(46,29,12,'+(-light)+')'
  }
  for(let i=0;i<N;i++){
   const item=bands[i],u=(i+1)/N,a=angle(u-.5/N)
   x+=Math.cos(a)*d;z+=Math.sin(a)*d
   const scale=D/(D-z)
   const X1=hinge-dir*x*scale
   const lift=(origin-.5)*Math.min(H,W)*sin*.062*u*u
   const Y1=-s.margin*Math.tanh(((scale-1)*H*(.46+.07*origin)+lift)/s.margin)
   const reverse=dir*(X1-X)>0
   if(reverse!==item.reverse){
    item.reverse=reverse
    item.front.style.visibility=reverse?'hidden':''
    item.back.style.visibility=reverse?'':'hidden'
   }
   const l=X<X1
   const ax=l?X:X1,bx=l?X1:X,ay=l?Y:Y1,by=l?Y1:Y
   const k0=l?k:scale,k1=l?scale:k,ratio=k0/k1
   // 一道纸面上的四个角分别投影，斜边与相邻纸片共用同一条接缝。
   const matrix=[(bx*ratio-ax)/d,(by*ratio-ay)/d,0,(ratio-1)/d,0,k0,0,0,0,0,1,0,ax,ay,0,1]
   item.band.style.transform='matrix3d('+matrix.join(',')+')'
   const u0=i/N
   item.glaze.style.setProperty('--a',shade(l?u0:u,reverse))
   item.glaze.style.setProperty('--b',shade(l?u:u0,reverse))
   X=X1;Y=Y1;k=scale
  }
  const breadth=W*(.12+.76*sin)
  const center=X+z*.11*Math.tanh((X-hinge)*4/W)
  veil.style.transform='translate3d('+(center-breadth*(dir>0?.67:.33))+'px,0,0) scaleX('+breadth/W+')'
  veil.style.opacity=String(Math.pow(Math.max(0,sin),.56)*.75)
 }
 function animate(commit,speed=0,drag=false){
  const s=scene
  if(!s)return
  s.commit=commit
  const a=s.t,b=commit?1:0,dist=Math.abs(b-a)
  if(!s.next||dist<.006||!motionAllowed()){finish(commit);return}
  const duration=(drag?clamp(170+360*dist-Math.abs(speed)*75,130,440):s.slide?290:545)
  let last,elapsed=0
  function tick(now){
   if(!scene||scene!==s)return
   // 第一次绘制、切到后台或系统忙时，避免一次掉帧直接跳过书脊。
   elapsed+=clamp(now-(last??now),0,34);last=now
   const f=clamp(elapsed/duration,0,1)
   if(f>=1){finish(commit);return}
   const ease=drag?1-(1-f)**2.5:f*f*(3-2*f)
   paint(a+(b-a)*ease)
   frame=requestAnimationFrame(tick)
  }
  frame=requestAnimationFrame(tick)
 }
 function to(p,dir=p>idx?1:-1){
  stop();prepare(p,dir);animate(true)
 }
 function down(e){
  clearTimeout(tapTimer)
  if(!e.isPrimary){if(hand)cancel();return}
  // 拦截拖动结束时系统合成的点击，新的按下已经是另一次操作。
  shield=0
  if(!reading()||e.button!==0||e.target.closest('button:not(.piece),a,input,select')||selected())return
  const touch=e.pointerType==='touch'
  if(!touch&&(looking||e.target.closest('.piece,.passage')))return
  // 纸面翻起时 #spread 暂不接收事件。第二次横滑若落在书板上，先结算上一翻。
  if(!e.target.closest('#spread')&&!(scene&&touch&&e.target===book))return
  stop()
  const rect=book.getBoundingClientRect()
  const target=e.target===book?document.elementFromPoint(e.clientX,e.clientY):e.target
  const tapOnly=looking||(touch&&window.visualViewport?.scale>1.01)
  hand={id:e.pointerId,x:e.clientX,y:e.clientY,last:e.clientX,at:e.timeStamp,speed:0,piece:target?.closest('.piece'),tapOnly,
   origin:clamp((e.clientY-rect.top)/rect.height,0,1),dx:0,drag:false}
 }
 function drag(e){
  if(!hand||e.pointerId!==hand.id)return
  const h=hand,dx=e.clientX-h.x,dy=e.clientY-h.y
  if(!h.drag){
   if(h.tapOnly||Math.abs(dy)>8&&Math.abs(dy)>Math.abs(dx)){
    if(Math.hypot(dx,dy)>8){shield=performance.now()+300;release()}
    return
   }
   if(Math.abs(dx)<8||Math.abs(dx)<Math.abs(dy)*1.3)return
   if(selected()||e.pointerType==='touch'&&e.timeStamp-h.at>=430){release();return}
   h.drag=true;h.dir=Math.sign(dx)
   book.classList.add('dragging')
   book.setPointerCapture(h.id)
   prepare(idx+h.dir*step,h.dir,h.origin)
  }
  if(e.cancelable)e.preventDefault()
  const dt=e.timeStamp-h.at
  if(dt>0){h.speed=dt>90?0:(e.clientX-h.last)/dt;h.at=e.timeStamp;h.last=e.clientX}
  h.dx=dx
  const width=scene.W*(scene.single?.86:1.27)
  h.t=clamp((dx*h.dir-7)/width,0,.998)
  if(!frame)frame=requestAnimationFrame(()=>{frame=0;if(hand===h)paint(h.t)})
 }
 function up(e){
  if(!hand||e.pointerId!==hand.id)return
  const h=hand,rect=book.getBoundingClientRect()
  release()
  if(h.drag){
   shield=performance.now()+300
   cancelAnimationFrame(frame);frame=0
   if(scene)paint(h.t)
   const velocity=e.timeStamp-h.at<100?h.speed*h.dir:0
   const passed=h.t>.28||Math.abs(h.dx)>Math.min(118,rect.width*.14)||velocity>.42&&h.t>.038
   animate(passed&&velocity>-.48&&h.t>.004,velocity,true)
  }else if(!selected()&&Math.abs(e.clientX-h.x)<7&&Math.abs(e.clientY-h.y)<7){
   const x=(e.clientX-rect.left)/rect.width
   if(e.pointerType==='touch'&&e.timeStamp-h.at>=430){
    shield=performance.now()+350
   }else if(!h.tapOnly&&(e.target.closest('.folio')||x<.045||x>.955)){
    shield=performance.now()+200;move(x<.5?1:-1)
   }else if(e.pointerType==='touch'&&h.piece){
    // 少数触屏在拖动之后只交付 pointerup。优先采用原生点击，缺失时补发一次。
    tapTimer=setTimeout(()=>{
     if(!reading()||!h.piece.isConnected||selected()||scene)return
     shield=performance.now()+260
     h.piece.dispatchEvent(new MouseEvent('click',{bubbles:true,cancelable:true,clientX:h.x,clientY:h.y}))
    },85)
   }
  }
 }
 function cancel(){
  if(!hand)return
  const drag=hand.drag
  release()
  if(drag){cancelAnimationFrame(frame);frame=0;animate(false,0,true)}
 }
 // 连续横滑后部分移动浏览器会吞掉紧接着的第一次按钮点击。
 // 只对短触原按钮且未收到原生 click 的情况补发，下一次按下即撤销。
 let control=null,controlTimer,lateControl
 document.addEventListener('pointerdown',e=>{
  clearTimeout(controlTimer);clearTimeout(tapTimer)
  control=lateControl=null
  if(!reading()||e.pointerType!=='touch'||!e.isPrimary||performance.now()>shield)return
  const b=e.target.closest('#mast button,footer button,.arrow,#ribbon,#unfocus')
  if(b&&!b.disabled)control={b,id:e.pointerId,x:e.clientX,y:e.clientY,at:e.timeStamp}
 },true)
 document.addEventListener('pointerup',e=>{
  const c=control;control=null
  if(!c||e.pointerId!==c.id||!c.b.contains(e.target)||e.timeStamp-c.at>400||Math.hypot(c.x-e.clientX,c.y-e.clientY)>8)return
  controlTimer=setTimeout(()=>{
   if(!reading()||!c.b.isConnected||c.b.disabled||!c.b.getClientRects().length)return
   lateControl=c.b;c.b.click()
  },80)
 },true)
 document.addEventListener('pointercancel',()=>{control=null;clearTimeout(controlTimer)},true)
 document.addEventListener('click',e=>{
  clearTimeout(controlTimer)
  if(e.detail&&lateControl?.contains(e.target)){e.preventDefault();e.stopImmediatePropagation();lateControl=null}
 },true)
 book.addEventListener('click',e=>{
  clearTimeout(tapTimer)
  if(e.detail&&performance.now()<shield&&!selected()){e.preventDefault();e.stopImmediatePropagation()}
 },true)
 book.addEventListener('pointerdown',down)
 window.addEventListener('pointermove',drag,{passive:false})
 window.addEventListener('pointerup',up)
 window.addEventListener('pointercancel',cancel)
 window.addEventListener('blur',cancel)
 document.addEventListener('visibilitychange',()=>{if(document.hidden)stop()})
 return {to,stop,queue}
})()

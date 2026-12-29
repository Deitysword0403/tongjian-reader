'use strict'
const resourceVersion=new URL(document.currentScript.src).search
const $=(s,e=document)=>e.querySelector(s), $$=(s,e=document)=>Array.from(e.querySelectorAll(s))
const el=(tag,cls,text)=>{const e=document.createElement(tag);if(cls)e.className=cls;if(text!=null)e.textContent=text;return e}
function btn(text,fn,cls='',symbol=''){
 const b=el('button',cls,text);b.type='button';b.onclick=fn
 if(symbol)b.prepend(icon(symbol))
 return b
}
const modes=['原文','胡注','点注','对照','白话']
const book=$('#book'),host=$('#spread'),ui=$('dialog'),panel=$('#panel')
const singleQuery=matchMedia('(max-width:800px), (orientation:portrait) and (max-width:1100px)')
const phone=()=>singleQuery.matches
const key='tongjian-reading-3',books={},requests=new Map()
const options={mode:'对照',lang:0,size:22,autoFit:true,fx:'翻页',paper:'本色',density:'适中',lines:true,marks:[]}
let cfg={...options}
try{
 const saved=JSON.parse(localStorage.getItem(key)||localStorage.getItem('tongjian-v2-1')||'{}')
 for(const k of Object.keys(options)){
  if(typeof saved[k]===typeof options[k])cfg[k]=saved[k]
 }
 if(saved.autoFit===undefined&&cfg.size!==22)cfg.autoFit=false
 if(Array.isArray(saved.last))cfg.last=saved.last
}catch{}
if(!modes.includes(cfg.mode))cfg.mode=options.mode
if(![0,1].includes(cfg.lang))cfg.lang=0
if(!['翻页','滑动','无动画'].includes(cfg.fx))cfg.fx=options.fx
if(!['本色','素白','夜读'].includes(cfg.paper))cfg.paper=options.paper
if(!['紧凑','适中','疏朗'].includes(cfg.density))cfg.density=options.density
if(!Array.isArray(cfg.marks))cfg.marks=[]
cfg.marks=cfg.marks.filter(m=>m&&catalog[m.v]&&Array.isArray(m.pos))
cfg.size=Math.max(18,Math.min(30,cfg.size))
let V=1,C,B,notes,idx=0,step=1,pages=[],where,chosen,layoutKey,token=0,grid
let timer,loadingTimer,anchorYear,measureKey,translating=false
const reading=()=>!!B&&!ui.open
const yearLabel=y=>(y<0?'前'+(-y):y)+'年'
const period=r=>r[2]+' '+(r[4].startsWith(r[3])?'':r[3])+r[4]
const bookLabel=(v,l=1)=>catalog[v].title[l].replace(/資治通鑑|资治通鉴/,'')
const loc=r=>[r.n,r.j,r.o]
const cmp=(a,b)=>a[0]-b[0]||a[1]-b[1]||a[2]-b[2]
const clamp=(v,lo,hi)=>Math.max(lo,Math.min(hi,v))
const spreadStart=p=>Math.floor(clamp(p,0,pages.length-1)/step)*step
const firstLocation=p=>loc(pages[p][0][0])
const pageAt=pos=>Math.max(0,pages.findLastIndex(a=>cmp(loc(a[0][0]),pos)<=0))
function yearOf(v,n){
 // 帝号和帝号下的注排在新君首个年题之前。
 const y=catalog[v].y
 const anchor=typeof findKings==='undefined'?n:findKings[v]?.[n]??n
 return y.findLast(r=>r[0]<=anchor)||y[0]
}
const atYear=n=>yearOf(V,n)
const trimRef=s=>Array.from(s).slice(0,24).join('')
function numberCN(i){
 const digit='〇一二三四五六七八九'
 const tens=i=>i<10?digit[i]:(i<20?'':digit[Math.floor(i/10)])+'十'+(i%10?digit[i%10]:'')
 return i<100?tens(i):i<1000?digit[Math.floor(i/100)]+'百'+(i%100?(i%100<10?'〇':i%100<20?'一':'')+tens(i%100):''):String(i)
}
function toast(msg){
 const e=$('#toast');e.textContent=msg;e.classList.add('visible')
 clearTimeout(timer);timer=setTimeout(()=>e.classList.remove('visible'),2100)
}
function persist(){
 if(where&&!visit)cfg.last=[V,...where]
 const stored=visit?{...cfg,last:visit.last,mode:visit.mode,lang:visit.lang}:cfg
 try{localStorage.setItem(key,JSON.stringify(stored))}
 catch{toast('当前浏览器未允许保存进度')}
}
function fetchVolume(v){
 if(books[v])return Promise.resolve(books[v])
 if(requests.has(v))return requests.get(v)
 const task=new Promise((resolve,reject)=>{
  const script=el('script')
  script.src='book/'+v+'.js'+resourceVersion
  script.onload=()=>{script.remove();books[v]?resolve(books[v]):reject(Error('缺少卷数据'))}
  script.onerror=()=>{script.remove();reject(Error('卷文件读取失败'))}
  document.head.append(script)
 }).finally(()=>requests.delete(v))
 requests.set(v,task)
 return task
}
function styleReader(){
 const root=document.documentElement
 root.dataset.paper=cfg.paper;root.dataset.mode=cfg.mode;root.dataset.turn=cfg.fx
 root.dataset.lang=cfg.lang?'简':'繁';root.dataset.lines=String(cfg.lines)
 root.style.setProperty('--face',cfg.lang?'var(--song)':'var(--traditional)')
}
styleReader()
async function openBook(v,pos,end=false,noteId,across=0,prepare){
 if(!Number.isInteger(v)||!catalog[v])return
 const id=++token
 turn.stop()
 clearTimeout(loadingTimer)
 loadingTimer=setTimeout(()=>{$('#loading').hidden=false},260)
 let data
 try{data=await fetchVolume(v)}
 catch{
  if(id===token){
   clearTimeout(loadingTimer)
   const retry=btn('重新载入',()=>openBook(v,pos,end,noteId,across,prepare))
   const loading=$('#loading')
   loading.replaceChildren('未能读取卷'+v+'　',retry)
   if(B)loading.append(btn('取消',()=>{loading.hidden=true;loading.textContent='正在展卷'}))
   loading.hidden=false
  }
  return
 }
 if(id!==token)return
 clearTimeout(loadingTimer);$('#loading').hidden=true;$('#loading').textContent='正在展卷'
 ui.close()
 const previous=readingPlace()
 V=v;C=catalog[v];B=paginate.forReading(data)
 if(!C.ready&&['白话','对照'].includes(cfg.mode)){cfg.mode='点注';toast('本卷译稿未齐，已切到点注')}
 notes=new Map()
 B.forEach((b,n)=>b.s.forEach((z,j)=>{if(z[2])notes.set(z[2],{z,n,j})}))
 foundPlace=null
 if(prepare)pos=prepare(previous,pos)??pos
 if(noteId&&notes.has(noteId))pos=[notes.get(noteId).n,notes.get(noteId).j,0]
 layout(pos&&B[pos[0]]?pos:[C.a,-1,0],end,across)
 if(noteId&&notes.has(noteId))note(noteId)
 else if(pos&&pos[0]<C.a)front()
 for(const k in books)if(Math.abs(k-V)>1)delete books[k]
}
function emptyLeaf(side){
 const l=el('section','leaf '+side)
 const corner=el('i','curl')
 corner.setAttribute('aria-hidden','true')
 l.append(el('div','run'),el('div','frame'),el('div','folio'),corner)
 return l
}
function layout(pos,end=false,across=0){
 if(!B){styleReader();return}
 turn.stop();pos??=where;styleReader()
 const white=cfg.mode==='白话'
 step=phone()||cfg.mode==='对照'?1:2
 const ruler=emptyLeaf('right')
 ruler.classList.add('ruler')
 const probe=el('div','grid');$('.frame',ruler).append(probe);book.append(ruler)
 const {width:w,height:h}=probe.getBoundingClientRect()
 ruler.remove()
 const base=cfg.autoFit?(phone()?(innerWidth<360?19:innerWidth>=640?22:20):clamp(Math.round(Math.min(innerWidth/72,innerHeight/41)),22,29)):cfg.size
 const fs=base-(white?2:0)
 const factor=({'紧凑':1.51,'适中':1.76,'疏朗':2.03})[cfg.density]
 const pitch=cfg.mode==='胡注'?Math.max(1.23*fs,26):fs*(white?1.075:cfg.density==='紧凑'?1.065:1.135)
 const cols=Math.max(1,Math.floor((white?h:w)/(fs*(factor+(white?.04:0)))))
 const rows=Math.max(4,Math.floor((white?w:h)/pitch))
 const cw=(white?h:w)/cols,rh=(white?w:h)/rows
 const size=Math.min(fs,rh*.97,cw*.78)
 const small=Math.min(cw*.439,rh*.49)
 grid={cols,rows,fs:size,cw,rh,small}
 for(const [k,v]of Object.entries({fs:size,cw,rh,small,tr:Math.max(16,fs-3)}))document.documentElement.style.setProperty('--'+k,v+'px')
 const layoutId=[V,cfg.mode,cfg.lang,cols,rows].join('.')
 if(layoutKey!==layoutId){
  pages=paginate(B,C.a,cfg.mode,cfg.lang,cols,rows)
  layoutKey=layoutId
  layoutProgress()
 }
 const p=end?pages.length-1:pageAt(pos)
 idx=spreadStart(p)
 where=end||pos[0]<C.a?firstLocation(idx):pos
 chosen=where[0]
 if(across&&motionAllowed()&&host.firstElementChild)turn.to(idx,across)
 else render()
}
function mode(m){
 if(!B||!modes.includes(m)||m===cfg.mode)return
 turn.stop()
 const white=cfg.mode==='白话'||m==='白话'
 const pos=white?translateAnchor(m):where
 if(white){
  // 切换读法后仍停在这一处时，往返用原坐标，避免两次换算后退到上一页。
  pairedAnchors.set(pos,where)
  pairedAnchors.set(where,pos)
 }
 cfg.mode=m;layout(pos)
}
const pairedAnchors=new WeakMap()
// 长段换读法时按段内进度定位。每段全译仍可在对照页连续阅读。
function translateAnchor(m,pos=where){
 if(pairedAnchors.has(pos))return pairedAnchors.get(pos).slice()
 const [n,j,o]=pos,b=B[n]
 if(b.x)return [n,-1,0]
 const widths=b.s.map(z=>z[2]?0:Array.from(z[cfg.lang]).length)
 const total=widths.reduce((a,b)=>a+b,0),len=Array.from(b.t).length
 if(!total||!len)return [n,0,0]
 if(m==='白话'){
  const count=widths.slice(0,Math.max(j,0)).reduce((a,b)=>a+b,0)+(widths[j]?o:0)
  return [n,0,Math.min(len-1,Math.floor(count*len/total))]
 }
 let offset=Math.min(total-1,Math.floor(o*total/len))
 for(let i=0;i<widths.length;i++){
  if(offset<widths[i])return [n,i,offset]
  offset-=widths[i]
 }
 return [n,0,0]
}
function headerFor(side,p,translation){
 const run=el('div','run')
 const l=translation||cfg.mode==='白话'?1:cfg.lang
 const title=btn(translation?'白话试译':C.title[l],translation?()=>mobileTranslation():front,'run-title')
 title.title=translation?'展开对照译文':'卷首题署'
 const ji=btn(C.ji[l],directory,'run-ji')
 ji.title='全书目录'
 run.append(title,ji)
 return run
}
function leaf(side,p,translation=false){
 const l=emptyLeaf(side),f=$('.frame',l)
 if(!pages[p]){
  const lang=cfg.mode==='白话'?1:cfg.lang
  l.classList.add('endpage')
  const stamp=el('div','colophon')
  stamp.append(el('div','',C.title[lang]),el('div','',C.ji[lang]),el('span','',lang?'终':'終'))
  f.append(stamp)
  l.setAttribute('aria-label',V===294?'全书终':'本卷终')
  if(V<294)f.append(btn('续读'+bookLabel(V+1),()=>move(1),'read-next','left'))
  return l
 }
 l.setAttribute('aria-label',(translation?'白话对照':'第'+(p+1)+'页'))
 $('.run',l).replaceWith(headerFor(side,p,translation))
 $('.folio',l).append(el('span','',numberCN(p+1)))
 if(translation){
  l.classList.add('translation')
  const wrap=parallel(p)
  f.append(wrap)
  const read=btn('',()=>{
   const lh=parseFloat(getComputedStyle(wrap).lineHeight)
   const delta=Math.max(lh,Math.floor(wrap.clientHeight/lh-1)*lh)
   wrap.scrollTo({top:wrap.classList.contains('below')?wrap.scrollTop+delta:0,behavior:motionAllowed()?'smooth':'instant'})
  },'continue','down')
  read.append(el('span'))
  read.hidden=true;$('.folio',l).append(read)
  return l
 }
 const white=cfg.mode==='白话',g=el('div','grid'+(white?' horizontal':''))
 g.lang=white||cfg.lang?'zh-Hans':'zh-Hant'
 pages[p].forEach((arr,i)=>{
  const strip=el('div','strip'+(i===pages[p].length-1?' strip-last':''))
  strip.style[white?'top':'right']=(i*grid.cw)+'px'
  for(const r of arr){
   const e=el(r.h?'button':'span','piece '+r.kind)
   e.dataset.n=r.n
   e.style[white?'left':'top']=(r.start*grid.rh)+'px'
   e.style[white?'width':'height']=(r.len*grid.rh)+'px'
   if(r.kind==='small'){
    e.append(...r.v.map(x=>el('span','',x)))
    if(!r.v[1])e.classList.add('single-note')
   }else e.textContent=r.v
   if(foundPlace&&!r.h)markPiece(e,r)
   if(r.h){
    if(r.len===.5)e.classList.add('dense')
    e.dataset.id=r.h;e.title='注 '+r.h+' · 原注与译文'
    e.setAttribute('aria-label','注 '+r.h+'，查看原注与译文')
    e.onclick=()=>{where=loc(r);chosen=r.n;persist();syncPosition();note(r.h)}
   }else e.onclick=()=>pick(r.n,$('mark',e)&&foundPlace?foundPlace.pos:loc(r),true)
   strip.append(e)
  }
  g.append(strip)
 })
 f.append(g)
 return l
}
function passageIndex(n){
 while(n>C.a&&!B[n].t&&!B[n].x)n--
 return n
}
function passage(n,blockNotes,firstPiece){
 const b=B[n],a=el('div','passage '+(b.x?b.k:''))
 a.dataset.n=n
 if(b.x){
  const title=el('h3','',b.x[1])
  a.append(title)
 }else if(b.t){
  const text=el('span','meaning',b.t)
  if(b.s[0]?.[4])a.classList.add('essay')
  if(firstPiece.n!==n||firstPiece.o>0||firstPiece.j>0){
   a.classList.add('continued')
   const label=btn('续上页 · 本段全译',e=>{
    e.stopPropagation()
    a.scrollIntoView({block:'start',behavior:motionAllowed()?'smooth':'instant'})
   },'cont')
   label.title='回到段首'
   a.append(label)
  }
  a.append(text)
 }
 for(const id of blockNotes){
  const ref=btn(id,e=>{e.stopPropagation();note(id)},'ref')
  ref.title='注 '+id+' · 原注与译文';ref.setAttribute('aria-label','查看注 '+id)
  const text=$('.meaning',a)
  if(text&&id===blockNotes[0]){
   const chars=Array.from(text.textContent)
   let i=chars.length-1
   while(i>0&&/[。，：、！？；’”）〉》」』]/.test(chars[i]))i--
   const last=el('span','link-last',chars.slice(i).join(''))
   text.textContent=chars.slice(0,i).join('')
   last.append(ref);text.append(last)
  }else a.append(ref)
 }
 a.onclick=()=>pick(n,null,false)
 return a
}
function parallel(p){
 const wrap=el('div','parallel'),body=el('div','translated')
 wrap.tabIndex=0;wrap.setAttribute('aria-label','本页白话，按段对照')
 const groups=new Map()
 for(const r of pages[p].flat()){
  const n=passageIndex(r.n)
  if(!groups.has(n))groups.set(n,r)
 }
 let last
 for(const [n,ref]of groups){
  const ids=[]
  for(let j=n;j<B.length&&passageIndex(j)===n;j++)
   for(const z of B[j].s)if(z[2])ids.push(z[2])
  const a=passage(n,ids,ref)
  if(B[n].x&&B[n].k==='king'){
   last=el('div','chronicle');body.append(last);last.append(a)
  }else if(last&&B[n].k==='year'){
   last.append(a);last=null
  }else{
   last=null;body.append(a)
  }
 }
 wrap.append(body)
 wrap.onscroll=()=>hint(wrap)
 return wrap
}
function hint(wrap){
 if(!wrap)return
 const overflow=wrap.scrollHeight>wrap.clientHeight+2
 wrap.classList.toggle('above',overflow&&wrap.scrollTop>4)
 wrap.classList.toggle('below',overflow&&wrap.scrollTop+wrap.clientHeight+4<wrap.scrollHeight)
 const read=wrap.closest('.leaf')?.querySelector('.continue')
 if(read){
  const below=wrap.classList.contains('below')
  read.hidden=!overflow
  read.classList.toggle('up',!below)
  const label=below?'续读译文':'回到篇首'
  if($('span',read).textContent!==label)$('span',read).textContent=label
 }
}
function alignParallel(root,p,n,follow){
 const wrap=$('.parallel',root)
 if(!wrap)return
 const a=$('.passage[data-n="'+passageIndex(n)+'"]',root)
 if(a&&follow){
  const box=a.getBoundingClientRect(),view=wrap.getBoundingClientRect()
  if(box.bottom>view.bottom||box.top<view.top)wrap.scrollTop+=box.top-view.top-8
  if(a.classList.contains('continued')){
   const r=pages[p][0][0],b=B[r.n],text=$('.meaning',a)
   if(text&&r.n===+a.dataset.n){
    // 用本页所到的位置作滚动提示。保留上文两行，不在未知的译文句界截断。
    let count=0,before=0
    for(let j=0;j<b.s.length;j++){
     const z=b.s[j],len=z[2]?0:Array.from(z[cfg.lang]).length
     if(j<r.j)before+=len
     else if(j===r.j&&len)before+=r.o
     count+=len
    }
    const h=text.getBoundingClientRect().height
    if(h>view.height)wrap.scrollTop+=Math.max(0,h*before/Math.max(count,1)-parseFloat(getComputedStyle(wrap).lineHeight)*2)
   }
  }
 }
 hint(wrap)
}
function highlight(root,n){
 const active=cfg.mode==='对照'?passageIndex(n):-1
 for(const item of $$('.piece,.passage',root)){
  item.classList.toggle('picked',active!==-1&&passageIndex(+item.dataset.n)===active)
 }
}
function pick(n,anchor,source){
 if(!reading()&&!ui.open)return
 const r=pages[idx].flat().find(r=>passageIndex(r.n)===n)
 if(!source&&foundPlace?.n===n&&$('.piece[data-n="'+n+'"] mark',host))anchor=foundPlace.pos
 chosen=n;where=anchor|| (r?loc(r):[n,0,0])
 persist();syncPosition()
 if(cfg.mode==='对照'&&phone()&&source){mobileTranslation();return}
 if(source&&cfg.mode==='白话'){compare(n);return}
 highlight(host,n)
 if(source&&cfg.mode==='对照')alignParallel(host,idx,n,true)
 else if(!source&&ui.open)ui.close()
}
function mobileTranslation(){
 show('本页白话','translation')
 panel.append(parallel(idx))
 highlight(panel,chosen);alignParallel(panel,idx,chosen,true)
 restoreTranslation($('.parallel',panel))
}
function makeSpread(p){
 const s=el('div','spread')
 s.append(leaf('right',p))
 if(!phone())s.append(cfg.mode==='对照'?leaf('left',p,true):leaf('left',p+1))
 return s
}
function installSpread(spread,dir=1){
 host.replaceChildren(spread)
 for(const l of $$('.leaf',spread))l.id=l.classList.contains('left')?'left':'right'
 highlight(host,chosen)
 alignParallel(host,idx,chosen,true)
 syncControls();persist();turn.queue(dir)
}
function render(){installSpread(makeSpread(idx))}
function setPage(p,s,dir=p<idx?-1:1){
 idx=p;where=firstLocation(idx);chosen=where[0]
 installSpread(s||makeSpread(p),dir)
}
function jump(p,animate=true){
 if(!B||!Number.isFinite(p))return
 p=spreadStart(p)
 turn.stop()
 if(p===idx){syncControls();return}
 if(animate&&motionAllowed())turn.to(p)
 else setPage(p)
}
function move(dir){
 if(!reading())return
 turn.stop()
 const p=idx+dir*step
 if(p<0||p>=pages.length){
  if(catalog[V+dir])openBook(V+dir,null,dir<0,null,dir)
 }else jump(p)
}
function syncPosition(){
 if(!C)return
 const year=atYear(where[0])
 const title=period(year)+' · '+yearLabel(year[1])
 $('#chapter').textContent=bookLabel(V,cfg.lang)+' · '+C.ji[cfg.lang]
 $('#when').textContent=title;$('#when').title=title+' · 按纪年跳转'
 const badge=$('#when')
 if(badge.clientWidth&&badge.scrollWidth>badge.clientWidth){
  const era=(year[4].startsWith(year[3])?'':year[3])+year[4]
  badge.textContent=(year[3]?era:year[2]+era)+' · '+yearLabel(year[1])
  if(badge.scrollWidth>badge.clientWidth)badge.textContent=yearLabel(year[1])
 }
 const active=markIndex()!==-1
 $('#ribbon').setAttribute('aria-pressed',active)
 $('#ribbon').title=active?'取消本页书签':'收藏此处'
 $('#ribbon').setAttribute('aria-label',$('#ribbon').title)
 $('#position').textContent=bookLabel(V)+'，'+title+'，'+pageDescription(idx)
}
function syncControls(){
 document.title=C.title[cfg.lang]+' · 通鉴书房'
 $('#script b').textContent=cfg.lang?'简':'繁'
 $('#script').title=cfg.lang?'切换繁体':'切换简体'
 $('#script').setAttribute('aria-label',$('#script').title)
 $$('#modes button').forEach(b=>{
  b.classList.toggle('on',b.textContent===cfg.mode)
  b.setAttribute('aria-pressed',b.textContent===cfg.mode)
 })
 $('#prev').disabled=idx===0&&V===1;$('#next').disabled=idx+step>=pages.length&&V===294
 $('#back').disabled=V===1;$('#forward').disabled=V===294
 $('#total').textContent=pages.length
 if(document.activeElement!==$('#num')){$('#num').max=pages.length;$('#num').value=idx+1}
 $('#progress').max=pages.length;$('#progress').value=idx+1
 syncSeek(idx)
 syncPosition()
 updateVisit()
}

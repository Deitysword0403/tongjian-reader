'use strict'
const panelStack=[]
// 移动浏览器弹起软键盘时，布局视口可能保持不变。仅在可见范围缩小时移动对话框。
function fitPanel(){
 const vv=window.visualViewport
 const keyboard=ui.open&&vv&&Math.abs(vv.scale-1)<.02&&innerHeight-vv.height>70
 ui.toggleAttribute('data-keyboard',!!keyboard)
 ui.toggleAttribute('data-compact',!!keyboard&&vv.height<286)
 if(!keyboard)return
 ui.style.setProperty('--vv-top',Math.round(vv.offsetTop)+'px')
 ui.style.setProperty('--vv-height',Math.floor(vv.height)+'px')
}
if(window.visualViewport){
 const update=()=>{if(ui.open)fitPanel()}
 visualViewport.addEventListener('resize',update)
 visualViewport.addEventListener('scroll',update)
}
// 记住当前可见的段和段内进度。窗口改变后首尾段可能增减，全页百分比不再对应原句。
const readingOffsets=new WeakMap()
function rememberPassage(wrap){
 if(!wrap?.isConnected)return
 const top=wrap.getBoundingClientRect().top
 const paragraph=$$('.passage',wrap).find(p=>p.getBoundingClientRect().bottom>top)
 if(!paragraph)return
 const box=paragraph.getBoundingClientRect()
 readingOffsets.set(wrap,{n:paragraph.dataset.n,fraction:(top-box.top)/box.height})
}
let resize
for(const container of [panel,host])container.addEventListener('scroll',e=>{
 // 旋转时浏览器可能在新行宽上补发旧页滚动事件，不能用它覆盖原来的段内进度。
 if(!resize&&e.target.matches('.parallel'))rememberPassage(e.target)
},true)
// 转为横屏双页后，弹窗译文移到左页。只为当前原文锚点记住位置，翻页后不带过去。
const rotatedOffsets=new WeakMap()
function saveTranslation(){
 if(cfg.mode!=='对照')return
 const wrap=ui.open&&ui.dataset.view==='translation'?$('.parallel',panel):$('#left .parallel')
 if(!wrap)return
 if(!readingOffsets.has(wrap))rememberPassage(wrap)
 const saved=readingOffsets.get(wrap)
 if(saved)rotatedOffsets.set(where,saved)
}
function restoreTranslation(wrap){
 const saved=rotatedOffsets.get(where)
 if(!wrap||!saved)return
 const paragraph=$('.passage[data-n="'+saved.n+'"]',wrap)
 if(!paragraph)return
 const box=paragraph.getBoundingClientRect()
 wrap.scrollTop+=box.top-wrap.getBoundingClientRect().top+saved.fraction*box.height
 rememberPassage(wrap)
 hint(wrap)
}
function refreshTranslation(){
 if(!ui.open||ui.dataset.view!=='translation')return
 saveTranslation()
 if(phone())mobileTranslation()
 else {ui.close();restoreTranslation($('#left .parallel'))}
}
function show(title,view='dictionary'){
 if(!B)return
 turn.stop()
 if(!ui.open)panelStack.length=0
 else if(ui.dataset.view!==view){
  const scroll=$$('.parallel',panel).map(e=>[e,e.scrollTop])
  panelStack.push({title:$('#title').textContent,view:ui.dataset.view,nodes:[...panel.childNodes],top:panel.scrollTop,scroll,active:document.activeElement,layout:layoutKey})
  if(panelStack.length>10)panelStack.shift()
 }
 $('#return').hidden=!panelStack.length
 ui.dataset.view=view
 panel.replaceChildren()
 $('#title').textContent=title
 if(!ui.open)ui.showModal()
 fitPanel()
 panel.scrollTop=0
 $('#close').focus({preventScroll:true})
}
function panelReturn(){
 const s=panelStack.pop()
 if(!s){ui.close();return}
 if(ui.dataset.view==='find')ui.dispatchEvent(new Event('leavefind'))
 $('#return').hidden=!panelStack.length
 ui.dataset.view=s.view
 $('#title').textContent=s.title
 panel.replaceChildren(...s.nodes)
 panel.scrollTop=s.top
 // 不在返回搜索结果时重新唤起已收起的软键盘。
 if(s.active?.tagName==='INPUT'&&matchMedia('(pointer:coarse)').matches)$('#close').focus({preventScroll:true})
 else s.active?.focus({preventScroll:true})
 s.scroll.forEach(([e,t])=>e.scrollTop=t)
 if(s.view==='translation'&&s.layout!==layoutKey)refreshTranslation()
}
$('#return').onclick=panelReturn
$('#close').onclick=()=>ui.close()
// 只允许在顶栏下拉，卷内查找和长注滚动不会误关弹窗。
const panelBar=$('.bar',ui)
let pull
// 下拉后有的触屏仅派发按下和抬起。按钮先等原生点击，只在它缺失时补一次。
let panelTap,tapTask,ignoreTap
function clearPanelTap(){panelTap=null;clearTimeout(tapTask)}
ui.addEventListener('pointerdown',e=>{
 clearPanelTap();ignoreTap=null
 const target=e.target.closest('button:not(:disabled),summary')
 if(!target||!e.isPrimary||e.pointerType!=='touch')return
 panelTap={target,id:e.pointerId,x:e.clientX,y:e.clientY,start:e.timeStamp}
},true)
ui.addEventListener('pointermove',e=>{
 if(panelTap&&Math.hypot(e.clientX-panelTap.x,e.clientY-panelTap.y)>8)clearPanelTap()
},true)
ui.addEventListener('pointercancel',clearPanelTap,true)
ui.addEventListener('pointerup',e=>{
 const t=panelTap
 if(!t||t.id!==e.pointerId||e.timeStamp-t.start>400||!t.target.contains(e.target))return
 tapTask=setTimeout(()=>{
  if(!ui.open||!t.target.isConnected||!getSelection().isCollapsed)return
  ignoreTap=t.target;t.target.click()
 },95)
},true)
ui.addEventListener('click',e=>{
 clearPanelTap()
 if(e.detail&&ignoreTap?.contains(e.target)){e.preventDefault();e.stopImmediatePropagation()}
},true)
function endPull(){
 pull=null
 ui.removeAttribute('data-pulling')
 ui.style.removeProperty('--panel-shift')
}
panelBar.addEventListener('pointerdown',e=>{
 if(e.pointerType!=='touch'||!e.isPrimary||e.target.closest('button')||!matchMedia('(max-width:640px)').matches||ui.hasAttribute('data-keyboard'))return
 pull={id:e.pointerId,y:e.clientY,x:e.clientX}
 panelBar.setPointerCapture(e.pointerId)
})
panelBar.addEventListener('pointermove',e=>{
 if(pull?.id!==e.pointerId)return
 const delta=e.clientY-pull.y
 if(Math.abs(e.clientX-pull.x)>Math.max(12,delta)){endPull();return}
 ui.setAttribute('data-pulling','')
 ui.style.setProperty('--panel-shift',Math.max(0,delta)+'px')
})
panelBar.addEventListener('pointerup',e=>{
 if(pull?.id!==e.pointerId)return
 const dismiss=e.clientY-pull.y>clamp(ui.clientHeight*.16,55,112)
 endPull()
 if(dismiss)panelReturn()
})
panelBar.addEventListener('lostpointercapture',endPull)
ui.oncancel=e=>{if(panelStack.length){e.preventDefault();panelReturn()}}
ui.onclick=e=>{
 if(e.target!==ui)return
 const r=ui.getBoundingClientRect()
 if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)ui.close()
}
ui.onclose=()=>{
 if(ui.open)return
 endPull();clearPanelTap();ignoreTap=null
 panelStack.length=0
 panel.replaceChildren()
 fitPanel()
}
function labelledInput(title,type='search'){
 const q=el('input');q.type=type;q.placeholder=title;q.setAttribute('aria-label',title);q.autocomplete='off'
 q.enterKeyHint=type==='search'?'done':'go'
 if(type==='number')q.inputMode='numeric'
 if(type==='search')q.onkeydown=e=>{if(e.key==='Enter'&&!e.isComposing)q.blur()}
 return q
}
function directory(current=false){
 if(!B)return
 show('全书目录','contents')
 const q=labelledInput('查纪年、帝号或年号，如前403')
 const list=el('div','matches'),tree=el('div','tree'),volume=el('form','volume')
 const v=labelledInput('卷号 1–294','number')
 v.min=1;v.max=294;v.required=true
 volume.onsubmit=e=>{e.preventDefault();if(v.reportValidity())openBook(+v.value)}
 const go=btn('跳卷',null,'action')
 go.type='submit'
 const here=()=>{
  q.value='';v.value='';filter()
  for(const d of tree.querySelectorAll('[data-current]'))d.open=true
  const row=tree.querySelector('.here')
  if(!row)return
  const h=getComputedStyle(top).position==='sticky'?top.offsetHeight:0
  const target=row.getBoundingClientRect().top-panel.getBoundingClientRect().top
  if(target+row.offsetHeight>panel.clientHeight-8)panel.scrollTop=Math.max(0,target-h-(panel.clientHeight-h-row.offsetHeight)/2)
 }
 volume.append(v,go,btn('当前位置',here,'sub','pin'))
 const top=el('div','filters');top.append(q,volume)
 panel.append(top,list,tree)
 const grouped=new Map(),all=[]
 for(let i=1;i<catalog.length;i++){
  const c=catalog[i]
  if(!grouped.has(c.d))grouped.set(c.d,[])
  grouped.get(c.d).push(i)
  for(const r of c.y)all.push({i,r})
 }
 const actual=atYear(where[0])
 function entry(i,r,search=false){
  const b=btn('',()=>openBook(i,[r[0],-1,0]),'row year-entry'+(i===V&&r===actual?' here':''))
  b.append(el('span','',search?'卷'+i+'　'+period(r):(r[4].startsWith(r[3])?'':r[3])+r[4]),el('small','',yearLabel(r[1])))
  return b
 }
 function group(target,name,suffix,open,fill){
  const d=el('details'),h=el('summary','',name)
  if(name.length>7)h.classList.add('long-title')
  h.append(el('small','',suffix),icon('down'));d.append(h);target.append(d)
  const build=()=>{if(d.children.length===1)fill(d)}
  d.ontoggle=()=>{if(d.open)build()}
  if(open){build();d.open=true;d.dataset.current=''}
 }
 for(const [dyn,vs]of grouped){
  group(tree,({'宋':'宋纪（刘宋）','齐':'齐纪（南齐）'})[dyn]||dyn+'纪','卷 '+vs[0]+' – '+vs.at(-1),vs.includes(V),d=>{
   const kings=new Map()
   for(const i of vs)for(const r of catalog[i].y){
    if(!kings.has(r[2]))kings.set(r[2],[])
    kings.get(r[2]).push({i,r})
   }
   for(const [name,ys]of kings){
    group(d,name,yearLabel(ys[0].r[1])+' – '+yearLabel(ys.at(-1).r[1]),ys.some(x=>x.i===V&&x.r===actual),a=>{
     let last
     for(const {i,r}of ys){
      if(i!==last)a.append(btn(bookLabel(i)+' · '+catalog[i].ji[1],()=>openBook(i),'row volume-entry'+(i===V?' active':'')))
      last=i;a.append(entry(i,r))
     }
    })
   }
  })
 }
 function filter(){
  const s=q.value.trim().replace(/公元|年$|\s/g,'').replace(/^前/,'-')
  panel.scrollTop=0;tree.hidden=!!s;list.replaceChildren();if(!s)return
  const number=/^-?\d+$/.test(s)
  let found=all.filter(({i,r})=>number?r[1]===+s:(('卷'+i+period(r)).replaceAll(' ','').includes(s)||catalog[i].ji.some(j=>j.includes(s))||catalog[i].title.some(t=>t.includes(s))))
  if(!found.length&&number&&+s>=-403&&+s<=959&&+s!==0){
   list.append(el('small','','此年未单列，以下是相邻纪年'))
   const years=all.map(x=>x.r[1]),a=Math.max(...years.filter(y=>y<+s)),b=Math.min(...years.filter(y=>y>+s))
   found=all.filter(({r})=>[a,b].includes(r[1]))
  }
  for(const {i,r}of found)list.append(entry(i,r,true))
  if(!found.length)list.append(el('p','','未找到纪年。公元前请加“前”，跳卷请用卷号框。'))
 }
 q.oninput=filter
 if(current===true)here()
}
function note(id){
 id=String(id)
 if(!notes.has(id))return
 const {z,n,j}=notes.get(id)
 const complex=V===1&&id==='236'
 const label=complex?'谥法、考异与按语':/考[異异]/.test(z[0])?'胡注与考异':'胡三省音注'
 show('注 '+id+' · '+label,'note')
 const keys=[...notes.keys()],i=keys.indexOf(id)
 const actions=el('div','note-actions')
 const prev=btn('上一条',()=>note(keys[i-1]),'','left')
 const next=btn('下一条',()=>note(keys[i+1]),'','right')
 prev.disabled=!i;next.disabled=i===keys.length-1
 actions.append(prev,btn('全部注文',()=>ui.dataset.view==='note'&&panelStack.at(-1)?.view==='notes'?panelReturn():noteList(),'','list'),next)
 panel.append(actions,el('h3','','原注'),el('p','original',z[cfg.lang]))
 if(z[3]){
  panel.append(el('h3','',z[5]?'白话试译 · 规则生成':'白话试译'))
  z[3].split('\n\n').forEach((t,k)=>{
   if(complex&&[0,1,4].includes(k))panel.append(el('b','',({0:'谥法',1:'司马光《考异》',4:'胡三省按语'})[k]))
   panel.append(el('p','',t))
  })
 }
 const locate=()=>{
  ui.close()
  if(n<C.a)front()
  else{
   if(['原文','白话'].includes(cfg.mode))cfg.mode='点注'
   layout([n,j,0])
   const hit=$('[data-id="'+id+'"]',host)
   hit?.focus({preventScroll:true})
  }
 }
 const jump=btn('原文',locate,'quick-locate','pin')
 jump.setAttribute('aria-label','定位到原文')
 next.before(jump)
 const shareNote=btn('分享本注',()=>sharePlace(id),'sub','send')
 shareNote.classList.add('share-short')
 panel.append(btn('回原文',locate,'action','pin'),shareNote)
 markNote(id)
}
function noteList(){
 if(!B)return
 show('本卷注文 · '+notes.size+' 条','notes')
 const q=labelledInput('查注号、原注或译文'),list=el('div','note-list')
 const top=el('div','filters')
 function filter(){
  const s=q.value.trim().replace(/^注\s*(?=\d+$)/,'')
  list.replaceChildren()
  panel.scrollTop=0
  for(const [id,{z}]of notes){
   if(s&&(/^\d+$/.test(s)?s!==id:![z[0],z[1],z[3]].some(t=>t?.includes(s))))continue
   const row=btn('',()=>note(id),'row')
   const txt=Array.from(z[cfg.lang])
   row.append(el('small','','注 '+id),el('span','',txt.slice(0,42).join('')+(txt.length>42?'…':'')))
   list.append(row)
  }
  if(!list.children.length)list.textContent='没有匹配的注文'
 }
 q.oninput=filter;top.append(q);panel.append(top,list);filter()
}
function front(){
 if(!B)return
 show('卷首题署','front')
 for(const b of B.slice(0,C.a)){
  if(b.x)panel.append(el('p','original '+b.k,b.x[cfg.lang]))
  if(b.t)panel.append(el('small','',b.t))
  for(const z of b.s)panel.append(z[2]?btn('注 '+z[2]+'　'+trimRef(z[cfg.lang])+'…',()=>note(z[2]),'row'):el('p','original',z[cfg.lang]))
 }
 if(foundPlace&&!foundPlace.id&&foundPlace.n<C.a){
  const b=B[foundPlace.n],text=foundPlace.type==='white'?b.t:b.x?.[cfg.lang]||bodyText(b)
  const line=$$('p,small',panel).find(p=>p.textContent===text)
  if(line)markText(line,text,foundPlace.start,foundPlace.end)
 }
 panel.append(btn('从卷首开始阅读',()=>{ui.close();layout([C.a,-1,0])},'action','cover'))
}
function compare(n){
 n=passageIndex(n)
 const b=B[n]
 show('原文与白话','compare')
 const text=el('p','original')
 if(b.x)text.append(b.x[cfg.lang])
 for(let j=n;j<B.length&&passageIndex(j)===n;j++){
  for(const z of B[j].s)text.append(z[2]?btn(z[2],()=>note(z[2]),'ref'):z[cfg.lang])
 }
 panel.append(text)
 if(b.t)panel.append(el('h3','','白话试译'),el('p','',b.t))
 panel.append(btn('在对照页阅读',()=>{ui.close();mode('对照')},'action','paired'),btn('分享本段',()=>sharePlace(),'sub share-short','send'))
}
function markIndex(){
 if(!B)return -1
 return cfg.marks.findIndex(m=>{
  if(m.v!==V||!B[m.pos[0]])return false
  const p=cfg.mode==='白话'?(m.white||translateAnchor('白话',m.pos)):m.pos
  return spreadStart(pageAt(p))===idx
 })
}
function toggleMark(silent=false){
 if(!B)return
 turn.stop()
 const id=markIndex()
 if(id!==-1)cfg.marks.splice(id,1)
 else{
  const pos=cfg.mode==='白话'?translateAnchor('原文'):where.slice()
  const b=B[pos[0]]
  const snippet=b.x?.[1]||b.s.slice(Math.max(0,pos[1])).map(z=>z[2]?'':z[1]).join('')||b.t||period(atYear(pos[0]))
  cfg.marks.unshift({v:V,pos,title:trimRef(snippet),date:period(atYear(pos[0])),lang:cfg.lang,mode:cfg.mode,white:cfg.mode==='白话'?where.slice():null})
 }
 persist();syncPosition()
 if(!silent)toast(id<0?'已添加书签':'已移除书签')
}
function bookmarks(){
 if(!B)return
 show('我的书签','marks')
 const here=markIndex()>=0
 panel.append(btn(here?'移除本页书签':'收藏当前位置',()=>{toggleMark(true);bookmarks()},'action',here?'check':'bookmark'),btn('分享此处',()=>sharePlace(),'sub share-short','send'),
  el('small','hint','书签和阅读进度保存在当前浏览器中。'))
 cfg.marks.forEach(({v,pos,title,date,mode:m,lang,white},i)=>{
  const entry=el('div','bookmark')
  const go=btn('',()=>{
   if(modes.includes(m))cfg.mode=m
   else if(cfg.mode==='白话')cfg.mode='对照'
   if([0,1].includes(lang))cfg.lang=lang
   openBook(v,white||pos)
  },'row')
  go.append(el('small','',bookLabel(v)+' · '+catalog[v].ji[1]+(date?'　'+date:'')),el('span','',title))
  const remove=btn('',()=>{cfg.marks.splice(i,1);persist();syncPosition();bookmarks()},'clear','trash')
  remove.setAttribute('aria-label','删除书签 '+title);remove.title='删除书签'
  entry.append(go,remove);panel.append(entry)
 })
}
function preferences(){
 if(!B)return
 show('阅读版式','prefs')
 function choice(title,key,items){
  const group=el('div','choice '+key),buttons=[]
  group.setAttribute('role','group');group.setAttribute('aria-label',title)
  const update=()=>buttons.forEach(({b,value})=>b.setAttribute('aria-pressed',value===(key==='size'&&cfg.autoFit?'auto':cfg[key])))
  for(const item of items){
   const [value,label]=Array.isArray(item)?item:[item,String(item)]
   const b=btn(label,()=>{
    if(key==='size')cfg.autoFit=value==='auto'
    if(value!=='auto')cfg[key]=value
    update()
    if(['lines','paper','fx'].includes(key)){styleReader();persist()}
    else layout()
   })
   if(key==='paper')b.prepend(el('span','swatch'))
   group.append(b);buttons.push({b,value})
  }
  update();panel.append(el('h3','',title),group)
 }
 choice('字号','size',[['auto','自动'],18,20,22,24,26,28,30])
 choice('行距','density',['紧凑','适中','疏朗'])
 choice('纸色','paper',['本色','素白','夜读'])
 choice('竖排界栏','lines',[[true,'显示'],[false,'隐藏']])
 choice('翻动效果','fx',['翻页','滑动','无动画'])
 const reset=btn('恢复默认版式',()=>{
  for(const k of ['size','autoFit','density','paper','lines','fx'])cfg[k]=options[k]
  layout();preferences()
 },'reset')
 panel.append(reset)
 const guide=el('div','guide')
 guide.append(el('h3','','阅读小记'),el('p','','从右向左读。点左边、按 ← 或向右拖动书页向后读，反向返回。电脑可拖动页边或页脚，点页码直接跳页。按 F 专注阅读，Esc 退出。'),
  el('p','','胡注排成双行小字。点小字或注号可读原注和试译。点选对照页的段落可定位另一面，手机点正文展开白话。跨页长段按进度估算位置，保留整段供核对。'))
 if(reduced.matches)guide.append(el('small','','已遵循系统的“减少动态效果”设置。'))
 guide.append(el('p','','按 / 检索全书。点结果可临时查阅，点“回原处”接着读。点“从此读”可把阅读进度改到新位置。白话和注译为试译稿，疑难处请对照原文。'))
 panel.append(guide)
 for(const [name,href]of [['从此处切换到连续卷轴版 ↗',scrollEdition()],['阅读指南 · 操作与选页','guide.html'],['第一卷 · 全文译注校读','translation.html'],['第二卷 · 全文译注校读','vol2-preview.html'],['底本与整理说明','sources.txt']]){
  const a=el('a','row',name);a.href=href;a.target='_blank';a.rel='noopener noreferrer';panel.append(a)
 }
}

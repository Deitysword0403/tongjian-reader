'use strict'
// 书页随设备重新编排。链接只记录卷、段、片、码点位置及读法，不带搜索词和个人信息。
const routeModes={bare:'原文',hu:'胡注',point:'点注',pair:'对照',white:'白话'}
let visit=null,foundPlace=null
const bodyText=b=>b.x?b.x[1]:b.s.map(z=>z[2]?'':z[1]).join('')
const symbols=s=>Array.from(s).length
function readingPlace(){
 if(B&&where){
  saveTranslation()
  return {last:[V,...where],anchor:where,mode:cfg.mode,lang:cfg.lang}
 }
 if(cfg.last&&catalog[cfg.last[0]])return {last:cfg.last.slice(),mode:cfg.mode,lang:cfg.lang}
 return null
}
function updateVisit(){
 document.body.classList.toggle('visiting',!!visit)
 $('#homeward').hidden=$('#resume').hidden=!visit
 if(visit){
  $('#homeward').title='回到'+bookLabel(visit.last[0])+'的阅读位置'
  $('#resume').title='从此处继续阅读并更新进度'
 }
}
function clearRoute(){
 if(location.hash)try{history.replaceState(history.state,'',location.pathname+location.search)}catch{}
}
$('#resume').onclick=()=>{
 visit=null;clearRoute();persist();updateVisit();toast('已从此处继续记录进度')
}
$('#homeward').onclick=async()=>{
 if(!visit)return
 const saved=visit,[v,...pos]=saved.last
 await openBook(v,saved.anchor||pos,false,null,0,()=>{
  visit=null;cfg.mode=saved.mode;cfg.lang=saved.lang
  clearRoute()
 })
 if(!visit){restoreTranslation($('#left .parallel'));toast('已回到原阅读位置')}
}
// 将去注后的段内偏移还原为排版引擎的片段坐标。码点数在繁简两套原文中一致。
function locateText(n,offset){
 const b=B[n]
 if(b.x)return [n,-1,offset]
 for(let j=0;j<b.s.length;j++){
  const z=b.s[j]
  if(z[2])continue
  const len=symbols(z[1])
  if(offset<len)return [n,j,offset]
  offset-=len
 }
 return [n,0,0]
}
function hitAnchor(hit){
 const b=B[hit.n]
 if(!b)return
 const {id,n,type,quote}=hit
 const field=id?notes.get(id)?.z:null
 if(id&&(!field||notes.get(id).n!==n))return
 const source=field?field[type==='gloss'?3:1]:type==='white'?b.t:bodyText(b)
 let {start,end}=hit
 if(quote&&source?.includes(quote)){
  start=symbols(source.slice(0,source.indexOf(quote)))
  end=start+symbols(quote)
 }
 if(!source||!Number.isSafeInteger(start)||!Number.isSafeInteger(end)||start<0||end<=start||end>symbols(source))return
 const pos=id?[n,notes.get(id).j,0]:type==='white'?[n,0,start]:locateText(n,start)
 const last=id||type==='white'?null:locateText(n,end-1)
 foundPlace={v:V,n,type,id,start,end,pos,last}
 return pos
}
function readResult(hit){
 setLookup(false)
 return openBook(hit.v,[hit.n,0,0],false,hit.id,0,previous=>{
  visit??=previous
  if(hit.type==='white')cfg.mode='白话'
  else if(hit.id&&['白话','原文'].includes(cfg.mode))cfg.mode='点注'
  else if(cfg.mode==='白话')cfg.mode='对照'
  return hitAnchor(hit)
 })
}
function openReference(v,pos,parts){
 const [modeKey,...tail]=parts
 const id=/^\d+$/.test(tail[0])?tail.shift():''
 const [type,start,end]=tail
 return openBook(v,pos,false,id,0,previous=>{
  if(previous?.last)visit??=previous
  cfg.mode=routeModes[modeKey]||'对照'
  if(!pos||!B[pos[0]])return
  if(id?['gloss','note','kaoyi'].includes(type):type===(cfg.mode==='白话'?'white':'text')){
   return hitAnchor({n:pos[0],type,id,start:Number(start),end:Number(end)})
  }
  // 没有检索范围的旧链接仍直接打开所给段、片或注。
  const b=B[pos[0]],white=cfg.mode==='白话'
  if(!b.x&&(pos[1]<0||pos[1]>=b.s.length))return [pos[0],0,0]
  const s=b.x?.[1]||(white?b.t:b.s[pos[1]]?.[1])
  return [pos[0],b.x?-1:white?0:pos[1],clamp(pos[2],0,Math.max(0,symbols(s||'')-1))]
 })
}
function markText(node,text,a,b){
 const chars=Array.from(text)
 a=Math.max(0,a);b=Math.min(chars.length,b)
 if(b<=a)return
 const mark=el('mark','cinnabar',chars.slice(a,b).join(''))
 node.replaceChildren(chars.slice(0,a).join(''),mark,chars.slice(b).join(''))
}
function markPiece(e,r){
 const {n,pos,last,id,start,end,type}=foundPlace
 if(n!==r.n||id||(type==='white')!==(cfg.mode==='白话'))return
 if(type==='white'){markText(e,r.v,start-r.o,end-r.o);return}
 if(r.j<pos[1]||r.j>last[1])return
 markText(e,r.v,pos[1]===r.j?pos[2]-r.o:0,last[1]===r.j?last[2]+1-r.o:r.len)
}
function markNote(id){
 if(foundPlace?.id!==id)return
 const {type,start,end}=foundPlace
 let offset=0
 for(const p of $$(type==='gloss'?'p:not(.original)':'p.original',panel)){
  const s=p.textContent
  markText(p,s,start-offset,end-offset)
  offset+=symbols(s)+2
 }
 const mark=$('mark',panel)
 if(mark)mark.scrollIntoView({block:'center'})
}
function scrollEdition(){
 const pos=cfg.mode==='白话'?translateAnchor('原文'):where.slice()
 if(foundPlace?.id&&foundPlace.type!=='gloss'&&foundPlace.id===B[pos[0]].s[pos[1]]?.[2])pos[2]=foundPlace.start
 const url=V===1?'scroll.html':'juan/'+String(V).padStart(3,'0')+'/index.html'
 return url+'#read/'+[V,...pos].join('/')
}
function sharePlace(id=''){
 const item=notes.get(id)
 const pos=item?[item.n,item.j,0]:where
 const [n,j]=pos,b=B[n],white=cfg.mode==='白话'
 const method=item?'point':Object.keys(routeModes).find(k=>routeModes[k]===cfg.mode)
 const parts=[V,...pos,method]
 if(item)parts.push(id)
 const matched=foundPlace?.n===n&&(item?foundPlace.id===id:!foundPlace.id&&!cmp(pos,foundPlace.pos)&&white===(foundPlace.type==='white'))
 if(matched)parts.push(foundPlace.type,foundPlace.start,foundPlace.end)
 const url=new URL(location.pathname,location.href)
 url.hash=parts.join('/')
 const y=atYear(n)
 const gloss=matched&&foundPlace.type==='gloss'
 // 胡注可能跨数页。分享当前页保留片内偏移，分享整条注文才打开注释面板。
 const notePart=item?.z||(!white&&b.s[j]?.[2]?b.s[j]:null)
 const description=bookLabel(V)+' · '+C.ji[1]+(notePart?' · 注 '+notePart[2]+(gloss?' 试译':''):white?' · 白话试译':'')
 const excerpt=notePart?notePart[gloss?3:cfg.lang]:b.x?.[white?1:cfg.lang]||(white?b.t:b.s.map(z=>z[2]?'':z[cfg.lang]).join(''))
 show('分享此处','share')
 const card=el('section','reference')
 const prefix=notePart||white||j<=0?0:b.s.slice(0,j).reduce((n,z)=>n+(z[2]?0:symbols(z[1])),0)
 const start=matched?foundPlace.start:prefix+pos[2]
 const offset=Math.max(0,start-(matched?12:0)),chars=Array.from(excerpt)
 const snippet=(offset?'…':'')+chars.slice(offset,offset+82).join('')+(chars.length>offset+82?'…':'')
 const quote=el('p','original',snippet)
 if(matched){
  const from=start-offset+(offset?1:0)
  markText(quote,snippet,from,from+foundPlace.end-start)
 }
 card.append(el('small','',description),quote,el('small','',period(y)+'　'+yearLabel(y[1])))
 const input=labelledInput('阅读链接','text')
 input.readOnly=true;input.value=url.href;input.onclick=()=>input.select()
 const status=el('small','hint',location.protocol==='file:'?'本地试读链接只适用于这台电脑。':'链接按原句或注号定位，换设备会重新分页。')
 status.setAttribute('role','status')
 const actions=el('div','sharing')
 actions.append(btn('复制链接',async()=>{
  try{await navigator.clipboard.writeText(url.href);status.textContent='链接已复制'}
  catch{input.select();status.textContent='已选中链接，请手动复制。'}
 },'action','copy'))
 if(navigator.share&&/^https?:$/.test(location.protocol)){
  actions.append(btn('系统分享',async()=>{
   try{await navigator.share({title:'通鉴书房 · '+description,url:url.href})}
   catch(e){if(e.name!=='AbortError')status.textContent='未能打开系统分享，可复制链接。'}
  },'sub','send'))
 }
 panel.append(card,input,actions,status)
}
$('#share').onclick=()=>sharePlace()

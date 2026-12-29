'use strict'
// 检索条件只保留在当前页面。收起抽屉时暂停读取，回来可在原位置继续查。
const openSearch=(()=>{
 const sources={all:'全部',text:'原文',note:'胡注',kaoyi:'考异',white:'白话',gloss:'注译'}
 const labels={...sources,kaoyi:'含考异',white:'白话试译'}
 const hints={all:'繁简通查，略去标点与空格',text:'含正文、史论和纪年',note:'全部原注，含《考异》',kaoyi:'查含“考异”的整条原注',white:'正文白话试译',gloss:'注文白话试译'}
 const all=catalog.slice(1).map((_,i)=>i+1)
 const empty=()=>({dynasty:'',king:'',since:'',until:'',first:'',last:''})
 let criteria=empty(),scope=0,fuzzy=false,type='all',draft='',session,top=0,view,controller,opening
 const history=[]
 const limited=()=>Object.values(criteria).some(Boolean)
 function cancel(){
  opening?.removeAttribute('aria-busy')
  opening=null
  controller?.abort()
  controller=null
  if(session)session.busy=false
 }
 function stash(){
  if(!view?.form.isConnected)return
  top=panel.scrollTop;cancel()
 }
 ui.addEventListener('close',()=>{if(!ui.open&&ui.dataset.view==='find')cancel()})
 ui.addEventListener('leavefind',stash)
 function remember(q){
  const old=history.indexOf(q)
  if(old!==-1)history.splice(old,1)
  history.unshift(q);history.length=Math.min(history.length,5)
 }
 function filters(){
  const grid=el('div','find-fields')
  const dynasty=el('select'),king=el('select')
  function field(name,input){
   const label=el('label','',name)
   input.setAttribute('aria-label',name)
   label.append(input);grid.append(label)
   return input
  }
  field('朝代',dynasty);field('帝号',king)
  dynasty.add(new Option('不限',''))
  for(const d of new Set(all.map(v=>catalog[v].d))){
   dynasty.add(new Option(({宋:'宋（刘宋）',齐:'齐（南齐）'})[d]||d,d))
  }
  dynasty.value=criteria.dynasty
  function emperors(){
   king.replaceChildren(new Option('不限',''))
   const names=new Set(all.filter(v=>!dynasty.value||catalog[v].d===dynasty.value).flatMap(v=>catalog[v].y.map(y=>y[2])))
   for(const name of names)king.add(new Option(name,name))
  }
  dynasty.onchange=emperors;emperors();king.value=criteria.king
  function range(name,key,hint){
   const fieldInput=field(name,labelledInput(hint,'text'))
   fieldInput.value=criteria[key];fieldInput.maxLength=7
   if(key==='first'||key==='last')fieldInput.inputMode='numeric'
   return fieldInput
  }
  const since=range('起年','since','前403'),until=range('止年','until','959')
  const first=range('起卷','first','1'),last=range('止卷','last','294')
  const controls=el('div','find-apply'),status=el('small','')
  status.setAttribute('role','alert')
  function apply(reset){
   const read=input=>input.value.trim().replace(/^公元/,'').replace(/年$/,'').replace(/^前/,'-')
   const c=reset?empty():{dynasty:dynasty.value,king:king.value,since:read(since),until:read(until),first:first.value.trim(),last:last.value.trim()}
   const valid=(s,min,max)=>!s||(/^-?\d+$/.test(s)&&+s>=min&&+s<=max&&+s!==0)
   if(!valid(c.since,-403,959)||!valid(c.until,-403,959)||+(c.since||-403)>+(c.until||959)){
    status.textContent='年份须在前403年至959年之间，起年不晚于止年。';return
   }
   if(!valid(c.first,1,294)||!valid(c.last,1,294)||+(c.first||1)>+(c.last||294)){
    status.textContent='请按顺序输入 1 至 294 的卷号。';return
   }
   criteria=c;scope=0;view.filters.hidden=true;view.toggle.setAttribute('aria-expanded','false')
   refresh()
  }
  controls.append(btn('清除筛选',()=>apply(true),'sub'),btn('应用筛选',()=>apply(false),'action'))
  grid.append(status,controls)
  grid.onkeydown=e=>{if(e.key==='Enter'&&e.target.matches('input')&&!e.isComposing){e.preventDefault();apply(false)}}
  return {grid,apply}
 }
 function sourceFilter(){
  const c=criteria
  const yearOK=y=>(!c.king||y[2]===c.king)&&(!c.since||y[1]>=+c.since)&&(!c.until||y[1]<=+c.until)
  const volumes=scope?[scope]:all.filter(v=>(!c.dynasty||catalog[v].d===c.dynasty)&&(!c.first||v>=+c.first)&&(!c.last||v<=+c.last)&&catalog[v].y.some(yearOK))
  return {volumes,accept:(v,n)=>yearOK(yearOf(v,n))}
 }
 function details(){
  const c=criteria,year=s=>s?yearLabel(+s):''
  return [c.dynasty&&c.dynasty+'纪',c.king,
   (c.since||c.until)&&(year(c.since)||'前403年')+'至'+(year(c.until)||'959年'),
   (c.first||c.last)&&'卷 '+(c.first||1)+'–'+(c.last||294)].filter(Boolean).join(' · ')
 }
 function controls(){
  const {local,rules,toggle,filters,groups,meta,clear,q}=view
  if(scope&&!session)scope=V
  clear.hidden=!q.value
  local.setAttribute('aria-pressed',!!scope);local.textContent=scope?'仅卷 '+scope:'仅本卷'
  rules.setAttribute('aria-pressed',fuzzy)
  rules.textContent='模糊匹配'
  rules.title=fuzzy?'按字序，相邻字间最多隔六字。点此切换精准':'连续匹配。点此切换模糊'
  toggle.classList.toggle('selected',limited())
  toggle.setAttribute('aria-expanded',!filters.hidden)
  for(const b of groups.children)b.setAttribute('aria-pressed',b.dataset.source===type)
  meta.replaceChildren()
  if(limited())meta.append(btn(details(),()=>{criteria=empty();filters.hidden=true;refresh()},'filter-summary','close'))
  meta.append(el('small','',fuzzy?'按字序匹配，相邻字间最多隔六字':hints[type]))
 }
 function choose(query){
  draft=query;view.q.value=query
  refresh()
 }
 async function launch(hit,row){
  if(opening===row)return
  stash()
  if(session)paint()
  opening=row
  row.setAttribute('aria-busy','true')
  $('.read-error',view.body)?.remove()
  try{await fetchVolume(hit.v)}
  catch{
   if(opening!==row)return
   cancel()
   const error=el('small','read-error','卷 '+hit.v+' 未能读取，请联网后再点此条。')
   error.setAttribute('role','alert')
   row.after(error)
   return
  }
  if(opening!==row||!row.isConnected||!ui.open){
   if(Math.abs(hit.v-V)>1&&opening===null)delete books[hit.v]
   return
  }
  cancel()
  readResult(hit)
 }
 function landing(){
  const {body}=view
  body.replaceChildren()
  if(history.length){
   const row=el('div','recent-queries'),clear=btn('清空',()=>{history.length=0;landing()},'')
   row.append(el('small','','最近查过'),clear)
   const list=el('div','recent-list')
   for(const q of history)list.append(btn(q,()=>choose(q)))
   body.append(row,list)
  }
  const intro=el('section','topic-title')
  intro.append(el('h3','','循事寻文'),el('small','','选一则史事，翻到相关原文'))
  body.append(intro)
  const topics=el('div','topic-list')
  for(const t of findTopics){
   const row=btn('',()=>launch({...t,type:'text'},row))
   row.append(el('span','',t.name),el('small','',bookLabel(t.v)))
   topics.append(row)
  }
  body.append(topics)
 }
 function resultRow(hit){
  const {v,n,id,snippet,from,to,type}=hit
  const y=yearOf(v,n)
  const row=btn('',()=>launch(hit,row),'find-hit')
  const head=el('span','hit-meta')
  head.append(el('b','',labels[type]+(id?' '+id:'')),el('span','',bookLabel(v)+' · '+catalog[v].ji[1]),
   el('span','',n<catalog[v].a?'卷首':yearLabel(y[1])))
  const quote=el('span','hit-quote')
  markText(quote,snippet,from,to)
  row.append(head,quote)
  row.title=period(y)
  return row
 }
 function paint(reset=false){
  if(!session||!view.body.isConnected)return
  const {body}=view,s=session
  if(reset){
   body.replaceChildren()
   if(s.topic){
    const t=s.topic,row=btn('',()=>launch({...t,type:'text'},row),'topic-hit')
    row.append(el('small','','主题推荐　·　'+t.name+'　'+bookLabel(t.v)),el('span','',t.quote))
    body.append(row)
   }
   const status=el('div','found-summary')
   status.setAttribute('role','status')
   status.append(el('strong'),el('span'),btn('',()=>{
    if(s.busy){cancel();paint()}
    else scan(s,'all')
   },'pause'))
   body.append(status,el('div','found-items'),el('div','found-more'))
  }
  const status=$('.found-summary',body),items=$('.found-items',body),more=$('.found-more',body)
  const remains=s.todo?.length||0
  const complete=!s.busy&&!remains&&!s.failed.length&&!s.error&&!!s.todo
  const title=(complete?'共 ':'已找到 ')+s.total.toLocaleString('zh-CN')+' 条'
  // 进度变化时保留按钮节点，避免在手指按下、抬起之间移除触控目标。
  const [counter,progress,pause]=status.children
  counter.textContent=s.todo?title:'正在查找相关卷次…'
  progress.textContent=s.busy&&s.todo?'查阅中　'+s.done+' / '+s.count+' 卷':
   remains?'另有 '+remains+' 卷待查':complete?(type==='all'?'原文与试译分开计数':'每段或每条注计一次'):''
  pause.hidden=!s.busy&&!remains
  const action=s.busy?'暂停':remains?'查完':''
  if(pause.textContent!==action)pause.textContent=action
  const frag=document.createDocumentFragment()
  for(let i=items.childElementCount;i<Math.min(s.shown,s.hits.length);i++)frag.append(resultRow(s.hits[i]))
  items.append(frag)
  const hasMore=items.childElementCount<s.hits.length
  if(s.busy&&more.dataset.busy==='true'&&Boolean(more.childElementCount)===hasMore)return
  more.dataset.busy=String(s.busy)
  more.replaceChildren()
  if(s.error||(!s.todo&&!s.busy)){
   more.append(el('small','',s.error||'检索已暂停。'),btn('重新检索',refresh,'sub'))
   return
  }
  if(complete&&!s.total)more.append(el('p','',s.topic?'没有命中的条目，可从上方主题读起。':'未找到相关条目。可缩短检索词或放宽筛选条件。'))
  if(s.failed.length&&!s.busy){
   more.append(el('small','','卷 '+s.failed.slice(0,6).join('、')+(s.failed.length>6?' 等':'')+' 未能读取，结果不完整。'),
    btn('重试缺卷',()=>scan(s,'retry'),'sub'))
  }
  if(hasMore){
   more.append(btn('再看 30 条',()=>{s.shown+=30;paint()},'more-hits','down'))
  }
  if(!s.busy&&remains){
   more.append(btn('继续查 '+Math.min(remains,30)+' 卷',()=>scan(s,'batch'),'more-hits'))
   if(remains>30)more.append(btn('查完剩余卷次',()=>scan(s,'all'),'sub'))
  }
  if(!s.busy&&s.total>s.hits.length)more.append(el('small','','最多列出前 3,000 条。可按年份或卷次缩小范围。'))
 }
 async function scan(s,kind='first'){
  if(s.busy||s!==session)return
  s.busy=true
  controller=new AbortController()
  const {signal}=controller
  const params={...s.params,signal}
  paint()
  try{
   if(!s.todo){
    const candidates=await FindEngine.candidates(params)
    if(signal.aborted)return
    s.todo=candidates;s.count=candidates.length
   }
   const retry=kind==='retry'
   let remaining=retry?s.failed.length:kind==='all'?s.todo.length:Math.min(30,s.todo.length)
   const queue=retry?s.failed.slice():s.todo
   // 每轮只合并已完成的批次，暂停和重新检索都不会漏卷或重复计数。
   while(remaining>0){
    const volumes=queue.slice(0,Math.min(remaining,4))
    const r=await FindEngine.search({...params,prepared:true,volumes})
    if(signal.aborted)return
    if(retry)s.failed=s.failed.filter(v=>!volumes.includes(v))
    else s.done+=volumes.length
    queue.splice(0,volumes.length);remaining-=volumes.length
    s.failed.push(...r.failed);s.total+=r.total
    s.hits.push(...r.hits.slice(0,Math.max(0,3000-s.hits.length)))
    paint()
    if(kind==='first'&&s.hits.length>=s.shown)break
   }
   if(retry){
    s.hits.sort((a,b)=>a.v-b.v||a.n-b.n)
    $('.found-items',view.body).replaceChildren()
   }
  }catch(e){
   if(!signal.aborted)s.error='检索未完成，请重新检索。'
  }finally{
   if(!signal.aborted){controller=null;s.busy=false;paint()}
  }
 }
 function refresh(){
  const {body,q,filters}=view
  if(!filters.hidden){view.apply(false);return}
  cancel();session=null;top=0;panel.scrollTop=0
  filters.hidden=true
  controls()
  const term=draft.trim()
  if(!term){landing();return}
  const key=FindEngine.normalize(term)
  if(!key){body.replaceChildren(el('p','query-error','请输入文字或数字，检索会略去标点和空格。'));return}
  const {volumes,accept}=sourceFilter()
  if(!volumes.length){body.replaceChildren(el('p','query-error','筛选条件没有对应卷次，请调整范围。'));return}
  const types=type==='all'?['text','note','white','gloss']:[type]
  const topic=types.includes('text')&&findTopics.find(t=>volumes.includes(t.v)&&accept(t.v,t.n)&&[t.name,...t.aliases].some(a=>FindEngine.normalize(a)===key))
  q.blur();remember(term)
  session={params:{q:term,fuzzy,volumes,types,accept},topic,done:0,shown:30,total:0,hits:[],failed:[]}
  paint(true);scan(session)
 }
 function open(word){
  if(!B)return
  if(word){draft=word;criteria=empty();type='all';fuzzy=false;scope=0;session=null;top=0}
  show('全书检索','find')
  const form=el('form','find-form'),line=el('div','find-query')
  const q=labelledInput('输入人名、史事或原句')
  q.id='find-query';q.maxLength=80;q.value=draft;q.enterKeyHint='search'
  q.onkeydown=null
  const submit=btn('检索',null,'action');submit.type='submit'
  const clear=btn('',()=>{choose('');q.focus()},'find-clear','close')
  clear.setAttribute('aria-label','清空检索词')
  line.append(q,clear,submit)
  const groups=el('div','find-groups')
  groups.setAttribute('role','group');groups.setAttribute('aria-label','检索内容')
  for(const [code,name]of Object.entries(sources)){
   const b=btn(name,()=>{if(code!==type){type=code;refresh()}})
   b.dataset.source=code;groups.append(b)
  }
  const settings=el('div','find-settings')
  const local=btn('本卷',()=>{scope=scope?0:V;criteria=empty();view.filters.hidden=true;refresh()})
  local.title='只检索当前卷'
  const rules=btn('精准',()=>{fuzzy=!fuzzy;refresh()})
  const toggle=btn('筛选',()=>{
   if(view.filters.hidden){
    const {grid,apply}=filters()
    view.filters.replaceWith(grid);view.filters=grid;view.apply=apply
    panel.scrollTop=0
   }else view.filters.hidden=true
   controls()
  },'','filter')
  const meta=el('div','find-meta'),fields=el('div','find-fields')
  fields.hidden=true
  settings.append(local,rules,toggle)
  const body=el('section','find-body')
  view={form,q,local,rules,toggle,filters:fields,groups,meta,body,clear}
  form.append(line,groups)
  const tools=el('div','find-options')
  tools.append(settings,meta)
  panel.append(form,tools,fields,body)
  form.onsubmit=e=>{e.preventDefault();draft=q.value;refresh()}
  q.oninput=()=>{
   draft=q.value;clear.hidden=!draft
   if(session||opening||$('.query-error',body)){cancel();session=null;controls();landing()}
   panel.scrollTop=0;top=0
  }
  controls()
  if(word)refresh()
  else if(session){paint(true);panel.scrollTop=top}
  else{
   landing()
   if(!matchMedia('(pointer:coarse)').matches)q.focus({preventScroll:true})
  }
 }
 $('#find').onclick=()=>open()
 panel.addEventListener('scroll',()=>{if(ui.dataset.view==='find'&&ui.open)top=panel.scrollTop})
 return open
})()

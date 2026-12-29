// Lazy dictionary. No network request unless the reader explicitly opens a link.
let looking=false,dictLoad
function loadLex(){
 if(!dictLoad)dictLoad=new Promise((ok,fail)=>{
  const tag=el('script');tag.src='lookup-data.js'+resourceVersion;tag.onload=ok;tag.onerror=()=>{dictLoad=null;fail()};document.head.append(tag)
 })
 return dictLoad
}
async function previewVolume(v){
 const data=await fetchVolume(v)
 if(v!==V&&Math.abs(v-V)>1)delete books[v]
 return data
}
function setLookup(active){
 looking=active;$('#lookup').classList.toggle('on',active);$('#lookup').setAttribute('aria-pressed',active)
 document.body.classList.toggle('lookup',active)
 if(active){loadLex().catch(()=>{});toast('点一个字，或划选词语查阅。再点「查字」退出')}
}
$('#lookup').onclick=()=>setLookup(!looking)
async function define(word,n=null){
 word=Array.from(word.trim()).slice(0,12).join('')
 if(!word||!/^\p{Script=Han}+$/u.test(word)){toast('请选取汉字');return}
 show('查字 · 音义')
 const q=el('input'),results=el('div')
 q.placeholder='输入字词查询';q.value=word;q.type='search';q.enterKeyHint='search';q.autocomplete='off'
 q.setAttribute('aria-label','查询字词')
 const form=el('form','query'),go=btn('查询',null,'action')
 const error=el('div','query-error')
 error.setAttribute('role','status')
 go.type='submit';form.append(q,go);panel.append(form,error,results)
 q.oninput=()=>{error.textContent='';q.removeAttribute('aria-invalid')}
 form.onsubmit=e=>{
  e.preventDefault()
  const value=q.value.trim()
  if(!/^\p{Script=Han}{1,12}$/u.test(value)){
   error.textContent='请输入 1 到 12 个汉字'
   q.setAttribute('aria-invalid','true');q.focus();return
  }
  q.blur();define(value,n)
 }
 try{await loadLex()}catch{results.textContent='字库未能读取，请确认已完整解压。';return}
 if(!results.isConnected)return
 const chars=Array.from(word)
 const [p,f,strokes,meaning]=Object.hasOwn(window.lex,word)?window.lex[word]:[]
 const top=el('div','character')
 if(chars.length===1){
  top.append(el('span','glyph',word),el('div','sound',p||'本地字库未收读音'))
  results.append(top,el('small','meta',('U+'+word.codePointAt(0).toString(16).toUpperCase())+(strokes?'　'+strokes+' 画':'')))
  if(window.brief[word])results.append(el('p','',window.brief[word]))
  if(f)results.append(el('p','','反切　'+f))
  if(meaning){
   const detail=el('details')
   detail.append(el('summary','','英释 · Unihan'),el('p','',meaning));results.append(detail)
  }
 }else{
  if(window.brief[word])results.append(el('p','',window.brief[word]))
  results.append(el('h3','','逐字查看'))
  for(const c of new Set(chars))results.append(btn(c+'　'+(window.lex[c]?.[0]||'未收录'),()=>define(c,n)))
 }
 const local=(B[n]?.s||[]).filter(z=>z[2]&&z[cfg.lang].includes(word))
 if(local.length)results.append(el('h3','','本段相关注文'))
 for(const z of local)results.append(btn('注'+z[2]+'　'+Array.from(z[cfg.lang]).slice(0,42).join(''),()=>note(z[2]),'row'))
 const hits=Object.hasOwn(window.gloss,word)?window.gloss[word]:[]
 if(hits.length)results.append(el('h3','','胡注摘句 · 点开核对上下文'))
 for(const [t,v,n,id]of hits){
  const excerpt=btn(word+'，'+t+'　〔卷'+v+' · 注'+id+'〕',async e=>{
   const row=e.currentTarget
   if(row.nextElementSibling?.classList.contains('excerpt')){row.nextElementSibling.remove();row.setAttribute('aria-expanded','false');return}
   try{
    const src=books[v]||await previewVolume(v)
    const z=src[n].s.find(z=>z[2]===id)
    if(!row.isConnected||row.nextElementSibling?.classList.contains('excerpt'))return
    const detail=el('section','excerpt');detail.append(el('p','original',z[cfg.lang]),btn('前往卷'+v+' · 注'+id,()=>{setLookup(false);openBook(v,[n,0,0],false,id)}));row.after(detail)
    row.setAttribute('aria-expanded','true')
    if(detail.getBoundingClientRect().top>panel.getBoundingClientRect().bottom-76)row.scrollIntoView({block:'start',behavior:motionAllowed()?'smooth':'instant'})
   }catch{row.textContent='本卷预览读取失败，点此重试'}
  },'row')
  excerpt.setAttribute('aria-expanded','false');results.append(excerpt)
 }
 results.append(el('p','',hits.length?'摘句供比对，需结合原段判断字义。':'本地胡注摘句中没有匹配项。'))
 results.append(btn('全书检索「'+word+'」',()=>openSearch(word),'row','search'))
 const a=el('a','row','在汉典查「'+word+'」 ↗')
 a.href='https://www.zdic.net/hans/'+encodeURIComponent(word);a.target='_blank';a.rel='noopener noreferrer'
 results.append(a,el('small','','本地音读、反切与英释来自 Unihan 17.0。读音按字列出，未按文意定音。仅点击外链时将查询词交给汉典。'))
}
function atPoint(e){
 const x=e.clientX,y=e.clientY
 const point=document.caretPositionFromPoint?.(x,y)||document.caretRangeFromPoint?.(x,y)
 const node=point?.offsetNode||point?.startContainer
 if(!node||node.nodeType!==3||!e.target.contains(node))return ''
 const r=document.createRange()
 let off=0
 for(const c of node.data){
  r.setStart(node,off);off+=c.length;r.setEnd(node,off)
  const b=r.getBoundingClientRect()
  if(x>=b.left&&x<=b.right&&y>=b.top&&y<=b.bottom)return c
 }
 return ''
}
function selected(){
 const s=getSelection()
 return !s.isCollapsed&&$('#book').contains(s.anchorNode)&&$('#book').contains(s.focusNode)?s.toString().replace(/\s+/g,''):''
}
$('#book').addEventListener('click',e=>{
 const text=selected()
 if(!looking&&!text)return
 if(!e.target.closest('.piece,.passage')||e.target.closest('.mark,.ref'))return
 e.preventDefault();e.stopImmediatePropagation()
 const word=text||atPoint(e)
 if(word){getSelection().removeAllRanges();define(word,Number(e.target.closest('[data-n]')?.dataset.n))}
},true)
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!ui.open)setLookup(false)})

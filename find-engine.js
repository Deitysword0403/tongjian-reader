'use strict'
// 分片仅保存“这个字或连续两字出现在哪些卷”。命中、摘句和位置一律在读者实际
// 看到的卷稿中复核，避免另存一套可能与书页不同步的译注文本。
const FindEngine=(()=>{
 const ignored=/[\s\p{P}]/u
 const width=0x110000
 const bucket=k=>k<width?'u'+k%8:'b'+k%127
 const pair=(a,b)=>a*width+b
 const makeNormalizer=([keys,values])=>{
  const map=new Map(),to=Array.from(values)
  Array.from(keys).forEach((c,i)=>map.set(c,to[i]))
  // 对应表只含汉字。每个字映成一个码点，不改变标点以外的偏移。
  const aliases=new RegExp('['+keys+'A-Z]','gu')
  return text=>text.replace(/[\s\p{P}]/gu,'').replace(aliases,c=>map.get(c)||c.toLowerCase())
 }
 function entries(b,emit){
  const source=b.x?b.x[1]:b.s.map(z=>z[2]?'':z[1]).join('')
  if(source)emit('text','',source)
  if(b.t)emit('white','',b.t)
  for(const z of b.s)if(z[2]){
   emit(/考[异異]/.test(z[1])?'kaoyi':'note',z[2],z[1])
   if(z[3])emit('gloss',z[2],z[3])
  }
 }
 // HTTP 检索直接读 JSON 赋值的右侧，不执行脚本、不把其他卷常驻在阅读器里。
 function parseBook(source,v){
  const prefix='books['+v+']='
  const start=source.indexOf(prefix)
  if(start<0)throw Error('卷号不符')
  return JSON.parse(source.slice(start+prefix.length,source.lastIndexOf(']')+1))
 }
 if(typeof module!=='undefined'&&module.exports){
  module.exports={bucket,pair,makeNormalizer,entries,parseBook}
  return
 }
 const normalize=makeNormalizer(findAliases)
 const loaded=new Map(),loading=new Map()
 const check=signal=>{if(signal?.aborted)throw new DOMException('已取消检索','AbortError')}
 // 索引及 file: 卷脚本可能同时被其他检索或阅读器等待。只取消当前等待者。
 function wait(task,signal){
  if(!signal)return task
  return new Promise((resolve,reject)=>{
   const abort=()=>reject(new DOMException('已取消检索','AbortError'))
   signal.addEventListener('abort',abort,{once:true})
   task.then(resolve,reject).finally(()=>signal.removeEventListener('abort',abort))
  })
 }
 function install(name,source){
  if(!loading.has(name))return
  loaded.set(name,atob(source))
  if(loaded.size>12)loaded.delete(loaded.keys().next().value)
 }
 function load(name){
  if(loaded.has(name))return Promise.resolve(loaded.get(name))
  if(loading.has(name))return loading.get(name)
  // 使用脚本分片以支持直接双击 index.html。并发查询共享尚未完成的请求。
  const script=document.createElement('script')
  const pending=new Promise(resolve=>{
   const finish=()=>{
    clearTimeout(timer)
    script.onload=script.onerror=null
    script.remove()
    loading.delete(name)
    resolve(loaded.get(name))
   }
   const timer=setTimeout(finish,15000)
   script.onload=script.onerror=finish
   script.src='data/find/'+name+'.js'+resourceVersion
  })
  loading.set(name,pending)
  document.head.append(script)
  return pending
 }
 // 按字码排序的差分流：[字码差, 卷数, 卷号差…]。字码对可能超过 32 位。
 function posting(data,target){
  let p=0,k=0
  function read(){
   let result=0,factor=1,byte
   do{
    byte=data.charCodeAt(p++)
    result+=(byte&127)*factor
    factor*=128
   }while(byte&128)
   return result
  }
  while(p<data.length){
   k+=read()
   const count=read()
   if(k>target)break
   if(k<target){
    for(let i=0;i<count;i++)while(data.charCodeAt(p++)&128){}
    continue
   }
   const result=new Set()
   let v=0
   for(let i=0;i<count;i++)result.add(v+=read())
   return result
  }
  return new Set()
 }
 async function candidates({q,fuzzy,volumes,signal}){
  check(signal)
  const codes=Array.from(normalize(q),c=>c.codePointAt(0))
  if(!codes.length)return []
  if(volumes.length<=3||volumes.every(v=>books[v]))return volumes
  // 长句取首、中、尾三处求交集，减少冷启动请求。模糊检索不要求字相邻。
  const keys=fuzzy||codes.length===1?codes:codes.slice(1).map((c,i)=>pair(codes[i],c))
  const samples=new Set([keys[0],keys[keys.length>>1],keys.at(-1)])
  const sets=await Promise.all([...samples].map(async k=>{
   const data=await wait(load(bucket(k)),signal)
   check(signal)
   return data?posting(data,k):null
  }))
  // 离线或某个分片不可用，退回检查候选卷的原稿，不把缺索引当作零命中。
  return volumes.filter(v=>sets.every(s=>!s||s.has(v)))
 }
 function matcher(needle,fuzzy){
  const chars=Array.from(needle),indices=new Map()
  if(fuzzy)chars.forEach((c,i)=>{
   if(!indices.has(c))indices.set(c,[])
   indices.get(c).unshift(i)
  })
  return text=>{
   const s=normalize(text),index=s.indexOf(needle)
   if(index!==-1){
    const start=Array.from(s.slice(0,index)).length
    return [start,start+chars.length]
   }
   if(!fuzzy||chars.length<2||!s.includes(chars[0])||!s.includes(chars.at(-1)))return
   // 为每个匹配前缀保留最晚的结束位置。反向更新，防止重复字复用同一位置。
   const last=[],start=[]
   let i=0
   for(const c of s){
    const positions=indices.get(c)
    if(positions)for(const j of positions){
     if(j&&!(i-last[j-1]<=7))continue
     last[j]=i
     start[j]=j?start[j-1]:i
     if(j===chars.length-1)return [start[j],i+1]
    }
    i++
   }
  }
 }
 function excerpt(text,[begin,stop]){
  const chars=Array.from(text)
  let start=0,end=0,seen=0
  for(let i=0;i<chars.length;i++){
   if(ignored.test(chars[i]))continue
   if(seen===begin)start=i
   if(++seen===stop){end=i+1;break}
  }
  const left=Math.max(0,start-17),right=Math.min(chars.length,end+26)
  const from=start-left+(left?1:0)
  const snippet=(left?'…':'')+chars.slice(left,right).join('')+(right<chars.length?'…':'')
  return {start,end,snippet,from,to:from+end-start}
 }
 async function volume(v,signal){
  if(books[v])return books[v]
  if(location.protocol==='file:'){
   return wait(fetchVolume(v).then(data=>{
    if(Math.abs(v-V)>1)delete books[v]
    return data
   }),signal)
  }
  const response=await fetch('book/'+v+'.js'+resourceVersion,{signal})
  if(!response.ok)throw Error('卷文件读取失败')
  return parseBook(await response.text(),v)
 }
 async function search({q,fuzzy=false,types,volumes,signal,onProgress,accept,prepared=false}){
  check(signal)
  const needle=normalize(q),hits=[],failed=[]
  let total=0,done=0
  if(!needle)return {hits,total,failed}
  const match=matcher(needle,fuzzy)
  const selected=new Set(types)
  if(selected.has('note'))selected.add('kaoyi')
  const source=prepared?volumes:await candidates({q,fuzzy,volumes,signal})
  const count=source.length
  const maxHits=3000
  for(let i=0;i<count;i+=4){
   check(signal)
   const batch=source.slice(i,i+4)
   const files=await Promise.allSettled(batch.map(v=>volume(v,signal)))
   for(let j=0;j<batch.length;j++){
    check(signal)
    const v=batch[j],file=files[j]
    done++
    if(file.status==='rejected'){failed.push(v);continue}
    const blocks=paginate.forReading(file.value)
    blocks.forEach((b,n)=>{
     if(accept&&!accept(v,n))return
     entries(b,(type,id,text)=>{
      if(!selected.has(type))return
      const span=match(text)
      if(!span)return
      total++
      if(hits.length<maxHits)hits.push({v,n,type,id,...excerpt(text,span)})
     })
    })
    if(done<count)await new Promise(resolve=>setTimeout(resolve,0))
   }
   check(signal)
   onProgress?.({done,count,hits:hits.slice(),total,failed:failed.slice()})
  }
  check(signal)
  return {hits,total,failed}
 }
 return Object.freeze({normalize,candidates,search,install})
})()

'use strict'
// 段、片段和码点偏移用于换字号后定位。版心里大字占一格，夹注每格最多右二左二。
const blockedStart = /^[。，、；：！？︰﹖﹗）】》〉」』〕］﹞…⋯—”’％,.!?;:%)\]﹂﹄‧·]$/u
const blockedEnd = /^[（【《〈「『〔［“‘(\[﹁﹃﹝]$/u
function canBreak(a,i){
 if(!i||i>=a.length)return true
 return !blockedEnd.test(a[i-1])&&!blockedStart.test(a[i])&&a[i]!=='\ufffc'
}
function take(a,offset,space){
 let end=Math.min(a.length,offset+space)
 while(end>offset&&!canBreak(a,end))--end
 return end-offset
}
// 同一夹注先读右行再读左行。尽可能整段安放短注，长注兼顾栏脚和中缝的避头尾。
function interlinear(a,o,room,rows,reserve=0){
 const left=a.length-o,cap=room*2
 if(room<rows&&left>cap*2&&(left<=Math.min(14,rows*4)||room===1||a[o]==='《'&&cap<8))return null
 const max=Math.min(left,cap*2)
 let best=null,min=Infinity
 for(let n=max;n>Math.max(0,max-9);n--){
  if(!canBreak(a,o+n))continue
  const limit=n===left?cap-reserve*2:cap
  if(limit<1)continue
  if(n===1&&left===1)return [1,1]
  const mid=Math.ceil(n/2)
  for(let r=Math.max(1,n-limit,mid-3);r<=Math.min(n-1,limit,mid+3);r++){
   const l=n-r
   if(!canBreak(a,o+r))continue
   const diff=Math.abs(r-l)
   // 单字标点不能掉到左行行首；留下一两字到下一栏也要尽量避免。
   const tail=left-n
   const score=(max-n)*4 + diff*1.7 + (l>r?1:0) +
    (tail&&tail<=3?13:0) + (left<=cap*2&&tail?12:0) -
    (/[。，、；：！？︰]/.test(a[o+r-1])?1.3:0) + (n===r+1&&r>2?2:0)
   if(score<min){min=score;best=[r,n]}
  }
  // “同。”、“「蝕」。”等无合法分行点的极短注单排居中，不能把句号拆到左行。
  if(!best&&n===left&&n<=limit)return [n,n]
  if(best&&n<max-3)break
 }
 if(best)return best
 if(room!==rows)return null
 // 原书有极少数单个符号的注文，仍须照排。
 return [Math.ceil(max/2),max]
}
function paginate(blocks,start,mode,lang,columns,rows){
 const pages=[],lines=[],white=mode==='白话',inline=mode==='胡注',bare=mode==='原文'
 let col,used=0
 function next(){
  col=[];lines.push(col);used=0
 }
 function put(n,j,o,v,kind,h,len){
  col.push({n,j,o,v,kind,h,start:used,len});used+=len
 }
 function small(n,j,h,a,reserve){
  for(let o=0;o<a.length;){
   if(!col||used===rows)next()
   const cut=interlinear(a,o,rows-used,rows,reserve)
   if(!cut){next();continue}
   const [r,num]=cut
   put(n,j,o,[a.slice(o,o+r).join(''),a.slice(o+r,o+num).join('')],'small',h,Math.ceil(Math.max(r,num-r)/2))
   o+=num
   if(o<a.length)next()
  }
 }
 // 连续的大字与注号共同量行，避免栏首出现孤立的注号或句读。
 let runs=[],glyphs=[]
 function add(n,j,text,kind,h){
  if(!text)return
  runs.push({from:glyphs.length,n,j,kind,h})
  if(kind==='mark')glyphs.push('\ufffc')
  else for(const c of text)glyphs.push(c)
 }
 function flush(follow){
  let ri=0
  for(let o=0;o<glyphs.length;){
   if(!col||used===rows)next()
   let len=take(glyphs,o,rows-used)
   if(follow&&o+len===glyphs.length&&(blockedEnd.test(glyphs.at(-1))||blockedStart.test(follow[0]))){
    let room=rows-used-len
    while(room<rows-used&&(room===0||!interlinear(follow,0,room,rows)))room++
    len=take(glyphs,o,rows-used-room)
   }
   if(!len&&col.length){next();continue}
   // 卷十五有连续七个注号。矮屏上只压缩这组注号，原文仍占整格。
   let dense=0
   if(!len){
    len=Math.min(glyphs.length-o,rows-used)
    let end=o+len
    while(glyphs[end]==='\ufffc')end++
    const count=end-o-len
    let first=end
    while(first>o&&glyphs[first-1]==='\ufffc')first--
    if(count>0&&count*2<=end-first){dense=count*2;len+=count}
   }
   const end=o+len
   while(o<end){
    const r=runs[ri],limit=runs[ri+1]?.from??glyphs.length
    const stop=Math.min(limit,end)
    const pack=r.h&&dense>0
    put(r.n,r.j,o-r.from,r.h||glyphs.slice(o,stop).join(''),r.kind,r.h,pack?.5:stop-o)
    if(pack)dense--
    o=stop
    if(o===limit)ri++
   }
   if(o<glyphs.length)next()
  }
  runs=[];glyphs=[]
 }
 for(let n=start;n<blocks.length;n++){
  const {x,k,s,t}=blocks[n]
  // 少数底本段落从上一句的补注起头。按底本顺序紧接前句，避免注号独占新栏栏首。
  const joined=n>start&&s[0]?.[2]&&/[、，：；]$/.test(blocks[n-1].s.at(-1)?.[lang]||'')
  const isStart=x|| (!joined&&(white?t:s.some(z=>!z[2])))
  if(isStart){
   flush()
   next()
  }
  if(x){add(n,-1,x[white?1:lang],k,'');continue}
  if(white){
   if(t){if(isStart)used=rows>=9?2:1;add(n,0,t,'prose','')}
   continue
  }
  for(let j=0;j<s.length;j++){
   const z=s[j],h=z[2]
   if(!h)add(n,j,z[lang],z[4]?'lead':k,'')
   else if(inline){
    const a=Array.from(z[lang])
    flush(a)
    // 夹注后原有的句读仍属于前文，给它留出大字位。
    let reserve=0
    const text=s[j+1]&&!s[j+1][2]?s[j+1][lang]:''
    while(reserve<text.length&&blockedStart.test(text[reserve]))reserve++
    small(n,j,h,a,Math.min(reserve,rows-1))
   }
   else if(!bare)add(n,j,h,'mark',h)
  }
 }
 flush()
 // 先分栏，再按实际栏数把帝号、年号及首栏正文尽量排在同一面。
 const heading=i=>['king','year'].includes(lines[i]?.[0]?.kind)
 for(let i=0;i<lines.length;){
  let end=Math.min(i+columns,lines.length)
  if(end<lines.length&&columns>1&&heading(end-1)){
   let from=end-1
   while(from>i&&heading(from-1))from--
   if(from>i)end=from
   else{
    // 横屏或大字号下整个帝号连年号超过一面，优先在两个标题之间换页。
    for(let j=end-1;j>i;j--)if(lines[j][0].n!==lines[j-1][0].n){end=j;break}
   }
  }
  pages.push(lines.slice(i,end));i=end
 }
 return pages
}
// 在显示时补足早期卷次单列的史论署名，不改动底本或验收稿。
paginate.forReading = blocks => blocks.map(b => {
 const lead=b.s[0]
 // 旧译稿里年号下单独的反切被误当成史论署名，保留其注号、原注和注译。
 if(!b.x&&b.t==='司马光说，'&&b.s.length===1&&lead[2]&&/^(观，古玩|载，[子祖]亥)翻。$/.test(lead[1]))
   return {...b,t:''}
 // 卷十七“远方之所四面而内望也”，只修正这句混入外文的试译。
 if(b.t.includes('远方从四方所瞩目 inward看的')&&b.s.some(z=>!z[2]&&z[1].includes('远方之所四面而内望也')))
   return {...b,t:b.t.replace('是下面的百姓所仰望仿效的、远方从四方所瞩目 inward看的','是百姓仰望和效法的榜样，也为四方远地的人们所瞩目')}
 if(lead?.[4] && /^臣光曰/.test(lead[1]) && b.t && !b.t.slice(0,10).includes('光'))
   return {...b,t:'司马光评论说，'+b.t}
 return b
})
if(typeof module!=='undefined')module.exports=paginate

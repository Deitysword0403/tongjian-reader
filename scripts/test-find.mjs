#!/usr/bin/env node
import assert from 'node:assert/strict'
import fs from 'node:fs'
import vm from 'node:vm'
import { createRequire } from 'node:module'
import paginate from '../engine.js'

const {parseBook} = createRequire(import.meta.url)('../find-engine.js')
const read = file => fs.readFileSync(new URL('../'+file,import.meta.url),'utf8')
const all = Array.from({length:294},(_,i) => i+1)
const types = ['text','note','kaoyi','white','gloss']
const books = {}
const requests = []
const failures = new Set()
const load = v => parseBook(read('book/'+v+'.js'),v)

// Simulate both transport paths. The index chunks run as classic scripts so
// the test also covers the exact browser-facing globals emitted by the build.
const context = vm.createContext({
  books, paginate, V:1, resourceVersion:'?v=test', DOMException, atob, setTimeout, clearTimeout,
  location:{protocol:'https:'},
  document:{
    createElement:() => ({remove(){}}),
    head:{append(e){
      requests.push(e.src)
      if(failures.has('shards'))return e.onerror()
      vm.runInContext(read(e.src),context)
      e.onload()
    }}
  },
  fetch:async (file,{signal}) => {
    requests.push(file)
    signal?.throwIfAborted()
    if(failures.has(file))return {ok:false}
    return {ok:true,text:async () => read(file)}
  },
  fetchVolume:async v => books[v]=load(v)
})
for (const file of ['data/find/fold.js','find-engine.js']) vm.runInContext(read(file),context,{filename:file})
const engine = vm.runInContext('FindEngine',context)
const kings = vm.runInContext('findKings',context)
const catalog = vm.runInNewContext(read('catalog.js')+'\ncatalog')
const topics = vm.runInNewContext(read('find-topics.js')+'\nfindTopics')
const names = new Map()
for(const {name,v,n,quote,aliases} of topics){
  const block=load(v)[n]
  const text=block.s.map(z=>z[2]?'':z[1]).join('')
  assert.equal(text.split(quote).length,2,'Invalid or ambiguous topic anchor: '+name)
  for(const key of [name,...aliases].map(engine.normalize)){
    assert(!names.has(key)||names.get(key)===name,'Shared topic alias: '+key)
    names.set(key,name)
  }
}
assert.equal(kings[1][42],44)
assert.equal(kings[1][43],44)
for(const v of all){
  const blocks = load(v), years = catalog[v].y
  const expected = {}
  for (const [i,y] of years.entries()) {
    assert.equal(blocks[y[0]].k,'year')
    if (!i || years[i-1][2]===y[2]) continue
    const n = blocks.findLastIndex((b,n) => b.k==='king'&&n>years[i-1][0]&&n<y[0])
    assert(n>=0,'Missing reign heading at '+v+'/'+y[0])
    for(let j=n;j<y[0];j++) expected[j]=y[0]
  }
  assert.deepEqual({...kings[v]},expected,'Incorrect reign mapping for book '+v)
}
const search = (q,options) => engine.search({q,types,volumes:all,...options})
const ids = result => Array.from(result.hits,h => [h.v,h.n,h.id,h.type])

assert.equal(engine.normalize('  劉、備， 關羽。'), '刘备关羽')
assert.equal((await search('。 「」 …')).total,0)
assert.equal(requests.length,0)
books[1] = load(1)
assert.equal((await search('魏斯',{volumes:[1]})).hits[0].start,5)
assert.equal(requests.length,0,'Local volume should work without an index or a connection')

const jin = await search('三家分晉')
assert.deepEqual(ids(jin),[
  [1,16,'33','note'], [1,23,'70','note'], [1,23,'70','gloss'], [1,28,'119','gloss']
])
assert.equal((await search('三家分晋',{types:['text']})).total,0)
assert.equal((await search('三家分晋',{types:['note','kaoyi']})).total,2)
assert.equal((await search('三家分晋',{accept:(v,n)=>v===1&&n===23})).total,2)
assert.equal((await search('三家分晋',{volumes:[2,3,4,5]})).total,0)
const ky = await search('考異',{types:['kaoyi'],volumes:[1]})
assert(ky.hits.some(h=>h.id==='236'&&h.type==='kaoyi'))
assert.equal(ky.total,(await search('考异',{types:['note'],volumes:[1]})).total)

const across = await search('蠻叛 遣武威',{types:['text']})
assert.deepEqual(ids(across),[[44,7,'','text']])
const hit = across.hits[0]
assert.equal(Array.from(hit.snippet).slice(hit.from,hit.to).join(''),'蛮叛；遣武威')
const last = await search('失其首矣自是契丹',{types:['text']})
assert.deepEqual(ids(last),[[294,133,'','text']])

// Check that no false negatives are introduced by the bounded prefilter,
// including for fuzzy queries and supplementary-plane code points.
const direct = await search('赤壁',{prepared:true})
assert.equal(direct.failed.length,0)
const indexed = await search('赤壁')
assert.deepEqual(ids(indexed),ids(direct))
assert.equal(indexed.hits[0].v,65)
assert.equal(indexed.hits[0].n,73)
const fuzzy = await search('魏韓',{fuzzy:true,types:['text'],volumes:all.slice(0,5)})
assert(fuzzy.hits.some(h=>h.v===1&&h.n===10))
assert.equal((await search('魏韩',{volumes:[1],types:['text'],accept:(v,n)=>n===10})).total,0)

books[2]=[{s:[['','𠀀，𠀀，甲乙丙丁戊己庚辛壬','']],t:''}]
const astral = (await search('𠀀甲',{volumes:[2],types:['text']})).hits[0]
assert.deepEqual([astral.start,astral.end,astral.from,astral.to],[2,5,2,5])
for(const [q,n] of [['甲辛',1],['甲壬',0],['𠀀𠀀',1],['𠀀𠀀𠀀',0]]){
  assert.equal((await search(q,{volumes:[2],fuzzy:true})).total,n)
}
delete books[2]
const common = await search('王',{volumes:all.slice(0,35)})
assert(common.total>3000&&common.hits.length===3000)
const ctrl = new AbortController()
await assert.rejects(search('赤壁',{signal:ctrl.signal,onProgress:()=>ctrl.abort()}),{name:'AbortError'})
await assert.rejects(search('魏斯',{signal:ctrl.signal}),{name:'AbortError'})

failures.add('shards')
const sample = [60,61,62,63,64,65]
assert.deepEqual(await engine.candidates({q:'諸葛',volumes:sample}),sample)
failures.clear()
assert((await engine.candidates({q:'諸葛',volumes:all})).length<all.length)
failures.add('book/65.js?v=test')
const partial = await search('隆中',{volumes:[65]})
assert.deepEqual(Array.from(partial.failed),[65])
failures.clear()
assert.equal((await search('隆中',{volumes:partial.failed})).hits[0].n,32)
context.location.protocol='file:'
assert.deepEqual(ids(await search('赤壁')),ids(indexed))
assert.deepEqual(Object.keys(books),['1'])
console.log('OK: 294-volume scan, indexed matches, variants, notes, translations, filters, offsets, abort, retry, file mode')

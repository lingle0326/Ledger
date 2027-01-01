import test from 'node:test'
import assert from 'node:assert/strict'
import {start} from '../scripts/dev.js'
import {uuid,defaults,cents,instant,day,local,melbourneTime,zoned,report,settings,classify,sum,planFor} from '../public/core.js'
import {decode,preview,csv,backup} from '../public/transfer.js'

const key=uuid().replaceAll('-','')+uuid().replaceAll('-','')
const sample={amount:5.50,merchant:' SQ * Market Lane Coffee 02 ',currency:'AUD',transactionDate:'2025-01-01T10:30:00+11:00',source:'apple_pay',idempotencyKey:uuid()}
const row={id:uuid(),merchant:'Cafe, "B"',date:instant(sample.transactionDate),cents:550,kind:'Expense',origin:'Shortcut',method:'Apple Pay',category:'coffee',fixed:false,review:false}
const blank={prefs:defaults(),rows:[],prefsRev:null,version:0}
test('AUD cents and merchant matching',()=>{
  assert.equal(cents('A$1,234.56'),123456)
  assert.equal(cents(0.29),29)
  for(const n of ['','-1',0,'1.001','1e3','1,2',Infinity])assert.throws(()=>cents(n))
  const prefs=defaults()
  for(const [name,id] of [[sample.merchant,'coffee'],['PAYPAL*UBeR EATS','dining'],['ALDI 2345','groceries'],['Spotify','subscriptions'],['Coleslaw',undefined]])assert.equal(classify(name,prefs)?.id,id)
  prefs.rules={'market lane':'dining'}
  assert.equal(classify(sample.merchant,settings(prefs)).id,'dining')
})
test('Melbourne spring gap, autumn overlap, date boundaries',()=>{
  assert.equal(day(instant('2025-12-31T13:00:00Z')),'2026-01-01')
  assert.throws(()=>instant('2025-02-29T01:00Z'))
  assert.throws(()=>instant('2025-01-01T01:00'))
  assert.throws(()=>melbourneTime('2025-10-05T02:30'))
  assert.equal(zoned(melbourneTime('2025-04-06T02:30')).slice(-6),'+11:00')
  assert.equal(local(instant('2025-04-06T02:30:00+10:00')),'2025-04-06T02:30:00')
  assert.equal(zoned(melbourneTime('2025-06-05T12:30')).slice(-6),'+10:00')
})
test('net totals, fixed only once, forecast and comparison',()=>{
  const rows=[row,{...row,kind:'Refund',cents:50},{...row,fixed:true,cents:10000},{...row,review:true},{...row,kind:'Income'},
    {...row,date:instant('2024-12-01T00:00Z')},{...row,date:instant('2024-12-12T00:00Z')}]
  const r=report(rows,'2025-01',instant('2025-01-02T00:00Z'))
  assert.deepEqual([r.total,r.annual,r.average,r.forecast,r.previous,r.Weekly[0].value,r.Monthly.at(-1).value,r.Yearly[0].value],[10500,10500,250,17750,550,10500,10500,1100])
  assert.equal(report([],'2025-01').forecast,null)
})
test('native JSON, web JSON and CSV roundtrip, totals, edits and invalid backup',()=>{
  const book={...blank,rows:[row,{...row,id:uuid(),merchant:'=1+1',category:null,kind:'Refund',cents:23}]}
  const ios=JSON.stringify({version:1,currency:'AUD',book:{prefs:book.prefs,entries:book.rows.map(x=>({...x,date:x.date/1000-978307200}))}})
  for(const file of [ios,csv(book),backup(book)]){
    const data=decode(file)
    assert.deepEqual(data.rows,book.rows)
    assert.equal(preview(blank,data).afterSum,527)
    assert.equal(preview(book,data).existing.length,2)
    data.rows[0].cents=999
    assert.equal(preview(book,data).conflicts.length,1)
    assert.equal(preview(book,data,true).afterSum,976)
  }
  assert.throws(()=>decode(backup(book).replace('"net": 527','"net": 526')))
  assert.throws(()=>decode(csv({...book,rows:[row,row]})))
})
async function setup(t){
  const app=await start({key});t.after(app.close)
  let cookie='',token=''
  async function api(path,data,status=200,headers={}){
    const r=await fetch(app.url+'/api/v1/'+path,{method:data?'POST':'GET',headers:{Origin:app.url,'X-Ledger':'1','Content-Type':'application/json',Cookie:cookie,...headers},body:data?JSON.stringify(data):undefined})
    const out=await r.json()
    assert.ok([status].flat().includes(r.status),path+' returned '+r.status+' '+(out.error||''))
    if(r.headers.get('Set-Cookie')){
      assert.match(r.headers.get('Set-Cookie'),/HttpOnly; Secure; SameSite=Strict/)
      cookie=r.headers.get('Set-Cookie').split(';')[0]
    }
    return out
  }
  const pay=(v,status=201)=>api('transactions/apple-pay',{...sample,...v},status,{Cookie:'',Authorization:'Bearer '+token})
  const init=async()=>{await api('login',{key});token=(await api('token',{action:'rotate'})).token;return token}
  const rows=async()=>(await api('state')).records.filter(x=>x.id!=='prefs').map(x=>({...JSON.parse(x.doc),rev:x.rev}))
  return {api,pay,init,rows}
}
test('login, CSRF, isolated writer, rotation, revocation, session logout',async t=>{
  const {api,init,pay}=await setup(t)
  await api('state',null,401)
  await api('login',{key:'bad'},401)
  await api('login',{key},403,{Origin:'https://other.invalid'})
  const token=await init()
  await api('state',null,401,{Cookie:'',Authorization:'Bearer '+token})
  await api('token',{action:'rotate'},403,{'X-Ledger':''})
  await api('token',{action:'rotate'})
  await pay({},401)
  await init()
  await api('token',{action:'revoke'})
  await pay({},401)
  await api('logout',{})
  await api('state',null,401)
})
test('simulated Apple Pay → SQLite, duplicate review, updates, deletion and replay',async t=>{
  const {api,init,pay,rows}=await setup(t);await init()
  await pay({})
  assert.equal((await pay({},200)).replayed,true)
  await pay({amount:2},409)
  await pay({idempotencyKey:uuid()})
  const records=await rows(),e=records.find(x=>!x.review)
  assert.equal(records.length,2);assert.equal(e.category,'coffee');assert.equal(sum(records),550)
  const op={id:uuid(),changes:[{id:e.id,base:e.rev,value:{...e,cents:700,category:'dining'}}],settings:{...defaults(),rules:{'market lane':'dining'}}}
  await api('ops',op)
  await api('ops',{...op,id:uuid()},409)
  assert.equal((await api('ops',op)).replayed,true)
  assert.equal(sum(await rows()),700)
  await api('ops',{id:uuid(),changes:[{id:e.id,base:op.id,value:null}]})
  await pay({},200)
  assert.equal(sum(await rows()),0)
  await pay({amount:8,idempotencyKey:uuid()})
  assert.equal((await rows()).find(x=>x.cents===800).category,'dining')
})
test('missing merchant, invalid payment and rate limit',async t=>{
  const {api,init,pay,rows}=await setup(t);await init()
  await pay({currency:'USD'},422)
  for(const v of [{transactionDate:'bad'},{amount:1.001},{amount:-5},{amount:null},{source:'manual'},{idempotencyKey:''}])await pay(v,400)
  await pay({merchant:null});assert.equal((await rows())[0].category,null)
  for(let i=0;i<7;i++)await api('login',{key:'wrong'},401)
  assert.equal((await api('login',{key},429)).retryable,true)
})
test('atomic restore rejects stale preview and invalid rows',async t=>{
  const {api,init,pay,rows}=await setup(t);await init()
  const data=decode(backup({...blank,rows:[row]}))
  await pay({})
  await api('ops',preview(blank,data,true).op,409)
  const op=preview({...blank,version:1},data,true).op
  await api('ops',{...op,changes:[...op.changes,{id:'bad',value:{}}]},400)
  assert.equal((await rows()).length,1)
  await api('ops',op)
  assert.equal((await rows())[0].id,row.id)
})
test('concurrent repeated payment is recorded once, ledger revisions are stable',async t=>{
  const {api,init,pay,rows}=await setup(t);await init()
  const results=await Promise.all(Array.from({length:5},()=>pay({},[200,201])))
  assert.equal(results.filter(r=>!r.replayed).length,1)
  assert.equal((await rows()).length,1)
  const {version}=await api('state')
  assert.equal((await api('state',null,200,{'X-Ledger-Version':String(version)})).unchanged,true)
})
test('five-field shortcut retries converge, including equivalent offsets, cents and concurrent deliveries',async t=>{
  const {api,init,pay,rows}=await setup(t);await init()
  const noID={idempotencyKey:undefined}
  const out=await Promise.all(Array.from({length:5},()=>pay(noID,[200,201])))
  assert.equal(out.filter(x=>!x.replayed).length,1)
  await pay({...noID,amount:'5.50',transactionDate:'2024-12-31T23:30:00Z'},200)
  const entries=await rows()
  assert.equal(entries.length,1)
  const e=entries[0]
  assert.equal(e.category,'coffee')
  assert.equal(sum(entries),550)
  assert.equal((await api('state')).events[0].status,'Exact replay')
  await api('ops',{id:uuid(),changes:[{id:e.id,base:e.rev,value:null}]})
  await pay(noID,200)
  assert.equal((await rows()).length,0)
})
test('similar payments survive review, distinct amounts, merchants and times count separately',async t=>{
  const {api,init,pay,rows}=await setup(t);await init()
  const noID={idempotencyKey:undefined}
  await pay(noID)
  const next={...noID,transactionDate:'2025-01-01T10:30:00.001+11:00'}
  await pay(next)
  await pay(next,200)
  const candidate=(await rows()).find(r=>r.review)
  assert.equal(sum(await rows()),550)
  await api('ops',{id:uuid(),changes:[{id:candidate.id,base:candidate.rev,value:{...candidate,review:false}}]})
  assert.equal(sum(await rows()),1100)
  await pay({...noID,amount:5.51})
  await pay({...noID,merchant:'Coles'})
  await pay({...noID,transactionDate:'2025-01-01T10:32:01+11:00'})
  assert.equal(sum(await rows()),2751)
  await pay({...noID,merchant:'SQ * Market Lane Coffee 03'})
  await pay({idempotencyKey:'explicit-id'})
  assert.equal((await rows()).filter(r=>r.review).length,2)
})
test('ambiguous missing merchant or minute-only time is preserved, malformed keys stay invalid',async t=>{
  const {init,pay,rows}=await setup(t);await init()
  for(const part of [{merchant:null},{transactionDate:'2025-01-01T10:30+11:00'}]){
    const v={idempotencyKey:undefined,...part}
    await pay(v);await pay(v)
  }
  assert.equal((await rows()).length,4)
  assert.equal((await rows()).filter(r=>r.review).length,2)
  for(const idempotencyKey of [null,'',123,'short','bad key!'])await pay({idempotencyKey},400)
  await pay({idempotencyKey:undefined,source:'manual'},400)
  await pay({idempotencyKey:undefined,currency:'USD'},422)
})
test('budget boundaries, negative net refund and multiple years',()=>{
  const p=defaults()
  p.plans={'2025-10':{total:10000,limits:{coffee:500}},'2026-02':{limits:{}}}
  assert.equal(planFor(p,'2025-09').total,undefined)
  assert.equal(planFor(p,'2026-01').limits.coffee,500)
  assert.equal(planFor(p,'2026-02').total,undefined)
  const r=report([{...row,kind:'Refund'}],'2025-01',instant('2025-01-01T01:00Z'))
  assert.deepEqual([r.total,r.forecast,r.today],[-550,-550,-550])
})

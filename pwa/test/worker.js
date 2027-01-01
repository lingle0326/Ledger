import {readFileSync} from 'node:fs'
import assert from 'node:assert/strict'
const url='http://127.0.0.1:8787'
const key=readFileSync('.dev.vars','utf8').trim().split('=')[1]
async function send(path,body,status,headers={}){
  const res=await fetch(url+'/api/v1/'+path,{method:body?'POST':'GET',headers:{Origin:url,'X-Ledger':'1','Content-Type':'application/json',...headers},body:body?JSON.stringify(body):undefined})
  if(res.status!==status)throw Error(path+' unexpected '+res.status+' '+(await res.text()).slice(0,100))
  return res
}
assert.match((await fetch(url)).headers.get('Content-Security-Policy')||'',/frame-ancestors 'none'/)
await send('state',null,401)
const session=await send('login',{key},200)
const owner={Cookie:session.headers.get('Set-Cookie').split(';')[0]}
const token=(await (await send('token',{action:'rotate'},200,owner)).json()).token
const data={amount:5.50,merchant:'Market Lane Coffee',currency:'AUD',transactionDate:new Date().toISOString(),source:'apple_pay'}
const writer={Authorization:'Bearer '+token}
await send('state',null,401,writer)
await send('transactions/apple-pay',data,201,writer)
assert.equal((await (await send('transactions/apple-pay',data,200,writer)).json()).replayed,true)
const state=await (await send('state',null,200,owner)).json()
const record=state.records.find(x=>x.rev.startsWith('apple:auto:')&&JSON.parse(x.doc).date===Date.parse(data.transactionDate))
const e=JSON.parse(record.doc)
assert.equal(e.cents,550)
assert.equal(e.category,'coffee')
await send('ops',{id:crypto.randomUUID(),changes:[{id:e.id,base:record.rev,value:{...e,cents:555}}]},200,owner)
await send('ops',{id:crypto.randomUUID(),changes:[{id:e.id,base:record.rev,value:null}]},409,owner)
console.log('workerd, local D1, access control, ingestion, replay and revision checks passed')

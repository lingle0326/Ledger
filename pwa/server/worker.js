import {check,validId,defaults,settings,entry,clean,norm,cents,classify,instant,uuid} from '../public/core.js'

const owner='personal', prefix='/api/v1/',cookie='__Host-ledger'
const encoder=new TextEncoder()
const digest=async text=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',encoder.encode(text))),v=>v.toString(16).padStart(2,'0')).join('')
const secret=()=>Array.from(crypto.getRandomValues(new Uint8Array(32)),x=>x.toString(16).padStart(2,'0')).join('')
const send=(data,status=200,headers={})=>Response.json(data,{status,headers:{
  'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer',
  'Content-Security-Policy':"default-src 'none'; frame-ancestors 'none'",...headers
}})
function sql(db){
  return (text,...args)=>db.prepare(text).bind(...args)
}
async function bodyOf(r,limit=4096){
  check((r.headers.get('content-type')||'').split(';')[0].trim()==='application/json','Use JSON.',415)
  check(r.body&&Number(r.headers.get('content-length')||0)<=limit,'Body missing or too large.',413)
  const reader=r.body.getReader(),decoder=new TextDecoder()
  let raw='',size=0
  while(true){
    const {value,done}=await reader.read()
    if(done)break
    size+=value.byteLength
    if(size>limit){await reader.cancel();check(false,'Request too large.',413)}
    raw+=decoder.decode(value,{stream:true})
  }
  try{
    const data=JSON.parse(raw+decoder.decode())
    if(data&&typeof data==='object'&&!Array.isArray(data))return data
  }catch{}
  check(false,'Invalid JSON.')
}
async function rate(q,r,area,max){
  const now=Date.now(),minute=Math.floor(now/60000)
  const id=await digest([area,r.headers.get('CF-Connecting-IP')||'local',minute].join(':'))
  const row=await q('INSERT INTO limits(bucket,expires,hits) VALUES(?,?,1) ON CONFLICT(bucket) DO UPDATE SET hits=hits+1 RETURNING hits',id,now+120000).first()
  if(row.hits===1)await q('DELETE FROM limits WHERE expires<?',now).run()
  check(row.hits<=max,'Too many requests. Try again in one minute.',429)
}
const header=(token,age)=>({'Set-Cookie':cookie+'='+token+'; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age='+age})
const headSQL='SELECT COALESCE(MAX(seq),0) AS n FROM commits WHERE owner=?'
const get=async(q,id)=>q('SELECT doc,rev FROM records WHERE owner=? AND id=?',owner,id).first()
const seq=async q=>(await q(headSQL,owner).first()).n
const prefOf=r=>r?JSON.parse(r.doc):defaults()
const event=(q,s)=>q('INSERT INTO events(owner,stamp,status) VALUES(?,?,?)',owner,Date.now(),s)
function save(q,id,rev,data){
  const wallet=id!=='prefs'&&data.method==='Apple Pay'&&data.kind==='Expense'&&!data.review
  return q('INSERT OR REPLACE INTO records(owner,id,rev,doc,merchant,paid,stamp) VALUES(?,?,?,?,?,?,?)',
    owner,id,rev,JSON.stringify(data),wallet?norm(data.merchant):null,wallet?data.cents:null,wallet?data.date:null)
}
async function seen(q,key,hash){
  const row=await q('SELECT fingerprint FROM commits WHERE owner=? AND op=?',owner,key).first()
  check(!row||row.fingerprint===hash,'Idempotency key already used with different data.',409)
  return !!row
}
// D1 batch rolls back the whole transaction on a failing CHECK or unique constraint.
// The version check serialises duplicate detection, imports and simultaneous edits.
async function commit(db,op,hash,prepare,token=null){
  const q=sql(db)
  for(let attempt=0;attempt<4;attempt++){
    const version=await seq(q)
    if(await seen(q,op,hash))return false
    let writes
    try{writes=await prepare(q,version)}
    catch(e){if(await seen(q,op,hash))return false;throw e}
    const guard=q('INSERT INTO commits(owner,op,fingerprint,valid) SELECT ?,?,?, (('+headSQL+')=? AND (? IS NULL OR EXISTS(SELECT 1 FROM shortcuts WHERE owner=? AND token=?)))',
      owner,op,hash,owner,version,token,owner,token)
    try{await db.batch([guard,...writes]);return true}
    catch(e){
      if(token)check(await q('SELECT 1 AS ok FROM shortcuts WHERE owner=? AND token=?',owner,token).first(),'Unauthorised.',401)
      if(await seen(q,op,hash))return false
      if(await seq(q)===version)throw e
    }
  }
  check(false,'Busy, retry with the same key.',503)
}
async function wallet(db,r){
  const q=sql(db),bearer=/^Bearer ([a-f0-9]{64})$/i.exec(r.headers.get('Authorization')||'')
  const token=await digest(bearer?.[1]||'')
  check(bearer&&await q('SELECT 1 AS ok FROM shortcuts WHERE owner=? AND token=?',owner,token).first(),'Unauthorised.',401)
  try{
    const v=await bodyOf(r)
    check(v.source==='apple_pay','Use source apple_pay.')
    const key=v.idempotencyKey
    check(key===undefined||(validId(key)&&key.length>=8),'Invalid optional idempotencyKey.')
    check(v.currency==='AUD','Only AUD is accepted.',422)
    check(typeof v.amount==='string'||typeof v.amount==='number','Invalid amount.')
    const paid=cents(v.amount),stamp=instant(v.transactionDate)
    check(stamp<=Date.now()+300000,'Transaction date is in the future.')
    check(v.merchant==null||typeof v.merchant==='string','Invalid merchant.')
    const name=clean(v.merchant)
    const hash=await digest(JSON.stringify([paid,stamp,name]))
    // Preserve the existing key space and fingerprint for older shortcuts.
    // Only collapse exact payments with merchant and at least second precision.
    // Never use fuzzy store matching or a time bucket as a unique payment ID.
    const precise=name!==''&&/T\d\d:\d\d:\d\d/.test(v.transactionDate)
    const op=key!==undefined?'apple:'+key:precise?'apple:auto:'+hash:'apple:review:'+uuid()
    const fresh=await commit(db,op,hash,async q=>{
      const prefs=prefOf(await get(q,'prefs'))
      const group=classify(name,prefs)
      const review=!!await q('SELECT 1 AS ok FROM records WHERE owner=? AND merchant=? AND paid=? AND stamp BETWEEN ? AND ? LIMIT 1',owner,norm(name),paid,stamp-120000,stamp+120000).first()
      const data={id:uuid(),date:stamp,merchant:name,cents:paid,category:group?.id||null,fixed:group?.fixed||false,
        origin:'Shortcut',method:'Apple Pay',kind:'Expense',review}
      return [save(q,data.id,op,data),event(q,review?'Check duplicate':'Recorded')]
    },token)
    if(!fresh&&key===undefined)await event(q,'Exact replay').run().catch(()=>{})
    return send({ok:true,replayed:!fresh},fresh?201:200)
  }catch(e){
    await event(q,e.status===409?'Request ID conflict':e.status===422?'Unsupported currency':e.status===400?'Invalid payment':'Import failed').run().catch(()=>{})
    throw e
  }
}
async function mutate(db,op){
  check(validId(op.id)&&op.id.length>=8&&Array.isArray(op.changes)&&op.changes.length<=3000,'Invalid operation or too many changes.')
  const hash=await digest(JSON.stringify(op))
  const fresh=await commit(db,'web:'+op.id,hash,async(q,version)=>{
    const old=await get(q,'prefs'),before=prefOf(old),writes=[]
    const prefs=op.settings?settings(op.settings):before
    if(op.replace!=null){
      check(op.replace===version&&op.settings,'The ledger changed. Preview the backup again.',409)
      writes.push(q('DELETE FROM records WHERE owner=?',owner))
    }else if(op.settings){
      check(before.categories.every(c=>prefs.categories.some(x=>x.id===c.id)),'Hide categories instead of deleting them.')
    }
    if(op.settings){
      check((old?.rev||null)===(op.settingsBase??null),'Settings changed on another device.',409)
      writes.push(save(q,'prefs',op.id,prefs))
    }
    const ids=new Set(),payload=[]
    for(const change of op.changes){
      check(validId(change.id)&&change.id!=='prefs'&&!ids.has(change.id),'Invalid or repeated ID.')
      ids.add(change.id)
      if(op.replace==null)check(change.base===null||typeof change.base==='string','Missing revision.')
      if(change.value==null){
        check(change.base&&op.replace==null,'Cannot delete an unknown record.')
        writes.push(q('DELETE FROM records WHERE owner=? AND id=?',owner,change.id))
      }else{
        const item=entry(change.value,prefs)
        check(item.id===change.id,'ID mismatch.')
        const wallet=item.method==='Apple Pay'&&item.kind==='Expense'&&!item.review
        payload.push({id:item.id,doc:JSON.stringify(item),name:wallet?norm(item.merchant):null,paid:wallet?item.cents:null,stamp:wallet?item.date:null})
      }
    }
    if(op.replace==null&&ids.size){
      const found=await q("SELECT id,rev FROM records WHERE owner=? AND id IN (SELECT value FROM json_each(?))",owner,JSON.stringify([...ids])).all()
      const revs=new Map(found.results.map(x=>[x.id,x.rev]))
      for(const change of op.changes)check((revs.get(change.id)??null)===change.base,'A transaction changed on another device.',409)
    }
    for(let n=0;n<payload.length;n+=200){
      writes.push(q("INSERT OR REPLACE INTO records(owner,id,rev,doc,merchant,paid,stamp) SELECT ?,json_extract(value,'$.id'),?,json_extract(value,'$.doc'),json_extract(value,'$.name'),json_extract(value,'$.paid'),json_extract(value,'$.stamp') FROM json_each(?)",owner,op.id,JSON.stringify(payload.slice(n,n+200))))
    }
    check(writes.length&&writes.length<=100,'Invalid operation size.')
    return writes
  })
  return send({ok:true,replayed:!fresh})
}
async function route(r,env){
  const url=new URL(r.url),path=url.pathname.slice(prefix.length)
  if(!url.pathname.startsWith('/api/'))return env.ASSETS.fetch(r)
  check(url.pathname.startsWith(prefix)&&!url.search,'Not found.',404)
  check(url.protocol==='https:'||['localhost','127.0.0.1'].includes(url.hostname),'HTTPS required.',400)
  check(env.DB&&typeof env.OWNER_KEY==='string'&&/^[a-zA-Z0-9_-]{40,128}$/.test(env.OWNER_KEY),'Service not configured.',503)
  const db=env.DB,q=sql(db),post=r.method==='POST',apple=path==='transactions/apple-pay'
  check(post||(r.method==='GET'&&path==='state'),'Method not allowed.',405)
  if(!apple&&post)check(r.headers.get('Origin')===url.origin&&r.headers.get('X-Ledger')==='1','Origin rejected.',403)
  await rate(q,r,apple?'shortcut':path==='login'?'login':'app',apple?30:path==='login'?8:120)
  if(apple)return wallet(db,r)
  if(path==='login'){
    const {key}=await bodyOf(r)
    const provided=await digest(String(key)),expected=await digest(env.OWNER_KEY)
    let diff=0
    for(let i=0;i<64;i++)diff|=provided.charCodeAt(i)^expected.charCodeAt(i)
    check(!diff,'Access key not accepted.',401)
    const token=secret(),age=30*86400
    await db.batch([q('DELETE FROM sessions WHERE owner=? AND expires<=?',owner,Date.now()),
      q('INSERT INTO sessions(token,owner,expires) VALUES(?,?,?)',await digest(token+env.OWNER_KEY),owner,Date.now()+age*1000)])
    return send({ok:true},200,header(token,age))
  }
  const raw=/(?:^|;\s*)__Host-ledger=([0-9a-f]{64})(?:;|$)/.exec(r.headers.get('Cookie')||'')?.[1]
  const sid=await digest((raw||'')+env.OWNER_KEY)
  check(raw&&await q('SELECT 1 AS ok FROM sessions WHERE owner=? AND token=? AND expires>?',owner,sid,Date.now()).first(),'Sign in again.',401)
  if(path==='logout'){
    await q('DELETE FROM sessions WHERE owner=? AND token=?',owner,sid).run()
    return send({ok:true},200,header('',0))
  }
  if(path==='token'){
    const {action}=await bodyOf(r)
    check(['rotate','revoke'].includes(action),'Invalid token action.')
    const token=action==='rotate'?secret():null
    if(token)await q('INSERT OR REPLACE INTO shortcuts(owner,token,changed) VALUES(?,?,?)',owner,await digest(token),Date.now()).run()
    else await q('DELETE FROM shortcuts WHERE owner=?',owner).run()
    return send({token})
  }
  if(path==='state'){
    if(r.headers.get('X-Ledger-Version')===String(await seq(q))){
      const events=await q('SELECT stamp,status FROM events WHERE owner=? ORDER BY seq DESC LIMIT 20',owner).all()
      const key=await q('SELECT changed FROM shortcuts WHERE owner=?',owner).first()
      return send({unchanged:true,events:events.results,tokenSince:key?.changed||null})
    }
    const [v,rows,events,key]=await db.batch([q(headSQL,owner),q('SELECT id,rev,doc FROM records WHERE owner=?',owner),
      q('SELECT stamp,status FROM events WHERE owner=? ORDER BY seq DESC LIMIT 20',owner),q('SELECT changed FROM shortcuts WHERE owner=?',owner)])
    return send({version:v.results[0].n,records:rows.results,events:events.results,tokenSince:key.results[0]?.changed||null})
  }
  if(path==='ops')return mutate(db,await bodyOf(r,1500000))
  check(false,'Not found.',404)
}
export default {async fetch(request,env){
  try{return await route(request,env)}
  catch(e){
    const code=[400,401,403,404,405,409,413,415,422,429,503].includes(e.status)?e.status:503
    return send({ok:false,error:code===503?'Service unavailable. Retry with the same request ID.':e.message,
      retryable:code===429||code===503},code,code===429?{'Retry-After':'60'}:{})
  }
}}

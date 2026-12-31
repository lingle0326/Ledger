import {defaults,check,day} from './core.js'
export async function api(path,data,version){
  const headers={'X-Ledger':'1'}
  if(data)headers['Content-Type']='application/json'
  if(version!=null)headers['X-Ledger-Version']=String(version)
  const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),18000)
  try{
    const res=await fetch('/api/v1/'+path,{headers,method:data?'POST':'GET',body:data?JSON.stringify(data):undefined,
      signal:controller.signal,cache:'no-store',redirect:'error',mode:'cors',credentials:'same-origin',referrerPolicy:'same-origin'})
    const value=await res.json()
    check(res.ok,value.error||'Sync failed',res.status)
    return value
  }finally{clearTimeout(timer)}
}
const database=new Promise((resolve,reject)=>{
  const req=indexedDB.open('ledger-personal',1)
  req.onupgradeneeded=()=>req.result.createObjectStore('cache')
  req.onerror=()=>reject(req.error)
  req.onsuccess=()=>resolve(req.result)
})
async function cache(value){
  const db=await database
  return new Promise((resolve,reject)=>{
    const tx=db.transaction('cache',value===undefined?'readonly':'readwrite'),s=tx.objectStore('cache')
    const req=value===undefined?s.get('book'):value?s.put(value,'book'):s.clear()
    tx.oncomplete=()=>resolve(req.result)
    tx.onabort=()=>reject(tx.error||Error('Local storage unavailable.'))
  })
}
const lock=fn=>navigator.locks.request('ledger-sync',fn)
const blank=()=>({version:null,prefs:defaults(),prefsRev:null,rows:[],queue:[],events:[]})
function assign(b){
  if(b){
    for(const row of b.rows)row.day=day(row.date)
    b.rows.sort((a,b)=>b.date-a.date)
  }
  book=b
}
export let book,issue='',busy=false,locked=false
const signal=()=>dispatchEvent(new Event('ledgerchange'))
export async function load(){
  assign(await cache())
  locked=!!book?.locked
  signal()
}
export async function save(op){
  await lock(async()=>{
    const b=await cache()
    check(b&&!b.locked,'Sign in to save.')
    check(!b.conflict,'Resolve the sync conflict first.')
    const map=new Map(b.rows.map(r=>[r.id,r]))
    for(const c of op.changes){
      check((map.get(c.id)?.rev??null)===c.base,'Entry changed. Reopen it and try again.')
      if(c.value)map.set(c.id,{...c.value,rev:op.id})
      else map.delete(c.id)
    }
    if(op.settings){
      check(b.prefsRev===op.settingsBase,'Settings changed. Reopen and try again.')
      b.prefs=op.settings;b.prefsRev=op.id
    }
    b.rows=[...map.values()]
    b.queue.push(op)
    await cache(b);assign(b);signal()
  })
  sync()
}
export async function sync({login,discard=false,restore}={}){
  return lock(async()=>{
    let b=await cache()
    if(!login&&(!b||b.locked)){assign(b);locked=!!b?.locked;signal();return}
    if(b?.conflict&&!discard&&!login){assign(b);signal();return}
    busy=true;signal()
    try{
      if(login){await api('login',{key:login});locked=false}
      b??=blank()
      if(b.locked){b.locked=false;await cache(b)}
      if(restore){
        check(!b.queue.length&&restore.replace===b.version,'Sync before restoring.',409)
        await api('ops',restore)
        b.version=null
      }
      while(!discard&&b.queue.length){
        await api('ops',b.queue[0])
        b.queue.shift();b.version=null
        await cache(b)
      }
      const state=await api('state',undefined,discard?null:b.version)
      if(!state.unchanged){
        b=blank();b.version=state.version
        for(const r of state.records){
          const value=JSON.parse(r.doc)
          if(r.id==='prefs'){b.prefs=value;b.prefsRev=r.rev}
          else b.rows.push({...value,rev:r.rev})
        }
      }
      b.events=state.events;b.tokenSince=state.tokenSince
      b.last=Date.now();b.conflict=null
      await cache(b);assign(b);issue=''
    }catch(e){
      if(e.status===401){
        locked=true
        if(b){b.locked=true;await cache(b)}
      }
      issue=e.status?e.message:'Sync failed. Check your connection and device storage.'
      if(b?.queue.length&&[400,409,413].includes(e.status)){
        b.conflict=issue;await cache(b)
      }
      assign(await cache())
      if(restore||login||discard)throw e
    }finally{busy=false;signal()}
  }).catch(e=>{
    issue=e.message;busy=false;signal()
    if(restore||login||discard)throw e
  })
}
export async function logout(){
  await lock(async()=>{
    check(!(await cache())?.queue.length,'Sync pending changes before signing out.')
    await api('logout',{})
    await cache(null);assign(null);issue='';signal()
    new BroadcastChannel('ledger').postMessage('logout')
  })
}
new BroadcastChannel('ledger').onmessage=()=>location.reload()

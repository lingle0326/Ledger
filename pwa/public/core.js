export const zone='Australia/Melbourne'
export const kinds=['Expense','Refund','Income']
export const payments=['Apple Pay','Card','Cash','Transfer','Other']
export const kindsOfSource=['Manual','Shortcut']
export const uuid=()=>crypto.randomUUID()
export function check(ok,message='Invalid data',status=400){
  if(!ok)throw Object.assign(new Error(message),{status})
}
export const validId=s=>typeof s==='string'&&/^[a-zA-Z0-9][\w-]{0,79}$/.test(s)&&!['constructor','prototype','toString'].includes(s)
export const validMoney=n=>Number.isSafeInteger(n)&&n>0&&n<=99999999999
export function cents(raw){
  const m=/^(?:AUD\s*|A?\$)?(\d{1,9}|\d{1,3}(?:,\d{3}){1,2})(?:\.(\d{1,2}))?(?:\s+AUD)?$/i.exec(String(raw).trim())
  const value=m&&Number(m[1].replaceAll(',',''))*100+Number((m[2]||'').padEnd(2,'0'))
  check(validMoney(value),'Enter a positive AUD amount with up to two decimals.')
  return value
}
export const decimal=n=>Math.floor(n/100)+'.'+String(n%100).padStart(2,'0')
const currency=new Intl.NumberFormat('en-AU',{style:'currency',currency:'AUD'})
export const money=n=>currency.format(n/100)
export const clean=s=>String(s??'').normalize('NFKC').replace(/(?:\d[ -]?){13,}/g,'•').replace(/[\x00-\x1f\x7f\s]+/gu,' ').trim().slice(0,120)
export const norm=s=>clean(s).normalize('NFKD').replace(/\p{M}/gu,'').toLowerCase()
  .replace(/[^\p{L}\p{N}]+/gu,' ').trim().replace(/^(?:(?:sq|square|paypal|tst|apple pay|eftpos) +)+/,'')
  .replace(/ +(?:(?:store|shop) +)?[0-9]{2,}$/,'')
export const defaults=()=>({
  categories:['Coffee','Dining','Groceries','Transport','Rent','Utilities','Shopping','Fitness','Education','Entertainment','Subscriptions','Health','Other'].map(name=>({
    id:name.toLowerCase(),name,hidden:false,fixed:['Rent','Utilities','Fitness','Subscriptions'].includes(name)
  })), rules:{},plans:{},appearance:'System',cover:true,mask:false
})
export const builtins={'market lane coffee':'coffee','market lane':'coffee','woolworths':'groceries','coles':'groceries','aldi':'groceries',
  'uber eats':'dining','ubereats':'dining','uber':'transport','anytime fitness':'fitness','netflix':'subscriptions','spotify':'subscriptions',
  'myki':'transport','chemist warehouse':'health','coffee supreme':'coffee','starbucks':'coffee','costco':'groceries'}
export function classify(name,prefs){
  const key=norm(name)
  const best=rules=>Object.keys(rules).filter(k=>key===k||key.startsWith(k+' ')).sort((a,b)=>b.length-a.length)[0]
  const own=best(prefs.rules),id=own?prefs.rules[own]:builtins[best(builtins)]
  return prefs.categories.find(c=>c.id===id&&!c.hidden)
}
const dtf=new Intl.DateTimeFormat('en-GB',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'})
export function local(ms){
  const p={}
  for(const {type,value} of dtf.formatToParts(ms))p[type]=value
  return p.year+'-'+p.month+'-'+p.day+'T'+p.hour+':'+p.minute+':'+p.second
}
export const day=ms=>local(ms).slice(0,10)
export const month=ms=>day(ms).slice(0,7)
export const shift=(ym,delta)=>new Date(Date.UTC(+ym.slice(0,4),+ym.slice(5,7)-1+delta,1)).toISOString().slice(0,7)
export const daysIn=ym=>new Date(Date.UTC(+ym.slice(0,4),+ym.slice(5,7),0)).getUTCDate()
export function instant(iso){
  check(typeof iso==='string'&&/^\d{4}-\d\d-\d\dT(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.\d{1,9})?)?(?:Z|[+-](?:(?:0\d|1[0-3]):[0-5]\d|14:00))$/.test(iso),'Use ISO 8601 with time zone.')
  const t=Date.parse(iso)
  check(t>=0&&t<4102444800000&&Number(iso.slice(8,10))>=1&&Number(iso.slice(8,10))<=daysIn(iso.slice(0,7)),'Invalid calendar date.')
  return t
}
export function melbourneTime(input){
  const wall=input.length===16?input+':00':input
  const utc=instant(wall+'Z')
  for(const h of [11,10])if(local(utc-h*3600000)===wall)return utc-h*3600000
  check(false,'That local time does not exist in Melbourne.')
}
export function zoned(ms){
  const wall=local(ms)
  const hours=Math.round((Date.parse(wall+'Z')-ms)/3600000)
  return wall+'.'+String(ms%1000).padStart(3,'0')+'+'+String(hours).padStart(2,'0')+':00'
}
const map=o=>o&&typeof o==='object'&&!Array.isArray(o)
export function settings(p){
  check(map(p)&&Array.isArray(p.categories)&&p.categories.length>0&&p.categories.length<=500&&map(p.rules)&&map(p.plans),'Invalid settings.')
  const names=new Set(),ids=new Set()
  const categories=p.categories.map(c=>{
    const name=clean(c.name)
    check(validId(c.id)&&typeof c.name==='string'&&name&&name.length<=50&&!names.has(name.toLowerCase())&&!ids.has(c.id),'Invalid or repeated category.')
    names.add(name.toLowerCase());ids.add(c.id)
    return {id:c.id,name,hidden:!!c.hidden,fixed:!!c.fixed}
  })
  check(Object.keys(p.rules).length<=5000&&Object.keys(p.plans).length<=1560,'Too many rules or budgets.')
  const rules=Object.fromEntries(Object.entries(p.rules).map(([key,id])=>{
    const k=norm(key)
    check(k&&ids.has(id),'Invalid merchant rule.')
    return [k,id]
  }))
  const plans={}
  for(const [ym,v] of Object.entries(p.plans)){
    check(/^(?:19[789]\d|20\d\d)-(?:0[1-9]|1[012])$/.test(ym)&&map(v)&&map(v.limits??{}),'Invalid plan.')
    const plan={limits:{}}
    for(const key of ['total','fixed','daily'])if(v[key]!=null){check(validMoney(v[key]),'Invalid budget amount.');plan[key]=v[key]}
    for(const [id,cost] of Object.entries(v.limits||{})){
      check(ids.has(id)&&validMoney(cost),'Invalid category limit.');plan.limits[id]=cost
    }
    plans[ym]=plan
  }
  check(['System','Light','Dark'].includes(p.appearance),'Invalid appearance.')
  return {categories,rules,plans,appearance:p.appearance,cover:p.cover!==false,mask:!!p.mask}
}
export function entry(v,p){
  check(v&&validId(v.id)&&validMoney(v.cents)&&Number.isInteger(v.date)&&v.date>=0&&v.date<4102444800000,'Invalid ID, date or amount.')
  check(typeof v.merchant==='string'&&kinds.includes(v.kind)&&payments.includes(v.method)&&kindsOfSource.includes(v.origin),'Invalid transaction fields.')
  check(v.category==null||p.categories.some(c=>c.id===v.category),'Unknown category.')
  check(typeof v.fixed==='boolean'&&typeof v.review==='boolean','Invalid flags.')
  return {id:v.id,date:v.date,cents:v.cents,merchant:clean(v.merchant),category:v.category??null,
    fixed:v.fixed,kind:v.kind,method:v.method,origin:v.origin,review:v.review}
}
export const planFor=(prefs,ym)=>prefs.plans[Object.keys(prefs.plans).filter(k=>k<=ym).sort().at(-1)]||{limits:{}}
export const net=e=>e.review||e.kind==='Income'?0:e.kind==='Refund'?-e.cents:e.cents
export const sum=rows=>rows.reduce((n,e)=>n+net(e),0)
export function report(rows,ym,now=Date.now()){
  const today=day(now),curr=today.slice(0,7),length=daysIn(ym)
  const elapsed=ym<curr?length:ym>curr?0:Number(today.slice(-2))
  const prev=shift(ym,-1),year=ym.slice(0,4)
  const amounts={},cats=new Map(),merchants=new Map(),selected=[],prior=[]
  let annual=0,fixed=0
  for(const e of rows){
    if(e.review||e.date>now||e.kind==='Income')continue
    const d=e.day||day(e.date),m=d.slice(0,7),n=net(e)
    amounts[d]=(amounts[d]||0)+n;amounts[m]=(amounts[m]||0)+n
    if(d.startsWith(year))annual+=n
    if(m===prev&&(ym<curr||Number(d.slice(8))<=elapsed))prior.push(e)
    if(m!==ym)continue
    selected.push(e)
    if(e.fixed)fixed+=n
    cats.set(e.category,(cats.get(e.category)||0)+n)
    const key=norm(e.merchant),item=merchants.get(key)||{name:e.merchant||'Unknown merchant',count:0,value:0}
    item.count+=e.kind==='Expense'?1:0;item.value+=n;merchants.set(key,item)
  }
  const total=sum(selected),daily=total-fixed
  const average=elapsed?Math.sign(daily)*Math.round(Math.abs(daily)/elapsed):0
  const forecast=elapsed&&selected.length?total+Number((BigInt(Math.max(0,daily))*BigInt(length-elapsed)+BigInt(Math.floor(elapsed/2)))/BigInt(elapsed)):null
  const days=Array.from({length:elapsed},(_,i)=>{const d=ym+'-'+String(i+1).padStart(2,'0');return {label:String(i+1),value:amounts[d]||0}})
  const weeks=[]
  for(const d of days){
    if(+d.label===1||new Date(ym+'-'+d.label.padStart(2,'0')+'T00:00Z').getUTCDay()===1)weeks.push({label:d.label,value:0})
    const w=weeks.at(-1);w.value+=d.value;w.end=d.label
  }
  const months=Array.from({length:12},(_,i)=>{const m=shift(ym,i-11);return {label:m,value:amounts[m]||0}})
  const years={}
  for(const [k,v] of Object.entries(amounts))if(k.length===7)years[k.slice(0,4)]=(years[k.slice(0,4)]||0)+v
  return {total,daily,fixed,today:amounts[today]||0,annual,average,forecast,elapsed,
    previous:prior.length?sum(prior):null,most:[...merchants.values()].filter(i=>i.count).sort((a,b)=>b.count-a.count||b.value-a.value),
    cats:[...cats.entries()].sort((a,b)=>b[1]-a[1]),Daily:days,Weekly:weeks.map(w=>({...w,label:w.label+'–'+w.end})),Monthly:months,
    Yearly:Object.entries(years).map(([label,value])=>({label,value}))}
}

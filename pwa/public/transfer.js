import {check,defaults,settings,entry,instant,cents,decimal,zoned,sum,uuid} from './core.js'
const columns='id,melbourne_time,kind,amount_aud,merchant,category,spending_type,method,source,duplicate_review'
export function csv(book){
  const quote=x=>'"'+(/^\s*[=+@-]|^[\r\t]/.test(x)?"'":'')+String(x).replaceAll('"','""')+'"'
  return '\uFEFF'+[columns,...book.rows.map(e=>[e.id,zoned(e.date),e.kind,decimal(e.cents),e.merchant,
    book.prefs.categories.find(c=>c.id===e.category)?.name||'',e.fixed?'Fixed':'Everyday',e.method,e.origin,e.review?'yes':'no'].map(quote).join(','))].join('\r\n')+'\r\n'
}
function parseCSV(text,prefs){
  const lines=[];let row=[],value='',quoted=false
  for(let i=0;i<text.length;i++){
    const c=text[i]
    if(c==='"'){
      if(quoted&&text[i+1]==='"'){value+='"';i++}else quoted=!quoted
    }else if(!quoted&&(c===','||c==='\n'||c==='\r')){
      row.push(value);value=''
      if(c!==','){
        if(row.length>1||row[0])lines.push(row)
        row=[]
        if(c==='\r'&&text[i+1]==='\n')i++
      }
    }else value+=c
  }
  if(value||row.length)lines.push([...row,value])
  check(!quoted&&lines.shift()?.join(',')===columns,'Use a CSV exported by Ledger.')
  return lines.map(fields=>{
    const [id,date,kind,amount,merchant,category,type,method,origin,review]=fields.map(s=>s.replace(/^'(?=\s*[=+@-]|[\r\t])/,''))
    check(fields.length===10&&['Fixed','Everyday'].includes(type)&&['yes','no'].includes(review),'Malformed CSV row.')
    let group=prefs.categories.find(c=>c.name.toLowerCase()===category.toLowerCase())
    if(!group&&category){group={id:uuid(),name:category,fixed:type==='Fixed',hidden:false};prefs.categories.push(group)}
    return {id,date:instant(date),kind,cents:cents(amount),merchant,category:group?.id||null,fixed:type==='Fixed',method,origin,review:review==='yes'}
  })
}
export function backup({rows,prefs,events=[]}){
  return JSON.stringify({format:'ledger-web',version:1,currency:'AUD',created:new Date().toISOString(),count:rows.length,net:sum(rows),rows,prefs,events},null,2)
}
export function decode(text,current=defaults()){
  check(typeof text==='string'&&text.length<16000000,'File too large.')
  const data=text.replace(/^\uFEFF/,'').trim()
  let prefs,rows,input,kind
  if(data.startsWith('{')){
    input=JSON.parse(data)
    check(input.currency==='AUD'&&input.version===1,'Only Ledger AUD version 1 is supported.')
    if(input.format==='ledger-web'){
      prefs=input.prefs;rows=input.rows;kind='Web JSON'
    }else{
      check(Array.isArray(input.book?.entries),'Invalid Swift backup.')
      prefs=input.book.prefs;kind='iOS JSON'
      // Swift Foundation JSONEncoder defaults to seconds from 2001-01-01, not Unix time.
      rows=input.book.entries.map(e=>{
        check(typeof e.date==='number','Invalid iOS timestamp.')
        return {...e,date:Math.round((e.date+978307200)*1000)}
      })
    }
  }else{
    prefs=structuredClone(current);rows=parseCSV(data,prefs);kind='CSV'
  }
  prefs=settings(prefs)
  check(Array.isArray(rows)&&rows.length<=3000,'Import up to 3,000 rows at a time.')
  const ids=new Set()
  rows=rows.map(r=>{
    const e=entry(r,prefs)
    check(!ids.has(e.id)&&e.id!=='prefs','Repeated transaction ID in file.')
    ids.add(e.id);return e
  })
  if(kind==='Web JSON')check(input.count===rows.length&&input.net===sum(rows),'Backup totals do not match.')
  return {rows,prefs,kind}
}
export function preview(book,data,replace=false){
  const prior=new Map(book.rows.map(r=>[r.id,r]))
  const inserted=[],conflicts=[],existing=[]
  const prefs=replace||!book.rows.length&&book.prefsRev==null?structuredClone(data.prefs):structuredClone(book.prefs)
  const mapping=new Map()
  for(const c of data.prefs.categories){
    const match=prefs.categories.find(x=>x.id===c.id)||prefs.categories.find(x=>x.name.toLowerCase()===c.name.toLowerCase())
    if(!match)prefs.categories.push(c)
    mapping.set(c.id,match?.id??c.id)
  }
  for(const item of data.rows){
    const e={...item,category:mapping.get(item.category)||null},old=prior.get(e.id)
    if(old&&!replace){
      if(JSON.stringify(entry(old,book.prefs))===JSON.stringify(e))existing.push(e)
      else conflicts.push(e)
    }else inserted.push(e)
  }
  const changes=inserted.map(value=>({id:value.id,base:null,value}))
  const op={id:uuid(),settings:settings(prefs),settingsBase:book.prefsRev,changes}
  if(replace)op.replace=book.version
  check(new TextEncoder().encode(JSON.stringify(op)).length<=1500000,'Split large files into smaller CSVs.')
  return {op,inserted,existing,conflicts,afterCount:(replace?0:book.rows.length)+inserted.length,afterSum:(replace?0:sum(book.rows))+sum(inserted)}
}

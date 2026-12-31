import {uuid,check,settings,entry,clean,cents,decimal,money,local,day,month,shift,melbourneTime,planFor,report,net,sum,classify,norm,kinds,payments} from './core.js'
import {book,issue,locked,busy,api,load,sync,save,logout} from './sync.js'
import {csv,backup,decode,preview} from './transfer.js'

const $=s=>document.querySelector(s),main=$('main'),nav=$('nav'),dialog=$('dialog')
const esc=s=>String(s??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&#39;')
const paths={
  Home:'M3 10 12 3 21 10V21H15V14H9V21H3Z',
  Transactions:'M5 3H19V21L15.5 19 12 21 8.5 19 5 21Z M9 8H15 M9 12H15',
  Insights:'M4 20V14H7V20Z M11 20V9H14V20Z M18 20V4H21V20Z',
  Settings:'M3 6H8 M12 6H21 M3 17H13 M17 17H21 M12 6a2 2 0 1 1-4 0 2 2 0 1 1 4 0 M17 17a2 2 0 1 1-4 0 2 2 0 1 1 4 0',
  add:'M5 12H19 M12 5V19',back:'M15 6 9 12 15 18',next:'M9 6 15 12 9 18',close:'M6 6 18 18 M18 6 6 18',
  sync:'M20 10a8 8 0 1 0 0 5 M20 4V10H14',eye:'M2 12Q12-3 22 12Q12 27 2 12 M15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
  coffee:'M3 7H17V12A7 7 0 0 1 3 12Z M17 8H19A3 3 0 0 1 17 14 M3 21H19 M8 2V4 M12 2V4',
  groceries:'M2 10H22L19 20H5Z M6 10 10 4 M18 10 14 4 M10 14V16 M14 14V16',
  transport:'M5 5Q5 3 8 3H16Q19 3 19 5V16Q19 18 17 18H7Q5 18 5 16Z M5 11H19 M8 15H9 M15 15H16 M8 18 5 21 M16 18 19 21',
  dining:'M5 3V8Q8 13 11 8V3 M8 3V21 M18 3Q13 7 15 13H18 M18 3V21',
  shopping:'M4 8H20L21 21H3Z M9 10V6A3 3 0 0 1 15 6V10',
  fitness:'M2 10V14 M5 6V18 M5 12H19 M19 6V18 M22 10V14',health:'M9 3H15V9H21V15H15V21H9V15H3V9H9Z',
  tag:'M3 4H12L21 13 13 21 3 11Z M8 8H8.1',
  wallet:'M4 6L17 3V6 M3 6H21V20H3Z M21 11H15V15H21',
  chart:'M11 3A9 9 0 1 0 21 13H11Z M14 3V10H21Q20 4 14 3Z',
  down:'M12 3V16 M6 10 12 16 18 10 M3 18V21H21V18',
  up:'M12 16V3 M6 9 12 3 18 9 M3 18V21H21V18',search:'M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0 M15 15 21 21'
}
paths.rent=paths.Home;paths.subscriptions=paths.sync
const icon=k=>'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="'+(Object.hasOwn(paths,k)?paths[k]:paths.tag)+'"/></svg>'
const btn=(a,text,cls='',label='')=>'<button type="button" class="'+cls+'" data-a="'+esc(a)+'"'+(label?' aria-label="'+esc(label)+'"':'')+'>'+text+'</button>'
const mini=(a,k,label)=>btn(a,icon(k),'mini',label)
const pair=(a,b,cls='')=>'<div class="pair '+cls+'"><span>'+a+'</span><b>'+b+'</b></div>'
const link=(a,t,v='',i)=>btn(a,(i?icon(i):'')+'<span>'+t+'</span><small>'+v+'</small>'+icon('next'),'link')
const empty=s=>'<p class="empty">'+s+'</p>'
const tabs=['Home','Transactions','Insights','Settings']
let tab='Home',ym=month(Date.now()),period='Daily',filters={},query='',limit=60,version='',reg,update=false
let notifyTimer,formSave,editing,importing,editPrefs,baseRev,submitting=false
const group=id=>book.prefs.categories.find(c=>c.id===id)
const category=id=>esc(group(id)?.name||'Uncategorised')
const cash=n=>book.prefs.mask?'••••':esc(money(n))
const fmt=(s,opts)=>new Date(s+'T12:00:00Z').toLocaleDateString('en-AU',{timeZone:'UTC',...opts})
const titleMonth=()=>fmt(ym+'-01',{month:'long',year:'numeric'})
const logo='<img class="logo" src="/icon-180.png" alt="">'
function notice(text){
  clearTimeout(notifyTimer)
  const node=dialog.open?$('#error'):$('#notice')
  node.textContent=text
  notifyTimer=setTimeout(()=>node.textContent='',5200)
}
function go(dest){
  tab=dest;limit=60;query='';filters={}
  if(tab==='Home')ym=month(Date.now())
  render();scrollTo(0,0)
}
function bar(value,max){
  return '<progress aria-label="Budget used" class="'+(value>max?'over':'')+'" max="'+max+'" value="'+Math.max(0,Math.min(max,value))+'"></progress>'
}
function budget(label,value,max){
  if(!max)return pair(label,cash(value))
  return '<div class="budget">'+pair(label,cash(value)+' / '+cash(max))+bar(value,max)+pair(Math.round(value/max*100)+'% used',cash(Math.abs(max-value))+(max<value?' over':' left'),'meta')+'</div>'
}
function monthPicker(){
  return '<div class="month">'+mini('prev','back','Previous month')+btn('month',titleMonth(),'monthName')+mini('next','next','Next month')+'</div>'
}
function activity(rows,dates=false){
  if(!rows.length)return empty('No transactions here yet.')
  let last=''
  return rows.map(e=>{
    const header=dates&&last!==e.day?'<h3>'+fmt(e.day,{weekday:'short',day:'numeric',month:'short',year:'numeric'})+'</h3>':''
    last=e.day
    const label=e.review?'Check duplicate':e.kind==='Expense'?category(e.category):e.kind
    return header+btn('edit:'+e.id,'<i class="bubble '+esc(e.category)+'">'+icon(e.category)+'</i><span><strong>'+esc(e.merchant||'Unknown merchant')+'</strong><small class="'+(e.review?'warn':'')+'">'+label+' · '+(dates?esc(e.method)+(e.origin==='Shortcut'?' · Auto':' · Manual'):e.day===day(Date.now())?'Today':fmt(e.day,{month:'short',day:'numeric'}))+'</small></span><b class="'+(e.kind==='Expense'?'':'green')+'">'+(e.kind==='Expense'?'':'+')+cash(e.cents)+'</b>','row')
  }).join('')
}
function chart(series,detail=false){
  if(!series.length||!series.some(d=>d.value)||book.prefs.mask)return empty(book.prefs.mask?'Amounts hidden':'No spending in this period.')
  const max=Math.max(0,...series.map(d=>d.value)),min=Math.min(0,...series.map(d=>d.value))
  const y=v=>8+94*(max-v)/(max-min),w=310/series.length
  let svg='<svg class="graph" aria-label="Net spending" viewBox="0 0 320 127" role="img">'
  for(const v of [max,(max+min)/2,min])svg+='<line x1="4" x2="316" y1="'+y(v)+'" y2="'+y(v)+'"/>'
  series.forEach(({label,value},i)=>{
    const x=5+w*i,mid=x+w/2,width=Math.min(32,w*.68)
    if(value)svg+='<rect x="'+(mid-width/2)+'" y="'+Math.min(y(0),y(value))+'" width="'+width+'" height="'+Math.max(1,Math.abs(y(0)-y(value)))+'" rx="'+Math.min(3,width/2)+'" class="'+(value<0?'negative':value===max?'peak':'')+'"><title>'+label+' · '+cash(value)+'</title></rect>'
    const step=Math.ceil(series.length/(label.length>=5?5:7))
    if((series.length-1-i)%step===0)svg+='<text x="'+Math.max(20,Math.min(300,mid))+'" y="121">'+(label.length===7?fmt(label+'-01',{month:'short'}):label)+'</text>'
  })
  return pair('Peak',cash(max),'meta')+svg+'</svg>'+(detail?'<details><summary>View values</summary>'+series.map(d=>pair(esc(d.label),cash(d.value))).join('')+'</details>':'')
}
function distribution(r,compact=false){
  const positive=r.cats.reduce((n,[,v])=>n+Math.max(0,v),0)
  if(!r.cats.length)return empty('Categories appear as you spend.')
  return r.cats.slice(0,compact?4:undefined).map(([id,n])=>{
    const pct=positive&&n>0?Math.round(100*n/positive):0
    return '<div class="share">'+pair('<i class="dot '+esc(id)+'"></i>'+category(id)+' <small>'+pct+'%</small>',cash(n))+'<progress class="'+esc(id)+'" aria-label="'+category(id)+' share" value="'+pct+'" max="100"></progress></div>'
  }).join('')
}
function comparison(r){
  const diff=r.total-r.previous
  return r.previous===null?'No prior spending to compare':diff===0?'Same as last month':cash(Math.abs(diff))+(diff>0?' more':' less')+' than '+(ym===month(Date.now())?'this time ':'')+'last month'
}
function home(r,p){
  const left=p.total-r.total
  return '<section class="hero"><div class="eyebrow">'+titleMonth()+' · AUD</div><h2 id="total">'+cash(r.total)+'</h2><small>'+comparison(r)+'</small>'+
    (p.total?'<div class="budget">'+pair(cash(Math.abs(left))+(left<0?' over budget':' left'),Math.round(r.total/p.total*100)+'% used')+bar(r.total,p.total)+'</div>':btn('budget','Set a monthly budget '+icon('next'),'setup'))+
    '<div class="three">'+[['Today',r.today],['Everyday',r.daily],['Fixed',r.fixed]].map(([a,b])=>'<div><small>'+a+'</small><b>'+cash(b)+'</b></div>').join('')+'</div></section>'+
    '<section>'+pair('<h2>Recent</h2>',btn('Transactions','See all','text'))+activity(book.rows.slice(0,4))+'</section>'+
    '<section>'+pair('<h2>Daily spending</h2>',btn('Insights','Insights','text'))+chart(r.Daily)+'</section><section><h2>By category</h2>'+distribution(r,true)+'</section>'
}
function insights(r,p){
  return monthPicker()+'<section><div class="eyebrow">Net spending · AUD</div><h2 class="big">'+cash(r.total)+'</h2><small>'+comparison(r)+'</small>'+
    '<div class="segments">'+['Daily','Weekly','Monthly','Yearly'].map(k=>btn('period:'+k,k,period===k?'active':'')).join('')+'</div>'+
    chart(r[period],true)+pair('Everyday per day',cash(r.average))+pair('Month-end estimate',r.forecast==null?'—':cash(r.forecast))+pair('Calendar year',cash(r.annual))+
    '<p>Estimate includes fixed costs booked so far and projects everyday spending only.</p></section>'+
    '<section>'+pair('<h2>Budget</h2>',btn('budget','Edit','text'))+budget('All spending',r.total,p.total)+budget('Fixed',r.fixed,p.fixed)+budget('Everyday',r.daily,p.daily)+Object.entries(p.limits).map(([k,v])=>budget(category(k),new Map(r.cats).get(k)||0,v)).join('')+'</section>'+
    '<section><h2>By category</h2>'+distribution(r)+'<p>Shares use positive category totals after refunds.</p></section>'+
    '<section><h2>Frequent merchants</h2>'+(r.most.slice(0,10).map(m=>pair(esc(m.name)+' <small>× '+m.count+'</small>',cash(m.value))).join('')||empty('No merchants yet.'))+'</section>'
}
function list(){
  const f=filters
  const rows=book.rows.filter(e=>(f.all||e.day.startsWith(ym))&&(!query||e.merchant.toLowerCase().includes(query.toLowerCase()))&&
    (!f.from||e.day>=f.from)&&(!f.to||e.day<=f.to)&&(!f.min||e.cents>=f.min)&&(!f.max||e.cents<=f.max)&&
    (!f.category||f.category===(e.category||'-'))&&(!f.origin||e.origin===f.origin)&&(!f.kind||e.kind===f.kind)&&(!f.review||e.review))
  return pair(rows.length+' transactions',cash(sum(rows)),'meta')+activity(rows.slice(0,limit),true)+(rows.length>limit?btn('more','Show more','secondary'):'')
}
function transactions(){
  return (filters.all?'<h3>All months</h3>':monthPicker())+'<div class="search">'+icon('search')+'<input type="search" id="q" aria-label="Search merchants" placeholder="Search merchants" value="'+esc(query)+'">'+mini('filter','Settings','Filters')+'</div>'+
    (Object.values(filters).some(Boolean)?btn('reset','Clear filters ×','text'):'')+'<div id="list">'+list()+'</div>'
}
function preferences(){
  return '<h3>Spending</h3><section>'+link('budget','Monthly budget',titleMonth(),'chart')+link('categories','Categories',book.prefs.categories.length,'tag')+link('rules','Merchant rules',Object.keys(book.prefs.rules).length,'Transactions')+link('shortcut','Apple Pay',book.tokenSince?'Token active':'Set up','wallet')+'</section>'+
    '<h3>Personal</h3><section>'+link('theme','Appearance & privacy',book.prefs.appearance,'eye')+link('files','Import & backup','','down')+link('syncInfo','Sync & storage',book.queue.length+' pending','sync')+'</section>'+
    '<h3>Ledger · '+esc(version)+'</h3><section>'+link(update?'update':'check',update?'Update available':'Check for updates')+link('out','Sign out & clear device')+'</section><p>AUD · Australia/Melbourne</p>'
}
function status(){
  return btn('sync','<i></i>'+(!navigator.onLine?'Offline':issue||book.conflict?'Sync failed':busy?'Syncing…':book.queue.length?'Pending':'Synced'),'status '+(issue||book.conflict||!navigator.onLine?'warn':''),'Sync now')
}
function render(){
  if(!book||locked){
    if(dialog.open)dialog.close()
    nav.innerHTML=''
    if(!$('#login'))main.innerHTML='<form id="login">'+logo+'<h1>Ledger</h1><p>Your personal spending, in AUD.</p><label>Access key<input required type="password" name="key" autocomplete="current-password" placeholder="Enter your owner key"></label><button class="primary">Sign in</button><p>Use a trusted device. Your ledger is saved here for offline access.</p></form>'
    return
  }
  document.documentElement.dataset.theme=book.prefs.appearance
  const dark=book.prefs.appearance==='Dark'||(book.prefs.appearance==='System'&&matchMedia('(prefers-color-scheme:dark)').matches)
  $('meta[name=theme-color]').content=dark?'#131816':'#f8f7f1'
  if($('#q')===document.activeElement){$('.status').outerHTML=status();$('#list').innerHTML=list();return}
  const h=tab==='Home',r=report(book.rows,ym),p=planFor(book.prefs,ym)
  main.innerHTML='<header>'+(h?logo:'')+'<h1>'+(h?'Ledger':tab)+'</h1>'+(h?mini('mask','eye',book.prefs.mask?'Show values':'Hide values'):'')+btn('add',icon('add'),'plus','Add transaction')+'</header>'+
    '<div class="signals">'+status()+(book.queue.length||issue||book.conflict?btn('syncInfo',book.queue.length+' pending · Details','text'):update?btn('update','Install update','text'):'')+'</div>'+
    (h?home(r,p):tab==='Transactions'?transactions():tab==='Insights'?insights(r,p):preferences())
  nav.innerHTML=tabs.map(k=>btn(k,icon(k)+k,k===tab?'current':'')).join('')
  nav.querySelector('.current').setAttribute('aria-current','page')
}

// Sheet inputs are inserted as escaped text. Only trusted component templates emit markup.
const field=(key,label,value='',type='text',attrs='')=>'<label>'+label+'<input name="'+key+'" type="'+type+'" value="'+esc(value)+'" '+attrs+'></label>'
const amount=(k,t,v)=>field(k,t,v?decimal(v):'','text','inputmode="decimal" placeholder="0.00"')
const toggle=(k,t,v)=>'<label class="toggle"><input type="checkbox" name="'+k+'" '+(v?'checked':'')+'>'+t+'</label>'
function select(k,t,items,v){
  return '<label>'+t+'<select name="'+k+'">'+items.map(x=>{
    const [key,name]=Array.isArray(x)?x:[x,x]
    return '<option value="'+esc(key)+'" '+(v===key?'selected':'')+'>'+esc(name)+'</option>'
  }).join('')+'</select></label>'
}
const groups=(v,all=false)=>book.prefs.categories.filter(c=>all||!c.hidden||v===c.id).map(c=>[c.id,c.name])
function sheet(title,html,handler,action='Save'){
  formSave=handler
  dialog.innerHTML='<header><h2>'+title+'</h2>'+mini('close','close','Close')+'</header><form>'+html+'<p id="error" role="alert"></p>'+(handler?'<button class="primary">'+action+'</button>':'')+'</form>'
  if(!dialog.open)dialog.showModal()
  dialog.scrollTop=0
}
function snapshot(){editPrefs=structuredClone(book.prefs);baseRev=book.prefsRev}
const savePrefs=()=>save({id:uuid(),changes:[],settings:settings(editPrefs),settingsBase:baseRev})
function edit(id,refund=false){
  snapshot()
  const old=book.rows.find(r=>r.id===id)
  editing=refund?null:old
  const e=refund?{...old,kind:'Refund',date:Date.now(),origin:'Manual',review:false}:old||{date:Date.now(),kind:'Expense',method:'Apple Pay'}
  sheet(editing?'Edit transaction':'New transaction',
    (e.review?'<p class="warn">Possible duplicate. Excluded from spending until you keep it. Delete it if already recorded.</p>':'')+
    select('kind','Type',kinds,e.kind)+amount('amount','Amount · AUD',e.cents)+field('merchant','Merchant',e.merchant,'text','maxlength="120"')+
    field('date','Melbourne time',local(e.date).slice(0,16),'datetime-local','required')+
    select('category','Category',[['','Uncategorised'],...groups(e.category)],e.category||'')+
    select('method','Payment',payments,e.method)+toggle('fixed','Fixed spending',e.fixed)+toggle('learn','Remember category for this merchant',false)+
    (editing?'<p>Source · '+(e.origin==='Shortcut'?'Apple Pay shortcut':'Manual')+'</p>'+(e.kind==='Expense'&&!e.review?btn('refund:'+id,'Record refund','secondary'):'')+btn('delete','Delete transaction','danger'):''),
    async d=>{
      const date=d.date===local(e.date).slice(0,16)?e.date:melbourneTime(d.date)
      const value=entry({id:editing?.id||uuid(),date,cents:cents(d.amount),merchant:d.merchant,category:d.category||null,
        kind:d.kind,method:d.method,origin:editing?.origin||'Manual',fixed:!!d.fixed,review:false},editPrefs)
      const op={id:uuid(),changes:[{id:value.id,base:editing?.rev??null,value}]}
      if(d.learn){
        check(norm(value.merchant)&&d.category,'Choose a category and enter a merchant.')
        editPrefs.rules[norm(value.merchant)]=d.category
        op.settings=settings(editPrefs);op.settingsBase=baseRev
      }
      await save(op)
    },e.review?'Keep this transaction':'Save')
  const f=$('dialog form').elements
  let chosen=false
  f.merchant.oninput=()=>{
    if(chosen)return
    const g=classify(f.merchant.value,editPrefs)
    f.category.value=g?.id||'';f.fixed.checked=!!g?.fixed
  }
  f.category.onchange=()=>{chosen=true;f.fixed.checked=!!group(f.category.value)?.fixed}
  f.fixed.onchange=()=>chosen=true
}
function filtersSheet(){
  const f=filters
  sheet('Filter transactions',toggle('all','Search all months',f.all)+field('from','From',f.from,'date')+field('to','To',f.to,'date')+
    amount('min','Minimum',f.min)+amount('max','Maximum',f.max)+select('category','Category',[['','Any'],['-','Uncategorised'],...groups(null,true)],f.category)+
    select('kind','Type',[['','Any'],...kinds],f.kind)+select('origin','Source',[['','Any'],['Shortcut','Apple Pay shortcut'],'Manual'],f.origin)+toggle('review','Only possible duplicates',f.review),
    d=>{
      if(d.min)d.min=cents(d.min)
      if(d.max)d.max=cents(d.max)
      check(!d.min||!d.max||d.min<=d.max,'Check the amount range.')
      check(!d.from||!d.to||d.from<=d.to,'Check the date range.')
      if(d.from||d.to)d.all=true
      filters=d;limit=60;render()
    },'Apply')
}
function plan(){
  snapshot()
  const p=planFor(editPrefs,ym),cats=editPrefs.categories
  sheet('Monthly budget',field('month','From month',ym,'month','required')+'<p>Applies until the next plan. Leave a limit blank to remove it.</p>'+
    amount('total','Total · AUD',p.total)+amount('daily','Everyday',p.daily)+amount('fixed','Fixed',p.fixed)+
    '<details><summary>Category limits</summary>'+cats.map(c=>amount('cap_'+c.id,esc(c.name),p.limits[c.id])).join('')+'</details>',async d=>{
      const next={limits:{}}
      for(const k of ['total','daily','fixed'])if(d[k])next[k]=cents(d[k])
      for(const c of cats)if(d['cap_'+c.id])next.limits[c.id]=cents(d['cap_'+c.id])
      editPrefs.plans[d.month]=next;await savePrefs()
    })
  $('input[name=month]').onchange=e=>{
    const next=planFor(editPrefs,e.target.value)
    for(const el of dialog.querySelectorAll('input[inputmode]')){
      const val=el.name.startsWith('cap_')?next.limits[el.name.slice(4)]:next[el.name]
      el.value=val?decimal(val):''
    }
  }
}
function categories(){
  snapshot()
  sheet('Categories',editPrefs.categories.map((c,i)=>'<div class="manage">'+btn('category:'+i,esc(c.name)+(c.hidden?' · Hidden':''),'text')+
    (i?mini('up:'+i,'up','Move up'):'')+(i<editPrefs.categories.length-1?mini('down:'+i,'down','Move down'):'')+'</div>').join('')+btn('category','New category','secondary'))
}
function rules(){
  snapshot()
  sheet('Merchant rules','<p>Your rules match the start of a merchant name and override built-in categories.</p>'+
    Object.entries(editPrefs.rules).map(([k,v],i)=>pair(esc(k)+' · '+category(v),mini('remove:'+i,'close','Remove rule'))).join('')+
    field('name','Merchant prefix','','text','required maxlength="120"')+select('category','Category',groups()),async d=>{
      check(norm(d.name)&&d.category,'Enter a merchant and choose a category.')
      editPrefs.rules[norm(d.name)]=d.category;await savePrefs()
    },'Save rule')
}
const endpoint=location.origin+'/api/v1/transactions/apple-pay'
function shortcut(){
  sheet('Apple Pay','<p>In Shortcuts, run a Transaction automation immediately. POST JSON with amount, merchant, currency (AUD), transactionDate (ISO 8601), source (apple_pay) and a stable idempotencyKey.</p>'+
    '<code>'+esc(endpoint)+'</code>'+btn('copyURL','Copy API address','secondary')+
    '<p>Authorization · Bearer + space + write token. Test with a small payment and check Recent.</p>'+
    btn('rotate',book.tokenSince?'Replace write token':'Create write token','primary')+(book.tokenSince?btn('revoke','Revoke token','danger'):'')+
    '<h3>Last requests</h3>'+(book.events.map(e=>pair(esc(e.status),local(e.stamp).replace('T',' '),'meta')).join('')||empty('No authenticated requests yet.')))
}
function files(){
  sheet('Import & backup','<p>'+book.rows.length+' records · '+cash(sum(book.rows))+' net spending</p>'+
    btn('json','Save JSON backup','primary')+btn('csv','Export CSV','secondary')+
    '<p>Files include private data. Save them in a safe place. JSON includes budgets, categories and rules.</p><label>Import Ledger JSON or CSV<input type="file" id="file" accept=".csv,.json,text/csv,application/json"></label>')
  $('#file').onchange=async e=>{
    try{
      const file=e.target.files[0]
      if(!file)return
      check(file.size<=16000000,'File too large.')
      importing=decode(await file.text(),book.prefs)
      review(false)
    }catch(err){notice(err.message)}
  }
}
function review(replace){
  const data=importing
  const v=preview(book,data,replace)
  sheet('Review '+data.kind,pair('File',data.rows.length+' · '+cash(sum(data.rows)))+
    pair('New',v.inserted.length)+pair('Already saved',v.existing.length)+pair('Skipped conflicts',v.conflicts.length)+
    pair('After import',v.afterCount+' · '+cash(v.afterSum))+
    (data.kind==='CSV'?'':btn('mode:'+(replace?'merge':'replace'),replace?'Switch to merge':'Switch to full restore','secondary'))+
    '<p>'+(replace?'Full restore replaces all records, rules and budgets. Export a backup first.':'Merge keeps existing IDs and settings. An empty, unconfigured ledger also imports settings.')+'</p>',
    async()=>{
      if(replace){
        check(navigator.onLine&&confirm('Replace all ledger data with this backup?'),'Restore cancelled or offline.')
        await sync({restore:v.op})
      }else{
        check(book.rows.length+v.inserted.length===v.afterCount,'Ledger changed. Preview again.')
        await save(v.op)
        await sync()
      }
      check(!book.queue.length&&!issue,'Saved locally. Sync before verifying totals.')
      check(book.rows.length===v.afterCount&&sum(book.rows)===v.afterSum,'Ledger changed. Compare totals before retrying.')
      return 'Verified · '+v.afterCount+' records · '+cash(v.afterSum)
    },replace?'Replace ledger':'Merge')
}
function download(type){
  const blob=new Blob([type==='csv'?csv(book):backup(book)],{type:type==='csv'?'text/csv;charset=utf-8':'application/json'})
  const a=document.createElement('a')
  a.href=URL.createObjectURL(blob);a.download='Ledger-'+day(Date.now())+'.'+type;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),30000)
}
function syncSheet(){
  sheet('Sync & storage','<p>Last sync · '+(book.last?local(book.last).replace('T',' '):'Never')+'</p>'+pair('Pending changes',book.queue.length)+
    '<p>Offline records are kept on this device. Reopen Ledger online to sync. Keep a JSON backup before clearing Safari data.</p>'+
    '<p class="warn">'+esc(book.conflict||issue)+'</p>'+btn('sync','Sync now','primary')+
    (book.conflict?btn('json','Save local backup','secondary')+btn('discard','Discard pending changes','danger'):''))
}
async function action(a){
  const [cmd,arg]=a.split(':')
  if(tabs.includes(cmd))return go(cmd)
  switch(cmd){
    case 'close':dialog.close();break
    case 'prev':case 'next':case 'month':ym=cmd==='month'?month(Date.now()):shift(ym,cmd==='next'?1:-1);render();break
    case 'period':period=arg;render();break
    case 'more':limit+=60;render();break
    case 'filter':filtersSheet();break
    case 'reset':filters={};render();break
    case 'edit':case 'add':case 'refund':edit(arg,cmd==='refund');break
    case 'delete':
      if(confirm('Delete this transaction?')){
        await save({id:uuid(),changes:[{id:editing.id,base:editing.rev,value:null}]});dialog.close()
      }break
    case 'budget':plan();break
    case 'categories':categories();break
    case 'up':case 'down':{
      const cats=editPrefs.categories
      cats.splice(+arg+(cmd==='up'?-1:1),0,...cats.splice(+arg,1))
      await savePrefs();categories();break
    }
    case 'category':{
      const c=editPrefs.categories[arg]||{id:uuid()}
      sheet('Category',field('name','Name',c.name,'text','required maxlength="50"')+toggle('fixed','Fixed by default',c.fixed)+toggle('hidden','Hidden',c.hidden),async d=>{
        Object.assign(c,{name:d.name,fixed:!!d.fixed,hidden:!!d.hidden})
        if(!arg&&!editPrefs.categories.includes(c))editPrefs.categories.push(c)
        await savePrefs()
      });break
    }
    case 'rules':rules();break
    case 'remove':delete editPrefs.rules[Object.keys(editPrefs.rules)[arg]];await savePrefs();rules();break
    case 'theme':
      snapshot()
      sheet('Appearance & privacy',select('appearance','Theme',['System','Light','Dark'],editPrefs.appearance)+toggle('mask','Hide amounts in summaries',editPrefs.mask)+toggle('cover','Hide page when inactive',editPrefs.cover),
        async d=>{Object.assign(editPrefs,{appearance:d.appearance,mask:!!d.mask,cover:!!d.cover});await savePrefs()});break
    case 'mask':snapshot();editPrefs.mask=!editPrefs.mask;await savePrefs();break
    case 'shortcut':shortcut();break
    case 'copyURL':case 'copyKey':await navigator.clipboard.writeText(cmd==='copyURL'?endpoint:$('#token').textContent);notice('Copied');break
    case 'rotate':case 'revoke':{
      if(book.tokenSince&&!confirm('The previous shortcut token will stop working. Continue?'))return
      const result=await api('token',{action:cmd})
      if(result.token)sheet('Write token','<p>Copy now. This token will not be shown again. Keep it in your private shortcut.</p><code id="token">'+esc(result.token)+'</code>'+btn('copyKey','Copy token','primary'))
      else dialog.close()
      await sync();break
    }
    case 'syncInfo':syncSheet();break
    case 'sync':await sync();if(dialog.open)syncSheet();else if(issue)notice(issue);break
    case 'discard':if(confirm('Discard all unsynced edits and reload the server copy?')){await sync({discard:true});dialog.close()}break
    case 'files':files();break
    case 'json':case 'csv':download(cmd);break
    case 'mode':review(arg==='replace');break
    case 'out':if(confirm('Clear all local records and sign out?')){await logout();location.reload()}break
    case 'check':check(reg,'Offline support unavailable.');await reg.update();notice(reg.installing||reg.waiting?'Update found':'Up to date');break
    case 'update':
      check(!book.queue.length&&!busy,'Finish syncing before updating.')
      if(reg?.waiting)reg.waiting.postMessage('activate')
      else location.reload()
  }
}
dialog.onclose=()=>{dialog.innerHTML='';importing=null;editing=null;formSave=null}
document.addEventListener('input',e=>{
  if(e.target.id==='q'){query=e.target.value;limit=60;$('#list').innerHTML=list()}
})
document.addEventListener('click',async e=>{
  const b=e.target.closest('[data-a]')
  if(!b||submitting)return
  try{await action(b.dataset.a)}catch(err){notice(err.message)}
})
document.addEventListener('submit',async e=>{
  e.preventDefault()
  if(submitting)return
  submitting=true
  const d=Object.fromEntries(new FormData(e.target))
  try{
    if(e.target.id==='login'){
      await sync({login:d.key.trim()})
      navigator.storage?.persist?.().catch(()=>{})
    }else{
      const message=await formSave(d)
      dialog.close()
      if(typeof message==='string')notice(message)
    }
  }catch(err){notice(err.message)}
  finally{submitting=false}
})
let today=day(Date.now())
function refresh(){
  if(document.hidden)return
  if(today!==day(Date.now())){
    today=day(Date.now());if(tab==='Home')ym=today.slice(0,7)
    render()
  }
  if(book&&!locked)sync()
}
addEventListener('ledgerchange',render)
addEventListener('online',refresh)
addEventListener('offline',render)
document.addEventListener('visibilitychange',()=>{
  document.body.classList.toggle('covered',document.hidden&&!!book?.prefs.cover)
  if(!document.hidden){refresh();reg?.update().catch(()=>{})}
})
setInterval(refresh,60000)
async function updates(){
  version=(await (await fetch('/version.json')).json()).version
  reg=await navigator.serviceWorker.register('/sw.js',{updateViaCache:'none'})
  const ready=()=>{if(reg.waiting&&navigator.serviceWorker.controller){update=true;render()}}
  ready()
  reg.onupdatefound=()=>{
    const sw=reg.installing
    sw.onstatechange=()=>{if(sw.state==='installed')setTimeout(ready,100)}
  }
  let controlled=!!navigator.serviceWorker.controller
  navigator.serviceWorker.oncontrollerchange=()=>{
    if(controlled&&!dialog.open&&!book?.queue.length&&!busy)location.reload()
    else if(controlled){update=true;render()}
    controlled=true
  }
}
load().then(refresh).catch(()=>{main.textContent='Allow website storage to open Ledger.'})
updates().catch(()=>notice('Could not prepare offline access. Reopen online.'))

import {createServer} from 'node:http'
import {createServer as secureServer} from 'node:https'
import {createHash} from 'node:crypto'
import {DatabaseSync} from 'node:sqlite'
import {readFileSync,readdirSync,mkdirSync} from 'node:fs'
import {fileURLToPath,pathToFileURL} from 'node:url'
import {join,extname} from 'node:path'
import worker from '../server/worker.js'
export const root=fileURLToPath(new URL('../',import.meta.url))
// Local adapter uses the same SQL as D1, including transaction rollback.
export function database(path=':memory:'){
  const db=new DatabaseSync(path)
  for(const file of readdirSync(join(root,'migrations')).sort())if(file.endsWith('.sql'))db.exec(readFileSync(join(root,'migrations',file),'utf8'))
  return {
    prepare(text){
      const st=db.prepare(text)
      return {bind(...args){return {
        first:async()=>st.get(...args)||null,all:()=>({results:st.all(...args)}),run:async()=>st.run(...args)
      }}}
    },
    batch(queries){
      db.exec('BEGIN IMMEDIATE')
      try{const results=queries.map(q=>q.all());db.exec('COMMIT');return results}
      catch(e){db.exec('ROLLBACK');throw e}
    },close:()=>db.close()
  }
}
export async function start({key,port=0,path,version,tls,unreachable}){
  if(!key)throw Error('Set OWNER_KEY in this terminal only.')
  const db=database(path)
  const env={DB:db,OWNER_KEY:key,ASSETS:{async fetch(r){
    const name=new URL(r.url).pathname.slice(1)||'index.html'
    if(!/^[a-zA-Z0-9._-]+$/.test(name)||name.startsWith('.')||name==='_headers')return new Response('Not found',{status:404})
    const type={'.html':'text/html','.css':'text/css','.js':'text/javascript','.webmanifest':'application/manifest+json','.png':'image/png','.json':'application/json'}[extname(name)]
    if(!type)return new Response('Not found',{status:404})
    try{
      let buf=readFileSync(join(root,'public',name))
      if(version&&['sw.js','version.json'].includes(name))buf=Buffer.from(buf.toString().replaceAll('1.0.0',version()))
      const headers={'Content-Type':type,'Cache-Control':'no-cache'}
      for(const line of readFileSync(join(root,'public/_headers'),'utf8').split('\n')){
        const m=/^  ([\w-]+): (.+)/.exec(line)
        if(m)headers[m[1]]=m[2]
      }
      if(version&&tls){
        // WebKit Playwright injects exactly this empty rule once per screenshot
        // to synchronise animations. Only permit it in the HTTPS test harness.
        const hash=createHash('sha256').update('body {}').digest('base64')
        headers['Content-Security-Policy']=headers['Content-Security-Policy'].replace(
          "style-src 'self'","style-src 'self' 'sha256-"+hash+"'")
      }
      return new Response(buf,{headers})
    }catch{return new Response('Not found',{status:404})}
  }}}
  const base=(tls?'https':'http')+'://127.0.0.1:'
  const server=(tls?secureServer.bind(null,tls):createServer)(async(req,res)=>{
    try{
      if(unreachable?.()){req.socket.destroy();return}
      const origin=base+server.address().port
      if(req.headers.host!==new URL(origin).host){res.writeHead(403);res.end();return}
      const parts=[];let n=0
      for await(const bytes of req){n+=bytes.length;if(n>1600000){res.writeHead(413);res.end();return}parts.push(bytes)}
      const headers=new Headers(req.headers);headers.set('CF-Connecting-IP','local')
      const r=new Request(new URL(req.url,origin),{method:req.method,headers,body:n?Buffer.concat(parts):undefined})
      const response=await worker.fetch(r,env)
      if(version&&response.status===403)console.warn('Origin check:',r.headers.get('Origin')===origin,r.headers.get('Origin')==='null',r.headers.has('Origin'),r.headers.get('X-Ledger')==='1')
      res.writeHead(response.status,Object.fromEntries(response.headers));res.end(Buffer.from(await response.arrayBuffer()))
    }catch{res.writeHead(500);res.end()}
  })
  await new Promise(resolve=>server.listen(port,'127.0.0.1',resolve))
  return {url:base+server.address().port,db,close:()=>{server.closeAllConnections();server.close();db.close()}}
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
  mkdirSync(join(root,'.local'),{recursive:true})
  const {url}=await start({key:process.env.OWNER_KEY,port:4173,path:join(root,'.local/dev.sqlite')})
  console.log('Ledger development server: '+url)
}

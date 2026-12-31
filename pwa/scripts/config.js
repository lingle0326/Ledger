import {readFileSync,writeFileSync} from 'node:fs'
const local=process.argv.includes('--local')
const id=local?'00000000-0000-4000-8000-000000000000':process.env.D1_DATABASE_ID
if(!id||!/^[\da-f]{8}(-[\da-f]{4}){3}-[\da-f]{12}$/i.test(id))throw Error('Missing D1_DATABASE_ID')
const config=JSON.parse(readFileSync('wrangler.json','utf8'))
config.d1_databases[0].database_id=id
writeFileSync('wrangler.deploy.json',JSON.stringify(config))
if(local){
  writeFileSync('.dev.vars','OWNER_KEY='+crypto.randomUUID()+crypto.randomUUID()+'\n',{flag:'wx',mode:0o600})
}
if(!local&&process.env.GITHUB_SHA){
  const version='1.0.0-'+process.env.GITHUB_SHA.slice(0,10)
  for(const file of ['public/version.json','public/sw.js'])writeFileSync(file,readFileSync(file,'utf8').replaceAll('1.0.0',version))
}

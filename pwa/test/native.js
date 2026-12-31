import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {join} from 'node:path'
import {decode,preview} from '../public/transfer.js'
import {sum} from '../public/core.js'
const read=ext=>decode(readFileSync(join(process.argv[2],'native.'+ext),'utf8'))
const data=read('json'),csv=read('csv')
assert.deepEqual(data.rows,csv.rows)
assert.equal(data.rows[0].date,1767225600000)
assert.equal(data.rows[0].origin,'Shortcut')
assert.equal(data.rows[1].category,null)
assert.equal(data.rows[1].merchant,'Cafe, "A"')
assert.equal(data.rows[2].review,true)
assert.equal(data.prefs.rules['market lane'],'coffee')
assert.equal(data.prefs.plans['2026-01'].total,180000)
assert.equal(sum(data.rows),425)
assert.equal(preview({...data,prefsRev:null},csv).existing.length,3)
console.log('Swift native JSON and CSV → web records match: 3 entries, AUD 4.25 net')

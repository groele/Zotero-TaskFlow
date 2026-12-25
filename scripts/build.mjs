import { execFileSync } from 'node:child_process'
import { readFileSync, mkdirSync } from 'node:fs'
import { createHash } from 'node:crypto'
const version=JSON.parse(readFileSync('package.json')).version
const target='dist/zotero-taskflow-'+version+'.xpi'
mkdirSync('dist',{recursive:true})
execFileSync('python',['-B','scripts/build-package.py','--output',target,'--update-feeds'],{stdio:'inherit'})
const bytes=readFileSync(target)
const feed=JSON.parse(readFileSync('update.json')).addons['taskflow@groele.org'].updates[0]
if('sha512:'+createHash('sha512').update(bytes).digest('hex')!==feed.update_hash)throw Error('Update feed mismatch')
console.log(target,createHash('sha256').update(bytes).digest('hex'))

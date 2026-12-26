// After a build: point scroll.html at scroll3d.js?v=<content hash>, so a new deploy is never served from a stale cache
import { readFileSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
const v = createHash('sha1').update(readFileSync('public/scroll3d.js')).digest('hex').slice(0, 10)
const page = 'public/scroll.html'
const html = readFileSync(page, 'utf8'), next = html.replace(/scroll3d\.js(\?v=[0-9a-f]+)?(?=['"])/g, `scroll3d.js?v=${v}`)
if (next === html && !html.includes(`?v=${v}'`)) throw new Error('scroll3d.js import not found in ' + page)
writeFileSync(page, next)
console.log('scroll3d.js?v=' + v)

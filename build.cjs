'use strict'
const fs=require('node:fs')
const path=require('node:path')
const crypto=require('node:crypto')
const assert=require('node:assert/strict')
const read=name=>fs.readFileSync(path.join(__dirname,name),'utf8').replace(/\r\n/g,'\n')
const scripts=['parse.js','render.js','selection.js','web/text.js','web/ui.js']
const hash=s=>crypto.createHash('sha256').update(s).digest('base64')
const css=read('web/style.css')
const demo=Object.fromEntries(['en','zh'].map(lang=>[lang,read('examples/save-'+lang+'.json')]))
const code=['globalThis.TurnExamples='+JSON.stringify(demo)+';',...scripts.map(read)]
const printCss=require('./render.js').html([]).match(/<style>([\s\S]+?)<\/style>/)[1]
const icon=Buffer.from(read('web/mark.svg')).toString('base64')
assert(!css.includes('</style')&&code.every(s=>!/<\/script/i.test(s)))
const policy=[
  "default-src 'none'",
  "img-src data:", "frame-src 'self' blob:",
  "style-src 'sha256-"+hash(css)+"' 'sha256-"+hash(printCss)+"'",
  "script-src "+code.map(x=>"'sha256-"+hash(x)+"'").join(' '),
  "base-uri 'none'", "form-action 'none'", "object-src 'none'"
].join('; ')
const replace=(text,key,value)=>{
  assert.equal(text.split(key).length,2,key)
  return text.replace(key,()=>value)
}
let html=read('web/page.html')
for(const [k,v]of Object.entries({POLICY:policy,ICON:icon,CSS:css,SCRIPTS:code.map(s=>'<script>'+s+'</script>').join('\n')})){
  html=replace(html,'{{'+k+'}}',v)
}
assert(!/<script[^>]+\ssrc\s*=|<link[^>]+stylesheet|<img[^>]+\ssrc\s*=[\x22\x27]https?:/i.test(html))
const file=path.join(__dirname,'docs','index.html')
if(process.argv.includes('--check')){
  assert(fs.existsSync(file)&&read('docs/index.html')===html,'Run node build.cjs to update docs/index.html')
}else{
  fs.mkdirSync(path.dirname(file),{recursive:true})
  fs.writeFileSync(file,html)
}
console.log('docs/index.html',Buffer.byteLength(html),'bytes',crypto.createHash('sha256').update(html).digest('hex'))

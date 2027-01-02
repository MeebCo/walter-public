// Stage server for the recitation example. Starts Walter with an optional
// edge-tts speech adapter (better voices + reliable file playback) when the
// `edge-tts` Python package is available, and serves example assets from
// ./assets at /recite-assets/*. Without edge-tts it falls back to the
// built-in browser speech path.
//
//   node examples/recite/serve.mjs
//
// Env: DEMO_VOICE (default en-US-ChristopherNeural), DEMO_PYTHON (default
// python), MEEBIT_PORT (default 8799).
import {createServer} from '../../server.mjs'
import {estimateCues} from '../../speech.mjs'
import {execFile} from 'node:child_process'
import {promisify} from 'node:util'
import {mkdtemp,readFile,rm} from 'node:fs/promises'
import {dirname,extname,join} from 'node:path'
import {fileURLToPath} from 'node:url'
import {tmpdir} from 'node:os'

const run=promisify(execFile)
const here=dirname(fileURLToPath(import.meta.url))
const ASSETS=join(here,'assets')
const VOICE=process.env.DEMO_VOICE||'en-US-ChristopherNeural'
const PY=process.env.DEMO_PYTHON||'python'
const ASSET_MIME={'.png':'image/png','.svg':'image/svg+xml','.jpg':'image/jpeg','.jpeg':'image/jpeg','.webp':'image/webp'}

const audioSeconds=vtt=>{
  let end=0
  for(const m of vtt.matchAll(/(\d+):(\d+):(\d+)[.,](\d+)\s*-->\s*(\d+):(\d+):(\d+)[.,](\d+)/g)){
    const e=(+m[5])*3600+(+m[6])*60+(+m[7])+(+m[8])/1000
    if(e>end)end=e
  }
  return end
}

const edgeTts=await run(PY,['-m','edge_tts','--help'],{timeout:10000}).then(()=>true).catch(()=>false)
if(!edgeTts)console.warn('[recite] edge-tts not found — falling back to browser speech synthesis. For the natural neural voice: pip install edge-tts')
else console.log(`[recite] edge-tts speech adapter enabled (voice: ${VOICE})`)

createServer({
  port:Number(process.env.MEEBIT_PORT||8799),
  routes:async(req,res,{pathname,send})=>{
    if(req.method!=='GET'||!pathname.startsWith('/recite-assets/'))return false
    const name=pathname.slice('/recite-assets/'.length)
    const type=name&&!name.includes('..')&&!/[/\\]/.test(name)?ASSET_MIME[extname(name).toLowerCase()]:undefined
    if(!type){send(404,{});return true}
    try{
      res.writeHead(200,{'Content-Type':type})
      res.end(await readFile(join(ASSETS,name)))
    }catch{send(404,{})}
    return true
  },
  ...(edgeTts?{speech:{
    speak:async line=>{
      const dir=await mkdtemp(join(tmpdir(),'meeb-'))
      const mp3=join(dir,'a.mp3'),vtt=join(dir,'a.vtt')
      try{
        await run(PY,['-m','edge_tts','--voice',VOICE,'--text',line,'--write-media',mp3,'--write-subtitles',vtt],{timeout:30000})
        const [audio,sub]=await Promise.all([readFile(mp3),readFile(vtt,'utf8')])
        const dur=audioSeconds(sub)
        const est=estimateCues(line)
        const estEnd=est.at(-1)?.end||Math.max(0.8,line.length*0.065)
        const k=dur>0?dur/estEnd:1
        const cues=est.map(c=>({start:c.start*k,end:c.end*k,value:c.value}))
        return {audio:audio.toString('base64'),mouthCues:cues,cues,voice:VOICE}
      }finally{
        rm(dir,{recursive:true,force:true}).catch(()=>{})
      }
    }
  }}:{})
})

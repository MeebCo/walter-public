// Drives a scripted recitation on the stage: sends each chunk to POST /act
// (moves + line + monitor visual) and waits for speech to finish between
// chunks via GET /observe.
//
//   node examples/recite/recite.mjs [path/to/script.json]
//
// Script formats:
//   [{moves, line, delivery, mood, visual}, ...]           — chunks only
//   {intro:{moves, visual}, chunks:[...]}                  — silent intro
//     move (e.g. a logo on the monitor) before chunk 1
//
// Env: MEEBIT_URL (default http://127.0.0.1:8799)
import {readFile} from 'node:fs/promises'
import {resolve} from 'node:path'

const BASE=process.env.MEEBIT_URL||'http://127.0.0.1:8799'
const scriptPath=process.argv[2]?resolve(process.argv[2]):new URL('./script.json',import.meta.url)
const raw=JSON.parse(await readFile(scriptPath,'utf8'))
const intro=Array.isArray(raw)?null:raw.intro||null
const script=Array.isArray(raw)?raw:raw.chunks||[]
if(!script.length){console.error('script has no chunks');process.exit(1)}

const sleep=ms=>new Promise(r=>setTimeout(r,ms))
const observe=async()=>(await fetch(BASE+'/observe')).json()

for(const [i,c] of script.entries()){
  if(typeof c.line!=='string'||!c.line.trim()||c.line.length>960){
    console.error(`chunk ${i+1}: line must be 1-960 chars (got ${c.line?.length})`);process.exit(1)
  }
  if(c.moves&&!Array.isArray(c.moves)){console.error(`chunk ${i+1}: moves must be an array`);process.exit(1)}
}

const waitViewer=async()=>{
  for(let i=0;i<60;i++){
    const o=await observe().catch(()=>null)
    if(o&&o.viewers===1)return
    await sleep(500)
  }
  console.error(`Timed out waiting for exactly 1 stage tab. Open ${BASE} in exactly one tab, click once, and retry.`)
  process.exit(1)
}
await waitViewer()

const act=async plan=>{
  for(let i=0;i<3;i++){
    const res=await fetch(BASE+'/act',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(plan)})
    const body=await res.json().catch(()=>({}))
    if(res.ok)return
    if(res.status===409){await waitViewer();continue}
    console.error(`POST /act failed (${res.status}):`,body);process.exit(1)
  }
  console.error('POST /act still failing after retries');process.exit(1)
}

if(intro){
  await act({onBell:false,moves:['faceDesk'],...intro})
  console.log('[intro] visual set — starting narration')
  await sleep(2500)
}

let truncated=0
for(const [i,chunk] of script.entries()){
  const plan={onBell:false,...chunk}
  await act(plan)
  const est=Math.max(0.8,plan.line.length*0.065)
  console.log(`[${i+1}/${script.length}] ${plan.line.length} chars, ~${est.toFixed(0)}s expected`)

  const t0=Date.now()
  await sleep(1500)
  let sawSpeaking=false,speakingMs=0
  const deadline=Date.now()+180_000
  for(;;){
    const {state}=await observe().catch(()=>({}))
    if(state?.speaking){sawSpeaking=true;speakingMs+=500}
    const queued=(state?.queue||[]).length
    if(sawSpeaking&&!state.speaking&&!state.current&&!queued)break
    if(!sawSpeaking&&Date.now()-t0>15_000){console.log('  (no speaking observed — continuing)');break}
    if(Date.now()>deadline){console.error('  timed out — continuing to next chunk');break}
    await sleep(500)
  }
  const ratio=sawSpeaking?speakingMs/1000/est:0
  if(sawSpeaking&&ratio<0.6)console.log(`  WARNING: spoke ~${(speakingMs/1000).toFixed(0)}s vs ~${est.toFixed(0)}s expected — possible truncation`),truncated++
  await sleep(500)
}
console.log(truncated?`Done with ${truncated} possibly-truncated chunk(s) — review before recording.`:'Done.')

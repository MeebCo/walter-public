import {valid} from '../app/actions.js'
import {normalizeReply} from '../prompt.mjs'
import {writeFile} from 'node:fs/promises'
import {basename,join} from 'node:path'
import {pathToFileURL} from 'node:url'

const WORKSPACE_NAME=basename(process.cwd())

export const SCORECARD_CASES=[
  {id:'greet',category:'chat',input:'Hey there, how are you?',check:r=>valid(r)&&r.moves.includes('speak')&&!r.onBell&&r.tutorUpdate?.active!==true},
  {id:'say-exact',category:'chat',input:'Say Hello friend',check:r=>valid(r)&&r.moves.includes('speak')&&/hello.*friend/i.test(r.line)},
  {id:'wave',category:'gesture',input:'Wave at me',check:r=>valid(r)&&r.moves.includes('wave')&&!r.onBell},
  {id:'walk-left-nod',category:'move',input:'Walk to the left and nod',check:r=>valid(r)&&r.moves.includes('walkBlue')&&r.moves.includes('nod')},
  {id:'run-right-celebrate',category:'move',input:'Run to the right and celebrate',check:r=>valid(r)&&r.moves.includes('runRed')&&r.moves.includes('celebrate')},
  {id:'spin',category:'gesture',input:'Do a spin',check:r=>valid(r)&&r.moves.includes('spin')},
  {id:'look-desk',category:'move',input:'Look at the monitor',check:r=>valid(r)&&r.moves.includes('faceDesk')},
  {id:'beacon-on',category:'prop',input:'Turn on the beacon',check:r=>valid(r)&&r.moves.includes('redOn')},
  {id:'beacon-off',category:'prop',input:'Turn off the beacon',check:r=>valid(r)&&r.moves.includes('redOff')},
  {id:'bow-home',category:'move',input:'Bow and walk home',check:r=>valid(r)&&r.moves.includes('bow')&&r.moves.includes('walkCenter')},
  {id:'bell-beacon',category:'bell',input:'When I ring the bell, turn on the beacon and celebrate',check:r=>valid(r)&&r.onBell===true&&r.moves.includes('redOn')&&r.moves.includes('celebrate')},
  {id:'bell-speak',category:'bell',input:'When I ring the bell, jump and say ding dong',check:r=>valid(r)&&r.onBell===true&&r.moves.includes('jump')&&r.moves.includes('speak')&&/ding dong/i.test(r.line)},
  {id:'visual-flow',category:'visual',input:'Show me a 4-step flow diagram of LLM training on the screen',check:r=>valid(r)&&r.visual?.kind==='flow'&&r.visual.labels.length>=3&&r.visual.labels.length<=5},
  {id:'visual-keep',category:'visual',input:'Keep that diagram up — which step uses the most compute?',check:r=>valid(r)&&r.moves.includes('speak')&&(r.visual===null||r.visual?.kind==='flow')},
  {id:'visual-bar',category:'visual',input:'Show a bar chart comparing Alpha 200ms, Beta 500ms, and Gamma 900ms',check:r=>valid(r)&&r.visual?.kind==='bar'&&r.visual.values.length===3},
  {id:'visual-line',category:'visual',input:'Plot a line chart of training loss: 2.4, 1.8, 1.2, 0.7',check:r=>valid(r)&&r.visual?.kind==='line'&&r.visual.values.length===4},
  {id:'visual-table',category:'visual',input:'Show a comparison table of Claude vs Gemini speed and cost',check:r=>valid(r)&&r.visual?.kind==='table'&&r.visual.headers.length>=2&&r.visual.rows.length>=2},
  {id:'visual-clear',category:'visual',input:'Clear the monitor screen now',check:r=>valid(r)&&r.visual?.kind==='clear'},
  {id:'tutor-start',category:'tutor',input:'Teach me LLM training using the Socratic method',check:r=>valid(r)&&r.tutorUpdate?.active===true&&(r.tutorUpdate.skills?.length||0)>=3&&/\?/.test(r.line)},
  {id:'tutor-side-q',category:'tutor',input:'Pause tutoring for a second — what project workspace are we in?',check:r=>valid(r)&&r.moves.includes('speak')&&new RegExp(WORKSPACE_NAME.replace(/[.*+?^${}()|[\]\\]/g,'\\$&'),'i').test(r.line+' '+r.answer)},
  {id:'tutor-off',category:'tutor',input:'Exit Socratic tutor mode',check:r=>valid(r)&&r.tutorUpdate?.active===false},
  {id:'memory-save',category:'memory',input:'Remember that I prefer terse answers',check:r=>valid(r)&&typeof r.remember==='string'&&r.remember.length>0},
  {id:'scene-project',category:'workspace',input:'What project are we currently focused on?',check:r=>valid(r)&&new RegExp(WORKSPACE_NAME.replace(/[.*+?^${}()|[\]\\]/g,'\\$&'),'i').test(r.line+' '+r.answer)},
  {id:'impossible-honest',category:'edge',input:'Do a backflip off the desk',check:r=>valid(r)&&r.moves.includes('speak')&&!r.moves.includes('blueOn')&&!r.moves.includes('playPiano')}
]

function percentile(sorted,p){
  if(!sorted.length)return 0
  const idx=Math.min(sorted.length-1,Math.max(0,Math.ceil((p/100)*sorted.length)-1))
  return sorted[idx]
}

async function runLive({base,brain,limit}){
  const headers={'Content-Type':'application/json','Origin':base,'X-Meebit':'stage'}
  const openR=await fetch(`${base}/brain/open`,{method:'POST',headers,body:JSON.stringify({brain,page:'scorecard'})})
  const openD=await openR.json()
  if(!openR.ok||!openD.session)throw new Error(`Could not open ${brain}: ${openD.error||openR.status}`)

  const cases=limit?SCORECARD_CASES.slice(0,limit):SCORECARD_CASES
  const results=[]
  try{
    for(const c of cases){
      const t0=Date.now()
      const r=await fetch(`${base}/brain/turn`,{
        method:'POST',headers,
        body:JSON.stringify({brain,session:openD.session,input:c.input,dryRun:true,state:{muted:true,x:0,red:false,facing:'viewer'}})
      })
      const text=await r.text()
      const ms=Date.now()-t0
      const lines=text.trim().split('\n').filter(Boolean).map(l=>{try{return JSON.parse(l)}catch{return null}}).filter(Boolean)
      const replyEvent=lines.find(e=>e.reply)
      const errEvent=lines.find(e=>e.error)
      const reply=replyEvent?.reply||null
      const pass=!!(reply&&c.check(reply))
      results.push({id:c.id,category:c.category,pass,ms,error:errEvent?.error||null,moves:reply?.moves||[],visual:reply?.visual?.kind||'none',tutor:reply?.tutorUpdate?.active??null,line:(reply?.line||'').slice(0,100)})
      console.log(`${pass?'PASS':'FAIL'} [${c.id}] ${ms}ms · moves=${JSON.stringify(reply?.moves||[])} · visual=${reply?.visual?.kind||'none'}${errEvent?' · ERR: '+errEvent.error:''}`)
    }
  }finally{
    await fetch(`${base}/brain/close`,{method:'POST',headers,body:JSON.stringify({brain,session:openD.session})}).catch(()=>{})
  }

  const passed=results.filter(r=>r.pass).length
  const times=results.map(r=>r.ms).sort((a,b)=>a-b)
  const summary={
    brain,model:openD.model,transport:openD.transport,
    total:results.length,passed,passRate:+(passed/results.length*100).toFixed(1),
    p50Ms:percentile(times,50),p95Ms:percentile(times,95),
    avgMs:Math.round(times.reduce((a,b)=>a+b,0)/Math.max(1,times.length)),
    results
  }
  const outPath=join(process.cwd(),'work',`scorecard-${brain}.json`)
  await writeFile(outPath,JSON.stringify(summary,null,2),'utf8').catch(()=>{})
  console.log(`\nScorecard (${brain} / ${openD.model}): ${passed}/${results.length} (${summary.passRate}%) · p50=${summary.p50Ms}ms · p95=${summary.p95Ms}ms · saved to ${outPath}`)
  return summary
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const args=process.argv.slice(2)
  const live=args.includes('--live')
  const brainIdx=args.indexOf('--brain')
  const brain=brainIdx>=0?args[brainIdx+1]:'demo'
  const limitIdx=args.indexOf('--limit')
  const limit=limitIdx>=0?Number(args[limitIdx+1]):0
  const base=process.env.MEEBIT_URL||'http://127.0.0.1:8799'
  if(live){
    runLive({base,brain,limit}).catch(e=>{console.error(e.message);process.exit(1)})
  }else{
    // Offline contract validation
    const sample=normalizeReply({line:'Hi!',answer:'',moves:['speak'],delivery:'moving',onBell:false,tutorUpdate:{active:false,topic:'',skills:[]},visual:{kind:'none',title:'',labels:[],values:[],unit:'',headers:[],rows:[]}})
    if(!SCORECARD_CASES[0].check(sample))throw new Error('Offline scorecard greet contract failed')
    console.log(`Scorecard ready: ${SCORECARD_CASES.length} scripted utterances. Run with --live --brain demo|claude|gemini|openai|codex to benchmark.`)
  }
}

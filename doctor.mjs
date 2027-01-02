// `doctor`: one readable report on what works and what to do about anything that does not.
import {access} from 'node:fs/promises'
import {constants} from 'node:fs'
import {BUNDLED_MEEBITS,findGlbPath,loadEnvFiles} from './meebits.mjs'
import {DEFAULT_PORT,ENGINE_ROOT,VERSION,commandFor,isPortFree,parsePort,probeStage,resolveStageUrl} from './runtime.mjs'

const MARK={ok:'✓',info:'·',warn:'!',fail:'✗'}

export function formatReport({checks,ok}){
  const lines=['',`  Walter ${VERSION} checkup`,'']
  let group=''
  for(const c of checks){
    if(c.group!==group){group=c.group;lines.push(`  ${group}`)}
    lines.push(`    ${MARK[c.status]} ${c.label}: ${c.detail}`)
    if(c.fix)lines.push(`        ${c.fix}`)
  }
  lines.push('',ok?'  Everything needed to run is in place.':'  Something needs fixing before Walter can run. See the ✗ lines above.','')
  return lines.join('\n')
}

export async function runDoctor({env=process.env,fetchImpl=fetch,nodeVersion=process.versions.node,...opts}={}){
  process.chdir(ENGINE_ROOT)
  loadEnvFiles(ENGINE_ROOT)
  const checks=[]
  const add=(group,label,status,detail,fix='')=>checks.push({group,label,status,detail,...(fix?{fix}:{})})

  const [major,minor]=nodeVersion.split('.').map(Number)
  const nodeOk=major>20||(major===20&&minor>=10)
  add('Basics','Node',nodeOk?'ok':'fail',nodeVersion,nodeOk?'':'Walter needs 20.10 or newer. Get it at https://nodejs.org')
  const missing=[]
  for(const m of BUNDLED_MEEBITS)if(!await findGlbPath(m.id))missing.push(m.id)
  for(const f of ['app/index.html','app/vendor'])await access(`${ENGINE_ROOT}/${f}`,constants.R_OK).catch(()=>missing.push(f))
  add('Basics','Files',missing.length?'fail':'ok',missing.length?`missing ${missing.join(', ')}`:`${BUNDLED_MEEBITS.length} Meebits and the stage are here`,missing.length?'Download or clone the repo again.':'')

  const url=await resolveStageUrl(env)
  const stage=await probeStage(url,{fetchImpl})
  if(stage){
    const n=stage.viewers
    add('Basics','Stage',n===1?'ok':'warn',`running at ${url}, open in ${n} browser tab${n===1?'':'s'}`,n===1?'':n?'Close the extra tabs so agents know which one to use.':`Open ${url} in a browser so agents can use it.`)
  }else{
    const port=parsePort(env.MEEBIT_PORT)||DEFAULT_PORT
    const free=await isPortFree(port)
    add('Basics','Stage',free?'info':'warn',free?`not running. Port ${port} is free`:`not running. Another app is using port ${port}`,free?`Start it: ${commandFor('start',{env})}`:env.MEEBIT_PORT?'Change MEEBIT_PORT to a free port.':'Walter will pick the next free port by itself.')
  }

  const [{claudeAvailability},{geminiAvailability},{openaiAvailability},{codexAvailability},{detectLocal,testProvider}]=await Promise.all([
    import('./claude.mjs'),import('./gemini.mjs'),import('./openai.mjs'),import('./codex.mjs'),import('./providers.mjs')
  ])
  const cfgOpts={env,...opts}
  const [claude,gemini,openai,codex,local]=await Promise.all([
    claudeAvailability(cfgOpts),geminiAvailability(cfgOpts),openaiAvailability(cfgOpts),codexAvailability(),detectLocal({fetchImpl,env})
  ])
  add('AI brains','Demo','ok','always available, no key needed')
  if(claude.hasCli){
    const r=await testProvider('claude-cli',{},{fetchImpl,...cfgOpts})
    add('AI brains','Claude Code',r.ok?'ok':'warn',r.message)
  }else add('AI brains','Claude Code','info','not installed')
  add('AI brains','Codex CLI',codex.available?'ok':'info',codex.available?'installed':'not installed')
  for(const [label,s] of [['Ollama',local.ollama],['LM Studio',local.lmstudio]]){
    add('AI brains',label,s.running?(s.models.length?'ok':'warn'):'info',
      s.running?(s.models.length?`running with ${s.models.slice(0,4).join(', ')}${s.models.length>4?` and ${s.models.length-4} more`:''}`:'running, but no chat models are installed'):'not running',
      s.running&&!s.models.length?(label==='Ollama'?'Try: ollama pull llama3.2':'Download a model in LM Studio.'):'')
  }
  add('AI brains','Anthropic key',claude.hasApiKey?'ok':'info',claude.hasApiKey?'saved':'not set')
  add('AI brains','Gemini key',gemini.available?'ok':'info',gemini.available?`saved, using ${gemini.model}`:'not set')
  add('AI brains','OpenAI-compatible',openai.available?'ok':'info',openai.available?`${openai.baseUrl}, using ${openai.model}`:'not set')

  const [{isServerTtsAvailable},{isServerSttAvailable}]=await Promise.all([import('./speech.mjs'),import('./listen.mjs')])
  add('Voice','Speaking','ok',isServerTtsAvailable()?'uses this computer\'s built-in voices':'uses your browser\'s voices')
  add('Voice','Listening','ok',await isServerSttAvailable()?'transcribed on this computer':'uses your browser. Chrome or Edge works best')

  const {handleRpcMessage}=await import('./mcp.mjs')
  const tools=(await handleRpcMessage({jsonrpc:'2.0',id:1,method:'tools/list'})).result?.tools?.length||0
  add('Coding agents','MCP server',tools?'ok':'fail',tools?`ready with ${tools} tools`:'did not respond')
  const {CLIENT_LABELS,CLIENTS,detectClients,isConnected}=await import('./connect.mjs')
  const found=await detectClients({env,...opts})
  for(const id of CLIENTS){
    if(!found[id]){add('Coding agents',CLIENT_LABELS[id],'info','not found on this computer');continue}
    const linked=await isConnected(id,{env,...opts})
    add('Coding agents',CLIENT_LABELS[id],linked?'ok':'info',linked?'connected':'found, not connected yet',linked?'':`Connect it: ${env.npm_lifecycle_event?`npm run connect -- --${id}`:`${commandFor('connect',{env})} --${id}`}`)
  }
  return {ok:checks.every(c=>c.status!=='fail'),version:VERSION,checks}
}

// Starts the stage, explains what it found, and handles a busy port without a stack trace.
import {DEFAULT_PORT,ENGINE_ROOT,clearRuntime,commandFor,isPortFree,nextFreePort,openBrowser,parsePort,probeStage,writeRuntime} from './runtime.mjs'
import {loadEnvFiles} from './meebits.mjs'

const BRAIN_NAMES={claude:'Claude',gemini:'Gemini',openai:'OpenAI-compatible',codex:'Codex CLI'}

export function describeBrain(boot){
  const id=boot?.defaultBrain||'demo'
  const info=boot?.brains?.[id]||{}
  if(id==='demo')return 'Demo mode, no key needed. Use Connect in the app to add an AI.'
  if(id==='claude'&&info.transport==='cli')return 'Claude, through Claude Code on this computer'
  return `${BRAIN_NAMES[id]||id}${info.model?` (${info.model})`:''}`
}

export function banner({url,brain,note='',env=process.env,color=false}){
  const c=(code,s)=>color?`\x1b[${code}m${s}\x1b[0m`:s
  return [
    '',
    `  ${c('1','Walter is on stage')}`,
    ...(note?[`  ${note}`]:[]),
    '',
    `  Open     ${c('1;36',url)}`,
    `  Brain    ${brain}`,
    `  Agents   ${commandFor('connect',{env})}   give Claude Code, Cursor, Claude Desktop or Codex this body`,
    `  Checkup  ${commandFor('doctor',{env})}`,
    `  Stop     Ctrl+C`,
    ''
  ].join('\n')
}

// Decide which port to use. Pure apart from the injected probes, so it is easy to test.
export async function planPort({wanted=null,isFree=isPortFree,probe=probeStage}={}){
  const port=wanted||DEFAULT_PORT
  if(await isFree(port))return {action:'start',port}
  const url=`http://127.0.0.1:${port}`
  if(await probe(url))return {action:'running',port,url}
  if(wanted)return {action:'blocked',port}
  const next=await nextFreePort(port+1,{isFree})
  return next?{action:'start',port:next,movedFrom:port}:{action:'blocked',port}
}

export async function startStage({port=null,open=false,env=process.env,log=console.log,fail=console.error}={}){
  process.chdir(ENGINE_ROOT)
  loadEnvFiles(ENGINE_ROOT)
  const configured=String(env.MEEBIT_PORT||'').trim()
  const wanted=port||parsePort(configured)
  if(!wanted&&configured){
    fail(`\n  MEEBIT_PORT is set to "${configured}", which is not a port number. Use 1 to 65535.\n`)
    process.exitCode=1
    return null
  }
  const plan=await planPort({wanted})
  if(plan.action==='running'){
    log(`\n  Walter is already running at ${plan.url}\n`)
    if(open)await openBrowser(plan.url)
    return {url:plan.url,alreadyRunning:true}
  }
  if(plan.action==='blocked'){
    fail(`\n  Port ${plan.port} is being used by another app.\n  Pick a different one, for example: node cli.mjs start --port ${plan.port+1}\n`)
    process.exitCode=1
    return null
  }

  const {runStage}=await import('./server.mjs')
  let stage
  try{
    stage=await runStage(plan.port)
  }catch(e){
    fail(e.code==='EADDRINUSE'
      ?`\n  Port ${plan.port} was taken while Walter was starting. Try again.\n`
      :`\n  Walter could not start: ${e.message}\n`)
    process.exitCode=1
    return null
  }
  await writeRuntime({url:stage.url,port:stage.port,pid:process.pid},env).catch(()=>{})
  stage.onExit(()=>clearRuntime(process.pid,env))
  const boot=await stage.summary().catch(()=>null)
  log(banner({
    url:stage.url,
    brain:describeBrain(boot),
    note:plan.movedFrom?`Port ${plan.movedFrom} was busy, so this is on ${plan.port}.`:'',
    env,
    color:Boolean(process.stdout.isTTY)&&!env.NO_COLOR
  }))
  if(open&&!await openBrowser(stage.url))log(`  Could not open a browser here. Open ${stage.url} yourself.\n`)
  return stage
}

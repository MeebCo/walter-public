// Shared startup helpers: entry-point checks, finding a running stage, opening a browser, launching CLIs.
import {spawn} from 'node:child_process'
import {readFileSync,realpathSync} from 'node:fs'
import {mkdir,readFile,rm,writeFile} from 'node:fs/promises'
import {createServer as createNetServer} from 'node:net'
import {dirname,join,win32} from 'node:path'
import {fileURLToPath,pathToFileURL} from 'node:url'

export const ENGINE_ROOT=fileURLToPath(new URL('.',import.meta.url)).replace(/[\\/]$/,'')
export const DEFAULT_PORT=8799
export const VERSION=(()=>{
  try{return JSON.parse(readFileSync(join(ENGINE_ROOT,'package.json'),'utf8')).version||'0.0.0'}catch{return '0.0.0'}
})()

// Node resolves symlinks in import.meta.url but not in argv[1], so compare real paths.
// Without this, `npx`, a linked bin, or a symlinked folder starts nothing and exits silently.
export function isEntryPoint(metaUrl,argv1=process.argv[1]){
  if(!argv1)return false
  try{return metaUrl===pathToFileURL(realpathSync(argv1)).href}catch{return false}
}

export function parsePort(value){
  const n=Number(String(value??'').trim()||NaN)
  return Number.isInteger(n)&&n>=1&&n<=65535?n:null
}

export function runtimeFile(env=process.env){
  return env.MEEBIT_RUNTIME_FILE||join(ENGINE_ROOT,'work','server.json')
}

// The running stage writes its address here so mcp.mjs and agent.mjs find it on any port.
export async function writeRuntime(info,env=process.env){
  const file=runtimeFile(env)
  await mkdir(dirname(file),{recursive:true})
  await writeFile(file,JSON.stringify(info)+'\n',{mode:0o600})
}

export async function clearRuntime(pid=process.pid,env=process.env){
  const file=runtimeFile(env)
  try{
    if(JSON.parse(await readFile(file,'utf8')).pid===pid)await rm(file,{force:true})
  }catch{}
}

export async function readRuntime(env=process.env){
  try{
    const info=JSON.parse(await readFile(runtimeFile(env),'utf8'))
    const port=parsePort(info.port)
    if(!port||!Number.isInteger(info.pid)||info.pid<1)return null
    try{process.kill(info.pid,0)}catch(e){if(e.code!=='EPERM')return null}
    return {url:`http://127.0.0.1:${port}`,port,pid:info.pid}
  }catch{return null}
}

// Explicit settings win, then the running stage, then the default port.
export async function resolveStageUrl(env=process.env){
  const url=String(env.MEEBIT_URL||'').trim()
  if(url)return url.replace(/\/+$/,'')
  const port=parsePort(env.MEEBIT_PORT)
  if(port)return `http://127.0.0.1:${port}`
  return (await readRuntime(env))?.url||`http://127.0.0.1:${DEFAULT_PORT}`
}

export async function probeStage(url,{fetchImpl=fetch,timeoutMs=1500}={}){
  try{
    const r=await fetchImpl(`${url}/health`,{signal:AbortSignal.timeout(timeoutMs)})
    const data=await r.json()
    return data?.app==='walter'?data:null
  }catch{return null}
}

export function isPortFree(port,host='127.0.0.1'){
  return new Promise(resolve=>{
    const srv=createNetServer()
    srv.once('error',()=>resolve(false))
    srv.listen(port,host,()=>srv.close(()=>resolve(true)))
  })
}

export async function nextFreePort(from,{tries=20,isFree=isPortFree}={}){
  for(let port=from;port<from+tries&&port<=65535;port++)if(await isFree(port))return port
  return null
}

export function browserCommand(url,platform=process.platform){
  if(platform==='darwin')return {command:'/usr/bin/open',args:[url]}
  if(platform==='win32')return {command:'rundll32.exe',args:['url.dll,FileProtocolHandler',url]}
  return {command:'xdg-open',args:[url]}
}

export function openBrowser(url,{platform=process.platform,spawnImpl=spawn}={}){
  const {command,args}=browserCommand(url,platform)
  return new Promise(resolve=>{
    try{
      const child=spawnImpl(command,args,{stdio:'ignore',detached:true})
      child.once('error',()=>resolve(false))
      child.once('spawn',()=>{child.unref();resolve(true)})
    }catch{resolve(false)}
  })
}

// npm installs CLIs on Windows as .cmd wrappers, which Node refuses to spawn without a shell.
// Read the wrapper and run what it points at, so arguments never pass through cmd.exe.
export function launchSpec(bin,{platform=process.platform,nodePath=process.execPath,read=p=>readFileSync(p,'utf8')}={}){
  if(platform!=='win32'||!/\.(cmd|bat)$/i.test(bin))return {command:bin,args:[]}
  let text=''
  try{text=read(bin)}catch{}
  const target=[...text.matchAll(/"%(?:~dp0|dp0%)\\?([^"%]+\.(?:exe|cjs|mjs|js))"/gi)]
    .map(m=>m[1]).filter(p=>!/(^|\\)node\.exe$/i.test(p)).pop()
  if(!target)return {command:bin,args:[]}
  const full=win32.join(win32.dirname(bin),target)
  return /\.exe$/i.test(target)?{command:full,args:[]}:{command:nodePath,args:[full]}
}

// How this copy of Walter should tell people to run its other commands.
export function commandFor(name,{env=process.env,root=ENGINE_ROOT}={}){
  if(/[\\/]_npx[\\/]/.test(root))return `npx github:MeebCo/walter-public ${name}`
  if(env.npm_lifecycle_event)return `npm run ${name}`
  return `node cli.mjs ${name}`
}

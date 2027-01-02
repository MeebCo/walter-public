// Finds local AI servers and tests connections without spending tokens.
import {execFile} from 'node:child_process'
import {promisify} from 'node:util'
import {launchSpec} from './runtime.mjs'
import {loadConfig,keyForBaseUrl} from './gemini.mjs'
import {findClaudeBinary} from './claude.mjs'
import {findCodexBinary} from './codex.mjs'
import {explainError,hostOf,isLocalBaseUrl} from './errors.mjs'

const exec=promisify(execFile)
const NOT_CHAT=/embed|\bbge\b|minilm|rerank|whisper/i

// OLLAMA_HOST can move the port. Only loopback addresses are ever probed.
export function ollamaBase(env=process.env){
  const raw=String(env.OLLAMA_HOST||'').trim()
  if(raw){
    try{
      const u=new URL(/^https?:\/\//.test(raw)?raw:`http://${raw}`)
      const port=u.port||'11434'
      if(u.hostname==='0.0.0.0'||isLocalBaseUrl(u.href))return `http://127.0.0.1:${port}`
    }catch{}
  }
  return 'http://127.0.0.1:11434'
}

async function getJson(url,{fetchImpl=fetch,headers={},timeoutMs=1200}={}){
  const res=await fetchImpl(url,{headers,signal:AbortSignal.timeout(timeoutMs)})
  return {ok:res.ok,status:res.status,data:await res.json().catch(()=>({}))}
}

export async function detectLocal({fetchImpl=fetch,env=process.env,timeoutMs=1200}={}){
  const probe=async(base,path,read)=>{
    const baseUrl=`${base}/v1`
    try{
      const {ok,data}=await getJson(base+path,{fetchImpl,timeoutMs})
      const list=ok?read(data):null
      if(!Array.isArray(list))return {running:false,baseUrl,models:[]}
      return {running:true,baseUrl,models:list.filter(n=>typeof n==='string'&&n&&!NOT_CHAT.test(n)).slice(0,60)}
    }catch{return {running:false,baseUrl,models:[]}}
  }
  const [ollama,lmstudio]=await Promise.all([
    probe(ollamaBase(env),'/api/tags',d=>d.models?.map(m=>m?.name)),
    probe('http://127.0.0.1:1234','/v1/models',d=>d.data?.map(m=>m?.id))
  ])
  return {ollama,lmstudio}
}

const ok=message=>({ok:true,message})
const bad=message=>({ok:false,message})

// Checks a provider using the values on screen, falling back to saved ones. Never sends a saved key to a new address.
export async function testProvider(provider,draft={},{fetchImpl=fetch,run=exec,env=process.env,...configOpts}={}){
  const cfg=await loadConfig({env,...configOpts})
  const text=k=>typeof draft[k]==='string'?draft[k].trim():''
  const call=async(url,headers,about)=>{
    try{
      const r=await getJson(url,{fetchImpl,headers,timeoutMs:12000})
      if(r.ok)return {data:r.data}
      const e=r.data?.error
      return {error:explainError({...about,status:r.status,message:typeof e==='string'?e:e?.message})}
    }catch(e){return {error:explainError({...about,cause:e.name==='TimeoutError'?'timeout':''})}}
  }

  if(provider==='claude-cli'){
    const bin=await findClaudeBinary(env)
    if(!bin)return bad('Claude Code was not found. Install it from claude.com/claude-code, run "claude" once to sign in, then test again.')
    const {command,args}=launchSpec(bin)
    try{
      const {stdout}=await run(command,[...args,'auth','status'],{timeout:12000,env})
      return JSON.parse(stdout).loggedIn?ok('Claude Code is installed and signed in.'):bad('Claude Code is installed but not signed in. Run "claude" in a terminal to sign in.')
    }catch(e){
      try{if(JSON.parse(e.stdout).loggedIn===false)return bad('Claude Code is installed but not signed in. Run "claude" in a terminal to sign in.')}catch{}
      return bad('Claude Code is installed, but its sign-in could not be checked. Run "claude" in a terminal to make sure it works.')
    }
  }
  if(provider==='codex'){
    const bin=await findCodexBinary()
    if(!bin)return bad('Codex CLI was not found. Install it, run "codex" once to sign in, then test again.')
    const {command,args}=launchSpec(bin)
    try{await run(command,[...args,'--version'],{timeout:12000,env});return ok('Codex CLI is installed. Walter checks your sign-in when you start a chat.')}
    catch{return bad('Codex CLI was found but would not start. Run "codex" in a terminal to see why.')}
  }
  if(provider==='claude-api'){
    const key=text('anthropicApiKey')||cfg.anthropicApiKey,model=text('anthropicModel')||cfg.anthropicModel
    if(!key)return bad('Paste an Anthropic API key first.')
    const r=await call(`${cfg.anthropicBaseUrl}/v1/models/${encodeURIComponent(model)}`,{'x-api-key':key,'anthropic-version':'2023-06-01'},{name:'Anthropic',baseUrl:cfg.anthropicBaseUrl,model})
    return r.error?bad(r.error):ok(`Key accepted. ${r.data.display_name||model} is ready.`)
  }
  if(provider==='gemini'){
    const key=text('geminiApiKey')||cfg.geminiApiKey,model=text('geminiModel')||cfg.geminiModel
    if(!key)return bad('Paste a Gemini API key first.')
    const baseUrl='https://generativelanguage.googleapis.com'
    const r=await call(`${baseUrl}/v1beta/models/${encodeURIComponent(model)}`,{'x-goog-api-key':key},{name:'Gemini',baseUrl,model})
    return r.error?bad(r.error):ok(`Key accepted. ${r.data.displayName||model} is ready.`)
  }
  if(provider==='openai'){
    const baseUrl=(text('openaiBaseUrl')||cfg.openaiBaseUrl).replace(/\/+$/,''),model=text('openaiModel')||cfg.openaiModel
    if(!/^https?:\/\//i.test(baseUrl))return bad('The address must start with http:// or https://.')
    const local=isLocalBaseUrl(baseUrl),router=hostOf(baseUrl)==='openrouter.ai'
    const key=text('openaiApiKey')||await keyForBaseUrl(baseUrl,{env,...configOpts})
    if(!key&&!local)return bad(`Paste an API key for ${hostOf(baseUrl)} first.`)
    const headers=key?{Authorization:`Bearer ${key}`}:{}
    const about={name:local?'The local server':router?'OpenRouter':hostOf(baseUrl)==='api.openai.com'?'OpenAI':hostOf(baseUrl),baseUrl,model}
    // OpenRouter lists models without a key, so check the key itself there.
    if(router){
      const k=await call(`${baseUrl}/key`,headers,about)
      if(k.error)return bad(k.error)
    }
    const r=await call(`${baseUrl}/models`,headers,about)
    if(r.error)return bad(r.error)
    const ids=(Array.isArray(r.data?.data)?r.data.data:[]).map(m=>m?.id).filter(Boolean)
    const has=ids.some(id=>id===model||id===`${model}:latest`)
    if(local){
      if(!ids.length)return bad('The local server is running but has no models yet. Download one first, for example: ollama pull llama3.2')
      if(!has)return bad(`The local server is running, but "${model}" is not installed. Installed: ${ids.filter(id=>!NOT_CHAT.test(id)).slice(0,6).join(', ')}.`)
      return ok(`${model} is installed and ready. Nothing leaves this computer.`)
    }
    if(ids.length&&!has)return bad(`The key works, but "${model}" is not available to it. Check the model name.`)
    return ok(`Key accepted. ${model} is ready.`)
  }
  return bad('Unknown provider.')
}

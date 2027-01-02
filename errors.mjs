// Turns connection and API errors into plain advice.

export function isLocalBaseUrl(url){
  try{
    const {hostname}=new URL(String(url||''))
    const h=hostname.toLowerCase().replace(/^\[|\]$/g,'')
    return h==='localhost'||h==='127.0.0.1'||h==='::1'||h==='0.0.0.0'||h.endsWith('.localhost')
  }catch{return false}
}

export const hostOf=url=>{try{return new URL(url).host}catch{return url}}

export function explainError({status=0,message='',cause='',baseUrl='',model='',name='The AI service'}={}){
  const local=isLocalBaseUrl(baseUrl)
  const text=String(message||'')
  if(cause==='timeout')return local
    ?`${name} did not answer in time. Large models can be slow to load, so try again or pick a smaller one.`
    :`${name} did not answer in time. Check your internet connection and try again.`
  if(!status){
    if(local)return `Nothing is answering at ${hostOf(baseUrl)}. Start Ollama or LM Studio's local server, then try again.`
    return `Could not reach ${hostOf(baseUrl)||name}. Check the address and your internet connection.`
  }
  if(status===401||(status===400&&/api[ _-]?key/i.test(text)))return `${name} did not accept this API key. Copy it again and check for missing characters.`
  if(status===402||/insufficient_quota|credit balance|billing/i.test(text))return `${name} says this account has no credit left. Add credit or use another provider.`
  if(status===403)return `${name} does not allow this key to use ${model||'this model'}.${text?` (${text})`:''}`
  if(status===404&&local)return `"${model}" is not installed. Pick an installed model, or run: ollama pull ${model}`
  if(status===404)return `${name} does not have a model called "${model}". Check the model name.`
  if(status===429)return `${name} is rate limiting this key. Wait a moment and try again.`
  if(status>=500)return `${name} is having trouble right now (HTTP ${status}). Try again shortly.`
  return text||`${name} returned HTTP ${status}.`
}

// A failed fetch says only "fetch failed". Say what was unreachable and what to do about it.
export async function fetchOrExplain(fetchImpl,url,options,{signal,...about}={}){
  try{return await fetchImpl(url,options)}
  catch(err){
    if(signal?.aborted)throw err
    throw new Error(explainError({...about,cause:err.name==='TimeoutError'?'timeout':''}))
  }
}

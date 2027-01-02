// AI provider behaviour: models, saved choices, key safety, detection, tests and error wording. No network.
import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtemp,readFile,stat,writeFile} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {DEFAULT_CONFIG,keyForBaseUrl,loadConfig,saveConfig} from '../gemini.mjs'
import {ClaudeBrain,supportsEffort} from '../claude.mjs'
import {OpenAIBrain,dropFeature,startingFeatures} from '../openai.mjs'
import {explainError,fetchOrExplain} from '../errors.mjs'
import {detectLocal,ollamaBase,testProvider} from '../providers.mjs'
import {fileEnvKeys} from '../meebits.mjs'
import {launchSpec} from '../runtime.mjs'

const json=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{'content-type':'application/json'}})
const sse=events=>new Response(events.map(e=>`data: ${JSON.stringify(e)}\n\n`).join(''),{headers:{'content-type':'text/event-stream'}})
const scratch=async()=>{
  const dir=await mkdtemp(join(tmpdir(),'walter-providers-'))
  return {dir,secretsPath:join(dir,'secrets.json'),envPath:join(dir,'none')}
}
const reply=JSON.stringify({line:'Hi',answer:'Hi',moves:['speak'],delivery:'moving',onBell:false,mood:'neutral',sources:[],remember:''})

test('a choice saved in the app beats a .env file, and the shell beats both',async()=>{
  const opts=await scratch()
  await saveConfig({geminiModel:'from-app'},{...opts,env:{}})
  process.env.GEMINI_MODEL='from-file'
  fileEnvKeys.add('GEMINI_MODEL')
  try{
    assert.equal((await loadConfig(opts)).geminiModel,'from-app')
    fileEnvKeys.delete('GEMINI_MODEL')
    assert.equal((await loadConfig(opts)).geminiModel,'from-file')
  }finally{delete process.env.GEMINI_MODEL;fileEnvKeys.delete('GEMINI_MODEL')}
})

test('model names copied from the old .env.example do not pin retired models',async()=>{
  const opts=await scratch()
  const envPath=join(opts.dir,'.env.local')
  await writeFile(envPath,'ANTHROPIC_MODEL=claude-sonnet-4-5\nGEMINI_MODEL=gemini-2.5-flash\nOPENAI_MODEL=my-own-model\n')
  const cfg=await loadConfig({...opts,envPath,env:{}})
  assert.equal(cfg.anthropicModel,DEFAULT_CONFIG.anthropicModel)
  assert.equal(cfg.geminiModel,DEFAULT_CONFIG.geminiModel)
  assert.equal(cfg.openaiModel,'my-own-model')
})

test('an API key is only ever used with the address it was saved for',async()=>{
  const opts={...await scratch(),env:{}}
  await saveConfig({openaiApiKey:'sk-openai'},opts)
  await saveConfig({openaiBaseUrl:'https://openrouter.ai/api/v1'},opts)
  assert.equal((await loadConfig(opts)).openaiApiKey,'')
  await saveConfig({openaiApiKey:'sk-router'},opts)
  await saveConfig({openaiBaseUrl:'http://127.0.0.1:11434/v1'},opts)
  assert.equal((await loadConfig(opts)).openaiApiKey,'')
  assert.equal(await keyForBaseUrl('https://openrouter.ai/api/v1',opts),'sk-router')
  assert.equal(await keyForBaseUrl('https://elsewhere.example/v1',opts),'')
  await saveConfig({openaiBaseUrl:'https://api.openai.com/v1'},opts)
  assert.equal((await loadConfig(opts)).openaiApiKey,'sk-openai')
  if(process.platform!=='win32')assert.equal((await stat(opts.secretsPath)).mode&0o777,0o600)
})

test('an OPENAI_API_KEY in the shell is not sent to another address chosen in the app',async()=>{
  const opts={...await scratch(),env:{OPENAI_API_KEY:'sk-shell'}}
  assert.equal((await loadConfig(opts)).openaiApiKey,'sk-shell')
  await saveConfig({openaiBaseUrl:'https://elsewhere.example/v1'},opts)
  assert.equal((await loadConfig(opts)).openaiApiKey,'')
  const both={...opts,env:{OPENAI_API_KEY:'sk-shell',OPENAI_BASE_URL:'https://elsewhere.example/v1'}}
  assert.equal((await loadConfig(both)).openaiApiKey,'sk-shell')
})

test('Claude Code can be preferred even when an API key is saved',async()=>{
  const opts={...await scratch(),env:{}}
  await saveConfig({anthropicApiKey:'sk-ant',claudeTransport:'cli'},opts)
  assert.equal((await loadConfig(opts)).claudeTransport,'cli')
  assert.equal((await loadConfig({...opts,env:{CLAUDE_TRANSPORT:'nonsense'}})).claudeTransport,'auto')
})

test('the effort setting is only sent to Claude models that accept it',()=>{
  for(const m of ['claude-sonnet-5-6','claude-opus-5-6','claude-haiku-5-5','claude-fable-5','claude-sonnet-4-6','claude-opus-4-5'])assert.equal(supportsEffort(m),true,m)
  for(const m of ['claude-sonnet-4-5','claude-haiku-4-5','claude-sonnet-4-20250514','claude-3-5-sonnet-20241022','other'])assert.equal(supportsEffort(m),false,m)
})

test('Claude tool steps return thinking blocks untouched and send no sampling settings',async()=>{
  const opts=await scratch(),bodies=[]
  const streams=[
    [{type:'content_block_start',index:0,content_block:{type:'thinking',thinking:'',signature:''}},
      {type:'content_block_delta',index:0,delta:{type:'signature_delta',signature:'sig-'}},
      {type:'content_block_delta',index:0,delta:{type:'signature_delta',signature:'123'}},
      {type:'content_block_stop',index:0},
      {type:'content_block_start',index:1,content_block:{type:'tool_use',id:'t1',name:'list_files',input:{}}},
      {type:'content_block_delta',index:1,delta:{type:'input_json_delta',partial_json:'{"path":"."}'}},
      {type:'content_block_stop',index:1},
      {type:'message_delta',delta:{stop_reason:'tool_use'}}],
    [{type:'content_block_start',index:0,content_block:{type:'text',text:''}},
      {type:'content_block_delta',index:0,delta:{type:'text_delta',text:reply}},
      {type:'message_delta',delta:{stop_reason:'end_turn'}}]
  ]
  const brain=new ClaudeBrain({secretsPath:opts.secretsPath,env:{ANTHROPIC_API_KEY:'k',CLAUDE_TRANSPORT:'api',PATH:''},
    fetchImpl:async(_url,o)=>{bodies.push(JSON.parse(o.body));return sse(streams[bodies.length-1])}})
  brain.runTool=async()=>({ok:true})
  const r=await brain.ask(await brain.start(),'hello')
  assert.equal(r.line,'Hi')
  assert.deepEqual(bodies[1].messages.at(-2).content[0],{type:'thinking',thinking:'',signature:'sig-123'})
  for(const b of bodies){
    assert.equal('temperature' in b,false)
    assert.deepEqual(b.output_config,{effort:'low'})
  }
})

test('a declined Claude request is explained',async()=>{
  const opts=await scratch()
  const brain=new ClaudeBrain({secretsPath:opts.secretsPath,env:{ANTHROPIC_API_KEY:'k',CLAUDE_TRANSPORT:'api',PATH:''},
    fetchImpl:async()=>sse([{type:'message_delta',delta:{stop_reason:'refusal'}}])})
  await assert.rejects(brain.ask(await brain.start(),'hello'),/declined to answer/)
})

test('request features start from what the server is known to accept',()=>{
  const luna=startingFeatures({baseUrl:'https://api.openai.com/v1',model:'gpt-6-luna',tools:true})
  assert.deepEqual(luna,{json:true,tools:true,temperature:false,noReasoning:true})
  const local=startingFeatures({baseUrl:'http://127.0.0.1:11434/v1',model:'llama3.2',tools:true})
  assert.deepEqual(local,{json:true,tools:true,temperature:true,noReasoning:false})
  assert.equal(dropFeature(local,'llama3.2 does not support tools').tools,false)
  assert.equal(dropFeature(local,"'response_format.type' must be 'json_schema' or 'text'").json,false)
  assert.equal(dropFeature({json:false,tools:false,temperature:false,noReasoning:false},'x'),null)
})

test('a local model that rejects several features still answers, and is not asked for them again',async()=>{
  const opts=await scratch(),bodies=[]
  const brain=new OpenAIBrain({secretsPath:opts.secretsPath,env:{OPENAI_BASE_URL:'http://127.0.0.1:11434/v1',OPENAI_MODEL:'tiny'},
    fetchImpl:async(_url,o)=>{
      const b=JSON.parse(o.body)
      bodies.push(b)
      if(b.tools)return json({error:'tiny does not support tools'},400)
      if(b.response_format)return json({error:'response_format is not supported'},400)
      return sse([{choices:[{delta:{content:reply}}]}])
    }})
  const thread=await brain.start()
  assert.equal((await brain.ask(thread,'hello')).line,'Hi')
  assert.equal(bodies.length,3)
  await brain.ask(thread,'again')
  assert.equal(bodies.length,4)
})

test('errors say what to do next',async()=>{
  const ollama={baseUrl:'http://127.0.0.1:11434/v1',model:'llama3.2'}
  assert.match(explainError(ollama),/Nothing is answering at 127\.0\.0\.1:11434.*Start Ollama/)
  assert.match(explainError({...ollama,status:404}),/ollama pull llama3\.2/)
  assert.match(explainError({name:'OpenAI',status:401}),/did not accept this API key/)
  assert.match(explainError({name:'Gemini',status:400,message:'API key not valid'}),/did not accept this API key/)
  assert.match(explainError({name:'OpenAI',status:429,message:'insufficient_quota'}),/no credit left/)
  assert.match(explainError({name:'OpenAI',status:429}),/rate limiting/)
  await assert.rejects(fetchOrExplain(async()=>{throw new TypeError('fetch failed')},'x',{},ollama),/Start Ollama/)
})

test('only loopback Ollama addresses are probed',()=>{
  assert.equal(ollamaBase({}),'http://127.0.0.1:11434')
  assert.equal(ollamaBase({OLLAMA_HOST:'0.0.0.0:9999'}),'http://127.0.0.1:9999')
  assert.equal(ollamaBase({OLLAMA_HOST:'http://localhost:5000'}),'http://127.0.0.1:5000')
  assert.equal(ollamaBase({OLLAMA_HOST:'10.0.0.5:11434'}),'http://127.0.0.1:11434')
})

test('local detection lists chat models and hides embedding models',async()=>{
  const found=await detectLocal({env:{},fetchImpl:async url=>{
    if(url==='http://127.0.0.1:11434/api/tags')return json({models:[{name:'llama3.2:latest'},{name:'nomic-embed-text'}]})
    throw new TypeError('fetch failed')
  }})
  assert.deepEqual(found.ollama,{running:true,baseUrl:'http://127.0.0.1:11434/v1',models:['llama3.2:latest']})
  assert.equal(found.lmstudio.running,false)
  const junk=await detectLocal({env:{},fetchImpl:async()=>json({hello:1})})
  assert.equal(junk.ollama.running,false)
})

test('Test connection gives a plain answer for each provider',async()=>{
  const opts={...await scratch(),env:{PATH:''}}
  const run=(provider,draft,fetchImpl)=>testProvider(provider,draft,{...opts,fetchImpl})
  const models=async()=>json({data:[{id:'llama3.2:latest'},{id:'nomic-embed-text'}]})
  const at={openaiBaseUrl:'http://127.0.0.1:11434/v1'}
  assert.equal((await run('openai',{...at,openaiModel:'llama3.2'},models)).ok,true)
  const missing=await run('openai',{...at,openaiModel:'mistral'},models)
  assert.match(missing.message,/"mistral" is not installed\. Installed: llama3\.2:latest\./)
  assert.match((await run('openai',{...at,openaiModel:'x'},async()=>{throw new TypeError('fetch failed')})).message,/Start Ollama/)
  assert.match((await run('gemini',{},models)).message,/Paste a Gemini API key/)
  assert.match((await run('claude-api',{anthropicApiKey:'bad'},async()=>json({error:{message:'invalid x-api-key'}},401))).message,/did not accept/)
  assert.match((await run('nope',{},models)).message,/Unknown provider/)
})

test('testing a new address never sends the saved key there',async()=>{
  const opts={...await scratch(),env:{}}
  await saveConfig({openaiApiKey:'sk-secret'},opts)
  const seen=[]
  const fetchImpl=async(url,o)=>{seen.push([url,o.headers.Authorization]);return json({data:[{id:'m'}]})}
  const r=await testProvider('openai',{openaiBaseUrl:'https://elsewhere.example/v1',openaiModel:'m'},{...opts,fetchImpl})
  assert.equal(r.ok,false)
  assert.equal(seen.length,0)
  await testProvider('openai',{openaiModel:'m'},{...opts,fetchImpl})
  assert.deepEqual(seen,[['https://api.openai.com/v1/models','Bearer sk-secret']])
})

test('OpenRouter keys are checked, because its model list is public',async()=>{
  const opts={...await scratch(),env:{}}
  const fetchImpl=async url=>url.endsWith('/key')?json({error:{message:'No auth'}},401):json({data:[{id:'openrouter/auto'}]})
  const r=await testProvider('openai',{openaiBaseUrl:'https://openrouter.ai/api/v1',openaiApiKey:'bad',openaiModel:'openrouter/auto'},{...opts,fetchImpl})
  assert.match(r.message,/OpenRouter did not accept this API key/)
})

test('Claude Code sign-in is checked without revealing the account',async()=>{
  const dir=await mkdtemp(join(tmpdir(),'walter-cli-')),bin=join(dir,'claude')
  await writeFile(bin,'',{mode:0o755})
  const opts={...await scratch(),env:{CLAUDE_BIN:bin,PATH:''}}
  const yes=await testProvider('claude-cli',{},{...opts,run:async()=>({stdout:JSON.stringify({loggedIn:true,email:'someone@example.com'})})})
  assert.deepEqual(yes,{ok:true,message:'Claude Code is installed and signed in.'})
  const no=await testProvider('claude-cli',{},{...opts,run:async()=>{throw Object.assign(new Error('x'),{stdout:'{"loggedIn":false}'})}})
  assert.match(no.message,/not signed in/)
})

test('npm command wrappers on Windows resolve to the real program',()=>{
  const spec=(text,bin='C:\\npm\\claude.cmd')=>launchSpec(bin,{platform:'win32',nodePath:'C:\\node.exe',read:()=>text})
  const js='@ECHO off\r\nIF EXIST "%dp0%\\node.exe" (\r\n  SET "_prog=%dp0%\\node.exe"\r\n)\r\nendLocal & "%_prog%"  "%dp0%\\node_modules\\@openai\\codex\\bin\\codex.js" %*'
  assert.deepEqual(spec(js),{command:'C:\\node.exe',args:['C:\\npm\\node_modules\\@openai\\codex\\bin\\codex.js']})
  assert.deepEqual(spec('"%dp0%\\node_modules\\x\\claude.exe" %*'),{command:'C:\\npm\\node_modules\\x\\claude.exe',args:[]})
  assert.deepEqual(spec('','C:\\bin\\claude.exe'),{command:'C:\\bin\\claude.exe',args:[]})
  assert.deepEqual(launchSpec('/usr/bin/claude',{platform:'linux'}),{command:'/usr/bin/claude',args:[]})
})

test('.env.example can be copied as is without overriding anything',async()=>{
  const text=await readFile(new URL('../.env.example',import.meta.url),'utf8')
  const active=text.split(/\r?\n/).filter(l=>/^[A-Z_]+=\S/.test(l))
  assert.deepEqual(active,[])
})

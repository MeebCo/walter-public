// The Connect dialog: pick an AI brain, or link a coding agent to this stage.
import {activeBrain,brainLabel,selectBrain,connectBrain,updateBrainStatus,forgetSessions} from './chat.js'

const $=s=>document.querySelector(s)
const OPENAI='https://api.openai.com/v1', ROUTER='https://openrouter.ai/api/v1'
const local=(name,about,missing)=>({name,brain:'openai',test:'openai',local:true,about,missing})

const PRESETS={
  ollama:local('Ollama','Runs on this computer. Private, free and offline.','Ollama is not running. Install it from ollama.com, run "ollama pull llama3.2" in a terminal, then check again.'),
  lmstudio:local('LM Studio','Runs on this computer. Private, free and offline.','LM Studio is not running. Open it, load a model, switch on its local server, then check again.'),
  'claude-cli':{name:'Claude Code',brain:'claude',test:'claude-cli',about:'Uses the Claude Code app you are already signed in to. No key needed.',missing:'Claude Code was not found. Install it from claude.com/claude-code, run "claude" once to sign in, then check again.',optionalModel:true},
  codex:{name:'Codex CLI',brain:'codex',test:'codex',about:'Uses the Codex CLI you are already signed in to. No key needed.',missing:'Codex CLI was not found. Install it, run "codex" once to sign in, then check again.'},
  'claude-api':{name:'Claude API',brain:'claude',test:'claude-api',key:'anthropicApiKey',hint:'sk-ant-…',get:'console.anthropic.com',model:'claude-sonnet-5-6'},
  openai:{name:'OpenAI',brain:'openai',test:'openai',key:'openaiApiKey',hint:'sk-…',get:'platform.openai.com',base:OPENAI,model:'gpt-6-luna'},
  gemini:{name:'Gemini',brain:'gemini',test:'gemini',key:'geminiApiKey',hint:'AIza…',get:'aistudio.google.com',model:'gemini-3.5-flash-lite'},
  openrouter:{name:'OpenRouter',brain:'openai',test:'openai',key:'openaiApiKey',hint:'sk-or-…',get:'openrouter.ai',base:ROUTER,model:'openrouter/auto'},
  custom:{name:'Other server',brain:'openai',test:'openai',key:'openaiApiKey',hint:'Leave empty if the server does not need one',base:'',about:'Any server that speaks the OpenAI chat format.',optionalKey:true,model:''}
}

let meta={},found=null,preset='ollama',info=null,agent='claude-code',busy=false,notify=()=>{}

const post=(path,data)=>fetch(path,{method:'POST',headers:{'Content-Type':'application/json','X-Meebit':'stage'},body:JSON.stringify(data)})
const origin=url=>{try{return new URL(url).origin}catch{return ''}}
const el=(tag,props={},...kids)=>{const n=Object.assign(document.createElement(tag),props);n.append(...kids);return n}

function presetForCurrent(){
  const brain=activeBrain()
  if(brain==='claude')return meta.claude?.transport==='api'?'claude-api':'claude-cli'
  if(brain==='gemini'||brain==='codex')return brain
  if(brain==='openai'){
    const o=origin(meta.openai?.baseUrl)
    return o===origin(OPENAI)?'openai':o===origin(ROUTER)?'openrouter':o===origin(found?.ollama?.baseUrl||'http://127.0.0.1:11434')?'ollama':o===origin(found?.lmstudio?.baseUrl||'http://127.0.0.1:1234')?'lmstudio':'custom'
  }
  return ''
}

function readiness(id){
  const p=PRESETS[id]
  if(p.local){
    const d=found?.[id]
    return !d?['Checking…','']:!d.running?['Not running','']:d.models.length?[`${d.models.length} model${d.models.length>1?'s':''} ready`,'ok']:['No models yet','warn']
  }
  if(id==='claude-cli')return meta.claude?.hasCli?['Found','ok']:['Not found','']
  if(id==='codex')return meta.codex?.available?['Found','ok']:['Not found','']
  const saved=id==='claude-api'?meta.claude?.hasApiKey:id==='gemini'?meta.gemini?.hasApiKey:origin(meta.openai?.baseUrl)===origin(p.base)&&meta.openai?.hasApiKey
  return saved?['Key saved','ok']:['Needs a key','']
}

function setNotice(text='',tone=''){
  const n=$('#setupNotice')
  n.textContent=text
  n.className='setupResult'+(tone?' '+tone:'')
}

function renderCards(){
  const current=presetForCurrent()
  for(const btn of document.querySelectorAll('[data-preset]')){
    const id=btn.dataset.preset
    btn.setAttribute('aria-pressed',String(id===preset))
    const small=btn.querySelector('small')
    if(!small)continue
    const [text,tone]=readiness(id)
    small.textContent=id===current?'In use':text
    small.className=id===current?'ok':tone
  }
}

function renderForm(){
  const p=PRESETS[preset],d=found?.[preset]
  const inUse=presetForCurrent()===preset
  const missing=p.local?!!d&&!d.running:preset==='claude-cli'?!meta.claude?.hasCli:preset==='codex'?!meta.codex?.available:false
  $('#presetName').textContent=p.name
  $('#presetAbout').textContent=missing?p.missing:p.about||`Get a key at ${p.get}. It is saved only on this computer and sent only to ${p.name}.`
  $('#keyField').hidden=!p.key
  $('#baseField').hidden=preset!=='custom'
  if(p.key){
    const saved=readiness(preset)[1]==='ok'
    $('#setupKey').placeholder=saved?'Saved. Paste a new key to replace it':p.hint
    $('#clearKeyBtn').hidden=!saved
  }
  const models=p.local?d?.models||[]:[]
  $('#modelPickField').hidden=!models.length
  $('#modelField').hidden=p.local||preset==='codex'
  if(models.length){
    const pick=$('#modelPick'),keep=pick.value||(inUse?meta.openai?.model:'')
    pick.replaceChildren(...models.map(m=>new Option(m,m)))
    pick.value=models.includes(keep)?keep:models[0]
  }
  $('#setupModel').placeholder=p.model||(p.optionalModel?'Leave empty for its usual model':'Model name')
  $('#recheckBtn').hidden=!(missing||(p.local&&d?.running&&!models.length))
  $('#testSetupBtn').hidden=$('#saveSetupBtn').hidden=missing||(p.local&&!models.length)
  $('#saveSetupBtn').textContent=inUse?'Save':`Use ${p.name}`
}

function renderAll(){renderCards();renderForm()}

function choose(id){
  preset=id
  $('#setupKey').value=''
  const inUse=presetForCurrent()===id
  const m=PRESETS[id].brain==='claude'?meta.claude?.model:PRESETS[id].brain==='gemini'?meta.gemini?.model:meta.openai?.model
  $('#setupModel').value=inUse&&m&&m!==PRESETS[id].model&&m!=='Claude Code CLI'?m:''
  $('#setupBase').value=id==='custom'&&inUse?meta.openai?.baseUrl||'':''
  $('#modelPick').value=''
  setNotice()
  renderAll()
}

// What the form means for the saved settings. Model is always sent so an old one never carries over.
function values(){
  const p=PRESETS[preset],out={}
  const key=$('#setupKey').value.trim(),model=$('#setupModel').value.trim()
  if(p.key&&key)out[p.key]=key
  if(preset==='claude-cli')return {claudeTransport:'cli',anthropicModel:model}
  if(preset==='claude-api')return {...out,claudeTransport:'api',anthropicModel:model}
  if(preset==='gemini')return {...out,geminiModel:model}
  if(preset==='codex')return out
  return {...out,openaiBaseUrl:p.local?found[preset].baseUrl:p.base||$('#setupBase').value.trim(),openaiModel:p.local?$('#modelPick').value:model||p.model}
}

async function test(vals=values()){
  const r=await post('/setup/test',{provider:PRESETS[preset].test,...vals})
  const data=await r.json().catch(()=>({}))
  return r.ok?data:{ok:false,message:data.error||'The test could not run. Check that Walter is still running.'}
}

async function working(text,fn){
  if(busy)return
  busy=true
  $('#testSetupBtn').disabled=$('#saveSetupBtn').disabled=true
  setNotice(text)
  try{await fn()}catch(e){setNotice(e.message,'bad')}
  finally{busy=false;$('#testSetupBtn').disabled=$('#saveSetupBtn').disabled=false}
}

async function save(){
  const p=PRESETS[preset],vals=values()
  if(preset==='custom'&&!vals.openaiBaseUrl)throw Error('Enter the server address first.')
  if(Object.keys(vals).length){
    const r=await post('/setup',vals)
    const data=await r.json().catch(()=>({}))
    if(!r.ok)throw Error(data.error||'Could not save these settings.')
    $('#setupKey').value=''
    forgetSessions()
    updateBrainStatus(data.brains)
    const wanted=vals.openaiModel||vals.geminiModel||vals.anthropicModel,live=data.brains?.[p.brain]?.model
    if(wanted&&live&&wanted!==live)throw Error(`Saved, but a setting in your terminal picks ${live} instead. Remove it there to use ${wanted}.`)
  }
  const result=await test({})
  if(!result.ok)throw Error(`Saved, but it is not working yet. ${result.message}`)
  selectBrain(p.brain,{remember:true})
  await connectBrain(p.brain)
  renderAll()
  setNotice()
  $('#setupDialog').close()
  notify(`${p.name} is connected. Say hello!`)
}

export async function detect(){
  try{found=await fetch('/setup/detect',{cache:'no-store'}).then(r=>r.json())}catch{found={ollama:{running:false,models:[]},lmstudio:{running:false,models:[]}}}
  renderAll()
  return found
}

// One click from the starter chips.
export async function quickConnect(id){
  choose(id)
  openSetup('brain')
  await working(`Connecting ${PRESETS[id].name}…`,save)
}

export function setupChanged(nextMeta){
  meta=nextMeta
  if($('#setupDialog'))renderAll()
}

function showTab(name){
  for(const b of document.querySelectorAll('[data-setup-tab]')){
    const on=b.dataset.setupTab===name
    b.setAttribute('aria-selected',String(on))
    b.classList.toggle('active',on)
  }
  for(const p of document.querySelectorAll('[data-setup-panel]'))p.hidden=p.dataset.setupPanel!==name
  if(name==='agent')loadAgentInfo()
}

export function openSetup(target=''){
  const dlg=$('#setupDialog')
  if(!dlg)return
  showTab(target==='agent'?'agent':'brain')
  if(target!=='agent'){
    const byBrain={claude:meta.claude?.transport==='api'?'claude-api':'claude-cli',gemini:'gemini',codex:'codex',openai:presetForCurrent()||'openai'}
    choose(byBrain[target]||presetForCurrent()||(meta.claude?.hasCli?'claude-cli':'ollama'))
    detect()
  }
  if(!dlg.open)dlg.showModal()
}

// ---- Coding agent tab ----

const AGENTS={
  'claude-code':{name:'Claude Code',then:'Start a new Claude Code session and say “introduce yourself out loud”.'},
  'claude-desktop':{name:'Claude Desktop',then:'Quit Claude Desktop fully, open it again, and say “introduce yourself out loud”.'},
  cursor:{name:'Cursor',then:'In Cursor Settings, open MCP, check that meebit is on, then say “introduce yourself out loud”.'},
  codex:{name:'Codex',then:'Start a new Codex session and say “introduce yourself out loud”.'}
}

const codeFor=url=>({
  Terminal:`curl -X POST ${url}/act \\\n  -H "Content-Type: application/json" \\\n  -d '{"moves":["wave","speak"],"line":"Hello from my app"}'`,
  Python:`import json, urllib.request\n\nbody = {"moves": ["wave", "speak"], "line": "Hello from Python"}\nurllib.request.urlopen(urllib.request.Request(\n    "${url}/act",\n    data=json.dumps(body).encode(),\n    headers={"Content-Type": "application/json"},\n))`,
  Node:`await fetch("${url}/act", {\n  method: "POST",\n  headers: {"Content-Type": "application/json"},\n  body: JSON.stringify({moves: ["wave", "speak"], line: "Hello from Node"})\n})`
})

function codeBlock(text,label='Copy'){
  const btn=el('button',{type:'button',className:'tiny',textContent:label})
  btn.onclick=async()=>{
    try{await navigator.clipboard.writeText(text);btn.textContent='Copied'}
    catch{btn.textContent='Press Ctrl+C';const r=document.createRange();r.selectNodeContents(pre);getSelection().removeAllRanges();getSelection().addRange(r)}
    setTimeout(()=>{btn.textContent=label},1800)
  }
  const pre=el('pre',{textContent:text,tabIndex:0})
  return el('div',{className:'codeBlock'},pre,btn)
}

const step=(n,text)=>el('p',{className:'stepLine'},el('b',{textContent:n}),el('span',{textContent:text}))

function renderAgent(){
  for(const b of document.querySelectorAll('[data-agent]'))b.setAttribute('aria-pressed',String(b.dataset.agent===agent))
  const box=$('#agentSteps')
  if(!info){box.replaceChildren(el('p',{className:'setupHint',textContent:'Loading…'}));return}
  if(agent==='app'){
    const code=codeFor(info.url)
    const out=el('div'),tabs=el('div',{className:'miniTabs'})
    const show=name=>{
      out.replaceChildren(codeBlock(code[name]))
      for(const b of tabs.children)b.setAttribute('aria-pressed',String(b.textContent===name))
    }
    for(const name of Object.keys(code))tabs.append(el('button',{type:'button',className:'tiny',textContent:name,onclick:()=>show(name)}))
    const tryBtn=el('button',{type:'button',textContent:'Send this now'})
    tryBtn.onclick=async()=>{
      $('#setupDialog').close()
      const r=await post('/act',{moves:['wave','speak'],line:'Hello from my app'})
      if(!r.ok)notify((await r.json().catch(()=>({}))).error||'The stage did not accept that.')
    }
    box.replaceChildren(el('p',{className:'stepLine',textContent:'Any program on this computer can move and speak through this address.'}),tabs,out,el('div',{className:'agentActions'},tryBtn,el('span',{className:'setupHint',textContent:'Ready-made Node and Python scripts are in the examples folder.'})))
    show('Terminal')
    return
  }
  const a=AGENTS[agent],quoted=`node "${info.cli}" connect --${agent}`
  const manual=el('details',{},el('summary',{textContent:'Set it up by hand instead'}),codeBlock(agent==='claude-code'?info.snippets['claude-code']:agent==='codex'?info.snippets.codex:info.snippets.json))
  box.replaceChildren(
    step('1',`Paste this into a terminal. It shows you the change before making it${agent==='claude-code'?'':' and backs up your current settings'}.`),
    codeBlock(quoted),
    step('2',a.then),
    step('3','Keep this page open. Your agent speaks and moves here.'),
    manual
  )
}

export function setAgents(list=[]){
  if(info)info.agents=list
  const pill=$('#agentStatus')
  if(!pill)return
  const last=list[0]
  pill.textContent=last?`${last.name} connected at ${new Date(last.at).toLocaleTimeString([],{hour:'numeric',minute:'2-digit'})}`:'Waiting for an agent'
  pill.className='pill'+(last?' ok':'')
}

async function loadAgentInfo(){
  renderAgent()
  try{info=await fetch('/connect/info',{cache:'no-store'}).then(r=>r.json())}catch{return}
  setAgents(info.agents)
  renderAgent()
}

export function initSetup(notice){
  notify=notice
  $('#setupBtn').onclick=()=>openSetup()
  $('#mode').onclick=()=>openSetup()
  $('#openSetupBtn').onclick=()=>{$('#history').close();openSetup()}
  $('#setupDismiss').onclick=()=>$('#setupDialog').close()
  $('#setupDialog').addEventListener('click',e=>{if(e.target===$('#setupDialog'))$('#setupDialog').close()})
  for(const b of document.querySelectorAll('[data-setup-tab]'))b.onclick=()=>showTab(b.dataset.setupTab)
  for(const b of document.querySelectorAll('[data-preset]'))b.onclick=()=>choose(b.dataset.preset)
  for(const b of document.querySelectorAll('[data-agent]'))b.onclick=()=>{agent=b.dataset.agent;renderAgent()}
  $('#recheckBtn').onclick=()=>working('Checking…',async()=>{
    const r=await fetch('/bootstrap',{cache:'no-store'}).then(r=>r.json())
    if(r.brains)updateBrainStatus(r.brains)
    await detect()
    setNotice()
  })
  $('#testSetupBtn').onclick=()=>working('Testing…',async()=>{
    const r=await test()
    setNotice(r.message,r.ok?'good':'bad')
  })
  $('#clearKeyBtn').onclick=()=>working('Removing key…',async()=>{
    const r=await post('/setup',{[PRESETS[preset].key]:''})
    const data=await r.json().catch(()=>({}))
    if(!r.ok)throw Error(data.error||'Could not remove the key.')
    forgetSessions()
    updateBrainStatus(data.brains)
    setNotice(readiness(preset)[1]==='ok'?'Removed from Walter. A key set in your terminal is still in use.':'Key removed.')
  })
  $('#setupForm').onsubmit=e=>{e.preventDefault();working('Connecting…',save)}
}

// Persistent local browser storage so conversations survive closing a tab.
const key='meebit.chat.v1'
const VALID_BRAINS=['demo','claude','gemini','openai','codex']
export const page=crypto.randomUUID()

function storage(){
  try{if(typeof localStorage!=='undefined')return localStorage}catch{}
  try{if(typeof sessionStorage!=='undefined')return sessionStorage}catch{}
  return null
}

const isAssistantSpeaker=who=>{
  const s=String(who||'').trim()
  return /^Meebit(?:\s+#\d+)?(?:\s+·\s+.+)?$/i.test(s)
    || ['Assistant','Demo','Claude','Gemini','OpenAI','OpenAI / Ollama','Codex','Codex CLI'].includes(s)
}

export function load(){
  const s=storage()
  if(!s)return {rows:[],sessions:{},brain:null,restoreContext:false,draft:''}
  try{
    const saved=JSON.parse(s.getItem(key))
    if(saved&&Array.isArray(saved.rows)){
      return {
        rows:saved.rows.filter(r=>r&&typeof r.text==='string'),
        sessions:saved.sessions&&typeof saved.sessions==='object'?saved.sessions:{},
        brain:VALID_BRAINS.includes(saved.brain)?saved.brain:null,
        restoreContext:!!saved.restoreContext,
        draft:typeof saved.draft==='string'?saved.draft:''
      }
    }
  }catch{}
  return {rows:[],sessions:{},brain:null,restoreContext:false,draft:''}
}

export function store(data){
  const s=storage()
  if(!s)return false
  try{
    s.setItem(key,JSON.stringify(data))
    return true
  }catch{return false}
}

export function earlier(rows,assistantLabel='Meebit'){
  const selected=[]
  let remaining=12000
  for(let i=rows.length-1;i>=Math.max(0,rows.length-24);i--){
    const {who,text}=rows[i]
    // Leave failed requests visible in Chat, but do not hand them to a
    // newly connected model as unfinished instructions.
    if(who==='You'&&rows[i+1]?.who==='Connection')continue
    if(who!=='You'&&!isAssistantSpeaker(who))continue
    const entry={who:who==='You'?'You':assistantLabel,text}
    remaining-=new TextEncoder().encode(JSON.stringify(entry)).length
    if(remaining<0)break
    selected.unshift(entry)
  }
  return selected
}

export function parseTranscript(raw,assistantLabel='Meebit'){
  let rows
  try{rows=JSON.parse(raw)}catch{
    const matches=[...raw.matchAll(/^(You|Assistant|Demo|Claude|Gemini|OpenAI(?: \/ Ollama)?|Codex(?: CLI)?|Meebit(?:\s+#\d+)?(?:\s+·\s+(?:Demo|Claude|Gemini|OpenAI(?: \/ Ollama)?|Codex(?: CLI)?|Web search)(?:\s+·\s+Web search)?)?|Connection)\s*\n/gm)]
    rows=matches.map((m,i)=>({who:m[1],text:raw.slice(m.index+m[0].length,matches[i+1]?.index).trim()}))
  }
  const allowed=who=>who==='You'||who==='Connection'||isAssistantSpeaker(who)
  if(!Array.isArray(rows)||!rows.length||rows.some(r=>typeof r?.text!=='string'||!r.text.trim()||!allowed(r.who)))
    throw Error('Paste a transcript with You and Meebit speaker labels.')
  const messages=rows.map(r=>({who:['You','Connection'].includes(r.who)?r.who:assistantLabel,text:r.text}))
  let draft=''
  if(messages.at(-1)?.who==='Connection'&&messages.at(-2)?.who==='You'){
    messages.pop()
    draft=messages.pop().text
  }
  return {messages,draft}
}

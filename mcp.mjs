#!/usr/bin/env node
/**
 * Zero-dependency MCP (Model Context Protocol) stdio server for walter-public.
 * Connects Claude Desktop, Claude Code, Cursor, or any MCP client to your live 3D Meebit body.
 * Supports MCP 2026-07-28 (server/discover, explicit version negotiation, cache metadata)
 * as well as legacy 2024-11-05 / 2025-x clients.
 */
import {createInterface} from 'node:readline'
import {pathToFileURL} from 'node:url'
import {labels,moods,speechLimit} from './app/actions.js'
import {normalizeVisual,visualKinds} from './prompt.mjs'

export const DEFAULT_MEEBIT_URL=(process.env.MEEBIT_URL||`http://127.0.0.1:${process.env.MEEBIT_PORT||8799}`).replace(/\/+$/,'')

export const SUPPORTED_PROTOCOL_VERSIONS=Object.freeze([
  '2026-07-28',
  '2025-11-25',
  '2025-03-26',
  '2024-11-05',
])

export const LATEST_PROTOCOL_VERSION=SUPPORTED_PROTOCOL_VERSIONS[0]

export const VOICE_FIRST_INSTRUCTIONS=
  'You are connected to a live 3D Meebit body running locally. Be voice-first by default: whenever the user is chatting with you while the Meebit stage is open, speak your concise natural answer aloud via meebit_speak (with expressive gestures and optional 3D studio monitor charts) unless the user explicitly asks for a silent response. Keep spoken lines conversational and under 960 characters; place longer code or detailed tables in chat text or on the 3D monitor via meebit_visual.'

export const QUIET_INSTRUCTIONS=
  'You are connected to a live 3D Meebit body running locally. Voice-first mode is disabled (WALTER_VOICE_FIRST=0); only call meebit_speak when the user explicitly asks you to speak aloud.'

const ACTION_NAMES=Object.keys(labels).filter(k=>k!=='stop')

export const MCP_TOOLS=[
  {
    name:'meebit_speak',
    description:'Voice-first primary tool: speak aloud through the 3D Meebit body with live MeebMouth lip-sync (Human Meebits only), optional gesture/movement, mood, and optional 3D studio monitor visual.',
    inputSchema:{
      type:'object',
      additionalProperties:false,
      required:['line'],
      properties:{
        line:{type:'string',description:`Natural spoken line to say aloud (1-${speechLimit} chars, no markdown or URLs).`},
        move:{type:'string',enum:ACTION_NAMES.filter(m=>m!=='speak'),description:'Optional gesture or movement performed alongside speech (e.g. wave, nod, celebrate, think, shrug, walkDesk).'},
        delivery:{type:'string',enum:['moving','still','sequence'],description:'How motion coordinates with speech (default "moving" for natural pacing).'},
        mood:{type:'string',enum:moods,description:'Expressive posture tone.'},
        visual:{
          type:'object',
          description:'Optional chart, diagram, or table to display on the 3D studio monitor behind the Meebit.',
          properties:{
            kind:{type:'string',enum:visualKinds.filter(k=>k!=='none')},
            title:{type:'string'},
            labels:{type:'array',items:{type:'string'}},
            values:{type:'array',items:{type:'number'}},
            unit:{type:'string'},
            headers:{type:'array',items:{type:'string'}},
            rows:{type:'array',items:{type:'array',items:{type:'string'}}}
          }
        }
      }
    }
  },
  {
    name:'meebit_act',
    description:'Run a custom sequence of up to 8 stage moves (walk, run, face, gestures, beacon toggle, speak) or install a bell reaction rule. When supplying a spoken line without "speak" in moves, leave at least one slot free (max 7 moves).',
    inputSchema:{
      type:'object',
      additionalProperties:false,
      required:['moves'],
      properties:{
        moves:{type:'array',items:{type:'string',enum:ACTION_NAMES},minItems:1,maxItems:8},
        line:{type:'string',description:`Spoken line when "speak" is included in moves (up to ${speechLimit} chars).`},
        delivery:{type:'string',enum:['moving','still','sequence']},
        mood:{type:'string',enum:moods},
        onBell:{type:'boolean',description:'If true, saves these moves as the bell trigger instead of running immediately.'},
        visual:{type:'object',description:'Optional 3D studio monitor visual.'}
      }
    }
  },
  {
    name:'meebit_visual',
    description:'Display a live bar chart, line chart, donut chart, table, or flow diagram on the 3D studio monitor behind the Meebit (or clear it), optionally narrating aloud.',
    inputSchema:{
      type:'object',
      additionalProperties:false,
      required:['kind'],
      properties:{
        kind:{type:'string',enum:['bar','line','donut','table','flow','clear']},
        title:{type:'string'},
        labels:{type:'array',items:{type:'string'}},
        values:{type:'array',items:{type:'number'}},
        unit:{type:'string'},
        headers:{type:'array',items:{type:'string'}},
        rows:{type:'array',items:{type:'array',items:{type:'string'}}},
        speak:{type:'string',description:'Optional short voice narration spoken aloud while presenting the visual.'}
      }
    }
  },
  {
    name:'meebit_observe',
    description:'Read the live 3D stage state: connected viewers, active Meebit ID, available Meebits, position, facing, beacon state, active watchers, and last action.',
    inputSchema:{type:'object',additionalProperties:false,properties:{}}
  },
  {
    name:'meebit_switch',
    description:'Switch the active 3D Meebit on stage (bundled Meebits: 5061, 8614, 8473, 14155, or any locally dropped-in / verified holder Meebit).',
    inputSchema:{
      type:'object',
      additionalProperties:false,
      required:['id'],
      properties:{
        id:{type:'integer',minimum:1,maximum:20000,description:'Meebit number (e.g. 5061, 8614, 8473, 14155).'}
      }
    }
  },
  {
    name:'meebit_stop',
    description:'Immediately stop current speech and queued stage actions.',
    inputSchema:{type:'object',additionalProperties:false,properties:{}}
  }
]

function negotiateProtocolVersion(requested){
  if(typeof requested==='string'&&SUPPORTED_PROTOCOL_VERSIONS.includes(requested)){
    return requested
  }
  return LATEST_PROTOCOL_VERSION
}

function getInstructions(voiceFirst){
  return voiceFirst?VOICE_FIRST_INSTRUCTIONS:QUIET_INSTRUCTIONS
}

async function apiRequest(baseUrl,path,{method='GET',body=null,fetchImpl=fetch}={}){
  const opts={method,headers:{}}
  if(body!==null){
    opts.headers['Content-Type']='application/json'
    opts.body=JSON.stringify(body)
  }
  const res=await fetchImpl(`${baseUrl}${path}`,opts)
  const data=await res.json().catch(()=>({}))
  if(!res.ok){
    const hint=res.status===409?` Open the Meebit stage in one browser tab (e.g. ${baseUrl}) first.`:''
    throw new Error((data.error||`Meebit server returned HTTP ${res.status}.`)+hint)
  }
  return data
}

async function runTool(name,args={},ctx){
  const {baseUrl,fetchImpl}=ctx
  if(name==='meebit_observe'){
    const [obs,boot]=await Promise.all([
      apiRequest(baseUrl,'/observe',{fetchImpl}),
      apiRequest(baseUrl,'/bootstrap',{fetchImpl}).catch(()=>null)
    ])
    return {
      viewers:obs.viewers,
      activeMeebitId:boot?.memory?.characterId||boot?.defaultCharacterId||null,
      availableMeebits:(boot?.characters||[]).map(c=>({id:c.id,label:c.label,human:c.human,available:c.available})),
      state:obs.state,
      watchers:obs.watchers||[]
    }
  }
  if(name==='meebit_switch'){
    const id=Number(args.id)
    if(!Number.isInteger(id)||id<1||id>20000)throw new Error('Provide a valid Meebit ID between 1 and 20000.')
    return await apiRequest(baseUrl,'/meebit/use',{method:'POST',body:{id},fetchImpl})
  }
  if(name==='meebit_stop'){
    return await apiRequest(baseUrl,'/act',{method:'POST',body:{moves:['stop']},fetchImpl})
  }
  if(name==='meebit_speak'){
    const line=String(args.line||'').trim().slice(0,speechLimit)
    if(!line)throw new Error('Provide a non-empty spoken line.')
    const moves=[]
    if(typeof args.move==='string'&&ACTION_NAMES.includes(args.move)&&args.move!=='speak'){
      moves.push(args.move)
    }
    moves.push('speak')
    const plan={
      onBell:false,
      moves,
      line,
      delivery:['moving','still','sequence'].includes(args.delivery)?args.delivery:'moving',
      mood:moods.includes(args.mood)?args.mood:'neutral'
    }
    if(args.visual){
      const vis=normalizeVisual(args.visual)
      if(vis)plan.visual=vis
    }
    return await apiRequest(baseUrl,'/act',{method:'POST',body:plan,fetchImpl})
  }
  if(name==='meebit_visual'){
    const vis=normalizeVisual(args)
    if(!vis)throw new Error('Provide a valid visual kind (bar, line, donut, table, flow, or clear).')
    const speakText=typeof args.speak==='string'?args.speak.trim().slice(0,speechLimit):''
    const plan={
      onBell:false,
      moves:speakText?['faceDesk','speak']:['faceDesk'],
      delivery:'moving',
      mood:'focused',
      visual:vis,
      ...(speakText?{line:speakText}:{})
    }
    return await apiRequest(baseUrl,'/act',{method:'POST',body:plan,fetchImpl})
  }
  if(name==='meebit_act'){
    const rawMoves=Array.isArray(args.moves)?args.moves:[]
    const moves=rawMoves.filter(m=>ACTION_NAMES.includes(m))
    if(!moves.length)throw new Error('Provide at least one valid stage move.')
    if(moves.length>8)throw new Error('At most 8 stage moves are allowed per call.')
    const trimmedLine=typeof args.line==='string'?args.line.trim().slice(0,speechLimit):''
    if(moves.includes('speak')&&!trimmedLine){
      throw new Error('Include a non-empty "line" when "speak" is in moves.')
    }
    if(trimmedLine&&!moves.includes('speak')){
      if(moves.length>=8){
        throw new Error('Cannot append "speak" because 8 moves were supplied. Include "speak" explicitly or pass at most 7 moves with "line".')
      }
      moves.push('speak')
    }
    const plan={
      onBell:args.onBell===true,
      moves,
      delivery:['moving','still','sequence'].includes(args.delivery)?args.delivery:'moving',
      mood:moods.includes(args.mood)?args.mood:'neutral'
    }
    if(trimmedLine)plan.line=trimmedLine
    if(args.visual){
      const vis=normalizeVisual(args.visual)
      if(vis)plan.visual=vis
    }
    return await apiRequest(baseUrl,'/act',{method:'POST',body:plan,fetchImpl})
  }
  throw new Error(`Unknown tool: ${name}`)
}

export async function handleRpcMessage(msg,{baseUrl=DEFAULT_MEEBIT_URL,fetchImpl=fetch,voiceFirst=process.env.WALTER_VOICE_FIRST!=='0'}={}){
  if(!msg||typeof msg!=='object'||msg.jsonrpc!=='2.0'||typeof msg.method!=='string'){
    return {jsonrpc:'2.0',id:msg?.id??null,error:{code:-32600,message:'Invalid Request'}}
  }
  const hasId=Object.hasOwn(msg,'id')&&msg.id!==undefined
  const {id,method,params={}}=msg

  if(method==='notifications/initialized'||method==='notifications/cancelled'){
    return null
  }
  if(method==='ping'){
    return hasId?{jsonrpc:'2.0',id,result:{}}:null
  }
  if(method==='server/discover'){
    return {
      jsonrpc:'2.0',
      id,
      result:{
        protocolVersion:LATEST_PROTOCOL_VERSION,
        supportedProtocolVersions:[...SUPPORTED_PROTOCOL_VERSIONS],
        capabilities:{tools:{listChanged:false}},
        serverInfo:{name:'walter-public-meebit-mcp',version:'0.2.0'},
        instructions:getInstructions(voiceFirst),
        _meta:{cache:{ttlSeconds:300,scope:'public'}}
      }
    }
  }
  if(method==='initialize'){
    return {
      jsonrpc:'2.0',
      id,
      result:{
        protocolVersion:negotiateProtocolVersion(params?.protocolVersion),
        capabilities:{tools:{listChanged:false}},
        serverInfo:{name:'walter-public-meebit-mcp',version:'0.2.0'},
        instructions:getInstructions(voiceFirst)
      }
    }
  }
  if(method==='tools/list'){
    return {
      jsonrpc:'2.0',
      id,
      result:{
        tools:MCP_TOOLS,
        _meta:{cache:{ttlSeconds:300,scope:'public'}}
      }
    }
  }
  if(method==='tools/call'){
    try{
      const data=await runTool(params?.name,params?.arguments||{},{baseUrl,fetchImpl})
      return {
        jsonrpc:'2.0',
        id,
        result:{
          content:[{type:'text',text:JSON.stringify(data,null,2)}],
          isError:false
        }
      }
    }catch(err){
      return {
        jsonrpc:'2.0',
        id,
        result:{
          content:[{type:'text',text:err.message||'Tool call failed.'}],
          isError:true
        }
      }
    }
  }
  if(!hasId)return null
  return {jsonrpc:'2.0',id,error:{code:-32601,message:`Method not found: ${method}`}}
}

function startStdio(){
  const rl=createInterface({input:process.stdin,crlfDelay:Infinity})
  rl.on('line',async line=>{
    const trimmed=line.trim()
    if(!trimmed)return
    let msg
    try{msg=JSON.parse(trimmed)}catch{
      process.stdout.write(JSON.stringify({jsonrpc:'2.0',id:null,error:{code:-32700,message:'Parse error'}})+'\n')
      return
    }
    const reply=await handleRpcMessage(msg)
    if(reply)process.stdout.write(JSON.stringify(reply)+'\n')
  })
}

const isMain=!!process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href
if(isMain){
  startStdio()
}

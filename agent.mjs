import {resolveStageUrl} from './runtime.mjs'

const args=process.argv.slice(2)

if(args[0]==='--help'||args[0]==='-h'){
  console.log(`Usage:
  node agent.mjs                         Inspect current stage state (/observe)
  node agent.mjs wave celebrate          Perform stage moves (/act)
  node agent.mjs wave say "Hello!"       Move and speak aloud
  node agent.mjs onBell jump celebrate   Set the bell trigger rule
  node agent.mjs bell                    Ring the stage bell
  node agent.mjs body 5061               Switch active Meebit body
  node agent.mjs watch [command]         List or start a workspace watcher
  node agent.mjs alert "Build failed"    Send an alert to the stage`)
  process.exit(0)
}

const base=await resolveStageUrl()

async function call(path,data){
  let r
  try{
    r=await fetch(base+path,data===undefined?undefined:{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)})
  }catch{
    console.error(`Walter is not running at ${base}. Start it with "npm start", open that page in a browser, then try again.`)
    process.exitCode=1
    return
  }
  console.log(await r.json())
  if(!r.ok)process.exitCode=1
}

if(args[0]==='watch'){
  const command=args.slice(1).join(' ')
  if(!command)await call('/watchers')
  else await call('/watch',{name:command.slice(0,36),command})
}else if(args[0]==='alert'){
  const text=args.slice(1).join(' ')||'Build check failed'
  await call('/event',{type:'external_alert',severity:'error',title:'External Alert',summary:text,spoken:text})
}else if(args[0]==='body'&&args[1]){
  await call('/memory',{characterId:Number(args[1])})
}else{
  const moves=[...args]
  const onBell=moves[0]==='onBell'
  if(onBell)moves.shift()
  const say=moves.indexOf('say')
  const line=say>=0?moves.splice(say+1).join(' '):undefined
  if(say>=0)moves[say]='speak'
  if(!moves.length)await call('/observe')
  else await call('/act',moves[0]==='bell'?{event:'bell'}:{moves,onBell,line})
}

const base='http://127.0.0.1:'+(process.env.MEEBIT_PORT||'8799')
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

async function post(path,data){
  const r=await fetch(base+path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)})
  console.log(await r.json())
  if(!r.ok)process.exitCode=1
}

if(args[0]==='watch'){
  const command=args.slice(1).join(' ')
  if(!command){
    const r=await fetch(base+'/watchers')
    console.log(await r.json())
  }else{
    await post('/watch',{name:command.slice(0,36),command})
  }
}else if(args[0]==='alert'){
  const text=args.slice(1).join(' ')||'Build check failed'
  await post('/event',{type:'external_alert',severity:'error',title:'External Alert',summary:text,spoken:text})
}else if(args[0]==='body'&&args[1]){
  await post('/memory',{characterId:Number(args[1])})
}else{
  const moves=[...args]
  const onBell=moves[0]==='onBell'
  if(onBell)moves.shift()
  const say=moves.indexOf('say')
  const line=say>=0?moves.splice(say+1).join(' '):undefined
  if(say>=0)moves[say]='speak'
  const data=moves[0]==='bell'?{event:'bell'}:{moves,onBell,line}
  const response=moves.length
    ? await fetch(base+'/act',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)})
    : await fetch(base+'/observe')
  console.log(await response.json())
  if(!response.ok)process.exitCode=1
}

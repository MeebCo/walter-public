// Drive Walter from Node. No packages needed.
//   1. Start Walter and keep its page open:  npm start
//   2. Run this:                             node examples/stage.mjs "Hello from my app"
const STAGE=process.env.MEEBIT_URL||'http://127.0.0.1:8799'

async function act(plan){
  const res=await fetch(`${STAGE}/act`,{
    method:'POST',
    headers:{'Content-Type':'application/json'},
    body:JSON.stringify(plan)
  }).catch(()=>{throw new Error(`Walter is not running at ${STAGE}. Start it with "npm start" and open that page.`)})
  const data=await res.json()
  if(!res.ok)throw new Error(data.error)
  return data
}

// Up to 8 moves. "speak" says the line; other moves play at the same time.
export const say=(line,move='wave')=>act({moves:[move,'speak'],line})

// Kinds: bar, line, donut, table, flow, clear.
export const chart=(title,labels,values,line)=>act({
  moves:['faceDesk','speak'],
  line,
  visual:{kind:'bar',title,labels,values}
})

const pause=seconds=>new Promise(r=>setTimeout(r,seconds*1000))

try{
  await say(process.argv[2]||'Hello from Node!')
  await pause(5)
  await chart('Tests passed',['Mon','Tue','Wed'],[12,18,31],'Here are the tests that passed this week.')
}catch(e){
  console.error(e.message)
  process.exitCode=1
}

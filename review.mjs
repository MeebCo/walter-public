// Only the active browser turn can answer. Keep protocol IDs and grants on
// the server. Never infer consent from speech, including microphone feedback.
import {randomUUID} from 'node:crypto'
import {DEFAULT_MEEBIT_ID,describeMeebit} from './meebits.mjs'

export function reviews(emit,signal){
  const pending=new Map()
  function resolve(id,answers){
    const reply=pending.get(id)
    if(!reply)return false
    pending.delete(id)
    reply(answers)
    return true
  }
  function close(){
    signal.removeEventListener('abort',close)
    for(const id of pending.keys())resolve(id,null)
  }
  signal.addEventListener('abort',close,{once:true})
  function prompt({title,detail,questions}){
    if(signal.aborted||!title||!detail)return null
    const id=randomUUID()
    return new Promise(done=>{
      pending.set(id,done)
      emit({review:{id,title,detail,questions}})
    })
  }
  return {prompt,resolve,close}
}

export async function respond(method,p,turn){
  const ask=turn?.review
  const yes=async(title,detail)=>!!(await ask?.({title,detail}))?.allow
  const lines=(...parts)=>parts.filter(Boolean).join('\n\n')
  const json=v=>v?JSON.stringify(v,null,2):''
  const decision=ok=>({decision:ok?'accept':'decline'})
  switch(method){
    case 'item/commandExecution/requestApproval':{
      const network=p.networkApprovalContext
      if(!network&&!p.command)return decision(false)
      return decision(await yes(network?'Allow this network destination?':'Run this command outside the sandbox?',
        lines(p.reason,json(network),p.cwd,p.command)))
    }
    case 'item/fileChange/requestApproval':{
      const files=turn?.changes.get(p.itemId)
      if(!files?.length||p.grantRoot)return decision(false)
      return decision(await yes('Apply these file changes?',lines(p.reason,
        ...files.map(f=>lines(f.kind.type+' '+f.path+(f.kind.move_path?' → '+f.kind.move_path:''),f.diff)))))
    }
    case 'item/permissions/requestApproval':{
      const ok=await yes('Grant access for this turn?',lines(p.reason,json(p.permissions)))
      return {scope:'turn',permissions:ok?p.permissions:{}}
    }
    case 'item/tool/requestUserInput':{
      const answers=Object.create(null)
      if(p.questions.some(q=>q.isSecret))return {answers}
      const questions=p.questions.map(q=>({label:q.question,options:q.options,free:!q.options?.length||q.isOther}))
      let charLabel=turn?.characterName||''
      if(!charLabel){
        const info=await describeMeebit(DEFAULT_MEEBIT_ID).catch(()=>null)
        charLabel=info?.name||`Meebit #${DEFAULT_MEEBIT_ID}`
      }
      const result=await ask?.({title:`${charLabel} needs your input`,detail:p.questions.map(q=>q.header).join(' · ')||'Review this request.',questions})
      for(const [i,q] of p.questions.entries()){
        const value=result?.values?.[i]
        if(typeof value!=='string'||!value.trim()||value.length>4000||
           (!questions[i].free&&!q.options.some(o=>o.label===value)))return {answers:{}}
        answers[q.id]={answers:[value]}
      }
      return {answers}
    }
    case 'mcpServer/elicitation/request':{
      // Auth redirects and forms needing private fields stay in the native client.
      const simple=p.mode==='form'&&p.requestedSchema?.type==='object'&&!Object.keys(p.requestedSchema.properties||{}).length
      const ok=simple&&await yes('Allow this app request?',lines(p.serverName,p.message))
      return ok?{action:'accept',content:{}}:{action:'decline',content:null}
    }
  }
}

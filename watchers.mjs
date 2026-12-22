import {execFile} from 'node:child_process'
import {randomUUID} from 'node:crypto'

export class WatcherManager {
  constructor({cwd=process.cwd(),onUpdate=null,onAlert=null}={}){
    this.cwd=cwd
    this.onUpdate=onUpdate
    this.onAlert=onAlert
    this.items=new Map()
  }

  list(){
    return [...this.items.values()].map(w=>this.serialize(w))
  }

  serialize(w){
    return {
      id:w.id,
      name:w.name,
      project:w.project||'',
      cwd:w.cwd||this.cwd,
      command:w.command,
      intervalSeconds:w.intervalSeconds,
      status:w.status,
      runs:w.runs,
      lastExitCode:w.lastExitCode,
      lastDurationMs:w.lastDurationMs,
      lastRunAt:w.lastRunAt,
      lastOutput:w.lastOutput,
      lastError:w.lastError
    }
  }

  create({name,command,intervalSeconds=0,cwd=null,project=''}){
    if(this.items.size>=6)throw new Error('Maximum of 6 watchers reached. Remove one first.')
    const cleanCmd=String(command||'').trim()
    if(!cleanCmd||cleanCmd.length>500)throw new Error('Watcher command must be 1–500 characters.')
    const cleanName=String(name||cleanCmd.slice(0,36)).trim().slice(0,60)
    const interval=intervalSeconds?Math.max(5,Math.min(3600,Number(intervalSeconds)||0)):0
    const watcher={
      id:randomUUID().slice(0,8),
      name:cleanName,
      project:String(project||'').slice(0,80),
      cwd:cwd||this.cwd,
      command:cleanCmd,
      intervalSeconds:interval,
      status:'idle',
      runs:0,
      lastExitCode:null,
      lastDurationMs:null,
      lastRunAt:null,
      lastOutput:'',
      lastError:'',
      timer:null,
      proc:null
    }
    this.items.set(watcher.id,watcher)
    this.onUpdate?.(this.list())
    this.runNow(watcher.id)
    if(interval>0){
      watcher.timer=setInterval(()=>{
        if(watcher.status!=='running')this.runNow(watcher.id)
      },interval*1000)
      watcher.timer.unref?.()
    }
    return this.serialize(watcher)
  }

  runNow(id){
    const watcher=this.items.get(id)
    if(!watcher||watcher.status==='running')return null
    const previousStatus=watcher.status
    watcher.status='running'
    const started=Date.now()
    this.onUpdate?.(this.list())

    const isWin=process.platform==='win32'
    const shell=isWin?(process.env.ComSpec||'cmd.exe'):(process.env.SHELL||'/bin/sh')
    const shellArgs=isWin?['/d','/s','/c',`"${watcher.command}"`]:['-lc',watcher.command]

    const proc=execFile(shell,shellArgs,{
      cwd:watcher.cwd||this.cwd,
      timeout:45000,
      maxBuffer:262144,
      windowsVerbatimArguments:isWin
    },(err,stdout,stderr)=>{
      if(!this.items.has(id))return
      watcher.proc=null
      watcher.runs++
      watcher.lastDurationMs=Date.now()-started
      watcher.lastRunAt=new Date().toISOString()
      const combined=[stdout,stderr].filter(Boolean).join('\n').trim()
      watcher.lastOutput=combined.slice(-6000)
      if(err){
        watcher.status='failing'
        watcher.lastExitCode=typeof err.code==='number'?err.code:1
        const lines=(stderr||stdout||err.message||'Command failed').trim().split('\n').filter(Boolean)
        const headline=lines.find(l=>/fail|error|✖|assert|exception|not ok/i.test(l))||lines.at(-1)||'Check failed'
        watcher.lastError=headline.replace(/\x1b\[[0-9;]*m/g,'').trim().slice(0,260)
        this.onUpdate?.(this.list())
        this.onAlert?.({
          type:'watcher_failed',
          severity:'error',
          watcherId:watcher.id,
          name:watcher.name,
          command:watcher.command,
          summary:watcher.lastError,
          detail:watcher.lastOutput||watcher.lastError,
          spoken:`Hey, ${watcher.name} just failed. ${watcher.lastError.slice(0,140)}`
        })
      }else{
        watcher.status='passing'
        watcher.lastExitCode=0
        watcher.lastError=''
        this.onUpdate?.(this.list())
        if(previousStatus==='failing'){
          this.onAlert?.({
            type:'watcher_recovered',
            severity:'success',
            watcherId:watcher.id,
            name:watcher.name,
            command:watcher.command,
            summary:`${watcher.name} is green again.`,
            detail:watcher.lastOutput,
            spoken:`Good news — ${watcher.name} is passing again.`
          })
        }
      }
    })
    watcher.proc=proc
    return this.serialize(watcher)
  }

  remove(id){
    const watcher=this.items.get(id)
    if(!watcher)return false
    clearInterval(watcher.timer)
    try{watcher.proc?.kill('SIGTERM')}catch{}
    this.items.delete(id)
    this.onUpdate?.(this.list())
    return true
  }

  stopAll(){
    for(const id of [...this.items.keys()])this.remove(id)
  }
}

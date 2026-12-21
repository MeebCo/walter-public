// Server-side shared conversation log with per-brain cursors and rolling handoff notes.
// Preserves context cleanly across brain switches (Claude <-> Gemini <-> OpenAI <-> Codex <-> Demo).
export class ConversationLog {
  constructor({maxTurns=40}={}){
    this.maxTurns=maxTurns
    this.seq=0
    this.turns=[]
    this.cursors=new Map() // brainKey -> lastSeenSeq
    this.screenState=null
  }

  record({brain,userText,replyLine,replyAnswer='',visual=null,tutor=null,speaker='Meebit'}){
    const id=++this.seq
    if(visual){
      this.screenState=visual.kind==='clear'?null:{kind:visual.kind,title:visual.title||''}
    }
    this.turns.push({
      seq:id,
      brain,
      speaker:String(speaker||'Meebit').slice(0,60),
      user:String(userText||'').slice(0,500),
      assistant:String(replyLine||replyAnswer||'').slice(0,600),
      visual:this.screenState?`${this.screenState.kind}: ${this.screenState.title}`:null,
      tutorTopic:tutor?.active?tutor.topic||'':null
    })
    if(this.turns.length>this.maxTurns)this.turns.shift()
    if(brain)this.cursors.set(brain,id)
    return id
  }

  missedFor(brain){
    const seen=this.cursors.get(brain)||0
    return this.turns.filter(t=>t.seq>seen)
  }

  buildHandoff(brain){
    const missed=this.missedFor(brain)
    if(!missed.length)return null
    const rows=[]
    for(const t of missed.slice(-12)){
      if(t.user)rows.push({who:'You',text:t.user})
      if(t.assistant)rows.push({who:t.speaker||'Meebit',text:t.assistant})
    }
    const screenNote=this.screenState?`Monitor currently shows ${this.screenState.kind}: "${this.screenState.title}".`:''
    return {rows,screenNote,missedCount:missed.length}
  }

  markInterrupted(spokenSoFar=''){
    const last=this.turns.at(-1)
    if(!last)return
    const clean=String(spokenSoFar||'').trim().slice(0,400)
    last.assistant=clean
      ? `${clean} [interrupted — listener did not hear the rest]`
      : '[interrupted before speaking — listener heard none of this reply]'
    last.interrupted=true
  }

  markSeen(brain){
    if(brain)this.cursors.set(brain,this.seq)
  }

  clear(){
    this.turns=[]
    this.cursors.clear()
    this.screenState=null
  }
}

// Reusable frontend stage + voice + multi-brain turn engine.
// Lets any custom UI embed the 3D Meebit body, MeebMouth lip-sync,
// local or browser speech, and multi-provider brain bridge.
import {stage} from './stage.js'
import {microphone} from './listen.js'
import {unlock,prepare,decodeClip,setVoice,getVoice} from './mouth.js'
import {valid} from './actions.js'

function requestBrain(path,data,signal){
  return fetch('/brain/'+path,{
    method:'POST',
    headers:{'Content-Type':'application/json','X-Meebit':'stage'},
    body:JSON.stringify(data),
    signal,
    keepalive:path==='detach'
  })
}

export async function createStageCore({
  canvas,
  defaultBrain=null,
  initialPauseMs=760,
  stageOptions=null,
  elements=null,
  labels=null,
  interceptStop=true,
  transport=null,
  onBootstrap=null,
  onStatus=null,
  onNotice=null,
  onStreamLine=null,
  onTurnStart=null,
  onSettled=null,
  onError=null,
  onTutor=null,
  onVisual=null,
  onReport=null,
  onReply=null,
  onEvent=null,
  onMicState=null,
  onMeetingLog=null,
  onTap=null
}={}){
  if(!canvas)throw new Error('createStageCore requires a <canvas> element.')

  const pageId=crypto.randomUUID()
  const boot=await fetch('/bootstrap',{cache:'no-store'}).then(r=>r.json()).catch(()=>null)
  const fallbackId=boot?.defaultCharacterId||5061
  const characters=boot?.characters||[{id:fallbackId,label:`Meebit #${fallbackId}`,head:'meebits_head_male'}]
  const savedChar=characters.find(c=>c.id===boot?.memory?.characterId)||characters.find(c=>c.id===fallbackId)||characters[0]
  if(boot?.memory?.voice)setVoice(boot.memory.voice)

  let mic=null
  let brain=defaultBrain||boot?.brains?.defaultBrain||boot?.defaultBrain||'demo'
  let sessionId=null, activeController=null, outcome='idle', version=0, ambientJob=false, speakingBrainReply=false
  let queue=[], index=0, parallel=false, pace=false, line='', currentMood='neutral', preloadedVoice=null
  let muted=false, activeVisual=null, tutorState=boot?.memory?.tutor||{active:false,topic:'',skills:[]}
  let lastDiscussion={question:'',reply:''}

  const body=await stage(canvas,target=>{
    if(onTap){onTap(target);return}
    if(target==='actor')run({onBell:false,moves:['wave']})
  },savedChar,stageOptions||{})

  function syncDesk(){
    let label='READY'
    if(outcome==='planning')label='THINKING'
    else if(mic?.hearing)label='HEARING YOU'
    else if(mic?.listening)label='LISTENING'
    else if(body.state.speaking)label='SPEAKING'
    body.setDeskDisplay({
      brain,
      status:label,
      project:tutorState?.topic||'Session',
      watcherText:'',
      alert:false,
      visual:activeVisual,
      tutor:tutorState,
      discussion:lastDiscussion
    })
  }

  function applyVisual(v){
    const clear=!v||v.kind==='none'||v.kind==='clear'
    activeVisual=clear?null:v
    body.setDeskDisplay({visual:activeVisual})
    onVisual?.(activeVisual)
  }

  function nextStep(){
    const token=version
    const startSpeak=parallel&&index===0&&queue.at(-1)==='speak'
    if(index<queue.length){
      if(queue[index]==='speak'&&parallel){
        if(body.state.speaking){
          body.begin('speak',null,{pace,parallel:false,mood:currentMood})
          outcome='acting';syncDesk();return
        }
        outcome='completed';speakingBrainReply=false;mic.resume();syncDesk();onSettled?.({outcome});return
      }
      if(queue[index]==='speak'||startSpeak){
        if(muted){
          if(startSpeak){body.begin(queue[index],null,{pace,parallel:false,mood:currentMood});outcome='acting'}
          else {index++;return nextStep()}
          syncDesk();return
        }
        outcome='preparing';syncDesk()
        const pre=preloadedVoice;preloadedVoice=null
        prepare(line,msg=>onError?onError(msg):onStatus?.(msg),getVoice(),pre).then(sound=>{
          if(token!==version)return
          if(!sound){index++;return nextStep()}
          outcome='acting'
          body.begin(queue[index],sound,{pace,parallel:startSpeak,mood:currentMood})
          syncDesk()
        }).catch(err=>{
          if(token!==version)return
          const msg=err?.message||'Voice playback unavailable.'
          if(onError)onError(msg);else onStatus?.(msg)
          index++
          nextStep()
        })
        return
      }
      body.begin(queue[index],null,{pace,parallel,mood:currentMood})
      outcome='acting'
    }else{
      outcome='completed'
      speakingBrainReply=false
      mic.resume()
      onSettled?.({outcome})
    }
    syncDesk()
  }

  function run(plan,{fromBrain=false}={}){
    if(!valid(plan))return
    activeController?.abort();activeController=null
    mic.pause()
    version++;currentMood=plan.mood||'neutral';ambientJob=false;speakingBrainReply=!!fromBrain
    body.cancel();line=plan.line||'';preloadedVoice=plan.preloadedVoice||null
    if(plan.visual)applyVisual(plan.visual)
    if(line){lastDiscussion={...lastDiscussion,reply:line};syncDesk()}
    const moves=plan.moves.filter(k=>k!=='speak')
    const concurrent=plan.delivery==='moving'||plan.delivery==='still'
    parallel=concurrent&&moves.length>0&&plan.moves.includes('speak')
    pace=plan.delivery==='moving'&&!moves.length
    queue=parallel?[...moves,'speak']:plan.moves;index=0;nextStep()
  }

  let lastInterruption=null
  function captureInterruption(prevOutcome,wasBrainReply,cancelSummary){
    if(!wasBrainReply)return null
    if(prevOutcome==='preparing'){
      return {interrupted:true,spokenSoFar:''}
    }
    if(cancelSummary?.interrupted){
      return {interrupted:true,spokenSoFar:cancelSummary.spokenSoFar||''}
    }
    return null
  }
  function stop(keepMic=false){
    if(!keepMic)mic.end()
    activeController?.abort();activeController=null
    const prevOutcome=outcome, wasBrain=speakingBrainReply
    version++;ambientJob=false;speakingBrainReply=false
    const interrupted=body.cancel()
    const cap=captureInterruption(prevOutcome,wasBrain,interrupted)
    if(cap)lastInterruption=cap
    queue=[];index=0;outcome='stopped'
    onStatus?.(keepMic?'Go ahead…':'Stopped')
    syncDesk()
    onSettled?.({outcome})
  }

  async function ensureSession(){
    if(sessionId)return sessionId
    const r=await requestBrain('open',{brain,session:sessionId,resume:sessionId,page:pageId})
    const d=await r.json()
    if(!r.ok)throw new Error(d.error||`Could not connect to ${brain}.`)
    sessionId=d.session
    return sessionId
  }

  async function send(text,{spoken=false,directive=null,extraState=null}={}){
    const clean=String(text||'').trim()
    if(!clean)return null
    if(interceptStop&&/^(stop|cancel|freeze|halt)[.!]?$/i.test(clean)){stop();return null}
    unlock()
    activeController?.abort()
    const controller=activeController=new AbortController()
    mic.pause()
    const prevOutcome=outcome, wasBrain=speakingBrainReply
    const token=++version
    ambientJob=false;speakingBrainReply=false
    const interrupted=body.cancel()
    const cap=lastInterruption||captureInterruption(prevOutcome,wasBrain,interrupted)
    lastInterruption=null
    queue=[];index=0;outcome='planning'
    lastDiscussion={question:clean,reply:lastDiscussion.reply}
    syncDesk()
    onTurnStart?.({text:clean,spoken})
    onStatus?.(spoken?`“${clean}” · Thinking…`:'Thinking…')
    try{
      const turnState={
        voiceConversation:spoken,
        voice:getVoice(),
        muted,
        x:+body.state.x.toFixed(3),
        red:!!body.state.red,
        facing:body.state.facing,
        ...(cap?{interrupted:true,interruptedAt:cap.spokenSoFar}:{}),
        ...(directive?{directive}:{}),
        ...(extraState&&typeof extraState==='object'?extraState:{})
      }
      let preloaded=null, finalReply=null
      const handleEvent=ev=>{
        onEvent?.(ev)
        if(ev.progress)onStatus?.(ev.progress)
        if(ev.streamLine)onStreamLine?.(ev.streamLine)
        if(ev.earlyVoice?.audio&&ev.earlyVoice?.text&&!preloaded){
          preloaded={text:ev.earlyVoice.text,decoded:decodeClip(ev.earlyVoice.audio,ev.earlyVoice.mouthCues||ev.earlyVoice.cues).catch(()=>null)}
        }
        if(ev.tutor){
          tutorState=ev.tutor
          syncDesk()
          onTutor?.(ev.tutor)
        }
        if(ev.report)onReport?.(ev.report)
        if(ev.error)throw new Error(ev.error)
        if(ev.reply)finalReply=ev.reply
      }
      if(typeof transport==='function'){
        const res=await transport({brain,session:sessionId,input:clean,state:turnState,signal:controller.signal,emit:handleEvent})
        if(res&&!finalReply)finalReply=res.reply||res
      }else{
        await ensureSession()
        if(controller.signal.aborted)return null
        const submit=()=>requestBrain('turn',{
          brain,
          session:sessionId,
          input:clean,
          state:turnState,
          interactive:false
        },controller.signal)
        let res=await submit()
        if(res.status===409&&(await res.clone().json()).expired){
          sessionId=null
          await ensureSession()
          if(controller.signal.aborted)return null
          res=await submit()
        }
        if(!res.ok)throw new Error((await res.json().catch(()=>({}))).error||`${brain} unavailable.`)
        let rest=''
        const decoder=new TextDecoder(), reader=res.body.getReader()
        for(;;){
          const {done,value}=await reader.read()
          if(done)break
          const parts=(rest+decoder.decode(value,{stream:true})).split('\n')
          rest=parts.pop()
          for(const row of parts){
            if(!row.trim())continue
            handleEvent(JSON.parse(row))
          }
        }
      }
      if(token!==version||controller.signal.aborted||!finalReply)return null
      if(preloaded)finalReply.preloadedVoice=preloaded
      if(finalReply.visual)applyVisual(finalReply.visual)
      onReply?.(finalReply)
      run(finalReply,{fromBrain:true})
      return finalReply
    }catch(e){
      if(controller.signal.aborted)return null
      outcome='failed';syncDesk()
      const msg=e.message||'Something went wrong.'
      if(onError)onError(msg);else onStatus?.(msg)
      mic.resume()
      onSettled?.({outcome})
      return null
    }finally{
      if(activeController===controller)activeController=null
    }
  }

  mic=microphone({
    submit:(text)=>send(text,{spoken:true}),
    draft:()=>{},
    stop:(_,keepMic)=>stop(keepMic),
    barge:()=>stop(true),
    finish:()=>{mic.finishMic(false)},
    notice:msg=>(onNotice?onNotice(msg):onStatus?.(msg)),
    ready:()=>!['planning','preparing','acting'].includes(outcome),
    onState:st=>{onMicState?.(st);syncDesk()},
    onMeetingLog,
    elements,
    labels
  })
  mic.setPauseMs(initialPauseMs)
  if(boot?.memory?.bargeIn===false)mic.setBargeIn(false)

  document.addEventListener('pointerdown',unlock,{once:true})
  document.addEventListener('keydown',unlock,{once:true})

  let last=performance.now()
  function frame(now){
    const dt=Math.max(0,Math.min(.065,(now-last)/1000));last=now
    const activity={
      thinking:outcome==='planning',
      listening:mic.listening,
      hearing:mic.hearing,
      alert:false
    }
    if(body.step(dt,activity)){
      if(ambientJob){ambientJob=false}
      else {index++;nextStep()}
    }
    requestAnimationFrame(frame)
  }
  requestAnimationFrame(frame)
  syncDesk()
  onBootstrap?.(boot)

  return {
    send,
    run,
    gesture:(move,mood='neutral')=>{
      if(outcome==='planning'||outcome==='preparing'||outcome==='acting')return false
      ambientJob=true
      body.begin(move,null,{pace:false,parallel:false,mood})
      return true
    },
    stop,
    startMic:()=>{unlock();return mic.start()},
    stopMic:()=>mic.finishMic(false),
    setPauseMs:ms=>mic.setPauseMs(ms),
    setMeetingMode:opts=>mic.setMeetingMode(opts),
    setMuted:v=>{muted=!!v;if(muted&&body.state.speaking)stop(true)},
    setBrain:async next=>{
      if(!next||next===brain)return
      if(sessionId)requestBrain('close',{brain,session:sessionId,clearConversation:false}).catch(()=>{})
      sessionId=null;brain=next;syncDesk()
    },
    setBody:char=>body.setBody(char),
    setTutorDisplay:t=>{tutorState=t;syncDesk()},
    setVisualDisplay:v=>applyVisual(v),
    setDeskDisplay:m=>body.setDeskDisplay(m),
    resetSession:()=>{
      if(sessionId)requestBrain('close',{brain,session:sessionId}).catch(()=>{})
      sessionId=null;lastDiscussion={question:'',reply:''};applyVisual(null);syncDesk()
    },
    get brain(){return brain},
    get micActive(){return mic.active},
    get meetingMode(){return mic.meetingMode},
    get body(){return body},
    get bootstrap(){return boot}
  }
}

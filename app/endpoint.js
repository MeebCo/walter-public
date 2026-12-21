// All times use the 512-sample capture clock, independent of rendering speed.
const blocks=ms=>Math.ceil(ms/32)
const preRoll=blocks(480), defaultPauseMs=832, maxFrames=Math.floor(45000/32)
export function endpoint({onsetThreshold=.62,onsetFrames=3,pauseMs=defaultPauseMs}={}){
  const pause=blocks(pauseMs)
  let frames=[],onset=0,quiet=0,voice=0,streak=0,hearing=false
  return {
    push(block,p){
      frames.push(block)
      if(!hearing){
        if(frames.length>preRoll)frames.shift()
        onset=p>=onsetThreshold?onset+1:Math.max(0,onset-1)
        if(onset<onsetFrames)return
        hearing=true
        voice=onset
        return 'start'
      }
      // Weak syllables can sustain a phrase. After a clear pause, require
      // multiple confident frames so a click cannot restart the end timer.
      quiet++
      if(p>=(quiet<8 ? .36 : .58)){
        voice++
        if(++streak>=2)quiet=0
      }else streak=0
      if(quiet>=pause||frames.length>=maxFrames)return voice>=5?'send':'discard'
    },
    seed(priorFrames=[]){
      frames=[...priorFrames]
      hearing=true
      voice=Math.max(onsetFrames,priorFrames.length)
      quiet=0;streak=0
    },
    peek(){return [...frames]},
    take(){
      if(!hearing)return null
      const clip=new Int16Array(frames.length*512)
      frames.forEach((frame,i)=>clip.set(frame,i*512))
      frames=[]
      return clip
    }
  }
}

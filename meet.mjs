import {access,mkdir,readFile,writeFile} from 'node:fs/promises'
import {constants} from 'node:fs'
import {execFile} from 'node:child_process'
import {promisify} from 'node:util'
import {homedir} from 'node:os'
import {join} from 'node:path'
import {fileURLToPath} from 'node:url'

const execFileAsync=promisify(execFile)
const ENGINE_ROOT=fileURLToPath(new URL('.',import.meta.url))

async function pathExists(p){
  try{await access(p,constants.F_OK);return true}catch{return false}
}

function obsScenesDir(){
  if(process.platform==='darwin')return join(homedir(),'Library','Application Support','obs-studio','basic','scenes')
  if(process.platform==='win32')return join(process.env.APPDATA||join(homedir(),'AppData','Roaming'),'obs-studio','basic','scenes')
  return join(homedir(),'.config','obs-studio','basic','scenes')
}

export async function ensureObsScene(port=8799){
  const src=join(ENGINE_ROOT,'obs','Walter_Webcam.json')
  const scenesDir=obsScenesDir()
  const dest=join(scenesDir,'Walter_Webcam.json')
  try{
    const raw=await readFile(src,'utf8')
    const patched=raw.replaceAll('http://127.0.0.1:8799/?webcam=1',`http://127.0.0.1:${port}/?webcam=1`)
    await mkdir(scenesDir,{recursive:true})
    await writeFile(dest,patched,'utf8')
    return true
  }catch{
    return false
  }
}

export function validateMeetUrl(raw){
  const s=String(raw||'').trim()
  if(!s||s.toLowerCase()==='new')return 'https://meet.google.com/new'
  // Bare Google Meet code: xxx-xxxx-xxx
  if(/^[a-z]{3}-[a-z]{4}-[a-z]{3}$/i.test(s)){
    return `https://meet.google.com/${s.toLowerCase()}`
  }
  let parsed
  try{
    parsed=new URL(/^https?:\/\//i.test(s)?s:`https://${s}`)
  }catch{
    return null
  }
  if(parsed.protocol!=='https:')return null
  if(parsed.hostname!=='meet.google.com')return null
  if(parsed.username||parsed.password||parsed.port||parsed.search||parsed.hash)return null
  const m=parsed.pathname.match(/^\/(new|[a-z]{3}-[a-z]{4}-[a-z]{3})\/?$/i)
  if(!m)return null
  return `https://meet.google.com/${m[1].toLowerCase()}`
}

export async function inspectMeetEnv(port=8799){
  let chrome=false, obs=false
  let blackhole=false, blackhole2ch=false, blackhole16ch=false
  let audioDevices=[]
  if(process.platform==='darwin'){
    ;[chrome,obs]=await Promise.all([
      pathExists('/Applications/Google Chrome.app'),
      pathExists('/Applications/OBS.app')
    ])
    try{
      const {stdout}=await execFileAsync('/usr/sbin/system_profiler',['SPAudioDataType','-json'],{timeout:4000,maxBuffer:1024*512})
      const parsed=JSON.parse(stdout)
      const items=parsed?.SPAudioDataType?.[0]?._items||[]
      audioDevices=items.map(d=>d._name).filter(Boolean)
      blackhole2ch=audioDevices.some(name=>/blackhole\s*2ch/i.test(name))
      blackhole16ch=audioDevices.some(name=>/blackhole\s*16ch/i.test(name))
      blackhole=blackhole2ch&&blackhole16ch
    }catch{}
  }
  return {
    platform:process.platform,
    chrome,
    obs,
    blackhole,
    blackhole2ch,
    blackhole16ch,
    audioDevices,
    webcamUrl:`http://127.0.0.1:${port}/?webcam=1`
  }
}

export async function readClipboardMeetUrl(){
  if(process.platform!=='darwin')return null
  try{
    const {stdout}=await execFileAsync('/usr/bin/pbpaste',[],{timeout:1500,maxBuffer:4096})
    const text=String(stdout||'').trim()
    if(!text||text.length>200)return null
    const match=text.match(/https?:\/\/meet\.google\.com\/[a-z0-9-]+(?:\?[^\s]*)?/i)
      || text.match(/\b([a-z]{3}-[a-z]{4}-[a-z]{3})\b/i)
    if(!match)return null
    return validateMeetUrl(match[0])
  }catch{
    return null
  }
}

async function isObsRunning(){
  if(process.platform!=='darwin')return false
  try{
    await execFileAsync('/usr/bin/pgrep',['-x','OBS'],{timeout:1500})
    return true
  }catch{
    return false
  }
}

async function openMeetWindow(targetUrl){
  if(process.platform==='darwin'){
    const hasChrome=await pathExists('/Applications/Google Chrome.app')
    const chromeProfile=join(homedir(),'.walter-meet-chrome-profile')
    await mkdir(chromeProfile,{recursive:true})
    if(hasChrome){
      await execFileAsync('/usr/bin/open',[
        '-na','Google Chrome','--args',
        `--user-data-dir=${chromeProfile}`,
        '--no-first-run',
        targetUrl
      ],{timeout:5000})
    }else{
      await execFileAsync('/usr/bin/open',[targetUrl],{timeout:5000})
    }
    return true
  }
  if(process.platform==='win32'){
    await execFileAsync('rundll32.exe',['url.dll,FileProtocolHandler',targetUrl],{timeout:5000}).catch(()=>{})
    return true
  }
  await execFileAsync('xdg-open',[targetUrl],{timeout:5000}).catch(()=>{})
  return true
}

export async function oneClickJoinMeeting({url,port=8799}={}){
  let targetUrl=url?validateMeetUrl(url):null
  let fromClipboard=false
  if(!targetUrl){
    const clip=await readClipboardMeetUrl()
    if(clip){targetUrl=clip;fromClipboard=true}
  }
  if(!targetUrl)targetUrl='https://meet.google.com/'

  const env=await inspectMeetEnv(port)
  let launchedObs=false
  if(env.obs&&process.platform==='darwin'){
    await ensureObsScene(port)
    if(!(await isObsRunning())){
      await execFileAsync('/usr/bin/open',['-a','OBS','--args','--collection','Walter_Webcam','--scene','Walter Webcam','--startvirtualcam'],{timeout:5000}).catch(()=>{})
      launchedObs=true
    }
  }

  await openMeetWindow(targetUrl)

  return {
    ok:true,
    url:targetUrl,
    fromClipboard,
    launchedObs,
    obsRunning:env.obs,
    blackhole:env.blackhole,
    blackhole2ch:env.blackhole2ch,
    blackhole16ch:env.blackhole16ch,
    audioDevices:env.audioDevices
  }
}

export async function dialGoogleMeet({url,launchObs=false,port=8799}={}){
  const validUrl=validateMeetUrl(url)
  if(!validUrl)throw Error('Enter a valid Google Meet link (https://meet.google.com/xxx-xxxx-xxx) or meeting code.')
  await openMeetWindow(validUrl)
  let launchedObs=false
  if(launchObs&&process.platform==='darwin'&&await pathExists('/Applications/OBS.app')){
    await ensureObsScene(port)
    if(!(await isObsRunning())){
      await execFileAsync('/usr/bin/open',['-a','OBS','--args','--collection','Walter_Webcam','--scene','Walter Webcam','--startvirtualcam'],{timeout:5000}).catch(()=>{})
      launchedObs=true
    }
  }
  return {ok:true,url:validUrl,launchedObs}
}

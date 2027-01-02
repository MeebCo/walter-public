// Connects coding agents to this copy of Walter. Every change is previewed first, and files are backed up.
import {execFile} from 'node:child_process'
import {constants,realpathSync} from 'node:fs'
import {access,chmod,copyFile,mkdir,readFile,rename,stat,writeFile} from 'node:fs/promises'
import {homedir} from 'node:os'
import {delimiter,dirname,join} from 'node:path'
import {promisify} from 'node:util'
import {ENGINE_ROOT,launchSpec} from './runtime.mjs'

const exec=promisify(execFile)
export const SERVER_NAME='meebit'
export const CLIENTS=['claude-code','claude-desktop','cursor','codex']
export const CLIENT_LABELS={'claude-code':'Claude Code','claude-desktop':'Claude Desktop','cursor':'Cursor','codex':'Codex'}

// Desktop apps do not inherit your shell PATH, so configs need an absolute Node path.
// Prefer a PATH entry that links to this Node (such as Homebrew's), because it survives upgrades.
export function stableNodePath({env=process.env,execPath=process.execPath,platform=process.platform,real=realpathSync}={}){
  let target
  try{target=real(execPath)}catch{return execPath}
  for(const dir of String(env.PATH||'').split(delimiter).filter(Boolean)){
    if(/[\\/](_npx|node_modules)[\\/]/.test(dir)||/fnm_multishells/.test(dir))continue
    const candidate=join(dir,platform==='win32'?'node.exe':'node')
    try{if(real(candidate)===target)return candidate}catch{}
  }
  return execPath
}

export function mcpEntry({root=ENGINE_ROOT,nodePath=stableNodePath(),autostart=false,url=''}={}){
  return {
    command:nodePath,
    args:[join(root,'mcp.mjs'),...(autostart?['--autostart']:[])],
    ...(url?{env:{MEEBIT_URL:url}}:{})
  }
}

const sameEntry=(a,b)=>!!a&&a.command===b.command&&JSON.stringify(a.args||[])===JSON.stringify(b.args)&&JSON.stringify(a.env||{})===JSON.stringify(b.env||{})

const exists=p=>access(p,constants.F_OK).then(()=>true,()=>false)

export async function configPath(client,{env=process.env,home=homedir(),platform=process.platform}={}){
  if(client==='cursor')return join(home,'.cursor','mcp.json')
  if(client==='codex')return join(env.CODEX_HOME||join(home,'.codex'),'config.toml')
  if(client==='claude-code')return join(env.CLAUDE_CONFIG_DIR||home,'.claude.json')
  const file='claude_desktop_config.json'
  if(platform==='darwin')return join(home,'Library','Application Support','Claude',file)
  if(platform!=='win32')return join(env.XDG_CONFIG_HOME||join(home,'.config'),'Claude',file)
  // The Microsoft Store build keeps its settings inside its own package folder.
  const store=join(env.LOCALAPPDATA||join(home,'AppData','Local'),'Packages','Claude_pzs8sxrjxfjjc','LocalCache','Roaming','Claude')
  return join(await exists(store)?store:join(env.APPDATA||join(home,'AppData','Roaming'),'Claude'),file)
}

async function findOnPath(name,{env=process.env,home=homedir(),platform=process.platform}={}){
  const names=platform==='win32'?[`${name}.exe`,`${name}.cmd`]:[name]
  const extra=platform==='win32'?[join(home,'.local','bin')]:[join(home,'.local','bin'),'/opt/homebrew/bin','/usr/local/bin']
  for(const dir of [...String(env.PATH||'').split(delimiter).filter(Boolean),...extra]){
    for(const n of names)if(await exists(join(dir,n)))return join(dir,n)
  }
  return ''
}

export async function detectClients(opts={}){
  const found={}
  for(const client of CLIENTS){
    if(client==='claude-code'){found[client]=!!await findOnPath('claude',opts);continue}
    if(client==='codex'&&await findOnPath('codex',opts)){found[client]=true;continue}
    found[client]=await exists(dirname(await configPath(client,opts)))
  }
  return found
}

export function mergeJsonConfig(text,entry){
  let data={}
  if(text.trim()){
    try{data=JSON.parse(text.replace(/^\uFEFF/,''))}
    catch{throw new Error('This settings file is not valid JSON, so Walter left it alone. Fix it, or add the block below by hand.')}
    if(!data||typeof data!=='object'||Array.isArray(data))throw new Error('This settings file is not a JSON object, so Walter left it alone.')
  }
  const servers=data.mcpServers
  if(servers!==undefined&&(!servers||typeof servers!=='object'||Array.isArray(servers)))throw new Error('"mcpServers" in this file is not an object, so Walter left it alone.')
  const before=servers?.[SERVER_NAME]
  if(sameEntry(before,entry))return {status:'same',text}
  const indent=text.match(/^\{\r?\n([ \t]+)"/)?.[1]||2
  return {
    status:before?'replace':'add',
    text:JSON.stringify({...data,mcpServers:{...servers,[SERVER_NAME]:entry}},null,indent)+'\n'
  }
}

export function tomlBlock(entry){
  const q=s=>JSON.stringify(s)
  return [
    `[mcp_servers.${SERVER_NAME}]`,
    `command = ${q(entry.command)}`,
    `args = [${entry.args.map(q).join(', ')}]`,
    ...(entry.env?[`env = { ${Object.entries(entry.env).map(([k,v])=>`${k} = ${q(v)}`).join(', ')} }`]:[])
  ].join('\n')
}

export function mergeTomlConfig(text,entry){
  const block=tomlBlock(entry)
  const lines=text.split(/\r?\n/)
  const mine=new RegExp(`^\\s*\\[\\s*mcp_servers\\s*\\.\\s*["']?${SERVER_NAME}["']?\\s*\\]\\s*(#.*)?$`)
  const start=lines.findIndex(l=>mine.test(l))
  if(start<0){
    if(new RegExp(`^\\s*mcp_servers\\s*(=|\\.\\s*["']?${SERVER_NAME})`,'m').test(text)){
      throw new Error('This file defines mcp_servers in a style Walter does not edit. Add the block below by hand.')
    }
    return {status:'add',text:(text.trim()?text.replace(/\s*$/,'')+'\n\n':'')+block+'\n'}
  }
  let end=start+1
  while(end<lines.length&&!/^\s*\[\[?\s*[A-Za-z0-9_"'][^=,]*\]\]?\s*(#.*)?$/.test(lines[end]))end++
  let bodyEnd=end
  while(bodyEnd>start+1&&/^\s*(#.*)?$/.test(lines[bodyEnd-1]))bodyEnd--
  if(lines.slice(start,bodyEnd).join('\n').trim()===block)return {status:'same',text}
  return {status:'replace',text:[...lines.slice(0,start),...block.split('\n'),...lines.slice(bodyEnd)].join('\n')}
}

export async function writeWithBackup(file,text,{now=new Date()}={}){
  await mkdir(dirname(file),{recursive:true})
  let target=file,mode=0o600,backup=''
  if(await exists(file)){
    target=realpathSync(file)
    mode=(await stat(target)).mode&0o777
    backup=`${target}.backup-${now.toISOString().replace(/[:.]/g,'-')}`
    await copyFile(target,backup,constants.COPYFILE_EXCL)
  }
  const tmp=`${target}.walter-${process.pid}.tmp`
  await writeFile(tmp,text,{mode})
  await chmod(tmp,mode).catch(()=>{})
  await rename(tmp,target)
  return {backup}
}

const shellQuote=(s,platform)=>/^[A-Za-z0-9_@%+=:,./\\-]+$/.test(s)&&!(platform!=='win32'&&s.includes('\\'))?s:platform==='win32'?`"${s}"`:`'${s.replaceAll("'","'\\''")}'`

export function claudeCodeArgs(entry){
  return ['mcp','add','-s','user',SERVER_NAME,...Object.entries(entry.env||{}).flatMap(([k,v])=>['-e',`${k}=${v}`]),'--',entry.command,...entry.args]
}

export function snippets(entry,{platform=process.platform}={}){
  const line=(cmd,args)=>[cmd,...args].map(a=>shellQuote(a,platform)).join(' ')
  return {
    'claude-code':line('claude',claudeCodeArgs(entry)),
    json:JSON.stringify({mcpServers:{[SERVER_NAME]:entry}},null,2),
    codex:tomlBlock(entry)
  }
}

export async function isConnected(client,opts={}){
  const text=await readFile(await configPath(client,opts),'utf8').catch(()=>'')
  if(client==='codex')return new RegExp(`^\\s*\\[mcp_servers\\.["']?${SERVER_NAME}["']?\\]`,'m').test(text)
  try{return !!JSON.parse(text).mcpServers?.[SERVER_NAME]}catch{return false}
}

// Works out what would change for one client without changing anything.
export async function planClient(client,entry,opts={}){
  const label=CLIENT_LABELS[client]
  if(!label)throw new Error(`Unknown client "${client}". Use one of: ${CLIENTS.join(', ')}.`)
  const file=await configPath(client,opts)
  const text=await readFile(file,'utf8').catch(e=>{if(e.code==='ENOENT')return '';throw e})
  const shown=snippets(entry,opts)
  if(client==='claude-code'){
    let current
    try{current=JSON.parse(text||'{}').mcpServers?.[SERVER_NAME]}catch{}
    return {client,label,file,via:'cli',status:sameEntry(current,entry)?'same':current?'replace':'add',preview:shown['claude-code']}
  }
  const preview=client==='codex'?shown.codex:shown.json
  try{
    return {client,label,file,via:'file',preview,...(client==='codex'?mergeTomlConfig:mergeJsonConfig)(text,entry)}
  }catch(e){return {client,label,file,via:'file',status:'blocked',error:e.message,preview}}
}

export async function applyPlan(plan,entry,{run=exec,...opts}={}){
  if(plan.status==='same')return {changed:false}
  if(plan.status==='blocked')throw new Error(plan.error)
  if(plan.via==='file'){
    const {backup}=await writeWithBackup(plan.file,plan.text)
    return {changed:true,backup}
  }
  const bin=await findOnPath('claude',opts)
  if(!bin)throw new Error(`Claude Code was not found. Install it, then run: ${plan.preview}`)
  const {command,args}=launchSpec(bin,opts)
  const claude=more=>run(command,[...args,...more],{timeout:20000,env:opts.env||process.env})
  try{
    if(plan.status==='replace')await claude(['mcp','remove','-s','user',SERVER_NAME])
    await claude(claudeCodeArgs(entry))
  }catch(e){throw new Error(`Claude Code said: ${String(e.stderr||e.message).trim().slice(0,400)}`)}
  return {changed:true}
}

export const nextStep=client=>({
  'claude-code':'Start a new Claude Code session and say "introduce yourself out loud".',
  'claude-desktop':'Quit Claude Desktop fully, open it again, and say "introduce yourself out loud".',
  cursor:'Open Cursor Settings, then MCP, and check that meebit is switched on.',
  codex:'Start a new Codex session and say "introduce yourself out loud".'
})[client]

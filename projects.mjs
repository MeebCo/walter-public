import {readdir,readFile,stat} from 'node:fs/promises'
import {execFile} from 'node:child_process'
import {promisify} from 'node:util'
import {basename,isAbsolute,join,resolve,relative} from 'node:path'

const exec=promisify(execFile)
export const APP_DIR=process.cwd()
export const DEFAULT_PROJECT=basename(APP_DIR)

export function getProjectsRoot(){
  const configured=typeof process.env.MEEBIT_PROJECTS_DIR==='string'?process.env.MEEBIT_PROJECTS_DIR.trim():''
  return configured?resolve(configured):null
}

export const PROJECTS_ROOT=getProjectsRoot()

async function isDir(p){
  try{return (await stat(p)).isDirectory()}catch{return false}
}

export async function listProjects(){
  const root=getProjectsRoot()
  if(!root){
    return [{name:DEFAULT_PROJECT,path:APP_DIR}]
  }
  const items=[]
  try{
    const entries=await readdir(root,{withFileTypes:true})
    for(const e of entries){
      if(!e.isDirectory()||e.name.startsWith('.'))continue
      items.push({name:e.name,path:join(root,e.name)})
    }
  }catch{}
  if(!items.some(p=>p.path===APP_DIR)){
    items.unshift({name:DEFAULT_PROJECT,path:APP_DIR})
  }
  items.sort((a,b)=>{
    if(a.name===DEFAULT_PROJECT)return -1
    if(b.name===DEFAULT_PROJECT)return 1
    return a.name.localeCompare(b.name,undefined,{sensitivity:'base'})
  })
  return items
}

export async function resolveProject(nameOrPath){
  const list=await listProjects()
  const fallback=list.find(p=>p.name===DEFAULT_PROJECT)||list[0]
  if(!nameOrPath)return fallback
  const root=getProjectsRoot()
  if(!root)return fallback
  const clean=String(nameOrPath).trim()
  // Exact match by name (case-insensitive)
  const byName=list.find(p=>p.name.toLowerCase()===clean.toLowerCase())
  if(byName)return byName
  // Partial / normalized match (e.g. "my app" -> "my-app")
  const norm=s=>s.toLowerCase().replace(/[^a-z0-9]/g,'')
  const byNorm=list.find(p=>norm(p.name)===norm(clean))
  if(byNorm)return byNorm
  // Explicit path inside configured MEEBIT_PROJECTS_DIR
  const full=resolve(root,clean)
  const rel=relative(root,full)
  if(!rel.startsWith('..')&&!isAbsolute(rel)&&!rel.includes('\0')&&await isDir(full)){
    return {name:basename(full),path:full}
  }
  return fallback
}

async function git(cwd,args){
  try{
    const {stdout}=await exec('git',args,{cwd,timeout:2500,maxBuffer:32768})
    return stdout.trim()
  }catch{return ''}
}

async function detectPresets(cwd,name){
  const presets=[]
  try{
    const pkg=JSON.parse(await readFile(join(cwd,'package.json'),'utf8'))
    const scripts=pkg?.scripts||{}
    for(const key of ['test','check','lint','typecheck','build']){
      if(typeof scripts[key]==='string'){
        presets.push({name:`npm run ${key}`,command:`npm run ${key}`,intervalSeconds:0})
      }
    }
  }catch{}
  // Detect node test files in tools/
  try{
    const tools=await readdir(join(cwd,'tools'))
    if(tools.some(f=>f.endsWith('.test.mjs')||f.endsWith('.test.js'))){
      if(!presets.some(p=>p.command.includes('tools/*.test'))){
        presets.unshift({name:'Unit tests',command:'node --test tools/*.test.mjs',intervalSeconds:0})
        presets.push({name:'Watch tests (30s)',command:'node --test tools/*.test.mjs',intervalSeconds:30})
      }
    }
  }catch{}
  // Detect pytest / Rust tests
  try{
    const entries=await readdir(cwd)
    if(entries.includes('pyproject.toml')||entries.includes('pytest.ini')){
      presets.push({name:'pytest',command:'pytest -q',intervalSeconds:0})
    }
    if(entries.includes('Cargo.toml')){
      presets.push({name:'cargo test',command:'cargo test',intervalSeconds:0})
    }
  }catch{}
  presets.push({
    name:'Test failure alert',
    command:`node -e "console.error('AssertionError in ${name.replace(/[^a-zA-Z0-9._-]/g,'')}: expected check to pass'); process.exit(1)"`,
    intervalSeconds:0
  })
  return presets.slice(0,5)
}

export async function inspectProject(nameOrPath){
  const project=await resolveProject(nameOrPath)
  const [branch,statusRaw,lastCommit,presets]=await Promise.all([
    git(project.path,['rev-parse','--abbrev-ref','HEAD']),
    git(project.path,['status','--porcelain']),
    git(project.path,['log','-1','--pretty=%h %s']),
    detectPresets(project.path,project.name)
  ])
  const dirtyCount=statusRaw?statusRaw.split('\n').filter(Boolean).length:0
  return {
    name:project.name,
    path:project.path,
    branch:branch||null,
    dirtyCount,
    lastCommit:lastCommit||null,
    presets
  }
}

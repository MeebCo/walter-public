#!/usr/bin/env node
import {parseArgs} from 'node:util'
import {createInterface} from 'node:readline/promises'

const HELP=`Walter: a live 3D body for your AI agent.

  walter                      Start the stage and open it in your browser
  walter start --no-open      Start without opening a browser
  walter start --port 8900    Use a specific port
  walter doctor               Check Node, ports, AI brains, voice and agent setup
  walter connect              Find your coding agents and connect them
  walter connect --cursor     Connect one: --claude-code --claude-desktop --cursor --codex
  walter connect --print      Show the settings without writing anything
  walter mcp                  Run the MCP server (your agent does this for you)

Connect options
  --dry-run     Show what would change, then stop
  --yes         Do not ask before writing
  --autostart   Let the agent start the stage when it is not running
  --url URL     Use a fixed stage address instead of finding it automatically

Working from a clone? Use "node cli.mjs" in place of "walter".`

async function confirm(question){
  const rl=createInterface({input:process.stdin,output:process.stdout})
  try{return /^(y|yes|)$/i.test((await rl.question(question)).trim())}finally{rl.close()}
}

const indent=text=>text.split('\n').map(l=>'    '+l).join('\n')

async function connect(flags){
  const c=await import('./connect.mjs')
  const {ENGINE_ROOT}=await import('./runtime.mjs')
  let url=''
  if(flags.url){
    try{url=new URL(flags.url).origin}catch{throw new Error(`"${flags.url}" is not a web address. Try --url http://127.0.0.1:8799`)}
  }
  const entry=c.mcpEntry({autostart:flags.autostart,url})
  let picked=c.CLIENTS.filter(id=>flags[id])

  if(flags.print){
    const s=c.snippets(entry)
    console.log(`\nClaude Code\n${indent(s['claude-code'])}\n\nClaude Desktop (${await c.configPath('claude-desktop')})\nCursor (${await c.configPath('cursor')})\n${indent(s.json)}\n\nCodex (${await c.configPath('codex')})\n${indent(s.codex)}\n`)
    return
  }
  if(/[\\/]_npx[\\/]/.test(ENGINE_ROOT)){
    console.log('\nNote: this copy lives in the npx cache, which can be cleared. For a lasting setup, clone the repo and connect from there.')
  }
  if(!picked.length){
    const found=await c.detectClients()
    picked=c.CLIENTS.filter(id=>found[id])
    if(!picked.length){
      console.log('\nNo supported coding agent was found on this computer.\nRun "connect --print" to see settings you can paste into any MCP client.\n')
      return
    }
    console.log(`\nFound: ${picked.map(id=>c.CLIENT_LABELS[id]).join(', ')}`)
  }
  const interactive=process.stdin.isTTY&&process.stdout.isTTY
  for(const id of picked){
    const plan=await c.planClient(id,entry)
    console.log(`\n${plan.label}`)
    if(plan.status==='same'){console.log('  Already connected. Nothing to change.');continue}
    if(plan.status==='blocked'){
      console.log(`  ${plan.error}\n  File: ${plan.file}\n\n${indent(plan.preview)}`)
      process.exitCode=1
      continue
    }
    console.log(plan.via==='cli'?'  Will run:':`  Will ${plan.status==='replace'?'update the meebit entry in':'add this to'} ${plan.file}:`)
    console.log(indent(plan.preview))
    if(flags['dry-run']){console.log('  Dry run: nothing was changed.');continue}
    if(!flags.yes){
      if(!interactive){console.log('  Nothing was changed. Add --yes to apply this.');continue}
      if(!await confirm('  Go ahead? [Y/n] ')){console.log('  Skipped.');continue}
    }
    try{
      const {backup}=await c.applyPlan(plan,entry)
      console.log(`  Connected.${backup?` Your old settings are saved at ${backup}`:''}\n  Next: ${c.nextStep(id)}`)
    }catch(e){console.log(`  ${e.message}`);process.exitCode=1}
  }
  console.log('\nKeep the stage open in one browser tab while your agent uses it.\n')
}

async function main(argv){
  const {values:flags,positionals}=parseArgs({args:argv,allowPositionals:true,options:{
    help:{type:'boolean',short:'h'},version:{type:'boolean',short:'v'},
    open:{type:'boolean'},'no-open':{type:'boolean'},port:{type:'string',short:'p'},
    json:{type:'boolean'},print:{type:'boolean'},'dry-run':{type:'boolean'},yes:{type:'boolean',short:'y'},
    autostart:{type:'boolean'},url:{type:'string'},
    'claude-code':{type:'boolean'},'claude-desktop':{type:'boolean'},cursor:{type:'boolean'},codex:{type:'boolean'}
  }})
  const command=positionals[0]||'start'
  if(flags.help||command==='help'){console.log(HELP);return}
  const {VERSION,parsePort}=await import('./runtime.mjs')
  if(flags.version){console.log(VERSION);return}
  if(command==='start'){
    const port=flags.port===undefined?null:parsePort(flags.port)
    if(flags.port!==undefined&&!port)throw new Error(`"${flags.port}" is not a port number. Use 1 to 65535.`)
    const {startStage}=await import('./start.mjs')
    await startStage({port,open:!flags['no-open']&&(flags.open||Boolean(process.stdout.isTTY))})
  }else if(command==='connect')await connect(flags)
  else if(command==='doctor'){
    const {runDoctor,formatReport}=await import('./doctor.mjs')
    const report=await runDoctor()
    console.log(flags.json?JSON.stringify(report,null,2):formatReport(report))
    process.exitCode=report.ok?0:1
  }else if(command==='mcp'){
    const {startStdio}=await import('./mcp.mjs')
    startStdio({autostart:flags.autostart})
  }else throw new Error(`Unknown command "${command}". Run "walter help" to see what is available.`)
}

const [major,minor]=process.versions.node.split('.').map(Number)
if(major<20||(major===20&&minor<10)){
  console.error(`Walter needs Node 20.10 or newer. You have ${process.versions.node}. Get the current version at https://nodejs.org`)
  process.exitCode=1
}else main(process.argv.slice(2)).catch(e=>{
  console.error(`\n${e.message}\n`)
  process.exitCode=1
})

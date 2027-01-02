// Starting, connecting agents, the MCP server's offline behaviour, and bringing your own Meebit. No network.
import test from 'node:test'
import assert from 'node:assert/strict'
import {execFile,spawn} from 'node:child_process'
import {lstat,mkdir,mkdtemp,readFile,readdir,realpath,symlink,writeFile} from 'node:fs/promises'
import {createServer as createNetServer} from 'node:net'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {fileURLToPath,pathToFileURL} from 'node:url'
import {promisify} from 'node:util'
import {browserCommand,clearRuntime,commandFor,isEntryPoint,nextFreePort,parsePort,readRuntime,resolveStageUrl,writeRuntime} from '../runtime.mjs'
import {banner,describeBrain,planPort} from '../start.mjs'
import {applyPlan,claudeCodeArgs,configPath,isConnected,mcpEntry,mergeJsonConfig,mergeTomlConfig,planClient,snippets,stableNodePath,writeWithBackup} from '../connect.mjs'
import {createAutostart,handleRpcMessage} from '../mcp.mjs'
import {formatReport,runDoctor} from '../doctor.mjs'
import {findGlbPath,importMeebit,listLocalDropInIds} from '../meebits.mjs'
import {DemoBrain} from '../bridge.mjs'
import {createServer} from '../server.mjs'

const run=promisify(execFile)
const ROOT=fileURLToPath(new URL('..',import.meta.url)).replace(/[\\/]$/,'')
const tmp=()=>mkdtemp(join(tmpdir(),'walter-pnp-'))
const entry={command:'/usr/bin/node',args:['/w/mcp.mjs']}

// ---- Starting ----

test('scripts still start when reached through a symlink, as npx does',async t=>{
  const dir=await tmp(),link=join(dir,'walter')
  await symlink(join(ROOT,'cli.mjs'),link).catch(()=>t.skip('symlinks are not available'))
  assert.equal(isEntryPoint(pathToFileURL(await realpath(join(ROOT,'cli.mjs'))).href,link),true)
  assert.equal(isEntryPoint(pathToFileURL(join(ROOT,'server.mjs')).href,link),false)
  assert.equal(isEntryPoint(import.meta.url,''),false)
  const linkedMcp=join(dir,'mcp')
  await symlink(join(ROOT,'mcp.mjs'),linkedMcp)
  const child=spawn(process.execPath,[linkedMcp],{stdio:['pipe','pipe','inherit'],env:{...process.env,MEEBIT_URL:'http://127.0.0.1:1'}})
  let out=''
  child.stdout.on('data',d=>{out+=d})
  child.stdin.end(JSON.stringify({jsonrpc:'2.0',id:1,method:'tools/list'})+'\n')
  await new Promise(r=>child.on('exit',r))
  assert.equal(JSON.parse(out).result.tools.length,6)
})

test('a busy port is handled for each situation',async()=>{
  const taken=new Set([8799,8800])
  const isFree=async p=>!taken.has(p),nobody=async()=>null,walter=async()=>({app:'walter'})
  assert.deepEqual(await planPort({isFree:async()=>true}),{action:'start',port:8799})
  assert.deepEqual(await planPort({isFree,probe:walter}),{action:'running',port:8799,url:'http://127.0.0.1:8799'})
  assert.deepEqual(await planPort({isFree,probe:nobody}),{action:'start',port:8801,movedFrom:8799})
  assert.deepEqual(await planPort({wanted:8800,isFree,probe:nobody}),{action:'blocked',port:8800})
  assert.equal(await nextFreePort(65535,{isFree:async()=>false}),null)
})

test('the command line explains a blocked port and a bad command without a stack trace',async()=>{
  const blocker=createNetServer()
  await new Promise(r=>blocker.listen(0,'127.0.0.1',r))
  const port=blocker.address().port
  const env={...process.env,MEEBIT_RUNTIME_FILE:join(await tmp(),'s.json')}
  try{
    const [busy,bad]=await Promise.all([
      run(process.execPath,[join(ROOT,'cli.mjs'),'start','--no-open','--port',String(port)],{env}).catch(e=>e),
      run(process.execPath,[join(ROOT,'cli.mjs'),'dance'],{env}).catch(e=>e)
    ])
    assert.equal(busy.code,1)
    assert.match(busy.stderr,new RegExp(`Port ${port} is being used by another app`))
    assert.equal(bad.code,1)
    assert.match(bad.stderr,/Unknown command "dance"/)
    assert.doesNotMatch(busy.stderr+bad.stderr,/\n\s+at /)
  }finally{blocker.close()}
})

test('agents find the running stage on any port',async()=>{
  const env={MEEBIT_RUNTIME_FILE:join(await tmp(),'sub','server.json')}
  assert.equal(await resolveStageUrl(env),'http://127.0.0.1:8799')
  await writeRuntime({port:8812,pid:process.pid},env)
  assert.equal(await resolveStageUrl(env),'http://127.0.0.1:8812')
  assert.equal(await resolveStageUrl({...env,MEEBIT_PORT:'8900'}),'http://127.0.0.1:8900')
  assert.equal(await resolveStageUrl({...env,MEEBIT_URL:'http://127.0.0.1:9000/'}),'http://127.0.0.1:9000')
  await clearRuntime(process.pid+1,env)
  assert.ok(await readRuntime(env))
  await clearRuntime(process.pid,env)
  assert.equal(await readRuntime(env),null)
  await writeRuntime({port:8812,pid:2**30},env)
  assert.equal(await readRuntime(env),null,'a stage that has stopped is ignored')
})

test('the start message names the address, the brain and the next commands',()=>{
  const text=banner({url:'http://127.0.0.1:8799',brain:describeBrain({defaultBrain:'demo'}),env:{npm_lifecycle_event:'start'}})
  for(const part of ['http://127.0.0.1:8799','Demo mode','npm run connect','npm run doctor','Ctrl+C'])assert.ok(text.includes(part),part)
  assert.match(describeBrain({defaultBrain:'claude',brains:{claude:{transport:'cli'}}}),/Claude Code/)
  assert.match(commandFor('doctor',{env:{},root:'/home/a/.npm/_npx/1/node_modules/walter-public'}),/^npx /)
  assert.deepEqual([parsePort('8799'),parsePort('0'),parsePort('70000'),parsePort('x'),parsePort('')],[8799,null,null,null,null])
  assert.equal(browserCommand('u','linux').command,'xdg-open')
})

// ---- Connecting agents ----

test('JSON settings keep everything else and can be applied twice',()=>{
  const before='{\n    "theme": "dark",\n    "mcpServers": {"other": {"command": "x"}}\n}\n'
  const first=mergeJsonConfig(before,entry)
  assert.equal(first.status,'add')
  assert.deepEqual(JSON.parse(first.text),{theme:'dark',mcpServers:{other:{command:'x'},meebit:entry}})
  assert.match(first.text,/\n {4}"theme"/,'keeps the file\'s indentation')
  assert.equal(mergeJsonConfig(first.text,entry).status,'same')
  assert.equal(mergeJsonConfig(first.text,{...entry,command:'/new/node'}).status,'replace')
  assert.equal(mergeJsonConfig('',entry).status,'add')
})

test('settings Walter cannot read are left alone',()=>{
  assert.throws(()=>mergeJsonConfig('{ // comment\n}',entry),/left it alone/)
  assert.throws(()=>mergeJsonConfig('[]',entry),/left it alone/)
  assert.throws(()=>mergeJsonConfig('{"mcpServers":[]}',entry),/left it alone/)
  assert.throws(()=>mergeTomlConfig('mcp_servers = { a = {} }\n',entry),/by hand/)
})

test('Codex settings are added or updated in place',()=>{
  const before='model = "m"\n\n[mcp_servers.meebit]\ncommand = "old"\nargs = [\n  "a",\n]\n\n# keep me\n[mcp_servers.other]\ncommand = "x"\n'
  const r=mergeTomlConfig(before,entry)
  assert.equal(r.status,'replace')
  assert.equal(r.text,'model = "m"\n\n[mcp_servers.meebit]\ncommand = "/usr/bin/node"\nargs = ["/w/mcp.mjs"]\n\n# keep me\n[mcp_servers.other]\ncommand = "x"\n')
  assert.equal(mergeTomlConfig(r.text,entry).status,'same')
  assert.match(mergeTomlConfig('model = "m"',entry).text,/^model = "m"\n\n\[mcp_servers\.meebit\]/)
  assert.ok(snippets({command:'C:\\node.exe',args:['C:\\w\\mcp.mjs']},{platform:'win32'}).codex.includes('"C:\\\\node.exe"'))
})

test('writing keeps a backup and follows linked settings files',async t=>{
  const dir=await tmp(),real=join(dir,'real.json'),link=join(dir,'link.json')
  await writeFile(real,'{"a":1}',{mode:0o600})
  await symlink(real,link).catch(()=>t.skip('symlinks are not available'))
  const {backup}=await writeWithBackup(link,'{"a":2}')
  assert.equal(await readFile(backup,'utf8'),'{"a":1}')
  assert.equal(await readFile(real,'utf8'),'{"a":2}')
  assert.equal((await lstat(link)).isSymbolicLink(),true)
})

test('planning changes nothing, applying connects, and the result is recognised',async()=>{
  const home=await tmp(),opts={home,env:{PATH:''},platform:'linux'}
  for(const client of ['cursor','codex','claude-desktop']){
    const plan=await planClient(client,entry,opts)
    assert.equal(plan.status,'add')
    assert.equal(await isConnected(client,opts),false)
    await applyPlan(plan,entry,opts)
    assert.equal(await isConnected(client,opts),true)
    assert.equal((await planClient(client,entry,opts)).status,'same')
  }
  await assert.rejects(planClient('emacs',entry,opts),/Unknown client/)
})

test('Claude Code is connected through its own command, for every project',async()=>{
  const home=await tmp(),bin=join(home,'.local','bin')
  await mkdir(bin,{recursive:true})
  await writeFile(join(bin,'claude'),'',{mode:0o755})
  await writeFile(join(home,'.claude.json'),JSON.stringify({mcpServers:{meebit:{command:'old'}}}))
  const opts={home,env:{PATH:''},platform:'linux'},calls=[]
  const plan=await planClient('claude-code',entry,opts)
  assert.equal(plan.status,'replace')
  await applyPlan(plan,entry,{...opts,run:async(cmd,args)=>{calls.push(args)}})
  assert.deepEqual(calls,[['mcp','remove','-s','user','meebit'],['mcp','add','-s','user','meebit','--','/usr/bin/node','/w/mcp.mjs']])
  assert.deepEqual(claudeCodeArgs({...entry,env:{MEEBIT_URL:'u'}}).slice(5,7),['-e','MEEBIT_URL=u'])
})

test('settings locations match each system',async()=>{
  const at=(client,platform,env={})=>configPath(client,{platform,env,home:'/h'})
  assert.equal(await at('claude-desktop','darwin'),join('/h','Library','Application Support','Claude','claude_desktop_config.json'))
  assert.equal(await at('claude-desktop','win32',{APPDATA:'/roam'}),join('/roam','Claude','claude_desktop_config.json'))
  assert.equal(await at('claude-desktop','linux'),join('/h','.config','Claude','claude_desktop_config.json'))
  assert.equal(await at('codex','linux',{CODEX_HOME:'/c'}),join('/c','config.toml'))
})

test('the saved Node path prefers a stable link over a versioned folder',()=>{
  const links={'/opt/bin/node':'/Cellar/node/25/bin/node','/Cellar/node/25/bin/node':'/Cellar/node/25/bin/node'}
  const real=p=>{if(links[p])return links[p];throw new Error('ENOENT')}
  const opts={execPath:'/Cellar/node/25/bin/node',platform:'linux',real}
  if(process.platform!=='win32')assert.equal(stableNodePath({...opts,env:{PATH:'/none:/opt/bin'}}),'/opt/bin/node')
  assert.equal(stableNodePath({...opts,env:{PATH:''}}),opts.execPath)
  assert.deepEqual(mcpEntry({root:'/w',nodePath:'n',autostart:true,url:'u'}),{command:'n',args:[join('/w','mcp.mjs'),'--autostart'],env:{MEEBIT_URL:'u'}})
})

test('connect previews and asks for --yes when nobody can answer a question',async()=>{
  const home=await tmp()
  const env={...process.env,HOME:home,USERPROFILE:home,APPDATA:join(home,'roam'),LOCALAPPDATA:join(home,'local')}
  const {stdout}=await run(process.execPath,[join(ROOT,'cli.mjs'),'connect','--cursor'],{env})
  assert.match(stdout,/Nothing was changed\. Add --yes/)
  assert.deepEqual(await readdir(home),[])
  const printed=(await run(process.execPath,[join(ROOT,'cli.mjs'),'connect','--print'],{env})).stdout
  assert.match(printed,/claude mcp add -s user meebit/)
  assert.deepEqual(await readdir(home),[])
})

// ---- MCP ----

test('an agent is told how to start the stage when it is off',async()=>{
  const r=await handleRpcMessage({jsonrpc:'2.0',id:1,method:'tools/call',params:{name:'meebit_speak',arguments:{line:'hi'}}},
    {baseUrl:'http://127.0.0.1:8799',fetchImpl:async()=>{throw new TypeError('fetch failed')}})
  assert.equal(r.result.isError,true)
  assert.match(r.result.content[0].text,/stage is not running at http:\/\/127\.0\.0\.1:8799.*cli\.mjs" start/)
})

test('autostart launches one stage, waits for a tab, and closes only what it started',async()=>{
  const spawned=[],killed=[]
  let viewers=-1
  const make=probe=>createAutostart({resolve:async()=>'u',probe,stepMs:1,waitMs:500,
    spawnImpl:(...a)=>{spawned.push(a);setTimeout(()=>{viewers=0},3);setTimeout(()=>{viewers=1},8);return {kill:s=>killed.push(s)}}})
  const auto=make(async()=>viewers<0?null:{viewers})
  await Promise.all([auto.ensure(),auto.ensure()])
  assert.equal(viewers,1)
  assert.equal(spawned.length,1)
  auto.stop()
  assert.deepEqual(killed,['SIGTERM'])
  const already=make(async()=>({viewers:0}))
  await already.ensure()
  already.stop()
  assert.equal(spawned.length,1)
  assert.equal(killed.length,1)
})

// ---- Doctor ----

test('doctor reports clearly, never fails on optional extras, and shows no secrets',async()=>{
  const home=await tmp()
  const opts={home,env:{PATH:'',ANTHROPIC_API_KEY:'sk-ant-secret-value',MEEBIT_RUNTIME_FILE:join(home,'none.json')},secretsPath:join(home,'s.json'),envPath:join(home,'none'),
    fetchImpl:async()=>{throw new TypeError('fetch failed')}}
  const cwd=process.cwd()
  try{
    const report=await runDoctor(opts)
    assert.equal(report.ok,true)
    const text=formatReport(report)
    assert.match(text,/MCP server: ready with 6 tools/)
    assert.doesNotMatch(text+JSON.stringify(report),/sk-ant-secret/)
    const old=await runDoctor({...opts,nodeVersion:'18.19.0'})
    assert.equal(old.ok,false)
    assert.match(formatReport(old),/✗ Node: 18\.19\.0/)
  }finally{process.chdir(cwd)}
})

// ---- Stage server ----

const withServer=async fn=>{
  const stateDir=await tmp()
  const srv=createServer({port:0,stateDir})
  await new Promise(r=>srv.server.once('listening',r))
  const base=`http://127.0.0.1:${srv.server.address().port}`
  try{await fn(base)}finally{srv.server.closeAllConnections?.();srv.close()}
}
const post=(url,body,headers={})=>fetch(url,{method:'POST',headers:{'Content-Type':'application/json',...headers},body:JSON.stringify(body)})

test('the stage identifies itself, tracks agents, and explains missing tabs',async()=>{
  await withServer(async base=>{
    const health=await (await fetch(base+'/health')).json()
    assert.equal(health.app,'walter')
    assert.equal(health.viewers,0)
    const act=await post(base+'/act',{moves:['wave']})
    assert.equal(act.status,409)
    assert.match((await act.json()).error,/Open exactly one stage\. No browser tab has it open yet/)
    await post(base+'/agents/hello',{}, {'X-Meebit-Client':'Test Agent <b>'})
    const info=await (await fetch(base+'/connect/info')).json()
    assert.ok(info.agents.some(a=>a.name==='Test Agent b'))
    assert.ok(info.cli.endsWith('cli.mjs'))
    assert.match(info.snippets['claude-code'],/^claude mcp add -s user meebit/)
    assert.equal((await fetch(base+'/connect/info',{headers:{Origin:'https://evil.example'}})).status,403)
  })
})

test('a chosen brain is remembered, and a note about a memory does not change it',async()=>{
  await withServer(async base=>{
    const chosen=async()=>(await (await fetch(base+'/bootstrap')).json()).defaultBrain
    await post(base+'/memory',{brain:'demo'})
    assert.equal(await chosen(),'demo')
    await post(base+'/memory',{text:'likes tea',brain:'gemini'})
    assert.equal(await chosen(),'demo')
    assert.equal((await (await fetch(base+'/memory')).json()).brain,'demo')
  })
})

test('your own Meebit can be added from the app, and other files are refused',async()=>{
  const dir=await tmp(),previous=process.env.MEEBIT_IMPORT_DIR
  process.env.MEEBIT_IMPORT_DIR=dir
  const glb=await readFile(await findGlbPath(5061))
  try{
    await withServer(async base=>{
      const send=(id,body,headers={'X-Meebit':'stage'})=>fetch(`${base}/meebit/import?id=${id}`,{method:'POST',headers,body})
      assert.equal((await send(77,glb,{})).status,403)
      assert.match((await (await send(77,Buffer.from('not a model at all..'))).json()).error,/not a GLB file/)
      assert.match((await (await send(0,glb)).json()).error,/1 to 20000/)
      assert.match((await (await send(5061,glb)).json()).error,/already included/)
      assert.equal((await send(77,glb)).status,200)
      assert.deepEqual(await readdir(dir),['00077.glb'])
      assert.ok((await listLocalDropInIds()).includes(77))
      assert.equal((await post(base+'/meebit/use',{id:77})).status,200)
      assert.equal((await fetch(base+'/body/77.glb')).status,200)
    })
    const other=Buffer.from(glb)
    other.write('{"asset":{},"nodes":[{"name":"cube"}]}'.padEnd(other.readUInt32LE(12)),20)
    assert.match((await importMeebit(78,other)).error,/Meebits skeleton/)
    await writeFile(join(dir,'79.glb'),glb)
    assert.equal(await findGlbPath(79),join(dir,'79.glb'),'unpadded names work too')
  }finally{
    if(previous===undefined)delete process.env.MEEBIT_IMPORT_DIR
    else process.env.MEEBIT_IMPORT_DIR=previous
  }
})

// ---- App and examples ----

test('the demo introduces itself and draws a chart without a key',async()=>{
  const demo=new DemoBrain(),thread=await demo.start()
  const hello=await demo.ask(thread,'Introduce yourself')
  assert.ok(hello.moves.includes('wave')&&hello.line.includes('Meebit #'))
  const chart=await demo.ask(thread,'Show me a chart of coffee by weekday')
  assert.equal(chart.visual.kind,'bar')
  assert.ok(new Set(chart.visual.values).size>1)
  assert.match(chart.visual.title+chart.line,/sample/i)
})

test('every control the app script looks for is on the page',async()=>{
  const html=await readFile(join(ROOT,'app','index.html'),'utf8')
  const ids=new Set([...html.matchAll(/\bid="([^"]+)"/g)].map(m=>m[1]))
  assert.equal(ids.size,[...html.matchAll(/\bid="/g)].length,'ids are unique')
  for(const file of ['main.js','chat.js','setup.js','listen.js']){
    const js=await readFile(join(ROOT,'app',file),'utf8')
    for(const [,id] of js.matchAll(/\$\('#([A-Za-z]+)'\)/g))assert.ok(ids.has(id),`${file} uses #${id}`)
  }
  assert.doesNotMatch(html,/id="joinMeetBtn" class="primary"/)
})

test('the examples reach a stage and explain when there is none',async()=>{
  const env={...process.env,MEEBIT_URL:'http://127.0.0.1:1'}
  const node=await run(process.execPath,[join(ROOT,'examples','stage.mjs')],{env}).catch(e=>e)
  assert.equal(node.code,1)
  assert.match(node.stderr,/Walter is not running at http:\/\/127\.0\.0\.1:1/)
  const py=await run(process.platform==='win32'?'python':'python3',['-I',join(ROOT,'examples','stage.py')],{env}).catch(e=>e)
  if(py.code!=='ENOENT')assert.match(py.stderr,/Walter is not running/)
})

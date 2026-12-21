import test from 'node:test'
import assert from 'node:assert/strict'
import {respond,reviews} from '../review.mjs'
import {recordWeb,citedPages} from '../sources.mjs'

test('only display cited public HTTPS links found in this turn',()=>{
  const turn={pages:new Map()}
  const url='https://example.com/article'
  const invalid=['javascript:alert(1)','https://127.0.0.1/private','https://[::1]/','https://public.example@localhost/','file:///tmp/file','https://example.com:80/path','https://service.local/']
  const pages=invalid.map(url=>({url}))
  recordWeb(turn,{results:[{title:'Public source',url},...pages]})
  assert.equal(turn.searched,true)
  assert.deepEqual(citedPages(turn,[{url:url+'?utm_source=chatgpt.com'},{url},{url:'https://unseen.example/'},...pages]),[{url,title:'Public source'}])
  assert.deepEqual(citedPages({pages:new Map()},[{url}]),[])
})

test('review requests are scoped to one turn and usable once',async()=>{
  const c=new AbortController(),sent=[]
  const one=reviews(event=>sent.push(event.review),c.signal)
  const two=reviews(()=>{},c.signal)
  const turn={review:one.prompt,changes:new Map([['patch',[{path:'work/demo.txt',kind:{type:'add'},diff:'ok'}]]])}
  const editing=respond('item/fileChange/requestApproval',{itemId:'patch'},turn)
  const {id,detail}=sent[0]
  assert.match(detail,/demo.txt/)
  assert.equal(two.resolve(id,{allow:true}),false)
  assert.equal(one.resolve(id,{allow:true}),true)
  assert.equal(one.resolve(id,{allow:true}),false)
  assert.deepEqual(await editing,{decision:'accept'})
  const command=respond('item/commandExecution/requestApproval',{command:'pwd'},turn)
  const perms=respond('item/permissions/requestApproval',{permissions:{network:{enabled:true}}},turn)
  c.abort()
  assert.deepEqual(await command,{decision:'decline'})
  assert.deepEqual(await perms,{scope:'turn',permissions:{}})
  assert.equal(one.resolve(sent[1].id,{allow:true}),false)
  assert.deepEqual(await respond('item/fileChange/requestApproval',{itemId:'patch'},turn),{decision:'decline'})
})

test('tool questions only accept presented options and do not request secrets',async()=>{
  const question={id:'confirm',header:'Review',question:'Continue?',options:[{label:'Accept'},{label:'Decline'}]}
  const request={questions:[question]}
  const send=values=>respond('item/tool/requestUserInput',request,{review:async()=>({values})})
  assert.deepEqual((await send(['Accept'])).answers.confirm,{answers:['Accept']})
  assert.equal(Object.keys((await send(['Wrong'])).answers).length,0)
  question.isSecret=true
  assert.equal(Object.keys((await send(['Accept'])).answers).length,0)
})

test('no approval channel means no elevated action',async()=>{
  assert.deepEqual(await respond('item/commandExecution/requestApproval',{command:'pwd'}),{decision:'decline'})
  assert.deepEqual(await respond('mcpServer/elicitation/request',{mode:'form',message:'Continue?',requestedSchema:{type:'object'}}),{action:'decline',content:null})
})

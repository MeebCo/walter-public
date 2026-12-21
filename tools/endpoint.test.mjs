import test from 'node:test'
import assert from 'node:assert/strict'
import {endpoint} from '../app/endpoint.js'
import {earlier,parseTranscript} from '../app/history.js'

const loud=new Int16Array(512).fill(24000)
const quiet=new Int16Array(512).fill(680)

test('continuous loud nonspeech cannot start or hold a turn',()=>{
  const mic=endpoint()
  for(let i=0;i<500;i++)assert.equal(mic.push(loud,.04),undefined)
  for(let i=0;i<10;i++)assert.equal(mic.push(quiet,.93),i===2?'start':undefined)
  for(let i=0;i<26;i++)assert.equal(mic.push(loud,i%6===3 ? .92 : .05),i===25?'send':undefined)
  assert.equal(mic.take().length,(15+7+26)*512)
})

test('a breath does not split speech and a short transient does not send',()=>{
  const mic=endpoint()
  for(let i=0;i<6;i++)mic.push(quiet,.93)
  for(let i=0;i<20;i++)assert.equal(mic.push(loud,.05),undefined)
  for(let i=0;i<10;i++)assert.equal(mic.push(quiet,.84),undefined)
  for(let i=0;i<26;i++)assert.equal(mic.push(loud,.05),i===25?'send':undefined)
  const transient=endpoint()
  for(let i=0;i<3;i++)transient.push(loud,.95)
  for(let i=0;i<26;i++)assert.equal(transient.push(loud,.02),i===25?'discard':undefined)
})

test('recovery keeps a failed message out of prior context',()=>{
  const {messages,draft}=parseTranscript('You\nHello\nCodex CLI\nHi!\nYou\nTest draft\nConnection\nDisconnected','Meebit #5061')
  assert.equal(draft,'Test draft')
  assert.deepEqual(earlier(messages,'Meebit #5061'),[{who:'You',text:'Hello'},{who:'Meebit #5061',text:'Hi!'}])
  assert.throws(()=>parseTranscript('arbitrary text'))
})

test('assistant speaker labels normalize cleanly without editing dialogue',()=>{
  for(const who of ['Meebit','Meebit #5061','Meebit #5061 · Claude','Meebit #8473 · Gemini · Web search','Demo','Claude','Gemini','OpenAI / Ollama','Codex CLI']){
    const rows=[{who:'You',text:'Hey Meebit'},{who,text:'Hello!'}]
    const expected=[rows[0],{who:'Meebit #5061',text:'Hello!'}]
    assert.deepEqual(earlier(rows,'Meebit #5061'),expected)
    for(const raw of [JSON.stringify(rows),'You\nHey Meebit\n'+who+'\nHello!']){
      assert.deepEqual(parseTranscript(raw,'Meebit #5061').messages,expected)
    }
  }
})

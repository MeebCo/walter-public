// Local Silero VAD v6. Keep both inference and the model's rolling state off
// the rendering thread. Audio never leaves the machine for speech detection.
import {env,InferenceSession,Tensor} from './vendor/vad/ort.wasm.min.mjs'
env.wasm.numThreads=1
env.wasm.wasmPaths=new URL('./vendor/vad/',import.meta.url).href
const sampleRate=new Tensor('int64',BigInt64Array.of(16000n),[])
const model=await InferenceSession.create('/vendor/vad/silero_vad_v6.onnx',{executionProviders:['wasm']})
let state,sequence,chain=Promise.resolve()
const windowed=new Float32Array(64+512)
async function classify({id,block}){
  if(sequence!==id){
    sequence=id
    windowed.fill(0)
    state=new Tensor('float32',new Float32Array(256),[2,1,128])
  }
  for(let i=0;i<block.length;i++)windowed[i+64]=block[i]/32768
  const input=new Tensor('float32',windowed,[1,windowed.length])
  const {stateN,output}=await model.run({input,state,sr:sampleRate})
  state=stateN
  windowed.copyWithin(0,512)
  const probability=output.data[0]
  if(!Number.isFinite(probability))throw Error('Invalid speech probability')
  postMessage({id,block,probability},[block.buffer])
}
onmessage=({data})=>{
  // Inference is sequential, even if the worklet sends a burst of frames.
  chain=chain.then(()=>classify(data)).catch(()=>postMessage({error:true}))
}
postMessage({ready:true})

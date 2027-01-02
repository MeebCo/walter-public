import {appendFile,mkdir} from 'node:fs/promises'
import {dirname,join} from 'node:path'

const defaultLogPath=()=>join(process.cwd(),'work','turns.jsonl')

export async function appendTurnLog(entry,filePath=defaultLogPath()){
  try{
    await mkdir(dirname(filePath),{recursive:true})
    const record={
      ts:new Date().toISOString(),
      ...entry
    }
    await appendFile(filePath,JSON.stringify(record)+'\n','utf8')
  }catch{}
}

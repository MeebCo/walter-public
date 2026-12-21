// Only expose links seen in actual search results or opened pages. Display
// the destination hostname even if a page supplies a misleading title.
function publicUrl(value){
  if(typeof value!=='string'||value.length>2048)return
  try{
    const url=new URL(value)
    if(url.protocol!=='https:'||url.username||url.password||url.port||
       !url.hostname.includes('.')||/(^|\.)(local|localhost|internal)$|^\d+(\.\d+){3}$/.test(url.hostname))return
    url.hash=''
    url.searchParams.delete('utm_source')
    return url.href
  }catch{}
}
export function recordWeb(turn,item){
  turn.searched=true
  for(const page of [...(item.results||[]),item.action]){
    const url=publicUrl(page?.url)
    if(url&&!turn.pages.has(url))turn.pages.set(url,typeof page.title==='string'?page.title:'')
  }
}
export function citedPages(turn,sources){
  const selected=new Map()
  if(turn.searched&&Array.isArray(sources)){
    for(const s of sources){
      const url=publicUrl(s?.url)
      if(!url||!turn.pages.has(url))continue
      const title=turn.pages.get(url)||s.title||new URL(url).hostname
      selected.set(url,{title:String(title).slice(0,160),url})
      if(selected.size===5)break
    }
  }
  return [...selected.values()]
}

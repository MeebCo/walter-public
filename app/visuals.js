const SVG_NS='http://www.w3.org/2000/svg'
const PALETTE=['#5e6bff','#38a5ff','#0d9488','#1f8a4c','#ffd641','#ff494a','#8b5cf6','#f97316']

function el(tag,attrs={},text){
  const node=document.createElementNS(SVG_NS,tag)
  for(const [k,v] of Object.entries(attrs))node.setAttribute(k,String(v))
  if(text!==undefined)node.textContent=text
  return node
}

function fmt(val,unit=''){
  const n=Number(val)
  const str=Number.isInteger(n)?n.toLocaleString():n.toLocaleString(undefined,{maximumFractionDigits:2})
  if(!unit)return str
  return unit==='$'?`$${str}`:`${str}${unit==='%'?'%':' '+unit}`
}

function renderBar(v){
  const labels=v.labels||[], values=v.values||[]
  const count=Math.min(labels.length,values.length)
  if(!count)return null
  const W=340,H=195,padL=14,padR=14,padT=24,padB=34
  const plotW=W-padL-padR, plotH=H-padT-padB
  const max=Math.max(...values.slice(0,count).map(Math.abs),1)
  const svg=el('svg',{viewBox:`0 0 ${W} ${H}`,class:'visualSvg'})
  svg.append(el('line',{x1:padL,y1:H-padB,x2:W-padR,y2:H-padB,stroke:'#e4e4ec','stroke-width':1.5}))
  const slot=plotW/count, barW=Math.min(36,slot*.62)
  for(let i=0;i<count;i++){
    const val=values[i], ratio=Math.max(0,val)/max
    const bh=Math.max(3,ratio*plotH)
    const x=padL+i*slot+(slot-barW)/2
    const y=H-padB-bh
    svg.append(el('rect',{x,y,width:barW,height:bh,rx:5,fill:PALETTE[i%PALETTE.length]}))
    svg.append(el('text',{x:x+barW/2,y:y-6,'text-anchor':'middle','font-size':10.5,'font-weight':600,fill:'#111114'},fmt(val,v.unit)))
    const lbl=String(labels[i]).slice(0,11)
    svg.append(el('text',{x:x+barW/2,y:H-14,'text-anchor':'middle','font-size':10.5,fill:'#6b7280'},lbl))
  }
  return svg
}

function renderLine(v){
  const labels=v.labels||[], values=v.values||[]
  const count=Math.min(labels.length,values.length)
  if(count<2)return renderBar(v)
  const W=340,H=195,padL=18,padR=18,padT=24,padB=34
  const plotW=W-padL-padR, plotH=H-padT-padB
  const slice=values.slice(0,count)
  const min=Math.min(...slice), max=Math.max(...slice)
  const span=max-min||1
  const svg=el('svg',{viewBox:`0 0 ${W} ${H}`,class:'visualSvg'})
  for(let g=0;g<=2;g++){
    const gy=padT+(plotH*g)/2
    svg.append(el('line',{x1:padL,y1:gy,x2:W-padR,y2:gy,stroke:'#ececf2','stroke-width':1}))
  }
  const pts=slice.map((val,i)=>({
    x:padL+(i/(count-1))*plotW,
    y:padT+plotH-((val-min)/span)*plotH,
    val
  }))
  const area=`M ${pts[0].x} ${H-padB} ` + pts.map(p=>`L ${p.x} ${p.y}`).join(' ') + ` L ${pts.at(-1).x} ${H-padB} Z`
  svg.append(el('path',{d:area,fill:'#5e6bff1f'}))
  const linePath=pts.map((p,i)=>(i?'L ':'M ')+`${p.x} ${p.y}`).join(' ')
  svg.append(el('path',{d:linePath,fill:'none',stroke:'#5e6bff','stroke-width':2.6,'stroke-linecap':'round','stroke-linejoin':'round'}))
  pts.forEach((p,i)=>{
    svg.append(el('circle',{cx:p.x,cy:p.y,r:3.8,fill:'#fff',stroke:'#5e6bff','stroke-width':2.2}))
    if(i===0||i===count-1||count<=6){
      svg.append(el('text',{x:p.x,y:p.y-8,'text-anchor':'middle','font-size':10,'font-weight':600,fill:'#111114'},fmt(p.val,v.unit)))
      svg.append(el('text',{x:p.x,y:H-14,'text-anchor':'middle','font-size':10,fill:'#6b7280'},String(labels[i]).slice(0,9)))
    }
  })
  return svg
}

function renderDonut(v){
  const labels=v.labels||[], values=v.values||[]
  const count=Math.min(labels.length,values.length)
  if(!count)return null
  const total=values.slice(0,count).reduce((a,b)=>a+Math.max(0,b),0)||1
  const wrap=document.createElement('div')
  wrap.className='donutWrap'
  const svg=el('svg',{viewBox:'0 0 130 130',class:'donutSvg'})
  const cx=65,cy=65,r=46,circ=2*Math.PI*r
  let offset=0
  const legend=document.createElement('div')
  legend.className='donutLegend'
  for(let i=0;i<count;i++){
    const val=Math.max(0,values[i]), frac=val/total
    const dash=frac*circ
    svg.append(el('circle',{
      cx,cy,r,fill:'none',stroke:PALETTE[i%PALETTE.length],'stroke-width':20,
      'stroke-dasharray':`${dash} ${circ-dash}`,
      'stroke-dashoffset':-offset,
      transform:`rotate(-90 ${cx} ${cy})`
    }))
    offset+=dash
    const item=document.createElement('div')
    item.className='donutItem'
    const dot=document.createElement('i')
    dot.style.background=PALETTE[i%PALETTE.length]
    const txt=document.createElement('span')
    txt.textContent=`${labels[i]} · ${Math.round(frac*100)}%`
    item.append(dot,txt)
    legend.append(item)
  }
  wrap.append(svg,legend)
  return wrap
}

function renderTable(v){
  const table=document.createElement('table')
  table.className='visualTable'
  if(v.headers?.length){
    const thead=document.createElement('thead'), tr=document.createElement('tr')
    for(const h of v.headers){
      const th=document.createElement('th');th.textContent=h;tr.append(th)
    }
    thead.append(tr);table.append(thead)
  }
  const tbody=document.createElement('tbody')
  for(const row of v.rows||[]){
    const tr=document.createElement('tr')
    for(const cell of row){
      const td=document.createElement('td');td.textContent=cell;tr.append(td)
    }
    tbody.append(tr)
  }
  table.append(tbody)
  return table
}

function renderFlow(v){
  const steps=(v.labels||[]).filter(Boolean)
  if(!steps.length)return null
  const wrap=document.createElement('div')
  wrap.className='flowDiagram'
  steps.forEach((step,i)=>{
    if(i){
      const arrow=document.createElement('span')
      arrow.className='flowArrow'
      arrow.textContent='→'
      wrap.append(arrow)
    }
    const box=document.createElement('div')
    box.className='flowNode'
    box.style.borderColor=PALETTE[i%PALETTE.length]
    box.textContent=step
    wrap.append(box)
  })
  return wrap
}

export function renderVisual(v){
  if(!v||!v.kind||v.kind==='none')return null
  const body=v.kind==='bar'?renderBar(v)
    :v.kind==='line'?renderLine(v)
    :v.kind==='donut'?renderDonut(v)
    :v.kind==='table'?renderTable(v)
    :v.kind==='flow'?renderFlow(v)
    :null
  if(!body)return null
  const box=document.createElement('div')
  box.className='visualBox'
  if(v.title){
    const h=document.createElement('div')
    h.className='visualTitle'
    h.textContent=v.title
    box.append(h)
  }
  box.append(body)
  return box
}

// Fallback: if a model emits a ```mermaid flowchart in text, convert nodes to a visual flow diagram.
export function extractMermaidFlow(text){
  const m=String(text||'').match(/```mermaid\s*([\s\S]*?)```/i)
  if(!m)return null
  const labels=[], seen=new Set()
  for(const line of m[1].split('\n')){
    for(const part of line.split(/--+>|-\.->|==>|<-->/)){
      const clean=part.replace(/^\s*[A-Za-z0-9_]+\s*[\[\(\{"]+|[\]\)\}"]+\s*$/g,'').replace(/\|[^|]*\|/g,'').trim()
      if(clean&&!/^(graph|flowchart|subgraph|end|LR|TD|TB|RL)\b/i.test(clean)&&!seen.has(clean)){
        seen.add(clean);labels.push(clean.slice(0,40))
      }
    }
  }
  return labels.length>=2?{kind:'flow',title:'Diagram',labels:labels.slice(0,12)}:null
}

const $=s=>document.querySelector(s)
const dialog=$('#review')

// Open only for a server request received on this turn, never for model text.
export function review(request,signal){
  if(signal.aborted)return Promise.resolve(null)
  const {title,detail,questions=[]}=request
  $('#reviewTitle').textContent=title
  $('#detail').textContent=detail
  $('#questions').replaceChildren()
  const fields=questions.map(q=>{
    const group=document.createElement('fieldset')
    const label=document.createElement('legend')
    label.textContent=q.label
    group.append(label)
    const choices=(q.options||[]).map(option=>{
      const button=document.createElement('button')
      button.textContent=option.label
      button.type='button'
      button.setAttribute('aria-pressed','false')
      button.onclick=()=>{
        for(const b of choices)b.setAttribute('aria-pressed',String(b===button))
        if(input)input.value=''
        validate()
      }
      group.append(button)
      if(option.description)group.append(Object.assign(document.createElement('small'),{textContent:option.description}))
      return button
    })
    let input
    if(q.free){
      input=document.createElement('textarea')
      input.autocomplete='off'
      input.setAttribute('aria-label',q.label)
      input.placeholder='Your answer'
      input.maxLength=4000
      input.oninput=()=>{
        for(const b of choices)b.setAttribute('aria-pressed','false')
        validate()
      }
      group.append(input)
    }
    $('#questions').append(group)
    return ()=>input?.value.trim()||choices.find(b=>b.getAttribute('aria-pressed')==='true')?.textContent
  })
  const approve=$('#approve'),decline=$('#decline')
  const validate=()=>{approve.disabled=!fields.every(value=>value())}
  approve.textContent=questions.length?'Send answer':'Allow once'
  decline.textContent=questions.length?'Cancel':'Decline'
  validate()
  return new Promise(resolve=>{
    function finish(allow){
      signal.removeEventListener('abort',cancel)
      dialog.close()
      dialog.oncancel=approve.onclick=decline.onclick=null
      const values=allow?fields.map(value=>value()):[]
      $('#questions').replaceChildren()
      $('#detail').textContent=''
      resolve({id:request.id,allow,values})
    }
    const cancel=()=>finish(false)
    signal.addEventListener('abort',cancel,{once:true})
    dialog.oncancel=e=>{e.preventDefault();cancel()}
    approve.onclick=()=>finish(true)
    decline.onclick=cancel
    dialog.showModal()
    decline.focus()
  })
}

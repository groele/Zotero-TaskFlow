import type { ArchiveService } from './archives'

export function mountArchive(w: Window, api: ArchiveService, signal: AbortSignal) {
  const doc = w.document
  const find = (key: string) => doc.getElementById('tf-'+key) as HTMLInputElement
  const select = (key: string) => doc.getElementById('tf-'+key) as HTMLSelectElement
  const history = select('history')
  const status = find('archive-status')
  const report = (key: string) => {
    if (signal.aborted) return
    status.dataset.tone = ['error','rejected'].includes(key) ? 'error' : 'ok'
    status.setAttribute('data-l10n-id','taskflow-archive-'+key)
  }
  const option = (text:string, value=text) => {
    const el = doc.createElementNS('http://www.w3.org/1999/xhtml','option') as HTMLOptionElement
    el.textContent = text
    el.value = value
    return el
  }
  for (const [key,values] of [['hours',['6','12','24']],['keep',['7','11','30']]] as const) {
    select(key).replaceChildren(...values.map(v=>option(v)))
  }
  let busy = false
  function update() {
    const p = api.settings()
    const pending = api.status() === 'pending'
    find('destination').textContent = api.directory()
    find('auto').checked = p.auto
    select('hours').value = String(p.hours)
    select('keep').value = String(p.keep)
    for (const key of ['choose','default','reveal','auto','hours','keep','apply','verify','history','cancel']) {
      find(key).disabled = busy || (pending && !['cancel','reveal','verify','history'].includes(key)) ||
        (!p.auto && ['hours','keep'].includes(key)) || (!history.value && ['verify','apply','history'].includes(key))
    }
    find('cancel').hidden = !pending
  }
  let generation = 0
  async function refresh() {
    const serial = ++generation
    update()
    try {
      const ids = await api.list()
      if (signal.aborted || serial !== generation) return
      history.replaceChildren(...ids.map(id=>option(id.replace(
        /^(\d{4})(\d\d)(\d\d)T(\d\d)(\d\d)(\d\d)Z-/, '$1-$2-$3 $4:$5:$6 UTC · '),id)))
      report(api.status() || (ids.length ? 'ready' : 'empty'))
    } catch {
      if (signal.aborted || serial !== generation) return
      history.replaceChildren()
      report('error')
    }
    if (!signal.aborted) update()
  }
  function bind(key:string, fn:()=>Promise<string | void>) {
    find(key).addEventListener(['auto','hours','keep'].includes(key)?'change':'click',async () => {
      if (busy || signal.aborted) return
      busy = true
      try {
        const result = fn()
        update()
        const message = await result
        if (signal.aborted) return
        if (message) report(message)
        else await refresh()
      } catch {
        report('error')
      } finally {
        busy = false
        if (!signal.aborted) update()
      }
    },{signal})
  }
  for (const key of ['auto','hours','keep']) bind(key, async () => {
    await api.configure({...api.settings(),auto:find('auto').checked,
      hours:Number(select('hours').value),keep:Number(select('keep').value)})
    return 'changed'
  })
  bind('default',async()=>{await api.configure({...api.settings(),root:''})})
  bind('choose',async()=>{
    const host = w as any
    const picker = host.Cc['@mozilla.org/filepicker;1'].createInstance(host.Ci.nsIFilePicker)
    picker.init(host.browsingContext || host,find('choose').textContent,picker.modeGetFolder)
    const code = await new Promise<number>(resolve=>picker.open(resolve))
    if (!signal.aborted && code === picker.returnOK && picker.file?.path) {
      await api.configure({...api.settings(),root:picker.file.path})
    }
  })
  bind('reveal',async()=>{await api.reveal()})
  bind('verify',async()=>{await api.verify(history.value);return 'verified'})
  bind('apply',async()=>{
    const message = await (doc as any).l10n.formatValue('taskflow-archive-confirm')
    if (!signal.aborted) await api.request(history.value,b=>!signal.aborted &&
      w.confirm(message+'\n\n'+new Date(b.savedAt).toLocaleString()))
  })
  bind('cancel',async()=>{api.cancel()})
  void refresh()
  return refresh
}

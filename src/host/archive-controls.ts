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
    status.setAttribute('data-l10n-id',key === 'selection' ? 'taskflow-flow-selection' : 'taskflow-archive-'+key)
  }
  const option = (text:string, value=text) => {
    const el = doc.createElementNS('http://www.w3.org/1999/xhtml','option') as HTMLOptionElement
    el.textContent = text
    el.value = value
    return el
  }
  let verified = ''
  history.addEventListener('change', () => {
    verified = ''
    report(api.status() === 'pending' ? 'pending' : 'selection')
    update()
  }, { signal })
  let busy = false
  function update() {
    const p = api.settings()
    const pending = api.status() === 'pending'
    find('destination').textContent = api.directory()
    find('auto').checked = p.auto
    find('hours').value = String(p.hours)
    find('keep').value = String(p.keep)
    for (const key of ['choose','default','reveal','auto','hours','keep','apply','verify','history','cancel','refresh']) {
      find(key).disabled = busy || (key === 'apply' && verified !== history.value) || (pending && !['cancel','reveal','verify','history','refresh'].includes(key)) ||
        (!p.auto && ['hours','keep'].includes(key)) || (!history.value && ['verify','apply','history'].includes(key))
    }
    find('cancel').hidden = !pending
  }
  let generation = 0
  async function refresh() {
    const serial = ++generation
    verified = ''
    update()
    try {
      const ids = await api.list()
      if (signal.aborted || serial !== generation) return
      const selected = history.value
      history.replaceChildren(...ids.map(id => {
        const date = id.slice(0,16).replace(/^(\d{4})(\d\d)(\d\d)T(\d\d)(\d\d)(\d\d)Z$/, '$1-$2-$3T$4:$5:$6Z')
        return option(new Date(date).toLocaleString() + ' · ' + id.slice(-6),id)
      }))
      if (ids.includes(selected)) history.value = selected
      if (!ids.length) {
        const empty = option('', '')
        empty.setAttribute('data-l10n-id', 'taskflow-flow-empty-list')
        history.append(empty)
      }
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
      if (busy || signal.aborted || find(key).disabled) return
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
    if (key !== 'auto' && (!find(key).validity.valid || !Number.isInteger(find(key).valueAsNumber))) return 'range'
    await api.configure({...api.settings(),auto:find('auto').checked,
      hours:Number(find('hours').value),keep:Number(find('keep').value)})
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
  bind('refresh', async () => {})
  bind('verify',async()=>{
    const id = history.value
    const serial = generation
    verified = ''
    await api.verify(id)
    if (serial === generation && history.value === id) {
      verified = id
      return 'verified'
    }
  })
  bind('apply',async()=>{
    const id = history.value
    if (!verified || verified !== id) return
    verified = ''
    const message = await (doc as any).l10n.formatValue('taskflow-archive-confirm')
    if (!signal.aborted && message && message !== 'taskflow-archive-confirm' && history.value === id) await api.request(id,b=>!signal.aborted &&
      w.confirm(message+'\n\n'+new Date(b.savedAt).toLocaleString()))
  })
  bind('cancel',async()=>{api.cancel()})
  void refresh()
  return refresh
}

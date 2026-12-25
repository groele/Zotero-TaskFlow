import { mount } from '../workbench/mount'
import type { WorkbenchAPI } from '../research/contract'

const win = window as Window & { arguments?:[{Zotero?:{TaskFlow?:WorkbenchAPI}}] }
const host=win.parent!==win ? win.parent : win.opener
const app:WorkbenchAPI | undefined = win.arguments?.[0]?.Zotero?.TaskFlow ?? host?.Zotero?.TaskFlow
const root = document.getElementById('app')!
if (!app) throw new Error('TaskFlow host unavailable')
const mode = new URLSearchParams(location.search).get('mode') === 'companion' ? 'companion' : 'main'
document.documentElement.lang=navigator.language
mount(root, app, mode)
if(mode==='main')app.workspaceReady?.(win)

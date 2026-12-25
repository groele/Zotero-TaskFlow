import type { Collection, Paper, ResultLink } from '../research/contract'

/** Keys are local to each Zotero library, not to a collection or a project. */
export function ref(item: any): string {
  if (!(Number(item?.libraryID) > 0) || !item?.key) throw new Error('Missing Zotero identity')
  return String(item.libraryID) + ':' + item.key
}

export function lookup(table: any, id: string) {
  const [lib, key] = id.split(':')
  return table.getByLibraryAndKey(Number(lib), key)
}

export function serializePaper(item: any): Paper {
  const paper = item.topLevelItem || item
  const author = paper.getField?.('firstCreator') || paper.getCreators?.()[0]?.lastName || ''
  const date = String(paper.getField?.('date') || '')
  return {
    id: ref(paper),
    title: String(paper.getField?.('title') || paper.getDisplayTitle?.() || '').trim() || paper.key,
    author: String(author),
    year: date.match(/\b\d{4}\b/)?.[0] || '',
    missing: !!paper.deleted,
  }
}

export function listCollections(z: any): Collection[] {
  const libs = z.Libraries.getAll?.() || [{ libraryID: z.Libraries.userLibraryID }]
  const result: Collection[] = []
  for (const lib of libs) {
    if (!lib.libraryID) continue
    const paths: string[] = []
    for (const c of z.Collections.getByLibrary(lib.libraryID, true)) {
      if (c.deleted) continue
      paths.length = Math.max(0, c.level || 0)
      paths.push(c.name)
      const path = (libs.length > 1 && lib.name ? [lib.name, ...paths] : paths).join(' / ')
      result.push({ id: ref(c), name: path })
    }
  }
  return result
}

export function resultLink(child: any): ResultLink | null {
  if (!child || child.deleted || child.parentItem?.deleted || child.topLevelItem?.deleted || !child.topLevelItem?.isRegularItem?.()) return null
  const note = child.isNote?.()
  if (!note && !child.isAnnotation?.()) return null
  const title = note ? child.getNoteTitle?.() :
    child.annotationText || child.annotationComment || child.annotationPageLabel
  return {
    id: ref(child), paperId: ref(child.topLevelItem),
    title: String(title || '').trim().slice(0, 180) || child.key, kind: note ? 'note' : 'annotation',
    createdAt: Date.parse(String(child.dateAdded || '').replace(' ', 'T') + 'Z') || Date.now(),
  }
}

export function* childResults(z: any, item: any, attachments: Map<number, string>): Generator<any> {
  for (const note of item.getNotes?.() || []) yield z.Items.get(note)
  for (const id of item.getAttachments?.() || []) {
    const attachment = z.Items.get(id)
    if (!attachment || attachment.deleted || !attachment.isFileAttachment?.()) continue
    attachments.set(attachment.id, ref(item))
    for (const child of attachment.getAnnotations()) yield child
  }
}

export async function reveal(z: any, paperId: string, resultId: string | undefined, active: () => boolean) {
  const library = z.Libraries.get?.(Number(paperId.split(':')[0]))
  await library?.waitForDataLoad?.('item')
  if (!active()) return
  const item = lookup(z.Items, paperId)
  if (!item || item.deleted) throw new Error('Zotero item unavailable')
  const pane = z.getActiveZoteroPane?.() || z.getMainWindow()?.ZoteroPane
  if (resultId) {
    const child = lookup(z.Items, resultId)
    if (!child || child.deleted || ref(child.topLevelItem) !== paperId) throw new Error('Zotero result unavailable')
    if (child.isNote?.()) return pane.openNote(child.id)
    if (child.isAnnotation?.()) return z.Reader.open(child.parentItemID, { annotationID: child.key })
  }
  const best = await item.getBestAttachment?.()
  if (!active()) return
  if (best && !best.deleted) return pane.viewAttachment(best.id)
  return pane.selectItem(item.id)
}

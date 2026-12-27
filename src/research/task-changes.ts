import type { Command, Project, State, Task } from './contract'

const messages = {
  focus: ['专注计时已在其他窗口变更。请核对当前计时后重试。',
    'Focus changed in another window. Check the current timer and try again.'],
  editor: ['任务已在其他窗口更新，草稿未保存。请复制需要的内容后重新打开任务。',
    'Task updated elsewhere. Your draft is still here. Copy your changes before reopening the task.'],
  project: ['项目已更改，草稿未保存。请复制需要的内容后重新打开项目。',
    'Project updated elsewhere. Your draft is still here. Copy your changes before reopening the project.'],
  action: ['任务阶段或计划日已变更。请确认最新任务后重试。',
    'The stage or plan date changed. Check the latest task and try again.'],
  step: ['精读清单已变更。请核对当前清单后重新勾选。',
    'The reading checklist changed. Check the current steps and try again.'],
} as const

function conflict(kind: keyof typeof messages): never {
  throw Object.assign(new Error(messages[kind][0]), { taskFlowConflict: kind })
}

// The workbench and Zotero host use different bundles and window globals.
export function taskError(error: unknown, zh: boolean): string {
  const kind = (error as { taskFlowConflict?: keyof typeof messages } | null)?.taskFlowConflict
  return kind && Object.hasOwn(messages, kind) ? messages[kind][zh ? 0 : 1] : String(error)
}

export function verifyProject(project: Project, expected: Pick<Project,'name'|'collections'> | undefined) {
  if (!expected) return
  if (project.name !== expected.name || project.collections.length !== expected.collections.length ||
      project.collections.some((id, i) => id !== expected.collections[i])) conflict('project')
}

type Edit = Extract<Command, {type:'edit'}>

// Each shortcut guards only the fields on which its action depends.
export function taskAction(task: Task, changes: Partial<Pick<Task,'stage'|'planned'>>, drag = false): Edit {
  const expected = drag || changes.planned !== undefined
    ? { stage: task.stage, planned: task.planned } : { stage: task.stage }
  return { type: 'edit', id: task.id, changes, expected }
}

export function verifyTask(task: Task, expected: Edit['expected']) {
  if (!expected) return
  if ('task' in expected) {
    const previous = expected.task
    // A timer can settle or another project can sync while the editor is open.
    // Neither touches the form fields, so no workspace-wide revision check is needed.
    const fields = ['id', 'kind', 'paperId', 'projectId', 'title', 'planned', 'due',
      'important', 'stage', 'completedAt', 'profile'] as const
    if (fields.some(key => previous[key] !== task[key]) || previous.steps.length !== task.steps.length ||
        previous.steps.some((s, i) => s.title !== task.steps[i].title || s.done !== task.steps[i].done)) conflict('editor')
    return
  }
  if (task.stage !== expected.stage ||
      (expected.planned !== undefined && task.planned !== expected.planned)) conflict('action')
}

export function changeStep(task: Task, command: Extract<Command, {type:'step'}>): Task {
  const step = task.steps[command.index]
  if (task.stage !== 'deep' || task.profile !== command.profile || !Number.isSafeInteger(command.index) ||
      !step || command.title !== step.title || typeof command.done !== 'boolean') conflict('step')
  if (step.done === command.done) return task
  const steps = task.steps.slice()
  steps[command.index] = { ...step, done: command.done }
  return { ...task, steps }
}

type FocusCommand = Extract<Command, {type:'start'|'stop'|'endFree'}>

// A pause/resume can reuse both a task ID and a timestamp. The start revision
// belongs to that interval and survives unrelated project or task updates.
export function focusAction(state: Pick<State,'focus'|'freeElapsed'>, action: FocusCommand): FocusCommand {
  const expected = { focus: state.focus && { ...state.focus }, freeElapsed: state.freeElapsed }
  return { ...action, expected }
}

export function verifyFocus(state: State, command: FocusCommand) {
  const expected = command.expected
  if (!expected) return
  const before = expected.focus, current = state.focus
  const free = command.type === 'endFree' || command.id === null
  if (before?.taskId !== current?.taskId || before?.since !== current?.since ||
      before?.startedRevision !== current?.startedRevision ||
      (free && expected.freeElapsed !== state.freeElapsed)) conflict('focus')
}

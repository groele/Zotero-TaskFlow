import type { Profile } from "./contract"

const checklist: Record<Profile, [string, string][]> = {
  general: [
    ['明确研究问题', 'Identify the research question'],
    ['梳理方法与证据', 'Map the methods and evidence'],
    ['记录结论与局限', 'Record conclusions and limitations'],
  ],
  theory: [
    ['列出假设与边界条件', 'List assumptions and boundary conditions'],
    ['推导关键公式', 'Derive the key equations'],
    ['核对极限情形', 'Check limiting cases'],
    ['整理可检验的预测', 'Collect testable predictions'],
  ],
  experiment: [
    ['记录样品与实验条件', 'Record sample and experimental conditions'],
    ['提取测量参数', 'Extract measurement parameters'],
    ['核对对照与误差', 'Check controls and uncertainties'],
    ['记录可复现实验步骤', 'Document steps for replication'],
  ],
  review: [
    ['界定综述问题', 'Define the scope of the review'],
    ['归纳文献与证据', 'Organize studies and evidence'],
    ['比较分歧', 'Compare conflicting findings'],
    ['整理待验证问题', 'Identify open questions'],
  ],
  algorithm: [
    ['整理输入与环境', 'Record inputs and environment'],
    ['梳理算法步骤', 'Outline the algorithm'],
    ['复现实验基线', 'Reproduce the baseline'],
    ['核对指标与误差', 'Verify metrics and errors'],
  ],
}

const translations = new Map(Object.values(checklist).flat())
export function stepLabel(title: string, zh: boolean) {
  return zh ? title : translations.get(title) ?? title
}

export function defaultSteps(profile: Profile) {
  if (!Object.hasOwn(checklist, profile)) throw new Error('无效的研读模板')
  return checklist[profile].map(([title]) => ({ title, done: false }))
}

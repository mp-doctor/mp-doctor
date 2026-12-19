import { createPagePlatform } from '../../_shared/factory'
import data from './data/xhs.json'
import { rules } from './rules'

/**
 * Xiaohongshu file types, host API requirements and project checks.
 */
export const xhs = createPagePlatform({
  name: 'mp-xhs',
  namespace: 'xhs',
  target: 'xhsBaseLibrary',
  global: 'xhs',
  extensions: { scripts: ['.sjs'] },
  extension: '.xhsml',
  scriptAttributes: { sjs: 'src' },
  tabField: 'list',
  data,
  rules,
})

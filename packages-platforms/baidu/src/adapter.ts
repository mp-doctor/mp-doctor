import { createPagePlatform } from '../../_shared/factory'
import data from './data/baidu.json'
import { rules } from './rules'

/**
 * Baidu file types, host API requirements and project checks.
 */
export const baidu = createPagePlatform({
  name: 'mp-baidu',
  namespace: 'baidu',
  target: 'baiduBaseLibrary',
  global: 'swan',
  extensions: { scripts: ['.sjs'] },
  extension: '.swan',
  scriptAttributes: { 'import-sjs': 'src', filter: 'src' },
  tabField: 'list',
  data,
  rules,
})

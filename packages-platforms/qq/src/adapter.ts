import { createPagePlatform } from '../../_shared/factory'
import data from './data/qq.json'
import { rules } from './rules'

/**
 * QQ file types, host API requirements and project checks.
 */
export const qq = createPagePlatform({
  name: 'mp-qq',
  namespace: 'qq',
  target: 'qqBaseLibrary',
  global: 'qq',
  extensions: { scripts: ['.qs'], styles: ['.qss'] },
  extension: '.qml',
  scriptAttributes: { qs: 'src' },
  tabField: 'list',
  data,
  rules,
})

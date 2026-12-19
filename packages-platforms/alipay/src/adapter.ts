import { createPagePlatform } from '../../_shared/factory'
import data from './data/alipay.json'
import { rules } from './rules'

/**
 * Alipay file types, host API requirements and project checks.
 */
export const alipay = createPagePlatform({
  name: 'mp-alipay',
  namespace: 'alipay',
  target: 'alipayBaseLibrary',
  global: 'my',
  globalVersions: {
    requirePlugin: '1.22.4',
    requireMiniProgram: '2.7.7',
  },
  extensions: { scripts: ['.sjs'], styles: ['.acss'] },
  extension: '.axml',
  scriptAttributes: { 'import-sjs': 'from' },
  tabField: 'items',
  data,
  rules,
})

import { createPagePlatform } from '../../_shared/factory'
import data from './data/douyin.json'
import { rules } from './rules'

/**
 * Douyin file types, host API requirements and project checks.
 */
export const douyin = createPagePlatform({
  name: 'mp-toutiao',
  namespace: 'douyin',
  target: 'douyinBaseLibrary',
  global: 'tt',
  globalVersions: {
    // Synchronous and asynchronous industry plugin loaders.
    requirePlugin: '3.49.0',
    importPlugin: '3.49.0',
  },
  extensions: { scripts: ['.sjs'], styles: ['.ttss'] },
  extension: '.ttml',
  scriptAttributes: { sjs: 'src' },
  tabField: 'list',
  data,
  rules,
})

import { defineSharedRule } from './analyzer'
import { css } from './definitions/css'
import {
  circularDependency,
  duplicateDependency,
  duplicateScript,
  multipleDependencyVersions,
} from './definitions/dependencies'
import { duplicateStyle, duplicateTemplate } from './definitions/duplicate-text'
import { javascriptRules } from './definitions/javascript'
import { largeDependency, mainPackageDependency } from './definitions/npm'
import { regexp } from './definitions/regexp'
import { unusedScript, deepDependency } from './definitions/script-graph'
import {
  assetSize,
  duplicateAsset,
  largeScript,
  largeStyle,
  largeInlineAsset,
  sourceMapInPackage,
} from './definitions/size'
import { invalidSourceMap } from './definitions/source-map'
import { unusedAsset } from './definitions/unused-asset'
import { unusedPage } from './definitions/unused-page'
import { unusedStyle } from './definitions/unused-style'

/**
 * Common rule definitions in their default registration order.
 */
export const rules = {
  ...javascriptRules,
  ...regexp,
  ...css,
  'parse/error': defineSharedRule('parse/error', {
    meta: {
      name: 'error',
      description: 'File parse error',
      category: 'quality',
      defaultSeverity: 'error',
      suggestion:
        'Check the syntax and format of the emitted file at the reported location.',
    },
  }),
  'mp/unused-script': unusedScript,
  'mp/deep-dependency': deepDependency,
  'mp/large-dependency': largeDependency,
  'mp/main-package-dependency': mainPackageDependency,
  'mp/duplicate-style': duplicateStyle,
  'mp/duplicate-template': duplicateTemplate,
  'mp/invalid-source-map': invalidSourceMap,
  'mp/unused-page': unusedPage,
  'mp/unused-style': unusedStyle,
  'mp/duplicate-script': duplicateScript,
  'mp/multiple-dependency-versions': multipleDependencyVersions,
  'mp/unused-asset': unusedAsset,
  'mp/circular-dependency': circularDependency,
  'mp/duplicate-dependency': duplicateDependency,
  'mp/large-script': largeScript,
  'mp/large-style': largeStyle,
  'mp/large-inline-asset': largeInlineAsset,
  'mp/source-map-in-package': sourceMapInPackage,
  'mp/asset-size': assetSize,
  'mp/duplicate-asset': duplicateAsset,
}

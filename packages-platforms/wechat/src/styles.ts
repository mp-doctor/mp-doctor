import type { MatchEmitter, PlatformHooks, RuleFile } from '@mp-doctor/types'
import type { Manifest } from './manifest'

/**
 * Explicitly unsupported layout values. Dynamic values and inline-block inside text
 * require runtime context and are intentionally left out.
 */
const unsupported = new Map([
  [
    'display',
    /^(?:(?:inline-)?(?:grid|table)|table-[a-z-]+|inline|contents|list-item)$/i,
  ],
  ['position', /^(?:-webkit-)?sticky$/i],
  ['float', /^(?:left|right|inline-start|inline-end)$/i],
  ['clear', /^(?:left|right|both|inline-start|inline-end)$/i],
])

/**
 * Skyline support tables for both selectors and layout properties.
 */
const url =
  'https://developers.weixin.qq.com/miniprogram/dev/framework/runtime/skyline/wxss.html'

/**
 * Inspect declarations on the shared PostCSS tree after resolving the stylesheet renderer.
 * @param file - WXSS artifact from the current scan.
 * @param emit - Record diagnostics at property names in the original file.
 */
export function skylineStyles({ ast }: RuleFile, emit: MatchEmitter) {
  if (ast && 'walkDecls' in ast) {
    ast.walkDecls(decl => {
      const prop = decl.prop.toLowerCase()

      if (unsupported.get(prop)?.test(decl.value) === true) {
        emit('wechat/skyline-style', decl.source?.start?.offset ?? 0, {
          feature: `${prop}: ${decl.value}`,
          url,
        })
      }
    })
  }
}

/**
 * Check custom component restrictions independently of the page renderer.
 * @param local - Read the matching manifest even if excluded from the scan.
 * @param skyline - Determine whether this stylesheet has a known Skyline renderer.
 * @returns A callback for the shared selector traversal.
 */
export function selectorChecks(
  local: (file: string) => Manifest,
  skyline: (file: string) => boolean,
): NonNullable<PlatformHooks['selector']> {
  return (file, type, offset, emit) => {
    if (!/\.wxss$/i.test(file)) {
      return
    }

    if (
      ['id', 'attribute', 'tag'].includes(type) &&
      local(file).component === true
    ) {
      emit('wechat/component-selector', offset)
    }

    if ((type === 'universal' || type === 'attribute') && skyline(file)) {
      emit('wechat/unsupported-selector', offset, {
        feature:
          type === 'universal' ? 'Universal selector' : 'Attribute selector',
        url,
      })
    }
  }
}

import { defineSharedRule } from '../analyzer'

/**
 * CSS rules and their corresponding paths in MDN compatibility data.
 */
export const css = {
  'css/custom-properties': defineSharedRule('css/custom-properties', {
    meta: {
      name: 'custom-properties',
      description: 'CSS custom properties',
      category: 'compatibility',
      defaultSeverity: 'warn',
      suggestion:
        'Provide a static declaration before var() or inline values during compilation.',
      mdn: 'css.properties.custom-property',
    },
  }),
  'css/logical-properties': defineSharedRule('css/logical-properties', {
    meta: {
      name: 'logical-properties',
      description: 'CSS logical properties',
      category: 'compatibility',
      defaultSeverity: 'warn',
      suggestion: 'Add physical properties for the target writing direction.',
      mdn: 'css.properties.margin-inline-start',
    },
  }),
  'css/position-sticky': defineSharedRule('css/position-sticky', {
    meta: {
      name: 'position-sticky',
      description: 'Sticky positioning',
      category: 'compatibility',
      defaultSeverity: 'warn',
      suggestion:
        'Provide a static layout or implement sticky behavior with the platform API.',
      mdn: 'css.properties.position.sticky',
    },
  }),
  'css/scroll-snap': defineSharedRule('css/scroll-snap', {
    meta: {
      name: 'scroll-snap',
      description: 'CSS scroll snap',
      category: 'compatibility',
      defaultSeverity: 'warn',
      suggestion: 'Keep content accessible without scroll snapping.',
      mdn: 'css.properties.scroll-snap-type',
    },
  }),
  'css/subgrid': defineSharedRule('css/subgrid', {
    meta: {
      name: 'subgrid',
      description: 'CSS subgrid',
      category: 'compatibility',
      defaultSeverity: 'warn',
      suggestion: 'Provide explicit grid tracks for nested grids.',
      mdn: 'css.properties.grid-template-columns.subgrid',
    },
  }),
  'css/anchor-positioning': defineSharedRule('css/anchor-positioning', {
    meta: {
      name: 'anchor-positioning',
      description: 'CSS anchor positioning',
      category: 'compatibility',
      defaultSeverity: 'warn',
      suggestion: 'Provide a fallback position using fixed offsets.',
      mdn: 'css.properties.anchor-name',
    },
  }),
  'css/view-transition': defineSharedRule('css/view-transition', {
    meta: {
      name: 'view-transition',
      description: 'CSS view transitions',
      category: 'compatibility',
      defaultSeverity: 'warn',
      suggestion: 'Keep navigation functional without animated transitions.',
      mdn: 'css.properties.view-transition-name',
    },
  }),
  'css/color-mix': defineSharedRule('css/color-mix', {
    meta: {
      name: 'color-mix',
      description: 'color-mix()',
      category: 'compatibility',
      defaultSeverity: 'warn',
      suggestion:
        'Calculate the mixed color at build time or declare a fallback first.',
      mdn: 'css.types.color.color-mix',
    },
  }),
  'css/oklch': defineSharedRule('css/oklch', {
    meta: {
      name: 'oklch',
      description: 'oklch()',
      category: 'compatibility',
      defaultSeverity: 'warn',
      suggestion: 'Declare an sRGB fallback before the OKLCH color.',
      mdn: 'css.types.color.oklch',
    },
  }),
  'css/lab': defineSharedRule('css/lab', {
    meta: {
      name: 'lab',
      description: 'lab()',
      category: 'compatibility',
      defaultSeverity: 'warn',
      suggestion: 'Declare an sRGB fallback before the Lab color.',
      mdn: 'css.types.color.lab',
    },
  }),
  'css/relative-color': defineSharedRule('css/relative-color', {
    meta: {
      name: 'relative-color',
      description: 'Relative colors',
      category: 'compatibility',
      defaultSeverity: 'warn',
      suggestion:
        'Calculate the resulting color before shipping the stylesheet.',
      mdn: 'css.types.color.rgb.relative_syntax',
    },
  }),
  'css/flex-gap': defineSharedRule('css/flex-gap', {
    meta: {
      name: 'flex-gap',
      description: 'Flex gap',
      category: 'compatibility',
      defaultSeverity: 'warn',
      suggestion: 'Use margins on flex children to create equivalent spacing.',
      mdn: 'css.properties.gap.flex_context',
    },
  }),
  'css/grid': defineSharedRule('css/grid', {
    meta: {
      name: 'grid',
      description: 'Grid',
      category: 'compatibility',
      defaultSeverity: 'warn',
      suggestion: 'Provide a flex layout for older engines.',
      mdn: 'css.properties.display.grid',
    },
  }),
  'css/inset': defineSharedRule('css/inset', {
    meta: {
      name: 'inset',
      description: 'inset',
      category: 'compatibility',
      defaultSeverity: 'warn',
      suggestion: 'Expand the shorthand into top, right, bottom and left.',
      mdn: 'css.properties.inset',
    },
  }),
  'css/aspect-ratio': defineSharedRule('css/aspect-ratio', {
    meta: {
      name: 'aspect-ratio',
      description: 'aspect-ratio',
      category: 'compatibility',
      defaultSeverity: 'warn',
      suggestion:
        'Set explicit dimensions or calculate the height from the width.',
      mdn: 'css.properties.aspect-ratio',
    },
  }),
  'css/backdrop-filter': defineSharedRule('css/backdrop-filter', {
    meta: {
      name: 'backdrop-filter',
      description: 'backdrop-filter',
      category: 'compatibility',
      defaultSeverity: 'warn',
      suggestion:
        'Provide a solid background or a prefixed declaration where supported.',
      mdn: 'css.properties.backdrop-filter',
    },
  }),
  'css/filter': defineSharedRule('css/filter', {
    meta: {
      name: 'filter',
      description: 'filter',
      category: 'compatibility',
      defaultSeverity: 'warn',
      suggestion: 'Apply the effect to the image before bundling.',
      mdn: 'css.properties.filter',
    },
  }),
  'css/mask': defineSharedRule('css/mask', {
    meta: {
      name: 'mask',
      description: 'mask',
      category: 'compatibility',
      defaultSeverity: 'warn',
      suggestion: 'Provide a fallback image.',
      mdn: 'css.properties.mask',
    },
  }),
  'css/dvh': defineSharedRule('css/dvh', {
    meta: {
      name: 'dvh',
      description: 'dvh',
      category: 'compatibility',
      defaultSeverity: 'warn',
      suggestion: 'Declare a vh fallback for dynamic viewport height.',
      mdn: 'css.types.length.viewport_percentage_units_dynamic',
    },
  }),
  'css/svh': defineSharedRule('css/svh', {
    meta: {
      name: 'svh',
      description: 'svh',
      category: 'compatibility',
      defaultSeverity: 'warn',
      suggestion: 'Declare a vh fallback for small viewport height.',
      mdn: 'css.types.length.viewport_percentage_units_small',
    },
  }),
  'css/lvh': defineSharedRule('css/lvh', {
    meta: {
      name: 'lvh',
      description: 'lvh',
      category: 'compatibility',
      defaultSeverity: 'warn',
      suggestion: 'Declare a vh fallback for large viewport height.',
      mdn: 'css.types.length.viewport_percentage_units_large',
    },
  }),
  'css/clamp': defineSharedRule('css/clamp', {
    meta: {
      name: 'clamp',
      description: 'clamp()',
      category: 'compatibility',
      defaultSeverity: 'warn',
      suggestion: 'Declare a fixed fallback value first.',
      mdn: 'css.types.clamp',
    },
  }),
  'css/has': defineSharedRule('css/has', {
    meta: {
      name: 'has',
      description: ':has()',
      category: 'compatibility',
      defaultSeverity: 'warn',
      suggestion: 'Toggle a class on the parent to indicate the condition.',
      mdn: 'css.selectors.has',
    },
  }),
  'css/is': defineSharedRule('css/is', {
    meta: {
      name: 'is',
      description: ':is()',
      category: 'compatibility',
      defaultSeverity: 'warn',
      suggestion: 'Expand the selector list.',
      mdn: 'css.selectors.is',
    },
  }),
  'css/where': defineSharedRule('css/where', {
    meta: {
      name: 'where',
      description: ':where()',
      category: 'compatibility',
      defaultSeverity: 'warn',
      suggestion:
        'Expand the selector list and check the resulting specificity.',
      mdn: 'css.selectors.where',
    },
  }),
  'css/nesting': defineSharedRule('css/nesting', {
    meta: {
      name: 'nesting',
      description: 'CSS nesting',
      category: 'compatibility',
      defaultSeverity: 'warn',
      suggestion: 'Expand nested selectors during compilation.',
      mdn: 'css.selectors.nesting',
    },
  }),
  'css/layer': defineSharedRule('css/layer', {
    meta: {
      name: 'layer',
      description: '@layer',
      category: 'compatibility',
      defaultSeverity: 'warn',
      suggestion:
        'Flatten cascade layers during compilation and preserve their priority.',
      mdn: 'css.at-rules.layer',
    },
  }),
  'css/container': defineSharedRule('css/container', {
    meta: {
      name: 'container',
      description: '@container',
      category: 'compatibility',
      defaultSeverity: 'warn',
      suggestion: 'Use a base layout or a media query for older engines.',
      mdn: 'css.at-rules.container',
    },
  }),
}

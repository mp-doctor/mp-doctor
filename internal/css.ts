/**
 * Group related CSS properties under one rule while keeping an independent
 * browser compatibility record for each spelling, including shorthands.
 */
export const propertyRules = new Map<string, `css/${string}`>()

for (const axis of ['inline', 'block']) {
  for (const prefix of ['', 'min-', 'max-', 'contain-intrinsic-']) {
    propertyRules.set(`${prefix}${axis}-size`, 'css/logical-properties')
  }

  for (const prefix of ['overflow', 'overscroll-behavior']) {
    propertyRules.set(`${prefix}-${axis}`, 'css/logical-properties')
  }

  for (const edge of ['', '-start', '-end']) {
    for (const prefix of [
      'margin',
      'padding',
      'inset',
      'scroll-margin',
      'scroll-padding',
    ]) {
      propertyRules.set(`${prefix}-${axis}${edge}`, 'css/logical-properties')
    }

    for (const suffix of ['', '-color', '-style', '-width']) {
      propertyRules.set(
        `border-${axis}${edge}${suffix}`,
        'css/logical-properties',
      )
    }
  }
}

for (const block of ['start', 'end']) {
  for (const inline of ['start', 'end']) {
    propertyRules.set(
      `border-${block}-${inline}-radius`,
      'css/logical-properties',
    )
  }
}

for (const prop of [
  'scroll-snap-type',
  'scroll-snap-align',
  'scroll-snap-stop',
]) {
  propertyRules.set(prop, 'css/scroll-snap')
}

for (const prop of [
  'anchor-name',
  'anchor-scope',
  'position-anchor',
  'position-area',
  'position-try',
  'position-try-fallbacks',
  'position-try-order',
  'position-visibility',
]) {
  propertyRules.set(prop, 'css/anchor-positioning')
}

for (const suffix of ['name', 'class', 'group', 'scope']) {
  propertyRules.set(`view-transition-${suffix}`, 'css/view-transition')
}

/**
 * View transition pseudo-elements and pseudo-classes with distinct MDN records.
 */
export const transitionSelectors = [
  '::view-transition',
  '::view-transition-group',
  '::view-transition-group-children',
  '::view-transition-image-pair',
  '::view-transition-new',
  '::view-transition-old',
  ':active-view-transition',
  ':active-view-transition-type',
]

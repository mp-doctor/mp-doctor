import * as rules from '@mp-doctor/rules'
import * as analyzers from '@mp-doctor/rules/analyzers'
import { expect, it } from 'vitest'

it('shares the same analyzer functions across the root and analyzers entries', () => {
  expect(analyzers.javascript).toBe(rules.javascript)
  expect(analyzers.styles).toBe(rules.styles)
  expect(analyzers.exportIndex).toBe(rules.exportIndex)
  expect(analyzers.requiredModules).toBe(rules.requiredModules)
})

import { requiredModules } from '@mp-doctor/rules/analyzers'
import type { Targets } from '@mp-doctor/types'
import coreJs from 'core-js-compat'
import { expect, it } from 'vitest'
import { POLYFILL_BY_RULE_ID } from '../src/javascript/polyfills'

function reference(targets: Targets) {
  const expected = new Map<string, string[]>()

  for (const engine of ['ios', 'chrome'] as const) {
    const version = targets[engine]

    if (version !== undefined) {
      const { list } = coreJs({
        targets: { [engine]: version },
        modules: [...POLYFILL_BY_RULE_ID.values()],
      })

      for (const name of list) {
        expected.set(name, [...(expected.get(name) ?? []), engine])
      }
    }
  }

  return [...expected]
}

function boundaries() {
  const { list } = coreJs({ modules: [...POLYFILL_BY_RULE_ID.values()] })

  return list.map(name => {
    const { ios, chrome } = coreJs.data[name] ?? {}

    return {
      ios: ios ?? '999',
      chrome: chrome ?? '999',
    }
  })
}

it('matches core-js module order, prefix expansion and support boundaries', () => {
  for (const targets of [
    ...boundaries(),
    { chrome: '0', ios: '0' },
    { chrome: '91.99.9', ios: '15.3.9' },
    { chrome: '92.0.0.1', ios: '15.4' },
    { ios: 'latest' },
  ]) {
    expect([...requiredModules(targets)]).toStrictEqual(reference(targets))
  }
})

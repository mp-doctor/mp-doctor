import type { RuleHooks } from '@mp-doctor/types'

declare const onFile: () => void

const hooks: RuleHooks = {
  file: onFile,
  matches: {
    // @ts-expect-error Shared event handlers must also return synchronously before processing of the current file ends.
    async 'js/no-intl'() {
      await Promise.resolve()
    },
  },
  // @ts-expect-error Synchronous scan hooks cannot return a Promise.
  async script() {
    await Promise.resolve()
  },
}

hooks.start?.()

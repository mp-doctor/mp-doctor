import { defineRule, defineRuleOptions } from '@mp-doctor/rule-sdk'
import type { RuleConfigFor } from '@mp-doctor/rule-sdk'

// @ts-expect-error Executable rules must declare create. Only platform adapters may register metadata alone.
defineRule({
  meta: {
    name: 'demo',
    description: 'Example',
    category: 'quality',
    suggestion: 'Check the example.',
  },
})

const meta = {
  name: 'test',
  description: 'Test',
  category: 'quality',
  suggestion: 'Check the options.',
}
const typed = defineRule({
  meta,
  ...defineRuleOptions({
    label: { type: 'string', default: 'test', description: 'Label' },
    limit: { type: 'integer', minimum: 1, description: 'Limit' },
  }),
  create({ options }) {
    options.label satisfies string
    options.limit satisfies number | undefined

    return {}
  },
})

const validated = defineRule({
  meta,
  validateOptions: (input: unknown) => typeof input === 'string',
  create: () => ({}),
})

declare function configure(input: RuleConfigFor<typeof typed>): void
declare function configureLegacy(input: RuleConfigFor<typeof validated>): void

configure(['warn', { limit: 2 }])
// @ts-expect-error Rule configs can override only declared fields.
configure(['warn', { label: 1 }])
configureLegacy(['warn', 'example'])

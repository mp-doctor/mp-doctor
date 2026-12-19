import { defineRule } from '@mp-doctor/rule-sdk'

export default defineRule({
  meta: {
    name: 'no-marker',
    description: 'Debug marker',
    category: 'quality',
    suggestion: 'Remove the marker before publishing.',
    messages: { found: 'Unexpected {{marker}}' },
  },
  defaultOptions: { marker: '__DEBUG__' },
  validateOptions(value) {
    return (
      typeof value === 'object' &&
      value !== null &&
      'marker' in value &&
      typeof value.marker === 'string' &&
      value.marker.length > 0
    )
  },
  create({ options, report }) {
    return {
      script(file) {
        const { marker } = options
        const offset = file.code.indexOf(marker)

        if (offset >= 0) {
          report({ offset, messageId: 'found', data: { marker } })
        }
      },
    }
  },
})

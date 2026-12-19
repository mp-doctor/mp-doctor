import { createApp, shallowReactive } from 'vue'
import ReportSelect from './ReportSelect.vue'

/**
 * Check the serialized value and label pairs before mounting a control.
 * @param value - Choices from the HTML attribute or a graph.
 * @returns Whether every choice contains a string value and label.
 */
function isOptions(value: unknown): value is [string, string][] {
  return (
    Array.isArray(value) &&
    value.every(
      item =>
        Array.isArray(item) &&
        item.length === 2 &&
        item.every(part => typeof part === 'string'),
    )
  )
}

/**
 * Connect a report script to a Select, including programmatic navigation.
 * @param id - Trigger ID shared with the report markup.
 * @param choices - Dynamic value and label pairs for graph navigation.
 * @returns Mutable selection state, or null for omitted report sections.
 */
export default function mountSelect(id: string, choices?: string[][]) {
  const host = document.querySelector<HTMLElement>(`[data-select="${id}"]`)

  if (!host) {
    return null
  }

  const options: unknown =
    choices ?? JSON.parse(host.dataset['options'] ?? '[]')

  if (!isOptions(options)) {
    throw new Error(`Invalid options for ${id}`)
  }

  const state = shallowReactive({
    options,
    value: options[0]?.[0] ?? '',
    onchange: null as (() => void) | null,
  })
  const app = createApp(ReportSelect, {
    id,
    label: host.dataset['label'] ?? id,
    state,
  })

  app.config.idPrefix = id
  app.mount(host)

  return state
}

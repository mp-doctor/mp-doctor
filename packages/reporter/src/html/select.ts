import { escapeHtml } from './escape'

/**
 * Serialize static choices as data, leaving dynamic lists to the graph scripts.
 * @param id - Unique trigger ID.
 * @param label - Accessible name.
 * @param options - Value and display label pairs.
 * @returns Mount point for the report Select.
 */
export function renderSelect(
  id: string,
  label: string,
  options: string[][] = [],
) {
  return `<span data-select="${escapeHtml(id)}" data-label="${escapeHtml(label)}" data-options="${escapeHtml(JSON.stringify(options))}"></span>`
}

/**
 * Escape untrusted artifact paths and code snippets.
 * @param text - Cell contents.
 * @returns Text safe to embed in HTML.
 */
export function escapeHtml(text: string) {
  return text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
}

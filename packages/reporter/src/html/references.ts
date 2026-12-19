import { escapeHtml } from './escape'
import { GRAPH_SECTION, GRAPH_SCRIPT } from './graph'

/**
 * Make generated paths queryable when references were collected. Preserve the text exported to CSV.
 * @param file - Build-relative path to trace.
 * @param label - Path or formatted location.
 * @param enabled - Whether the report contains a reference graph.
 * @returns Escaped link or plain text.
 */
export function fileLink(file: string, label: string, enabled: boolean) {
  return enabled
    ? `<a href="#references" data-file="${escapeHtml(file)}">${escapeHtml(label)}</a>`
    : escapeHtml(label)
}

/**
 * Build the path index locally from the embedded JSON, keeping the report usable offline.
 */
export const REFERENCE_SECTION = `<section id="references">
  <h2>Reference chains</h2>
  <form id="trace"><input id="target" aria-label="Build file" placeholder="Choose or enter a build-relative path" list="paths" required autocomplete="off">
  <datalist id="paths"></datalist><button>Trace references</button></form>
  ${GRAPH_SECTION}
  <p id="trace-status" role="status"></p><div id="chains"></div>
</section>`

/**
 * Traverse incoming edges on demand with the same path and depth limits as findReferenceChains.
 * All strings originating from the build are assigned through DOM text and value properties.
 */
export const REFERENCE_SCRIPT = String.raw`
const target = document.querySelector('#target')
const statusLine = document.querySelector('#trace-status')
const chains = document.querySelector('#chains')
const incoming = new Map()
const outgoing = new Map()
const paths = new Set()
for (const edge of reportData.references) {
  if (!outgoing.has(edge.from)) outgoing.set(edge.from, [])
  outgoing.get(edge.from).push(edge)
  paths.add(edge.from)
  paths.add(edge.to)
  if (!incoming.has(edge.to)) incoming.set(edge.to, [])
  incoming.get(edge.to).push(edge)
}
const suggestions = document.querySelector('#paths')
// Keep the full index in memory and bound the number of native datalist options.
const orderedPaths = Array.from(paths).sort()
function suggest() {
  const query = target.value.toLowerCase()
  const choices = []
  for (const file of orderedPaths) {
    if (!query || file.toLowerCase().includes(query)) choices.push(new Option(file, file))
    if (choices.length === 100) break
  }
  suggestions.replaceChildren(...choices)
}
target.oninput = suggest
suggest()
statusLine.textContent = paths.size ? 'Choose a file to trace its incoming references.' : 'No static references were recorded.'

${GRAPH_SCRIPT}

function showPath(edges, reason) {
  const block = document.createElement('details')
  block.open = !chains.childElementCount
  const summary = document.createElement('summary')
  const start = edges[0]
  const via = edges.length > 1 ? ' → ' + edges[1].from : ''
  const tail = edges.length > 2 ? ' → …' : ''
  summary.textContent = start.from + ' (offset ' + start.offset + ')' + via + tail + ' → ' + target.value + ' · ' + reason
  const list = document.createElement('ol')
  for (const edge of edges) {
    const step = document.createElement('li')
    const source = document.createElement('button')
    source.type = 'button'
    source.textContent = edge.from
    source.onclick = () => {
      trace(edge.from)
      target.focus()
    }
    const description = document.createElement('small')
    description.textContent = edge.kind + ' · offset ' + edge.offset
    step.append(source, description)
    list.append(step)
  }
  const end = document.createElement('li')
  end.textContent = target.value
  list.append(end)
  block.append(summary, list)
  chains.append(block)
}

function trace(file) {
  graph(file)
  target.value = file
  chains.replaceChildren()
  const active = new Set([file])
  const path = []
  const stack = [(incoming.get(file) || []).values()]
  let truncated = false
  // Match the SDK defaults. The next edge counts toward the depth limit.
  const limit = 50
  const maxDepth = 100
  // Iterators preserve repeated occurrences without expanding every possible branch up front.
  while (stack.length) {
    const edge = stack[stack.length - 1].next().value
    if (!edge) {
      stack.pop()
      const previous = path.pop()
      if (previous) active.delete(previous.from)
      continue
    }
    if (chains.childElementCount === limit) {
      truncated = true
      break
    }
    const parents = incoming.get(edge.from)
    if (active.has(edge.from)) {
      showPath([edge, ...path.slice().reverse()], 'Cycle')
    } else if (parents && path.length + 1 < maxDepth) {
      path.push(edge)
      active.add(edge.from)
      stack.push(parents.values())
    } else {
      if (parents) truncated = true
      showPath([edge, ...path.slice().reverse()], parents ? 'Depth limit' : 'Root')
    }
  }
  const count = chains.childElementCount
  statusLine.textContent = count
    ? count + (count === 1 ? ' chain' : ' chains') + (truncated ? ' · Results limited to ' + limit + ' chains and ' + maxDepth + ' references per chain.' : '')
    : 'No incoming references recorded for ' + file + '.'
}

document.querySelector('#trace').onsubmit = event => {
  event.preventDefault()
  trace(target.value)
}
for (const link of document.querySelectorAll('[data-file]')) {
  link.onclick = () => trace(link.dataset.file)
}
`

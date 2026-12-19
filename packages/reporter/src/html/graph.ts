import { renderSelect } from './select'

/**
 * Show one directed neighborhood at a time so cycles and large bundles stay navigable.
 */
export const GRAPH_SECTION = `<h3>Dependency graph</h3>
  <div class="scroll"><div id="graph" class="network">
    <div><strong>Incoming</strong><div id="parents" class="incoming"></div></div>
    <div id="focus-file" class="central"></div>
    <div><strong>Outgoing</strong><div id="children" class="outgoing"></div></div>
  </div></div><h3>Incoming chains</h3>`

/**
 * Draw curved connectors between the selected file and paged, grouped immediate neighbors.
 * Each node is a native button. Paths and edge labels stay in text nodes.
 */
export const GRAPH_SCRIPT = String.raw`
function neighbors(container, edges, key, navigate) {
  const groups = new Map()
  for (const edge of edges || []) {
    const path = edge[key]
    if (!groups.has(path)) groups.set(path, new Map())
    const kinds = groups.get(path)
    kinds.set(edge.kind, (kinds.get(edge.kind) || 0) + 1)
  }
  const nodes = Array.from(groups)
  const limit = 6
  function page(start) {
    container.replaceChildren()
    const part = nodes.slice(start, start + limit)
    if (!part.length) container.textContent = 'None'
    const list = document.createElement('div')
    list.className = 'nodes'
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
    svg.setAttribute('viewBox', '0 0 100 100')
    svg.setAttribute('preserveAspectRatio', 'none')
    svg.setAttribute('aria-hidden', 'true')
    list.append(svg)
    part.forEach(([file, kinds], index) => {
      const node = document.createElement('button')
      const name = document.createElement('span')
      const detail = document.createElement('small')
      name.textContent = file || 'Main package'
      detail.textContent = Array.from(kinds, ([kind, count]) => kind + (count > 1 ? ' × ' + count : '')).join(' · ')
      node.title = name.textContent + ' · ' + detail.textContent
      node.append(name, detail)
      node.onclick = () => {
        navigate(file)
      }
      list.append(node)
      const y = 100 * (index + .5) / part.length
      const path = document.createElementNS(svg.namespaceURI, 'path')
      const a = key === 'from' ? y : 50
      const b = key === 'from' ? 50 : y
      path.setAttribute('d', 'M0 ' + a + ' C50 ' + a + ' 50 ' + b + ' 100 ' + b)
      path.setAttribute('vector-effect', 'non-scaling-stroke')
      svg.append(path)
    })
    container.append(list)
    if (nodes.length > limit) {
      const controls = document.createElement('div')
      controls.className = 'pager'
      for (const step of [-1, 1]) {
        const button = document.createElement('button')
        button.textContent = step < 0 ? 'Previous' : 'Next'
        const offset = start + step * limit
        button.disabled = offset < 0 || offset >= nodes.length
        button.onclick = () => page(offset)
        controls.append(button)
      }
      controls.append((start + 1) + '–' + (start + part.length) + ' / ' + nodes.length)
      container.append(controls)
    }
  }
  page(0)
}

function graph(file) {
  const focus = document.querySelector('#focus-file')
  focus.textContent = file || 'No static references'
  focus.tabIndex = -1
  function navigate(next) {
    trace(next)
    focus.focus()
  }
  neighbors(document.querySelector('#parents'), incoming.get(file), 'from', navigate)
  neighbors(document.querySelector('#children'), outgoing.get(file), 'to', navigate)
}
graph(outgoing.has('app.js') ? 'app.js' : paths.values().next().value)
`

/**
 * Navigate directed package crossings without resolving package ownership again in the browser.
 */
export const PACKAGE_SECTION = `<section id="package-graph"><div class="section-head"><div><h2>Package dependencies</h2>
<p>Direct cross-package links. Target files and bytes count once per ordered pair.</p></div>
${renderSelect('package-root', 'Package root')}</div>
<div class="scroll"><div class="network">
<div><strong>Incoming</strong><div class="incoming"></div></div>
<div class="central" tabindex="-1"></div>
<div><strong>Outgoing</strong><div class="outgoing"></div></div>
</div></div></section>`

/**
 * Keep package navigation separate from file-level trace state and pagination.
 */
export const PACKAGE_SCRIPT = String.raw`
{
  const crossings = reportData.sizeAnalysis.packageReferences.map(edge => ({
    ...edge, kind: edge.references + (edge.references === 1 ? ' ref · ' : ' refs · ') + edge.files + (edge.files === 1 ? ' file · ' : ' files · ') + edge.bytes.toLocaleString('en-US') + ' B'
  }))
  const previousRoots = new Map()
  const nextRoots = new Map()
  for (const edge of crossings) {
    if (!previousRoots.has(edge.to)) previousRoots.set(edge.to, [])
    if (!nextRoots.has(edge.from)) nextRoots.set(edge.from, [])
    previousRoots.get(edge.to).push(edge)
    nextRoots.get(edge.from).push(edge)
  }
  const center = document.querySelector('#package-graph .central')
  function redraw(root) {
    selector.value = root
    center.textContent = root || 'Main package'
    neighbors(document.querySelector('#package-graph .incoming'), previousRoots.get(root), 'from', visit)
    neighbors(document.querySelector('#package-graph .outgoing'), nextRoots.get(root), 'to', visit)
  }
  function visit(root) {
    redraw(root)
    center.focus()
  }
  const roots = new Set(crossings.flatMap(edge => [edge.from, edge.to]))
  const selector = mountSelect('package-root', Array.from(roots).sort().map(root => [root, root || 'Main package']))
  selector.onchange = () => redraw(selector.value)
  redraw(selector.value)
}
`

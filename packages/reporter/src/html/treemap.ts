import { renderSelect } from './select'

/**
 * Provide a keyboard-accessible alternative to selecting small rectangles by pointer.
 */
export const TREEMAP_SECTION = `<section id="treemap">
  <h2>Size treemap</h2>
  <p id="map-help"></p>
  <div class="map-tools"><button id="map-back">Back</button><strong id="map-path"></strong>
  ${renderSelect('map-select', 'Select treemap item')}</div>
  <div id="tiles"></div>
  <p id="map-status" role="status"></p>
</section>`

/**
 * Partition the longest side near half the byte weight. Only render the current directory.
 * The complete file list is optional, so package and kind totals also work with older reports.
 */
export const TREEMAP_SCRIPT = String.raw`
{
  const sizes = reportData.sizeAnalysis
  const tiles = document.querySelector('#tiles')
  const select = mountSelect('map-select')
  const back = document.querySelector('#map-back')
  const status = document.querySelector('#map-status')
  const levels = []
  const colors = ['#27272a','#4f46e5','#0f766e','#475569','#6d28d9','#9f4566']
  const kinds = ['script','style','template','json','asset']
  const format = bytes => bytes.toLocaleString('en-US') + ' B'
  document.querySelector('#map-help').textContent = sizes.fileSizes
    ? 'Area represents bytes. Select a package or directory to zoom in. Zero-byte files appear in the list.'
    : 'Select a package to inspect file types. Use --include-file-sizes for directories and files.'

  function directory(files, prefix) {
    const entries = []
    const folders = new Map()
    for (const file of files) {
      const path = file.file.slice(prefix.length)
      const slash = path.indexOf('/')
      if (slash < 0) {
        entries.push({ ...file, name: path })
        continue
      }
      const name = path.slice(0, slash + 1)
      if (!folders.has(name)) {
        const group = { name, bytes: 0, files: [], prefix: prefix + name }
        folders.set(name, group)
        entries.push(group)
      }
      const group = folders.get(name)
      group.bytes += file.bytes
      group.files.push(file)
    }
    return entries
  }

  function activate(item) {
    if (item.files) openLevel(item.name, directory(item.files, item.prefix))
    else if (item.children) openLevel(item.name, item.children)
    else {
      status.textContent = item.title
      if (item.file && reportData.references) {
        trace(item.file)
        document.querySelector('#references').scrollIntoView()
        target.focus({ preventScroll: true })
      }
    }
  }

  function partition(items, start, end, total, x, y, w, h) {
    const item = items[start]
    if (end - start === 1) {
      const tile = document.createElement('button')
      tile.title = item.title
      tile.setAttribute('aria-label', item.title)
      tile.style.cssText = 'left:' + x + '%;top:' + y + '%;width:' + w + '%;height:' + h + '%'
      tile.style.background = colors[item.color]
      const name = document.createElement('strong')
      name.textContent = item.name
      const value = document.createElement('span')
      value.textContent = format(item.bytes)
      tile.append(name, value)
      tile.onfocus = tile.onmouseenter = () => { status.textContent = item.title }
      tile.onclick = () => activate(item)
      tiles.append(tile)
      return
    }
    let mid = start + 1
    let sum = item.bytes
    while (mid < end - 1 && 2 * sum + items[mid].bytes <= total) sum += items[mid++].bytes
    const fraction = sum / total
    const horizontal = w * aspect >= h
    const dx = horizontal ? w * fraction : 0
    const dy = horizontal ? 0 : h * fraction
    partition(items, start, mid, sum, x, y, dx || w, dy || h)
    partition(items, mid, end, total - sum, x + dx, y + dy, w - dx, h - dy)
  }

  let aspect
  function draw() {
    const { items, bytes } = levels[levels.length - 1]
    tiles.replaceChildren()
    aspect = tiles.clientWidth / tiles.clientHeight
    const end = items.findIndex(item => !item.bytes)
    if (bytes) partition(items, 0, end < 0 ? items.length : end, bytes, 0, 0, 100, 100)
    else tiles.textContent = 'No positive file sizes.'
  }

  // Group large directories by size rank. Every range retains its bytes and zero-byte items.
  function openLevel(name, items) {
    const bytes = items.reduce((total, item) => total + item.bytes, 0)
    items.sort((a, b) => b.bytes - a.bytes)
    const limit = 100
    if (items.length > limit) {
      const ranges = []
      const width = Math.ceil(items.length / limit)
      for (let start = 0; start < items.length; start += width) {
        const children = items.slice(start, start + width)
        ranges.push({
          name: 'Items ' + (start + 1) + '–' + (start + children.length),
          bytes: children.reduce((total, item) => total + item.bytes, 0),
          children
        })
      }
      items = ranges
    }
    levels.push({name, items, bytes})
    back.disabled = levels.length === 1
    document.querySelector('#map-path').textContent = levels.map(level => level.name).join(' › ')
    select.value = ''
    items.forEach((item, index) => {
      item.color = item.kind ? kinds.indexOf(item.kind) : index % colors.length
      item.title = (item.file || item.name) + ' · ' + format(item.bytes) + ' · ' + (100 * item.bytes / (bytes || 1)).toFixed(1) + '%'
    })
    select.options = [['', 'Choose an item'], ...items.map((item, index) => [String(index), item.title])]
    select.onchange = () => {
      if (select.value) activate(items[Number(select.value)])
    }
    status.textContent = format(bytes) + ' · ' + items.length + ' items'
    draw()
  }

  back.onclick = () => {
    levels.pop()
    const previous = levels.pop()
    openLevel(previous.name, previous.items)
  }
  const groups = new Map()
  for (const file of sizes.fileSizes || []) {
    if (!groups.has(file.package)) groups.set(file.package, [])
    groups.get(file.package).push(file)
  }
  openLevel('All packages', Object.entries(reportData.packages).map(([root, bytes]) => ({
    name: root || 'Main package', bytes,
    files: sizes.fileSizes && (groups.get(root) || []),
    prefix: root ? root + '/' : '',
    children: Object.entries(sizes.byPackage[root] || {}).map(([kind, bytes]) => ({ name: kind, kind, bytes }))
  })))
  let frame
  new ResizeObserver(() => {
    cancelAnimationFrame(frame)
    frame = requestAnimationFrame(draw)
  }).observe(tiles)
}
`

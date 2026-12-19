/**
 * Local search, severity filtering and downloads for the standalone report.
 */
export const REPORT_SCRIPT = String.raw`
// Cache immutable searchable data lazily so changing a filter never reads every cell again.
const rows = Array.from(document.querySelectorAll('#findings tbody tr'), (row, index) => ({
  row, finding: reportData.findings[index], severity: row.dataset.level, dependencyName: row.dataset.dependency
}))
const query = document.querySelector('#query')
const level = mountSelect('level')
const origin = mountSelect('origin')
const dependency = mountSelect('dependency')

const summaryFilter = mountSelect('summary-filter')
if (summaryFilter) {
  summaryFilter.onchange = filter
  for (const link of document.querySelectorAll('[data-summary]')) {
    link.onclick = () => {
      summaryFilter.value = link.dataset.summary
      filter()
    }
  }
}

function filter() {
  const search = query.value.toLowerCase()
  const [key, status] = summaryFilter && summaryFilter.value ? JSON.parse(summaryFilter.value) : []
  const severity = level.value
  const name = dependency?.value
  for (const item of rows) {
    const { row, finding } = item
    const hidden = Boolean((severity && item.severity !== severity) ||
      (origin.value && (origin.value === 'dependency') !== Boolean(item.dependencyName)) ||
      (name && item.dependencyName !== name) ||
      (key && (status ? finding.support[key]?.status !== status : finding.rule !== key)) ||
      (search && !(item.text ??= row.textContent.toLowerCase()).includes(search)))
    if (row.hidden !== hidden) row.hidden = hidden
  }
}

query.oninput = level.onchange = filter
origin.onchange = () => {
  if (origin.value === 'application' && dependency) dependency.value = ''
  filter()
}
if (dependency) {
  dependency.onchange = () => {
    if (dependency.value && origin.value === 'application') origin.value = ''
    filter()
  }
  for (const link of document.querySelectorAll('[data-package]')) {
    link.onclick = () => {
      origin.value = ''
      dependency.value = link.dataset.package
      filter()
    }
  }
}

function download(name, text, type) {
  const link = document.createElement('a')
  link.href = URL.createObjectURL(new Blob([text], { type }))
  link.download = name
  link.click()
  // Delay cleanup for one second so the browser can start the download.
  setTimeout(() => URL.revokeObjectURL(link.href), 1000)
}

document.querySelector('#json').onclick = () => {
  download('report.json', document.querySelector('#data').textContent, 'application/json')
}

function csvCell(cell) {
  // Quote fields and treat leading spreadsheet formula markers as text.
  const text = cell.innerText.replace(/^\s*[=+@-]/, "'$&").replaceAll('"', '""')
  return '"' + text + '"'
}

document.querySelector('#csv').onclick = () => {
  const visible = document.querySelectorAll('#findings tr:not([hidden])')
  const csv = Array.from(visible, row => Array.from(row.cells, csvCell).join(',')).join('\r\n')
  download('report.csv', '\uFEFF' + csv, 'text/csv;charset=utf-8')
}
`

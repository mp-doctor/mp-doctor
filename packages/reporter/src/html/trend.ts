import type { ReportTrend } from '@mp-doctor/types'
import { REPORT_FAVICON, REPORT_LOGO } from './brand'
import { escapeHtml } from './escape'

/**
 * Scale main and total bytes against the same maximum for all builds.
 * @param trend - Ordered builds with package inventories.
 * @returns Scrollable columns with accessible byte labels.
 */
function chart({ builds }: ReportTrend) {
  const max = builds.reduce((peak, item) => Math.max(peak, item.totalBytes), 1)

  return builds
    .map(({ label, totalBytes, packages }, index) => {
      const main = packages[''] ?? 0

      return `<div class="column"><b>${totalBytes.toLocaleString('en-US')}</b>
      <div class="bar" title="Total ${totalBytes} B · Main ${main} B">
      <i style="height:${(100 * totalBytes) / max}%"></i><i style="height:${(100 * main) / max}%"></i></div>
      <strong>#${index + 1}</strong><span>${escapeHtml(label)}</span></div>`
    })
    .join('')
}

/**
 * Keep the chart and tables usable without network access or a script runtime.
 * @param trend - Measurements used by the chart.
 * @param title - Escaped platform and timeline description.
 * @param note - Static inventory legend.
 * @param sections - Escaped tables.
 * @returns Complete offline page.
 */
export function trendPage(
  trend: ReportTrend,
  title: string,
  note: string,
  sections: string,
) {
  const first = trend.builds[0]
  const last = trend.builds.at(-1)

  if (!first || !last) {
    throw new Error('Missing build history')
  }

  const delta = last.totalBytes - first.totalBytes

  return `<!doctype html>
<html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>MP Doctor · Build trends</title>${REPORT_FAVICON}<style>
body{margin:auto;max-width:1140px;padding:4vw;background:#f3f6fa;color:#172d45;font:14px/1.55 system-ui;font-variant-numeric:tabular-nums}
header,h2,.tools{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap}
h1{margin:4px 0;font-size:clamp(28px,4vw,44px);letter-spacing:-.04em}
header b,small,strong{color:#087567}header b{display:flex;align-items:center;gap:8px;letter-spacing:.12em}header img{width:24px;height:24px}p,span{color:#536a80;overflow-wrap:anywhere}
section{margin:20px 0;background:white;border:1px solid #dee6ee;border-radius:14px;overflow:hidden}
h2,section p{margin:16px 22px}h2{font-size:18px}small{font-size:14px;font-weight:600}
.scroll,.chart{overflow:auto;max-height:440px}.chart{display:flex;padding:12px;gap:6px}
.column{flex:1;min-width:110px;text-align:center}.column span{display:block;font-size:12px}
.bar{height:155px;position:relative;margin:8px 0;background:repeating-linear-gradient(#edf2f6 0 1px,transparent 1px 25%);border-bottom:1px solid #cbd7e2}
i{display:block;position:absolute;bottom:0;left:27%;width:46%;border-radius:5px 5px 0 0;background:#ffbc78}i+i{background:#09867a}
table{border-spacing:0;width:100%;white-space:nowrap;text-align:left}td,th{padding:10px 16px;border-top:1px solid #edf2f7}
th{position:sticky;top:0;background:#f6f9fc;font-size:12px;color:#486079}tr:hover{background:#effaf8}
input{font:inherit;border:1px solid #bccddd;border-radius:8px;padding:8px 12px;max-width:90%}
</style><header><div><b>${REPORT_LOGO}MP DOCTOR</b><h1>Build trends</h1><span>${title}</span></div>
<strong>Net change &nbsp; ${delta.toLocaleString('en-US', { signDisplay: 'exceptZero' })} B</strong></header>
<section><h2>Package size (bytes)<small>■ Main &nbsp; <span style="color:#a5520a">■ Subpackages</span></small></h2>
<div class="chart">${chart(trend)}</div></section>
<div class="tools"><span>${note}</span><input type="search" aria-label="Filter table rows" placeholder="Filter table rows"></div>
${sections}
<script>
document.querySelector('input').addEventListener('input',event=>{
  const term=event.target.value.trim().toLowerCase()
  for(const table of document.querySelectorAll('table')){
    let count=0
    for(const row of table.tBodies[0].rows){
      row.hidden=!Array.from(row.cells).some(cell=>cell.textContent.toLowerCase().includes(term))
      if(!row.hidden) count++
    }
    table.closest('section').querySelector('small').textContent=count
  }
})
</script></html>`
}

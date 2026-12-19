/**
 * Styles embedded in the standalone HTML report.
 */
export const REPORT_STYLES = `
:root {
  --background: #fff;
  --foreground: #18181b;
  --muted: #fafafa;
  --secondary: #f4f4f5;
  --subtle: #60606b;
  --border: #e4e4e7;
  --ring: #a1a1aa;
  --shadow: 0 1px 2px #0000000d;
  --radius: 8px;
  --mono: ui-monospace, SFMono-Regular, Consolas, monospace;
}
* { box-sizing: border-box }
body { max-width: 1280px; margin: auto; padding: clamp(1rem, 4vw, 3rem); font: 14px/1.5 system-ui, sans-serif; color: var(--foreground); background: var(--background); font-variant-numeric: tabular-nums; overflow-wrap: anywhere }
header, .section-head, .toolbar, .metadata, h1, nav { display: flex; align-items: center; flex-wrap: wrap; gap: .5rem }
header, .section-head { justify-content: space-between; gap: 1rem }
h1, h2, h3, p { margin: 0 }
h1 { font-size: 1.5rem; letter-spacing: -.045em; gap: .65rem }
h1 svg { width: 34px; height: 34px; padding: 6px; background: var(--foreground); border-radius: 10px; stroke: white; fill: none; stroke-width: 2; stroke-linejoin: round }
h2 { font-size: 1.2rem; line-height: 1.35; letter-spacing: -.035em; font-weight: 620 }
h3 { font-size: 1rem; margin-top: 1.5rem; font-weight: 600; letter-spacing: -.02em }
p { margin-top: .3rem; color: var(--subtle) }
.metadata > * { padding: .15rem .55rem; background: var(--secondary); font-size: .8rem; font-weight: 500; border-radius: 6px }
.metadata strong { background: var(--foreground); color: white }
nav { margin-top: 1.5rem; padding-bottom: .65rem; border-bottom: 1px solid var(--border); gap: .25rem 1.25rem }
nav a { color: var(--subtle); font-weight: 500; padding: .4rem 0; text-decoration: none }
nav a:hover { color: var(--foreground) }
section { margin-block: 2rem 3rem; scroll-margin-top: 1.5rem }
.filters { margin-top: 1rem }
#query { flex: 1 1 18rem; min-width: 0; max-width: 100% }
input, button { border: 1px solid var(--border); background: var(--background); color: inherit; font: inherit; border-radius: var(--radius); padding: .4rem .8rem; box-shadow: var(--shadow) }
button { cursor: pointer; font-weight: 500 }
button:enabled:hover { background: var(--secondary) }
button:disabled { color: var(--subtle); background: var(--muted); cursor: default }
input, .toolbar button, #trace button, #map-back { height: 2.25rem }
input::placeholder { color: var(--subtle) }
:focus-visible { outline: 3px solid #a1a1aa70; outline-offset: 1px }
#trace button, #csv { background: var(--foreground); border-color: var(--foreground); color: white }
#trace button:hover, #csv:hover { background: #36363b }
[data-select] { display: inline-block; max-width: 100%; min-width: 0; vertical-align: middle }
[data-slot=select-trigger] { display: flex; align-items: center; justify-content: space-between; gap: 1rem; max-width: 100%; height: 2.25rem; font-weight: 400 }
[data-slot=select-trigger][aria-expanded=true] { border-color: var(--ring); box-shadow: 0 0 0 3px #a1a1aa40 }
[data-slot=select-trigger] svg { flex: none; color: var(--subtle) }
[data-slot=select-value] { white-space: nowrap; overflow: hidden; text-overflow: ellipsis }
[data-slot=select-content] { z-index: 50; min-width: var(--reka-select-trigger-width); max-width: calc(100vw - 1rem); max-height: min(20rem, var(--reka-select-content-available-height)); border: 1px solid var(--border); border-radius: var(--radius); background: var(--background); box-shadow: 0 4px 6px -1px #0001, 0 2px 4px -2px #0002; overflow: hidden }
[data-slot=select-item] { position: relative; padding: .375rem 2rem .375rem .5rem; margin: 3px; border-radius: 5px; overflow-wrap: anywhere; cursor: default; user-select: none; outline: none }
[data-slot=select-item][data-highlighted] { background: var(--secondary) }
[data-slot=select-item] [aria-hidden=true] { position: absolute; right: .5rem }
.scroll { overflow: auto; border: 1px solid var(--border); border-radius: 12px; margin-top: 1rem }
table { border-collapse: separate; border-spacing: 0; width: 100%; text-align: left }
th { font-weight: 550 }
thead th { position: sticky; top: 0; background: var(--muted); z-index: 1; color: #52525b; white-space: nowrap; font-size: .8125rem }
td, th { padding: .75rem 1rem; vertical-align: top }
thead th, tbody tr:not(:last-child) > * { border-bottom: 1px solid var(--border) }
tfoot td { border-top: 1px solid var(--border) }
tbody tr:hover { background: var(--muted) }
#diagnostics .scroll { max-height: 75vh }
#findings { min-width: 920px; table-layout: fixed }
#findings th { white-space: normal }
#findings th:first-child { width: 6.5rem }
#findings th:nth-child(3) { width: 29% }
#findings td:first-child { font-size: .8rem; color: var(--subtle) }
.empty { display: none; padding: 2rem; text-align: center }
#diagnostics:not(:has(tbody tr:not([hidden]))) .empty { display: block }
code, pre { font: .8125rem/1.55 var(--mono) }
code { color: var(--subtle) }
pre:empty { display: none }
.source-context { margin-bottom: .5rem; border-left: 3px solid var(--ring) }
pre { margin: .5rem 0 0; white-space: pre-wrap; background: var(--secondary); padding: .5rem; border-radius: 6px }
a { color: inherit; text-underline-offset: 3px; text-decoration-color: var(--ring) }
a:hover { text-decoration-color: currentColor }
[data-level] b { display: inline-block; padding: .1rem .5rem; border-radius: 6px; font-weight: 550; background: var(--secondary); color: #3f3f46 }
[data-level=error] b { color: #b91c1c; background: #fef2f2 }
[data-level=warn] b { color: #92400e; background: #fef3c7 }
#sizes table { min-width: 560px }
#sizes small { display: block; color: var(--subtle); font-weight: normal }
#sizes td, #sizes th { vertical-align: middle }
#sizes td:not(:first-child), #sizes th:not(:first-child) { text-align: right; white-space: nowrap; max-width: none }
#sizes tfoot { font-weight: 600; background: var(--muted) }
#sizes progress { accent-color: currentColor; width: min(12vw, 160px); color: var(--foreground); margin-right: 10px }
#sizes progress + span { display: inline-block; min-width: 4em }
#sizes .over, #sizes .over progress { color: #b42222; font-weight: 600 }
summary { cursor: pointer }
.breakdown { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(340px, 100%), 1fr)); gap: 2rem; margin: 1.25rem 0 }
.breakdown summary { font-weight: 600; font-size: .95rem }
.breakdown ul { padding: 0; margin: .5rem 0; max-height: 26rem; overflow: auto }
.breakdown li { display: flex; justify-content: space-between; gap: 1rem; padding: .45rem 0; border-bottom: 1px solid var(--border); overflow-wrap: anywhere }
.breakdown b { white-space: nowrap; font-weight: 550 }

#dependencies .scroll { max-height: 28rem }
#dependencies table { min-width: 600px }
#dependencies tbody th { position: static; overflow-wrap: anywhere; width: 38% }
#dependencies small, #chains small { display: block; color: var(--subtle); font-weight: 400 }
#dependencies :is(th, td):not(:first-child) { text-align: right; vertical-align: middle; white-space: nowrap }
#dependencies .weight { position: relative; width: 22% }
.bar { position: absolute; bottom: 0; left: 0; height: 3px; background: var(--foreground) }
#trace { display: flex; gap: .6rem; margin-top: 1rem }
#target { min-width: 0; flex: 1; max-width: 42rem; font-family: var(--mono) }
#references { overflow-wrap: anywhere }
#chains summary { border-radius: 6px; padding: .65rem; background: var(--secondary); border-bottom: 1px solid white }
#chains ol { list-style: none; padding-left: 1.2rem; font-family: var(--mono) }
#chains li { position: relative; padding: 0 0 1rem 1.25rem; border-left: 2px solid var(--border) }
#chains li:last-child { padding-bottom: 0; border-color: transparent; font-weight: 600 }
#chains li::before { content: ''; position: absolute; width: .6rem; height: .6rem; top: .4rem; left: calc(-.3rem - 1px); background: var(--foreground); border-radius: 50% }
#chains button { border: none; padding: 0; box-shadow: none; color: var(--foreground); text-decoration: underline; font: inherit; overflow-wrap: anywhere; text-align: left }
.map-tools, .pager { display: flex; gap: .6rem; align-items: center; flex-wrap: wrap; margin-block: .8rem }
.map-tools strong, #map-status { overflow-wrap: anywhere }
.map-tools [data-select] { max-width: 100%; margin-left: auto }
#tiles { position: relative; border-radius: 10px; height: clamp(240px, 36vw, 440px); background: var(--secondary); overflow: hidden }
#tiles button { position: absolute; color: white; border: none; box-shadow: inset 0 0 0 1px white; border-radius: 0; padding: 0; overflow: hidden; text-align: left; font: inherit; container-type: size }
#tiles button:is(:hover,:focus-visible) { outline: 3px solid white; outline-offset: -4px; z-index: 1 }
#tiles :is(strong,span) { display: block; padding-inline: 10px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap }
#tiles span { font-size: .85em }
@container (height < 48px) { #tiles span { display: none } }
@container (width < 56px) or (height < 25px) { #tiles strong { display: none } }
.network { display: grid; grid-template-columns: 32% 24% 32%; justify-content: space-between; align-items: center; min-width: 720px; padding: 3.75rem 1.5rem; text-align: center; background: radial-gradient(#dedee3 .8px, transparent .9px) center / 16px 16px var(--muted) }
.network > div { position: relative; min-width: 0 }
.network strong { position: absolute; inset: -2rem 0 auto; font-size: .8125rem; font-weight: 550; color: var(--subtle) }
.incoming, .outgoing { color: var(--subtle) }
.central { padding: 1rem; background: var(--foreground); color: white; border-radius: 10px; font-weight: 550; box-shadow: 0 3px 6px #0001 }
.nodes { color: var(--foreground); position: relative; display: grid; grid-auto-rows: 72px; align-items: center }
.nodes svg { position: absolute; width: 18.75%; height: 100%; stroke: var(--ring); stroke-width: 1.6; fill: none }
.incoming svg { left: 100% }
.outgoing svg { right: 100% }
.incoming .nodes:has(button)::after, .outgoing .nodes button::before { content: ''; position: absolute; left: calc(118.75% - 8px); top: calc(50% - 5px); border: 5px solid transparent; border-left: 8px solid var(--ring) }
.outgoing .nodes button { position: relative }
.outgoing .nodes button::before { left: -9px }

.nodes button { text-align: left; padding: .55rem .875rem; min-width: 0; border-radius: 10px }
.nodes button:enabled:hover { border-color: var(--ring); background: white; box-shadow: 0 2px 6px #0001 }
.nodes span, .nodes small { display: block; white-space: nowrap; overflow: hidden; text-overflow: ellipsis }
.nodes small { color: var(--subtle); font-size: .8rem; font-weight: 400 }
.pager { position: absolute; font-size: .8rem; justify-content: center; width: 100%; gap: 5px }
.pager button { padding: 4px }
.changes .scroll { max-height: 32rem }
.changes :is(td,th):nth-child(n+3) { text-align: right; white-space: nowrap }
.delta span { display: block; position: relative; min-width: 100px; height: 5px; background: var(--secondary); margin-top: 4px }
.delta i { position: absolute; height: 100% }
.inventory .scroll { max-height: 24rem }
.inventory td:last-child, .inventory th:last-child { text-align: right; white-space: nowrap }
.inventory output { padding-inline: .7rem; color: var(--foreground); font-weight: 600 }
.distribution .scroll + h2 { margin-top: 1.5rem }
.distribution td:not(:first-child), .distribution th:not(:first-child) { text-align: right }
.distribution td { position: relative; font-variant-numeric: tabular-nums }
@media (min-width: 801px) {
  .network > div:not(.central) { align-self: stretch; display: grid; align-items: center; grid-template-columns: minmax(0, 1fr) }
  .incoming, .outgoing { position: relative }
}
@media (max-width: 800px) {
  section { margin-block: 1.5rem 2rem }
  #sizes table { min-width: 0; font-size: .8125rem }
  #sizes :is(th, td) { padding: .625rem .375rem }
  #sizes progress { display: block; width: 3.25rem; height: .5rem; margin: 0 0 .2rem auto }
  .network { grid-template-columns: 100%; min-width: 0; padding: 1rem; gap: 1.25rem }
  .network > div:has(.incoming button)::after, .network > div:has(.outgoing button)::before { content: ''; display: block; width: .5rem; height: .5rem; margin: 1rem auto -.5rem; border: solid var(--ring); border-width: 0 2px 2px 0; transform: rotate(45deg) }
  .network > div:has(.outgoing button)::before { margin: -.5rem auto 1rem }
  .network strong { position: static; display: block; margin-bottom: .35rem }
  .nodes svg, .incoming .nodes:has(button)::after, .outgoing .nodes button::before { display: none }
  .pager { position: static; margin-bottom: 0 }
  .nodes { grid-auto-rows: auto; gap: .5rem }
  .nodes span, .nodes small { white-space: normal }
  .breakdown { gap: 1rem }
  .filters > [data-select], .filters button, #query { width: 100%; flex-basis: 100% }
  .inventory output { padding: 0 }
  .map-tools [data-select] { margin-left: 0 }
  #trace { flex-wrap: wrap }
  #target { flex-basis: 13rem }
}
`

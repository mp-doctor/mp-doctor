import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, relative } from 'node:path'
import process from 'node:process'
import type { PlatformAdapter, Targets } from '@mp-doctor/types'
import * as v from 'valibot'
import { version } from '../package.json'

/**
 * Prompts accept only identifiers that are valid short rule names.
 */
const schema = v.object({
  name: v.optional(
    v.pipe(v.string(), v.regex(/^[a-z][a-z0-9-]*$/)),
    'no-debug-marker',
  ),
  description: v.optional(v.string(), 'Report production debug markers.'),
  output: v.optional(v.string()),
  config: v.optional(v.string()),
})

/**
 * Read the version and type declarations from installed packages without calling a model service.
 * @param kind - Whether to generate a rule or a complete plugin.
 * @param raw - Rule name, requirements, and output path.
 * @param adapter - File types and host objects recognized by the current platform.
 * @param config - Target versions and resolved build path.
 */
export function prompt(
  kind: string,
  raw: unknown,
  adapter: PlatformAdapter,
  config: { targets: Targets; outDir: string; root: string },
) {
  const target = v.parse(v.picklist(['rule', 'plugin']), kind)
  const { name, description, output, config: path } = v.parse(schema, raw)
  const outDir = relative(config.root, config.outDir) || '.'
  // Keep explicit config paths containing spaces or single quotes as a single command argument.
  const flags =
    path === undefined
      ? `--platform ${adapter.name}`
      : `--platform ${adapter.name} --config '${path.replaceAll("'", "'\\''")}'`
  const { sdk, contracts } = installedSdk()
  const task =
    target === 'rule'
      ? `Create mp-doctor/rules/${name}.ts and register it under local in ${path ?? 'mp-doctor.config.ts'}.`
      : `Create mp-doctor-plugin-${name} with a typed entry point, a recommended preset, a README and tests. Register it as local.`
  const content = [
    `# MP Doctor ${version} · ${target} · ${name}`,
    `Use @mp-doctor/rule-sdk ${sdk.version}. ${task}`,
    description,
    `Support ${adapter.name}. Build directory: ${JSON.stringify(outDir)}. Targets: ${JSON.stringify(config.targets)}.`,
    `Platform extensions: ${JSON.stringify(adapter.extensions ?? {})}. Host API: ${adapter.host?.global ?? 'none'}.`,
    'Use synchronous hooks. Use start/end once per project and file for all artifacts. Use script, style, json, template or asset as appropriate. Reuse file.ast when available.',
    'Read context.platform, context.targets and context.options. Declare scalar options with defineRuleOptions. Use validateOptions for custom validation. Call context.report only for enabled cases. Offsets are zero-based UTF-16 code units.',
    'Adapt this example to the requested behavior.',
    '```ts',
    "import { definePlugin, definePreset, defineRule, defineRuleOptions } from '@mp-doctor/rule-sdk'",
    'const rule = defineRule({',
    `  meta: { name: '${name}', description: 'Debug marker', category: 'quality', defaultSeverity: 'warn', suggestion: 'Remove debug code.', messages: { found: 'Unexpected {{marker}}' } },`,
    "  ...defineRuleOptions({ marker: { type: 'string', minLength: 1, default: '__DEBUG__', description: 'Marker to flag.' } }),",
    '  create(context) {',
    '    return { script(file) {',
    '      const { marker } = context.options',
    '      const offset = file.code.indexOf(marker)',
    "      if (offset >= 0) context.report({ offset, messageId: 'found', data: { marker } })",
    '    } }',
    '  },',
    '})',
    `export default definePlugin({ rules: { '${name}': rule }, presets: { recommended: definePreset({ rules: { 'local/${name}': 'warn' } }) } })`,
    '```',
    `In ${path ?? 'mp-doctor.config.ts'} keep the existing platform registrations. Import the plugin as local and merge these settings into defineConfig({ platform: '${adapter.name}', plugins: { local }, extends: ['recommended', 'local/recommended'], rules: { 'local/${name}': 'error' } }).`,
    `Use createRuleTester from '@mp-doctor/rule-sdk/testing'. Test valid and invalid cases, boundary offsets, messageId, one-based line/column, overrides and disabled behavior. Verify with pnpm exec mp-doctor validate ${flags} and pnpm exec mp-doctor ${flags}.`,
    '## Installed contracts',
    ...contracts,
    '',
  ].join('\n')

  if (output === undefined) {
    process.stdout.write(content)
  } else {
    mkdirSync(dirname(output), { recursive: true })
    writeFileSync(output, content, { flag: 'wx' })
  }
}

/**
 * Append declarations from the installed SDK and its testing entry point to the prompt.
 * @returns The installed version and type declarations labeled by export path.
 */
function installedSdk() {
  const sdk = v.parse(
    v.object({ version: v.string() }),
    JSON.parse(
      readFileSync(
        new URL(import.meta.resolve('@mp-doctor/rule-sdk/package.json')),
        'utf8',
      ),
    ),
  )
  const contracts = [
    '@mp-doctor/types',
    '@mp-doctor/rule-sdk',
    '@mp-doctor/rule-sdk/testing',
  ].map(specifier => {
    const declaration = import.meta
      .resolve(specifier)
      .replace(/\.mjs$/, '.d.mts')

    return [
      `### ${specifier}`,
      '```ts',
      readFileSync(new URL(declaration), 'utf8'),
      '```',
    ].join('\n')
  })

  return {
    sdk,
    contracts,
  }
}

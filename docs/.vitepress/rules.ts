import { platforms, resolveConfig } from 'mp-doctor'
import type { RuleMetadata, RuleOption } from 'mp-doctor'
import chinese from '../zh/locale.json' with { type: 'json' }
import translations from '../zh/rules/translations.json' with { type: 'json' }

/**
 * Localized text for a single rule reference page.
 */
interface RuleTranslation {
  /**
   * Translated feature label. API names keep their original spelling.
   */
  description?: string
  /**
   * Suggested fix for the Chinese rule reference.
   */
  suggestion: string
  /**
   * Translated option descriptions keyed by schema field name.
   */
  options?: Record<string, string>
}

/**
 * Index translations by rule ID without including them in published packages.
 */
const localizedRules: Record<string, RuleTranslation> = translations

/**
 * Show ranges for numbers, length limits for strings, and only the type for booleans.
 * @param field - Rule option declaration.
 * @returns Type and constraint summary for both languages.
 */
function constraints(field: RuleOption) {
  const limits: string[] = [field.type]

  if (field.type === 'integer' || field.type === 'number') {
    if (field.minimum !== undefined) {
      limits.push(`≥ ${field.minimum}`)
    }

    if (field.maximum !== undefined) {
      limits.push(`≤ ${field.maximum}`)
    }
  } else if (field.type === 'string' && field.minLength !== undefined) {
    limits.push(`length ≥ ${field.minLength}`)
  }

  return limits.join(' ')
}

/**
 * Show only declared defaults in the options table so examples stay separate from defaults.
 * @param rule - Metadata returned by the rule query API.
 * @param zh - Whether to display the Chinese version.
 * @returns Options table or a note that the rule takes no options.
 */
function parameters(rule: RuleMetadata, zh: boolean) {
  if (!rule.acceptsOptions) {
    return zh
      ? chinese.rules.severityOnly
      : 'This rule accepts a severity only.'
  }

  if (!rule.optionSchema) {
    return zh ? chinese.rules.validation : 'The rule validates its own options.'
  }

  const rows = Object.entries(rule.optionSchema).map(([name, field]) => {
    const value =
      field.default === undefined ? '—' : `\`${JSON.stringify(field.default)}\``
    const description = zh
      ? (localizedRules[rule.id]?.options?.[name] ?? field.description)
      : field.description

    return `| \`${name}\` | ${constraints(field)} | ${value} | ${description} |`
  })

  return [
    zh
      ? chinese.rules.optionHeader
      : '| Option | Type and constraints | Default | Description |',
    '| --- | --- | --- | --- |',
    ...rows,
  ].join('\n')
}

/**
 * Platform-specific rules require the corresponding adapter in configuration examples.
 */
const platformNames = new Map<string, string>()

for (const adapter of platforms.slice(1)) {
  for (const id of Object.keys(adapter.rules)) {
    platformNames.set(id, adapter.name)
  }
}

/**
 * Reuse the CLI configuration example with the registered rule name.
 * @param rule - Registered rule metadata.
 * @returns Example options ready to copy into a project config.
 */
function example(rule: RuleMetadata) {
  const name = platformNames.get(rule.id)
  const platform = name === undefined ? '' : `platform: '${name}', `

  return [
    '```ts',
    "import { defineConfig } from 'mp-doctor'",
    `export default defineConfig({ ${platform}rules: { '${rule.id}': ${JSON.stringify(rule.example)} } })`,
    '```',
  ].join('\n')
}

/**
 * Generate static rule pages and an index with matching rule paths in both languages.
 * @param zh - Whether to use Chinese text.
 * @returns VitePress dynamic route parameters and Markdown content.
 */
export function rulePages(zh: boolean) {
  const base = zh ? '/zh/rules/' : '/rules/'
  const metadata = new Map<string, RuleMetadata>()

  for (const { name } of platforms) {
    for (const rule of Object.values(
      resolveConfig({ platform: name }).ruleMetadata,
    )) {
      metadata.set(rule.id, rule)
    }
  }

  const entries = [...metadata.values()].toSorted((a, b) =>
    a.id.localeCompare(b.id),
  )
  const index = [
    zh ? `# ${chinese.rules.title}` : '# Rule reference',
    '',
    zh ? chinese.rules.indexHeader : '| Rule | Default severity | Presets |',
    '| --- | --- | --- |',
  ]
  const pages = entries.map(rule => {
    const { id, meta } = rule
    const selected = rule.presets.join(', ')
    const level = meta.defaultSeverity

    index.push(`| [${id}](${base}${id}) | ${level} | ${selected} |`)
    const translation = zh ? localizedRules[id] : undefined
    const content = [
      '---',
      'editLink: false',
      '---',
      `# ${id}`,
      translation
        ? `${translation.description ?? meta.description}。${translation.suggestion}`
        : `${meta.description}. ${meta.suggestion}`,
      zh
        ? `${chinese.rules.defaultSeverity} \`${level}\`。${chinese.rules.presets} ${selected}。`
        : `Default severity is \`${level}\`. Included in ${selected}.`,
      meta.mdn !== undefined
        ? `MDN Browser Compatibility Data · \`${meta.mdn}\``
        : '',
      zh ? `## ${chinese.rules.options}` : '## Options',
      parameters(rule, zh),
      zh ? `## ${chinese.rules.example}` : '## Example configuration',
      example(rule),
      zh ? `[${chinese.rules.all}](${base})` : `[All rules](${base})`,
    ].join('\n\n')

    return {
      params: { id },
      content,
    }
  })

  return [
    {
      params: { id: 'index' },
      content: ['---', 'editLink: false', '---', ...index].join('\n'),
    },
    ...pages,
  ]
}

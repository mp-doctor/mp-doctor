import { defineRule } from '@mp-doctor/rule-sdk'
import type { RuleFile } from '@mp-doctor/types'
import selectorParser from 'postcss-selector-parser'
import { manifestFields } from './manifest'

/**
 * Collect positive class selectors once per stylesheet, ignoring malformed selectors and negations.
 * @param file - Parsed stylesheet.
 * @returns First UTF-16 offset for each class name.
 */
function classes({ ast }: RuleFile) {
  const names = new Map<string, number>()

  if (ast && 'walkRules' in ast) {
    ast.walkRules(rule => {
      let root

      try {
        root = selectorParser().astSync(rule.selector)
      } catch {
        return
      }

      root.walkClasses(node => {
        if (!names.has(node.value) && node.parent?.parent?.value !== ':not') {
          names.set(
            node.value,
            (rule.source?.start?.offset ?? 0) + node.sourceIndex,
          )
        }
      })
    })
  }

  return names
}

/**
 * Preserve known alternatives for standalone conditionals and prefixes for other bindings.
 * @param inputValue - One class attribute before interpolation.
 * @param used - Literal class names for the style scope.
 * @param prefixes - Possible dynamic names, including an empty unrestricted prefix.
 */
function addClasses(
  inputValue: string,
  used: Set<string>,
  prefixes: Set<string>,
) {
  // Keep whitespace inside interpolations together when splitting class lists.
  const value = inputValue.replace(
    /\{\{(.*?)\}\}/gs,
    (binding: string, expression: string, index: number, input: string) => {
      const choices = /\?\s*(["'])(.*?)\1\s*:\s*(["'])(.*?)\3\s*$/.exec(
        expression,
      )

      if (
        choices &&
        (index === 0 || /\s/.test(input[index - 1] ?? '')) &&
        !/\S/.test(input[index + binding.length] ?? '')
      ) {
        return `${choices[2] ?? ''} ${choices[4] ?? ''}`
      }

      return '{{}}'
    },
  )

  for (const token of value.split(/\s+/)) {
    const start = token.indexOf('{{')

    if (start >= 0) {
      prefixes.add(token.slice(0, start))
    } else {
      used.add(token)
    }
  }
}

/**
 * Collect script tokens, computed class prefixes and external attribute names.
 * @param code - Component or page script.
 * @param external - Attribute names exposed by components across this build.
 * @param used - Literal tokens from this script.
 * @param prefixes - Dynamic class prefixes from this script.
 */
function scriptClasses(
  code: string,
  external: Set<string>,
  used: Set<string>,
  prefixes: Set<string>,
) {
  for (const match of code.matchAll(
    /\bexternalClasses['"]?\s*:\s*\[([^\]]*)\]/g,
  )) {
    for (const key of match[1]?.match(/[\w-]+/g) ?? []) {
      external.add(key)
    }
  }

  for (const token of code.match(/[\w-]+/g) ?? []) {
    used.add(token)
  }

  for (const match of code.matchAll(/["'`]([\w-]+)(?:\$\{|["']\s*\+)/g)) {
    if (match[1] !== undefined) {
      prefixes.add(match[1])
    }
  }
}

/**
 * Collect literal class names and bounded expressions for one style scope.
 * @returns Mutable usage hints shared by templates and scripts in that scope.
 */
function classHints() {
  const used = new Set<string>()
  const prefixes = new Set<string>()
  const attributes = new Map<string, Set<string>>()

  function template(code: string) {
    for (const match of code.matchAll(/\s([\w-]+)\s*=\s*(["'])(.*?)\2/gis)) {
      const [, name = '', , value = ''] = match

      if (/^(?:[\w-]+-)?class$/i.test(name)) {
        addClasses(value, used, prefixes)
      } else if (value && (/^[\w\s-]+$/.test(value) || value.includes('{{'))) {
        // An external class can have any attribute name and be declared later.
        const values = attributes.get(name) ?? new Set<string>()

        values.add(value)
        attributes.set(name, values)
      }
    }
  }

  return {
    template,
    share(
      target: { used: Set<string>; prefixes: Set<string> },
      external: Set<string>,
    ) {
      for (const [name, values] of attributes) {
        if (!external.has(name)) {
          continue
        }

        for (const value of values) {
          addClasses(value, used, prefixes)
        }
      }

      used.forEach(name => target.used.add(name))
      prefixes.forEach(prefix => target.prefixes.add(prefix))
    },
    used,
    prefixes,
    matches(name: string) {
      return (
        used.has(name) ||
        prefixes.values().some(prefix => name.startsWith(prefix))
      )
    },
  }
}

/**
 * Resolve isolation after all manifests, template imports and external attributes are known.
 * @returns File collectors and a lookup factory for the final stylesheet pass.
 */
function styleScopes() {
  const shared = classHints()
  const local = new Map<string, ReturnType<typeof classHints>>()
  const isolated = new Set<string>()
  const includes = new Set<string>()
  const external = new Set<string>()
  const templates = new Set<string>()

  function collect({ filename, kind, code }: RuleFile) {
    const base = filename.replace(/\.[^./]+$/, '')
    const hints = local.get(base) ?? classHints()

    local.set(base, hints)

    if (kind === 'template') {
      templates.add(base)
      hints.template(code)

      // Included markup can supply classes outside this component's own template.
      if (/<(?:include|import)\b/.test(code)) {
        includes.add(base)
      }
    } else {
      scriptClasses(code, external, hints.used, hints.prefixes)
    }
  }

  function resolve() {
    for (const hints of local.values()) {
      hints.share(shared, external)
    }

    return (file: string) => {
      if (!templates.size) {
        return undefined
      }

      const base = file.replace(/\.[^./]+$/, '')

      return isolated.has(base) && !includes.has(base) && templates.has(base)
        ? local.get(base)
        : shared
    }
  }

  return {
    collect,
    isolated,
    resolve,
  }
}

/**
 * Compare explicitly isolated components with local hints and retain shared hints elsewhere.
 */
export const unusedStyle = defineRule({
  meta: {
    name: 'unused-style',
    description: 'Potentially unused style class',
    category: 'dependency',
    recommended: false,
    defaultSeverity: 'warn',
    suggestion:
      'Check dynamic class names and external classes before removing the selector.',
  },
  create({ report }) {
    const styles = new Map<string, Map<string, number>>()
    const { collect, isolated, resolve } = styleScopes()

    return {
      style(file) {
        styles.set(file.filename, classes(file))
      },
      json({ filename, code }) {
        const manifest = manifestFields(code)

        if (
          manifest['component'] === true &&
          manifest['styleIsolation'] === 'isolated'
        ) {
          isolated.add(filename.replace(/\.json$/, ''))
        }
      },
      template: collect,
      script: collect,
      end() {
        const lookup = resolve()

        for (const [file, names] of styles) {
          const hints = lookup(file)

          for (const [name, offset] of names) {
            if (hints && !hints.matches(name)) {
              report({
                file,
                offset,
                feature: `.${name}`,
                confidence: 'medium',
              })
            }
          }
        }
      },
    }
  },
})

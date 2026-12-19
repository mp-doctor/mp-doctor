# Write a rule

Install `pnpm add -D @mp-doctor/rule-sdk`. Save the rule as `marker.ts` next to the configuration.

```ts
import { defineRule, defineRuleOptions } from '@mp-doctor/rule-sdk'

export default defineRule({
  meta: {
    name: 'no-marker',
    description: 'Debug marker',
    category: 'quality',
    suggestion: 'Remove the marker before publishing.',
    messages: { found: 'Unexpected {{marker}}' },
  },
  ...defineRuleOptions({
    marker: {
      type: 'string',
      description: 'Debug marker to flag.',
      minLength: 1,
      default: '__DEBUG__',
      example: 'TODO',
    },
  }),
  create({ options, report }) {
    return {
      script(file) {
        const { marker } = options
        const offset = file.code.indexOf(marker)
        if (offset >= 0) {
          report({ offset, messageId: 'found', data: { marker } })
        }
      },
    }
  },
})
```

Both official and plugin rules must implement `create`. Each scan creates one instance per enabled rule and calls `start`. For each file, `beforeFile` receives the raw text. The scanner then parses the file if needed, dispatches analyzer and platform matches, and calls `file` followed by the matching `script`, `style`, `template`, `json` or `asset` hook. Treat the shared `file.ast` as read-only. Assets have a byte size and empty text.

After the last file, `package({ name, size, maxPackageBytes })` receives each package's total byte count and the project limit. The scan finishes with `end`. When `file` is omitted, use offset zero at the package root or `.` for the main package and project.

Project hooks can call `report({ file, offset, relatedLocations })` with build-relative paths. Each offset counts UTF-16 code units after BOM removal. Use zero for binary assets. File hooks keep their primary position in the current file. In `createRuleTester`, check `file`, `line`, `column` and `message` in `errors[].relatedLocations`.

```ts
import type { RuleHooks, RuleReportHandler } from '@mp-doctor/rule-sdk'

function checkImports(report: RuleReportHandler): RuleHooks {
  return {
    references(graph) {
      for (const edge of graph.incoming.get('lib.js') ?? []) {
        report({
          file: edge.from,
          offset: edge.offset,
          relatedLocations: [
            { file: edge.to, offset: 0, message: 'Imported module' },
          ],
        })
      }
    },
  }
}
```

All hooks run synchronously. Call `report` before the hook returns. Returning a promise stops the scan. If a script or stylesheet fails to parse, hooks still receive `file.code` with `file.ast` set to `undefined`. Both the scanner and the rule tester skip findings when `shouldReport(options, guarded)` returns `false`.

`defineRuleOptions` derives defaults and validation from the field declarations. It supports `boolean`, `string`, `integer` and `number`. Strings can set `minLength`. Numeric bounds `minimum` and `maximum` are inclusive. Integers must be safe integers. Write each field's `description` and the rule's `meta.description` and `meta.suggestion` in English. Rule queries and diagnostics use these fields directly.

Projects can override individual top-level fields. Inside `create`, a field with a `default` always has a value. Other fields are optional. The CLI and documentation use `example` for display. Scans apply defaults and user overrides. After registering the plugin, run `mp-doctor rules local/no-marker` to inspect the result.

For nested or custom parameters, you can still provide `defaultOptions` or `validateOptions` directly. Rules without either accept only a severity. Object options merge by top-level key. With defaults alone, the SDK checks keys and types. A custom validator receives the merged options and controls validation, including extra keys, array elements and value ranges.

Report zero-based UTF-16 offsets. The engine handles source maps, one-based locations, baselines and failure thresholds. Register the plugin in `mp-doctor.config.ts`.

```ts
import { definePlugin, definePreset } from '@mp-doctor/rule-sdk'
import { defineConfig } from 'mp-doctor'
import marker from './marker.ts'

const local = definePlugin({
  rules: { 'no-marker': marker },
  presets: {
    recommended: definePreset({ rules: { 'local/no-marker': 'warn' } }),
  },
})

export default defineConfig({
  extends: ['recommended', 'local/recommended'],
  plugins: { local },
  rules: { 'local/no-marker': ['warn', { marker: '__DEBUG__' }] },
})
```

## Reuse a shared traversal

Run `pnpm add -D @mp-doctor/rules`. This rule subscribes to `Intl` references found by the JavaScript analyzer and reports only unguarded uses. It works with `js/no-intl` disabled. The finding uses the ID assigned when the plugin is registered.

```ts
import { defineRule } from '@mp-doctor/rule-sdk'
import { createAnalyzer } from '@mp-doctor/rules'

export const intl = defineRule({
  meta: {
    name: 'unguarded-intl',
    description: 'Unguarded Intl',
    category: 'compatibility',
    suggestion: 'Check for Intl before use.',
  },
  create({ report }) {
    return {
      analyzer: createAnalyzer,
      matches: {
        'js/no-intl'(match) {
          if (!match.guarded) report(match)
        },
      },
    }
  },
})
```

Import `javascript`, `styles`, `exportIndex` and `requiredModules` from `@mp-doctor/rules/analyzers` for direct analysis. The root entry keeps these exports for compatibility.

Each distinct `analyzer` factory runs once per scan. Pass `createAnalyzer` directly so all subscribers share the official Yuku or PostCSS traversal. To forward every match, use `defineSharedRule('js/no-intl', { meta })`. A custom `AnalyzerFactory` returns a `FileAnalyzer`. The analyzer uses `MatchEmitter` for namespaced events and `DependencyHandler` for static references. Handlers receive `(match, file)` for file events and only `match` for project events.

The scanner selects parsers from the active hooks and event subscriptions. Use `beforeFile` for text-only checks or a specific hook such as `script` for AST access. A custom analyzer factory may return a function with a `kinds` property, such as `Object.assign(analyzeFile, { kinds: ['script'] as const })`. Without this property the analyzer receives every successfully parsed file. The scanner counts every selected file toward package sizes, even when no hook needs its contents.

For scripts, `file.ast` and dependency lookups through `parseScript` provide a Yuku `SourceFile` on successful parsing. Traverse `ast.program` and read comments from `ast.comments`. Node `start` and `end` positions are UTF-16 offsets. Use `ast.locate(offset)` for a one-based line and a zero-based column. Built-in rules check globals and CommonJS modules statically first. They call `reanalyze()` at most once per file when they need to resolve a binding or reference.

An analyzer can set `reuseScriptAst: true` on its returned function if it preserves the syntax tree and resolves imports for each filename. The scanner can then reuse a tree for consecutive small scripts with identical text. Reuse requires every script analyzer to opt in. Script visitors, platform script inspectors and custom match handlers receive separate trees for different files.

For a call such as `lib.at(0)` on a local CommonJS module, the shared analyzer resolves the path while visiting the caller. If the dependency is scheduled for analysis, the scanner can check its exports during that visit and discard the candidate before saving diagnostics. Custom match handlers and rule filters still receive confirmed matches synchronously. Excluded dependencies and files eligible for cache reuse are checked on demand.

## Test the rule

```ts
import { createRuleTester } from '@mp-doctor/rule-sdk/testing'
import marker from './marker.ts'

createRuleTester().run('no-marker', marker, {
  valid: [{ filename: 'app.js', code: 'App({})' }],
  invalid: [
    {
      filename: 'app.js',
      code: '__DEBUG__',
      errors: [{ messageId: 'found', line: 1, column: 1 }],
    },
  ],
})
```

The tester and scanner run the same rule lifecycle. Each case creates a separate in-memory project and scans the main file and all entries in `files` in path order. The `errors` list checks the exact count, order and specified fields, including file, line, column, `feature`, `guarded`, `phase` and `minimum`.

Use `createRuleTester()` for common rules. Pass `createRuleTester(adapter, targets)` for platform extensions, references, host APIs and package boundaries. This example uses the adapter and rules from `@mp-doctor/platform-wechat`.

```ts
import { wechat, rules } from '@mp-doctor/platform-wechat'
import { createRuleTester } from '@mp-doctor/rule-sdk/testing'

createRuleTester(wechat).run(
  'wechat/missing-reference',
  rules['wechat/missing-reference'],
  {
    valid: [
      {
        filename: 'app.js',
        code: "require('./util')",
        files: { 'util.js': '' },
      },
    ],
    invalid: [
      {
        filename: 'app.js',
        code: "require('./util')",
        errors: [{ file: 'app.js', line: 1, column: 1 }],
      },
    ],
  },
)
```

Run `mp-doctor validate` before scanning. For a local AI prompt run `mp-doctor prompt rule --name no-marker`. Published plugins can use the name `mp-doctor-plugin-<name>`.

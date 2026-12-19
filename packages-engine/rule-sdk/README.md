# @mp-doctor/rule-sdk

English | [简体中文](./README.zh-CN.md)

Author and test MP Doctor rules, plugins and presets.

```sh
pnpm add -D @mp-doctor/rule-sdk
```

Declare synchronous hooks with `defineRule`. Test the same definition with `createRuleTester(adapter, targets)` from `@mp-doctor/rule-sdk/testing`. Include additional build files in `files`.

Spread `...defineRuleOptions(fields)` into a rule to derive defaults, runtime validation and TypeScript option types. `mp-doctor rules <ID>` displays the fields, constraints and example settings.

Use `PluginRuleContext` for the argument to `create` and `CustomRuleContext` for a text rule’s `check`. The SDK’s `RuleContext` alias still refers to `PluginRuleContext`. An `AnalyzerFactory` creates a `FileAnalyzer` for each scan. The `@mp-doctor/rule-sdk/runtime` entry exposes the session and parser helpers.

Use `references(graph)` to inspect `graph.incoming` and `graph.outgoing` before `end()`. For in-memory tests of script or style references, register `analyzer: createAnalyzer` from `@mp-doctor/rules` on the rule.

Use `findReferenceChains(graph, file, { limit: 10 })` to trace up to ten incoming paths. Each path includes the original reference offsets and a stopping reason.

Project hooks can call `report({ file, offset, relatedLocations })` with build-relative paths. Each offset counts UTF-16 code units after BOM removal. Use zero for binary assets. File hooks keep their primary position in the current file. In `createRuleTester`, check `file`, `line`, `column` and `message` in `errors[].relatedLocations`.

[Public entries and type migration](https://mp-doctor.ntnyq.dev/api/migration)

[Documentation](https://mp-doctor.ntnyq.dev/developer/create-rule)

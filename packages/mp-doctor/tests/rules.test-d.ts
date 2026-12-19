import { rules } from '@mp-doctor/rules'
import { defineConfig, analyze } from 'mp-doctor'
import type { ProjectConfig, MpDoctorOptions } from 'mp-doctor'

const plugins = {
  team: { rules: { size: rules['mp/asset-size'], intl: rules['js/no-intl'] } },
}
const config = defineConfig({
  plugins,
  rules: {
    'js/no-intl': 'off',
    'wechat/api-version': ['error', { ignoreGuarded: true }],
    'wechat/package-size': ['warn', { maxBytes: 12 }],
    'mp/asset-size': ['info', {}],
    'team/size': ['warn', { maxBytes: 123 }],
    'team/intl': 'info',
  },
})

config satisfies MpDoctorOptions
config satisfies ProjectConfig
config satisfies ProjectConfig<typeof plugins>
analyze(config)

// @ts-expect-error The config rejects unregistered rule IDs.
defineConfig({ rules: { 'js/no-inlt': 'warn' } })
// @ts-expect-error Plugin rules require a registered plugin.
defineConfig({ rules: { 'team/size': 'warn' } })
// @ts-expect-error Rules without options accept only a severity.
defineConfig({ rules: { 'js/no-intl': ['warn', {}] } })
// @ts-expect-error The byte count must be a number.
defineConfig({ rules: { 'mp/asset-size': ['warn', { maxBytes: '1' }] } })
// @ts-expect-error The WeChat package size rule rejects extra options.
defineConfig({ rules: { 'wechat/package-size': ['warn', { maximum: 1 }] } })
defineConfig({
  // @ts-expect-error The WeChat API check requires a boolean option.
  rules: { 'wechat/api-version': ['warn', { ignoreGuarded: 1 }] },
})
// @ts-expect-error Plugin namespaces preserve option constraints.
defineConfig({ plugins, rules: { 'team/size': ['warn', { maxBytes: false }] } })
// @ts-expect-error Plugins accept only registered short rule names.
defineConfig({ plugins, rules: { 'team/unknown': 'warn' } })
// @ts-expect-error Unknown rules must also fail validation when passed to other functions.
analyze(defineConfig({ rules: { 'js/unknown': 'warn' } }))

const platforms = [
  {
    name: 'demo',
    defaultOutDir: 'build',
    rules: { 'demo/size': rules['mp/asset-size'] },
  },
] as const

defineConfig({
  platforms,
  platform: 'demo',
  rules: { 'demo/size': ['warn', { maxBytes: 1 }] },
})
defineConfig({
  platforms,
  platform: 'demo',
  // @ts-expect-error Custom platforms retain their original rule config types.
  rules: { 'demo/size': ['warn', { maxBytes: false }] },
})
defineConfig({
  platforms,
  platform: 'demo',
  // @ts-expect-error Selecting another platform excludes WeChat rules.
  rules: { 'wechat/minification': 'error' },
})

defineConfig({
  plugins,
  extends: [{ rules: { 'team/size': ['info', { maxBytes: 1 }] } }],
})
defineConfig({
  extends: [
    {
      // @ts-expect-error Inline presets use the same option constraints as project rules.
      rules: { 'mp/asset-size': ['warn', { maxBytes: false }] },
    },
  ],
})

defineConfig({
  plugins,
  overrides: [{ files: ['**/*.js'], rules: { 'team/intl': 'warn' } }],
  ignores: [{ files: ['legacy/**'], rules: ['team/size'] }],
})
defineConfig({
  // @ts-expect-error File overrides only change levels.
  overrides: [{ files: ['*.js'], rules: { 'mp/asset-size': ['warn', {}] } }],
})
// @ts-expect-error Ignore entries require registered rules.
defineConfig({ ignores: [{ files: ['*.js'], rules: ['js/typo'] }] })

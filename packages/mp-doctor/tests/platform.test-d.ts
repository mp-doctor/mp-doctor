import { resolvePlatform } from '@mp-doctor/core'
import { createMpDoctor } from '@mp-doctor/unplugin'
import { defineConfig, resolveConfig } from 'mp-doctor'
import type { PlatformAdapter, PlatformRegistry } from 'mp-doctor'
import vite from 'mp-doctor/vite'
import type { Plugin } from 'vite'

const demo = {
  name: 'demo',
  defaultOutDir: 'build',
  target: 'demoBaseLibrary',
} satisfies PlatformAdapter
const registry = [demo] as const satisfies PlatformRegistry
const config = defineConfig({ platforms: registry, platform: 'demo' })

resolveConfig(config).adapter satisfies PlatformAdapter
resolvePlatform(registry) satisfies PlatformAdapter
createMpDoctor(registry).vite() satisfies Plugin
vite(config) satisfies Plugin

// @ts-expect-error A custom entry point must include a default platform in its platform list.
createMpDoctor([])
// @ts-expect-error Platforms registered by the project must specify a default output directory.
defineConfig({ platforms: [{ name: 'incomplete' }] })

const douyin = defineConfig({
  platform: 'mp-toutiao',
  targets: { douyinBaseLibrary: '2.10', chrome: '90' },
  rules: {
    'douyin/api-version': ['warn', { ignoreGuarded: true }],
    'douyin/package-size': ['error', { maxBytes: 1024 }],
    'js/no-intl': 'off',
  },
})

vite(douyin) satisfies Plugin
// @ts-expect-error The default platform does not enable Douyin rules.
defineConfig({ rules: { 'douyin/api-version': 'warn' } })
defineConfig({
  platform: 'mp-toutiao',
  // @ts-expect-error The selected platform excludes WeChat rules.
  rules: { 'wechat/api-version': 'warn' },
})
// @ts-expect-error The selected platform excludes WeChat base library targets.
defineConfig({ platform: 'mp-toutiao', targets: { wechatBaseLibrary: '2' } })
defineConfig({
  platform: 'mp-toutiao',
  // @ts-expect-error Package limits are numeric byte counts.
  rules: { 'douyin/package-size': ['error', { maxBytes: '1' }] },
})

const alipay = defineConfig({
  platform: 'mp-alipay',
  targets: { alipayBaseLibrary: '2.7.0', ios: '15' },
  rules: {
    'alipay/api-version': ['warn', { ignoreGuarded: true }],
    'alipay/package-size': ['error', { maxBytes: 1024 }],
    'css/grid': 'off',
  },
})

vite(alipay) satisfies Plugin
// @ts-expect-error Alipay accepts only its own base library key.
defineConfig({ platform: 'mp-alipay', targets: { douyinBaseLibrary: '2' } })
defineConfig({
  platform: 'mp-alipay',
  // @ts-expect-error Alipay does not run WeChat syntax checks.
  rules: { 'wechat/wxs-syntax': 'error' },
})
defineConfig({
  platform: 'mp-alipay',
  // @ts-expect-error The guard option is a boolean.
  rules: { 'alipay/api-version': ['warn', { ignoreGuarded: 1 }] },
})

vite(
  defineConfig({
    platform: 'mp-qq',
    targets: { qqBaseLibrary: '1.14' },
    rules: { 'qq/api-version': ['warn', { ignoreGuarded: true }] },
  }),
) satisfies Plugin
vite(
  defineConfig({
    platform: 'mp-baidu',
    targets: { baiduBaseLibrary: '3.60' },
    rules: { 'baidu/package-size': ['error', { maxBytes: 1024 }] },
  }),
) satisfies Plugin
// @ts-expect-error QQ targets are isolated from Baidu.
defineConfig({ platform: 'mp-baidu', targets: { qqBaseLibrary: '1.14' } })
defineConfig({
  platform: 'mp-qq',
  // @ts-expect-error Baidu rules are isolated from QQ.
  rules: { 'baidu/component-version': 'warn' },
})

vite(
  defineConfig({
    platform: 'mp-xhs',
    targets: { xhsBaseLibrary: '3.148.0' },
    rules: {
      'xhs/api-version': ['warn', { ignoreGuarded: true }],
      'xhs/package-size': ['error', { maxBytes: 1024 }],
    },
  }),
) satisfies Plugin
// @ts-expect-error Xiaohongshu does not accept QQ targets.
defineConfig({ platform: 'mp-xhs', targets: { qqBaseLibrary: '1.10' } })
defineConfig({
  platform: 'mp-xhs',
  // @ts-expect-error Xiaohongshu does not accept Baidu rules.
  rules: { 'baidu/component-version': 'warn' },
})

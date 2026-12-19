import { MpDoctor } from '@mp-doctor/unplugin'
import type { RspackPluginInstance } from '@rspack/core'
import type { BunPlugin } from 'bun'
import type { Plugin as EsbuildPlugin } from 'esbuild'
import type { Plugin as RolldownPlugin } from 'rolldown'
import type { Plugin as RollupPlugin } from 'rollup'
import type { Plugin as VitePlugin } from 'vite'
import type { WebpackPluginInstance } from 'webpack'
import {
  bun,
  doctor,
  defineConfig,
  esbuild,
  rolldown,
  rollup,
  rspack,
  vite,
  webpack,
} from './helpers/plugins.ts'

vite(defineConfig({ reports: ['json'] })) satisfies VitePlugin
rollup() satisfies RollupPlugin
rolldown() satisfies RolldownPlugin
webpack() satisfies WebpackPluginInstance
rspack() satisfies RspackPluginInstance
bun() satisfies BunPlugin
esbuild() satisfies EsbuildPlugin

doctor.webpack() satisfies WebpackPluginInstance
MpDoctor.vite() satisfies VitePlugin
MpDoctor.raw(undefined, { framework: 'rollup', versions: {} })

// @ts-expect-error The plugin entry point must enforce report format validation.
webpack({ reports: ['invalid'] })

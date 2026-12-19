import type { MpDoctor } from '@mp-doctor/unplugin'
import bun from '@mp-doctor/unplugin/bun'
import esbuild from '@mp-doctor/unplugin/esbuild'
import rolldown from '@mp-doctor/unplugin/rolldown'
import rollup from '@mp-doctor/unplugin/rollup'
import rspack from '@mp-doctor/unplugin/rspack'
import vite from '@mp-doctor/unplugin/vite'
import webpack from '@mp-doctor/unplugin/webpack'

bun satisfies typeof MpDoctor.bun
esbuild satisfies typeof MpDoctor.esbuild
rolldown satisfies typeof MpDoctor.rolldown
rollup satisfies typeof MpDoctor.rollup
rspack satisfies typeof MpDoctor.rspack
vite satisfies typeof MpDoctor.vite
webpack satisfies typeof MpDoctor.webpack

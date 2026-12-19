import type { BuildScanResult } from '@mp-doctor/types'
import { expect, it, vi } from 'vitest'
import { createProject } from '#testing'
import { bun } from './helpers/plugins.ts'

it('scans Bun output once after a successful build on disk', async ({
  onTestFinished,
}) => {
  vi.stubGlobal('Bun', { version: '1.5.0', semver: { satisfies: () => true } })
  onTestFinished(() => {
    vi.unstubAllGlobals()
  })

  const { file, outDir } = createProject()

  file('app.js', 'items.at(-1)')
  const onScan = vi.fn<(event: BuildScanResult) => void>()
  const plugin = bun({ reports: [], failOn: 'warn', onScan })
  const callbacks: Array<(result: { success: boolean }) => Promise<void>> = []
  const config: { outdir?: string } = {}

  await plugin.setup({
    config,
    onEnd(callback) {
      callbacks.push(callback)
    },
  })
  expect(callbacks).toHaveLength(1)
  const [finish] = callbacks

  expect.assert(finish)
  await finish({ success: true })
  config.outdir = outDir
  await finish({ success: false })
  expect(onScan).not.toHaveBeenCalled()

  await expect(finish({ success: true })).rejects.toThrow(/mp-doctor/)
  expect(onScan).toHaveBeenCalledExactlyOnceWith(
    expect.objectContaining({ outDir }),
  )
})

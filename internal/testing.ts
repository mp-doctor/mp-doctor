import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import process from 'node:process'
import type { RuleFile } from '@mp-doctor/types'
import { onTestFinished } from 'vitest'

export * as core from '@mp-doctor/core'
export { alipay } from '@mp-doctor/platform-alipay'
export { douyin } from '@mp-doctor/platform-douyin'
export { wechat } from '@mp-doctor/platform-wechat'
export { analyze, defineConfig, run } from 'mp-doctor'

export function createProject() {
  const root = mkdtempSync(join(tmpdir(), 'mp-doctor-'))
  const outDir = join(root, 'mp')
  const cliPath = join(
    import.meta.dirname,
    '../packages/mp-doctor/dist/cli.mjs',
  )

  onTestFinished(() => rmSync(root, { recursive: true, force: true }))

  function file(name: string, content: string) {
    const path = join(outDir, name)

    mkdirSync(dirname(path), { recursive: true })
    writeFileSync(path, content)
  }

  function cli(...args: string[]) {
    return spawnSync(process.execPath, [cliPath, ...args], {
      cwd: root,
      encoding: 'utf8',
    })
  }

  return {
    root,
    outDir,
    file,
    cli,
  }
}

export function astType({ ast }: RuleFile) {
  return ast && ('program' in ast ? ast.program.type : ast.type)
}

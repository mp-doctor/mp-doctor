import { execFileSync } from 'node:child_process'
import { join } from 'node:path'
import process from 'node:process'
import { expect, it } from 'vitest'
import { createProject } from '#testing'

for (const count of [500, 2000, 10000, 30000]) {
  it(`profiles ${count} artifacts across consecutive builds`, () => {
    const { file, outDir } = createProject()
    const subPackages = Array.from({ length: 20 }, (_, i) => ({
      root: `shop${i}`,
      pages: [] as string[],
    }))

    for (let i = 0; i < count / 5 - 1; i++) {
      const pkg = subPackages[i % subPackages.length]!
      const name = `p${i}`

      pkg.pages.push(name)
      const stem = `${pkg.root}/${name}`

      file(`${stem}.js`, "require('../shared');Page({})")
      file(
        `${stem}.js.map`,
        JSON.stringify({
          version: 3,
          sources: [`${name}.ts`],
          names: [],
          mappings: 'AAAA',
          sourcesContent: ['x'.repeat(4096)],
        }),
      )
      file(`${stem}.json`, '{}')
      file(`${stem}.wxml`, '<view class="card"/>')
      file(`${stem}.wxss`, '.card{color:red}')
    }

    file('app.json', JSON.stringify({ pages: ['index'], subPackages }))
    file('index.js', 'Page({})')
    file('index.json', '{}')
    file('index.wxml', '<view/>')
    file('shared.js', 'module.exports=1')
    const output = execFileSync(
      process.execPath,
      ['--expose-gc', join(import.meta.dirname, 'large-scan.ts'), outDir],
      { encoding: 'utf8' },
    )

    expect(JSON.parse(output)).toMatchObject({ files: count })
    console.log(output)
  }, 180000)
}

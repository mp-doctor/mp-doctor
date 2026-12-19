import {
  analyzeTrend,
  compareReports,
  parseReportReferences,
  parseReportSnapshot,
} from '@mp-doctor/core'
import { expect, it } from 'vitest'
import { analyze, createProject } from '#testing'

const legacy = {
  platform: 'mp-weixin',
  targets: {},
  packages: { '': 0 },
  files: 0,
  findings: [],
}

it('compares legacy snapshots with current reports without inferring missing inventories', () => {
  const { outDir, file } = createProject()

  file('app.js', 'Intl.x()')
  const report = analyze({ outDir, reportOptions: { includeFileSizes: true } })
  const current = parseReportSnapshot(JSON.parse(JSON.stringify(report)))

  expect(current.schemaVersion).toBe(1)
  const diff = compareReports(parseReportSnapshot(legacy), current)

  expect(diff.added).toMatchObject([
    { rule: 'js/no-intl', file: 'app.js', line: 1, column: 1 },
  ])
  expect(diff.fileSizeChanges).toBeUndefined()
  expect(diff.dependencySizeChanges).toBeUndefined()
  expect(compareReports(current, legacy).resolved).toStrictEqual(diff.added)
})

it.each([2, 0, '1', null, false])(
  'rejects explicit unsupported version %j for all readers',
  schemaVersion => {
    const data = { ...legacy, schemaVersion, references: [] }

    // @ts-expect-error Reject unsupported schemas before reading build labels.
    expect(() => analyzeTrend([data, data], 'version')).toThrow('schemaVersion')
    expect(() => parseReportReferences(data)).toThrow('schemaVersion')
    expect(() => parseReportSnapshot(data)).toThrow('schemaVersion')
    // @ts-expect-error Exercise untyped JavaScript input.
    expect(() => compareReports(legacy, data)).toThrow('schemaVersion')
  },
)

it.each([
  ['files', { files: -1 }],
  ['build.time', { build: { time: '2026-02-29T10:00:00+08:00' } }],
  ['targets', { targets: null }],
  ['targets', { targets: [] }],
  ['sizeAnalysis', { sizeAnalysis: [] }],
  [
    'sizeAnalysis.fileSizes',
    {
      sizeAnalysis: {
        fileSizes: [
          { file: 'a', bytes: 1 },
          { file: 'a', bytes: 2 },
        ],
      },
    },
  ],
  [
    'sizeAnalysis.dependencies',
    {
      sizeAnalysis: {
        dependencies: [
          { name: 'demo', bytes: 1 },
          { name: 'demo', bytes: 2 },
        ],
      },
    },
  ],
  ['sizeAnalysis.duplicateBytes', { sizeAnalysis: { duplicateBytes: -1 } }],
  [
    'sizeAnalysis.recommendations',
    {
      sizeAnalysis: {
        recommendations: [
          {
            kind: 'move-file',
            scope: 'total',
            files: ['x'],
            estimatedBytes: 10,
          },
        ],
      },
    },
  ],
  ['packages', { packages: { '': 1.2 } }],
  [
    'sizeAnalysis.fileSizes.0.bytes',
    { sizeAnalysis: { fileSizes: [{ file: 'app.js', bytes: -2 }] } },
  ],
  ['findings.0.line', { findings: [{ file: 'a', line: 0 }] }],
  ['findings', { findings: undefined }],
])('identifies malformed comparison field %s', (field, invalid) => {
  expect(() => parseReportSnapshot({ ...legacy, ...invalid })).toThrow(field)
})

it('accepts legacy graph data and checks offsets independently of findings', () => {
  const edge = { kind: 'import', from: 'a', to: 'b', offset: 0 }

  expect(parseReportReferences({ references: [edge] })).toStrictEqual([edge])
  expect(() =>
    parseReportReferences({
      schemaVersion: 1,
      references: [{ ...edge, offset: -1 }],
    }),
  ).toThrow('references')
})

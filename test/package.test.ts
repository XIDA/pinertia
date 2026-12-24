// The package as a user gets it: two entries, the right version, and no file that does not belong to it. `npm test` builds it first.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { ROOT } from './files.ts'

const own = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')) as {
  version: string
  exports: object
  dependencies?: object
}

test('two entries give everything, and nothing more', async () => {
  const load = async (name: string): Promise<Record<string, unknown>> => (await import(name)) as Record<string, unknown>
  const entry = await load('pinertia')
  assert.deepEqual(Object.keys(own.exports), ['.', './testing'])
  assert.deepEqual(Object.keys(entry).sort(), [
    'PinertiaError',
    'STEPS_PER_SECOND',
    'behavior',
    'createWorld',
    'limits',
    'version',
  ])
  assert.deepEqual(Object.keys(await load('pinertia/testing')).sort(), ['Watch', 'gapTo', 'insideStep'])
  assert.equal(entry['version'], own.version, 'Fix: write the same version in package.json and in src/base/version.ts.')
  assert.ok(Number.isInteger(entry['behavior']))
})

/** By the shell, because npm is a script on Windows. */
const packed = (): string[] => {
  const told = execFileSync('npm pack --dry-run --json --ignore-scripts', { cwd: ROOT, shell: true, encoding: 'utf8' })
  const [{ files }] = JSON.parse(told) as [{ files: { path: string }[] }]
  return files.map(({ path }) => path)
}

test('the package needs no other one and holds only its own files', () => {
  assert.equal(own.dependencies, undefined)
  const files = packed()
  assert.ok(files.includes('dist/index.js') && files.includes('dist/index.d.ts') && files.includes('LICENSE'))
  const allowed = /^(dist\/.+\.(js|d\.ts)|package\.json|README\.md|LICENSE|CHANGELOG\.md|llms\.txt)$/
  assert.deepEqual(
    files.filter((name) => !allowed.test(name)),
    [],
  )
})

for (const module of [
  { module: 'NodeNext', moduleResolution: 'NodeNext' },
  { module: 'ESNext', moduleResolution: 'bundler' },
])
  test(`a strict TypeScript project finds the types with ${module.moduleResolution}`, () => {
    const folder = mkdtempSync(join(tmpdir(), 'pinertia-user-'))
    try {
      const typesOf = (name: string): string[] => [join(ROOT, `dist/${name}.d.ts`).replaceAll('\\', '/')]
      const paths = { pinertia: typesOf('index'), 'pinertia/testing': typesOf('testing') }
      const compilerOptions = { ...module, target: 'ES2023', strict: true, noEmit: true, types: [], skipLibCheck: false, paths }
      writeFileSync(join(folder, 'package.json'), '{ "type": "module" }')
      writeFileSync(join(folder, 'tsconfig.json'), JSON.stringify({ compilerOptions }))
      writeFileSync(
        join(folder, 'game.ts'),
        "import { createWorld, limits, type Solid, type World } from 'pinertia'\nimport { gapTo, Watch } from 'pinertia/testing'\n" +
          "const post: Solid = { id: 'post', shapes: [{ is: 'wall', path: [[0, 0]], r: 5, from: 0, to: 40 }], bounce: 0.5, grip: 0.2 }\n" +
          'export const world: World = createWorld({ maxBalls: 4 })\nworld.put(post)\nexport const watch = new Watch(world, [post])\n' +
          'export const gap: number = gapTo(post)([0, 0, 0])\nexport const speed: 12 = limits.solidSpeed\n' +
          '// @ts-expect-error: the types are real, and not `any`.\nworld.put({ id: 5 })\n',
      )
      execFileSync('npx tsc --project ' + JSON.stringify(folder), { cwd: ROOT, shell: true, encoding: 'utf8' })
    } catch (error) {
      assert.fail((error as { stdout?: string }).stdout ?? String(error))
    } finally {
      rmSync(folder, { recursive: true, force: true })
    }
  })

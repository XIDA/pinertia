// The version stands in several files. And recordings and saved games belong to one `behavior`: this test says when it must go up.
import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { checksum } from './checksum.ts'
import { ROOT } from './files.ts'
import { behavior, STEPS_PER_SECOND, version } from '../src/index.ts'
import { play, small } from './small-game.ts'

const BEHAVIOR = 2
const CHECKSUM = '0cc54cce'
/** The checksum is that of so many seconds of play. */
const SECONDS = 20

test('the version is the same everywhere, and has a part in the changelog', () => {
  const read = (name: string): string => readFileSync(join(ROOT, name), 'utf8')
  const lock = JSON.parse(read('package-lock.json')) as { version: string; packages: { '': { version: string } } }
  const own = JSON.parse(read('package.json')) as { version: string }
  const inReadme = [...read('README.md').matchAll(/pinertia-(\d[\w.-]*)\.tgz/g)].map(([, number]) => number)
  assert.ok(inReadme.length > 0)
  for (const number of [own.version, lock.version, lock.packages[''].version, ...inReadme])
    assert.equal(number, version, 'Fix: change it only with `npm version`, see CONTRIBUTING.md.')
  assert.match(version, /^\d+\.\d+\.\d+$/)
  assert.ok(read('CHANGELOG.md').includes(`\n## ${version}\n`), `Fix: write "## ${version}" into CHANGELOG.md.`)
})

test('the number of the behavior belongs to its bits', () => {
  const physics = small()
  const numbers: number[] = []
  play(physics, 0, SECONDS * STEPS_PER_SECOND, () => {
    for (const { x, y, z, vx, vy, vz, sx, sy, sz } of physics.balls) numbers.push(x, y, z, vx, vy, vz, sx, sy, sz)
    // Both lists in one order, because the order of the numbers counts.
    const met = [...physics.hits, ...physics.crossings].sort(
      (a, b) => a.after - b.after || (a.solid < b.solid ? -1 : a.solid > b.solid ? 1 : a.ball - b.ball),
    )
    for (const { after, speed, place, away } of met) numbers.push(after, speed, ...place, ...away)
  })
  const now = checksum(numbers)
  assert.equal(behavior, BEHAVIOR, `The behavior changed.\nFix: store ${behavior} and the checksum '${now}' in this file.`)
  assert.equal(
    now,
    CHECKSUM,
    `The engine gives other bits than before, so old recordings are wrong.\nFix: raise \`behavior\` in src/base/version.ts, and store it and the checksum '${now}' in this file.`,
  )
})

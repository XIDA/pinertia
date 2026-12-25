// Recordings and saved games belong to one `behavior`. This test says when it must go up.
import assert from 'node:assert/strict'
import test from 'node:test'
import { checksum } from './checksum.ts'
import { behavior, STEPS_PER_SECOND } from '../src/index.ts'
import { play, small } from './small-game.ts'

const BEHAVIOR = 2
const CHECKSUM = '0cc54cce'
/** The checksum is that of so many seconds of play. */
const SECONDS = 20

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

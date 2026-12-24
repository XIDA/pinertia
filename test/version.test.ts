// Recordings and saved games belong to one `behavior`. This test says when it must go up.
import assert from 'node:assert/strict'
import test from 'node:test'
import { checksum } from './checksum.ts'
import { behavior, STEPS_PER_SECOND } from '../src/index.ts'
import { play, small } from './small-game.ts'

const BEHAVIOR = 2
const CHECKSUM = '73a42db3'
/** The checksum is that of so many seconds of play. */
const SECONDS = 20

test('the number of the behavior belongs to its bits', () => {
  const physics = small()
  const numbers: number[] = []
  play(physics, 0, SECONDS * STEPS_PER_SECOND, () => {
    for (const { x, y, z, vx, vy, vz, sx, sy, sz } of physics.balls) numbers.push(x, y, z, vx, vy, vz, sx, sy, sz)
    for (const { after: at, speed, place, away } of physics.hits) numbers.push(at, speed, ...place, ...away)
  })
  physics.free()
  const now = checksum(numbers)
  assert.equal(behavior, BEHAVIOR, `The behavior changed.\nFix: store ${behavior} and the checksum '${now}' in this file.`)
  assert.equal(
    now,
    CHECKSUM,
    `The engine gives other bits than before, so old recordings are wrong.\nFix: raise \`behavior\` in src/base/version.ts, and store it and the checksum '${now}' in this file.`,
  )
})

// The picture gets simpler only where that helps.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { Pace } from '../src/table/pace.ts'

/** Shows pictures for a minute. `needs` says how long one takes at a level. */
function after(needs: (level: number, second: number) => number): { level: number; changes: number } {
  let changes = 0
  const picture = { level: 0, simplest: 3, setLevel(level: number) { if (level !== this.level) changes++; this.level = level } }
  const pace = new Pace(picture)
  for (let time = 0; time < 60; ) {
    const seconds = needs(picture.level, time)
    pace.add(seconds)
    time += seconds
  }
  return { level: picture.level, changes }
}

test('a fast device always has the best picture', () => assert.deepEqual(after(() => 1 / 60), { level: 0, changes: 0 }))
test('a screen with 30 pictures a second keeps the best picture', () => assert.deepEqual(after(() => 1 / 30), { level: 0, changes: 2 }))
test('a slow device gets the best picture that it can draw in time', () => {
  assert.equal(after((level) => [1 / 20, 1 / 30, 1 / 60, 1 / 60][level]!).level, 2)
  assert.equal(after((level) => [1 / 12, 1 / 15, 1 / 20, 1 / 30][level]!).level, 3)
})
test('a device that was slow only at the start gets the best picture back', () => assert.equal(after((_, second) => (second < 2 ? 1 / 25 : 1 / 60)).level, 0))

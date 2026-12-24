// The law of rubber: a faster ball always leaves faster, and never with more energy than it brought.
import assert from 'node:assert/strict'
import test from 'node:test'
import { shareAt, largestShare, lossOf } from '../src/base/rubber.ts'

const FASTEST = 25

test('every rubber that is allowed keeps the order and gives no energy', () => {
  for (let slow = 1; slow <= 100; slow++)
    for (let fast = slow / 5; fast <= slow; fast += slow / 40) {
      const loss = lossOf({ slow: slow / 100, fast: fast / 100 })
      let last = 0
      for (let speed = 0.1; speed <= FASTEST; speed += 0.3) {
        const share = shareAt(slow / 100, loss, speed)
        assert.ok(share > 0 && share <= slow / 100, `slow ${slow}%, fast ${fast}%, ${speed} m/s: ${share}`)
        assert.ok(share * speed > last, `slow ${slow}%, fast ${fast}%, ${speed} m/s leaves slower than a slower ball`)
        last = share * speed
      }
    }
})

test('a plain number is the same share at each speed, to the last bit', () => {
  for (const bounce of [0, 0.1, 0.35, 0.7, 1])
    for (const speed of [0, 0.3, 1, 7, FASTEST]) {
      assert.equal(shareAt(largestShare(bounce), lossOf(bounce), speed), bounce)
      assert.equal(shareAt(bounce, lossOf({ slow: bounce, fast: bounce }), speed), bounce)
    }
})

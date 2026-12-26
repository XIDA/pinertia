// The size of what a game loads. Every byte is a wait on a slow phone.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { gzipSync } from 'node:zlib'
import { loadedBy } from './files.ts'

/**
 * Bytes after gzip, of all files together, as they are published. A bundler that shortens the names makes it about a quarter smaller. The last 1,500 are
 * for piles of balls that cost nothing in a game with one to six, whose own short ways are worth about 500 bytes, and for wide sensors. Another 900 are
 * for near-movers.ts: with it, 100 balls between 30 flippers need a third of the time. Another 200 keep pressed
 * solids from creeping apart, 500 a ball from getting speed at the corners of a wall or of a bowl, 300 are for faults of a squeeze, of a refused `put`, and of
 * fields that got lost, 300 for solids that stand still: a step does not look at them, so one ball among 440 moving solids costs a third. Another 300 are
 * for the push of a flipper that ends where the ball rolls over its edge, and 60 brake no ball that a push holds. Another 1,100 are the hops of
 * hops.ts: a ball that follows a curve on a table, in a narrow channel, or beside another ball is not heard as a hit. The last 400 let a ball fall from the moment in which it rolls off an edge.
 */
const MOST_BYTES = 100_200

test(`all files of the main entry are smaller than ${MOST_BYTES} bytes`, () => {
  const files = [...loadedBy('dist/index.js').values()]
  assert.ok(!files.some(({ name }) => name.includes('testing')), 'the help for tests is not in the main entry')
  assert.ok(!files.some(({ name }) => name.includes('play')), 'what helps to draw is not in the main entry')
  const size = gzipSync(files.map(({ text }) => text).join('\n')).length
  assert.ok(size > 1000, 'the files were found')
  assert.ok(
    size <= MOST_BYTES,
    `It has ${size} bytes.\nFix: make it smaller. Only raise the number for something that games need.`,
  )
})

/** Of `pinertia/play` alone, beside the main entry. The last 50 take back the time of a call that failed. */
const MOST_OF_PLAY = 1_750

test(`the entry for a game that draws adds less than ${MOST_OF_PLAY} bytes`, () => {
  const main = loadedBy('dist/index.js')
  const own = [...loadedBy('dist/play.js').values()].filter(({ name }) => !main.has(name))
  const size = gzipSync(own.map(({ text }) => text).join('\n')).length
  assert.ok(size > 500 && size <= MOST_OF_PLAY, `It has ${size} bytes.`)
})

// The size of what a game loads. Every byte is a wait on a slow phone.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { gzipSync } from 'node:zlib'
import { loadedBy } from './files.ts'

/**
 * Bytes after gzip, of all files together, as they are published. A bundler that shortens the names makes it about a quarter smaller. The last 1,500 are for
 * piles of balls that cost nothing in a game with one to six, whose own short ways are worth about 500 bytes, and for wide sensors. Another 900 are for
 * near-movers.ts: with it, 100 balls between 30 flippers need a third of the time. Another 200 keep pressed solids from creeping apart. Another 1,300 are for
 * a filled `block` with dents, which no ball and no pushed solid gets into: without it, a game builds such a body from walls, and a ball that starts inside
 * is caught there. Another 500 keep a ball from getting speed at the corners of a wall or of a bowl, and 300 are for faults of a squeeze, of a refused `put`,
 * and of fields that got lost. Another 4,900 are for the 2D world, and a bundler that shortens the names makes 3,150 of them: calls that take and give two numbers,
 * errors that never speak of a height, and layers. Without it, each game with a view from above or from the side writes heights that mean nothing.
 * Another 250 let a ball that changes its layer go on along what is on both, where a bend would hear a hit. Another 300 are for `drag` and `events`: air as a
 * `force` costs a step most of its time, and a game that sorts the lists by itself counts what comes after a hole. Another 300 are for solids that stand still: a
 * step does not look at them, so one ball among 440 moving solids costs a third. Another 100 keep a ball that grows between upright walls beside
 * them, and name all missing fields at once. Another 300 halve a step of 100 balls on a disc that turns, because they look at it again only when its speed changed,
 * and make `ahead` and `ball` quick. The last 850 are for the rows and the contacts of balls: with them, 100 balls that roll and hit each other take about a
 * fifth less time, 400 about half, and 1,000 about 60% less. Another 300 are for the push of a flipper that ends where the ball rolls over its edge, and 60
 * brake no ball that a push holds. Another 1,100 are the hops of hops.ts: a ball that follows a curve on a table, in a narrow channel, or beside another ball is
 * not heard as a hit. Another 2,100 let a ball fall from the moment in which it rolls off an edge: 400 for floors and roads, and the rest for walls, arcs,
 * blocks, flippers, and what moves. Without them, it lands up to 10 mm beside a throw. Another 250 are for the boxes of what
 * moves: without them, one sensor that turns makes each ball ask all sensors in each step. The last 500 are for a tight box around each mover, see tighten() in
 * near-movers.ts: of seven movers beside a ball, it asks the parts of one. Another 130 make `carry` twice as fast, and 160 are for errors
 * that name the right way out of a layer in 3D and of a gravity with two numbers.
 * Another 100 make the steps cheaper in which a ball hits something or leaves an edge: 2% of the time of one ball.
 * Another 240 keep a ball in a gap that is a hair too narrow from being thrown out.
 * Another 550 are the door for `crowds`: the option with its check, the save that says it, and the places in a step that ask for them. Nothing of the crowds themselves
 * is in here. Another 850 let what closes fast bounce before it is solved together: without it, one solve took up to three quarters of the energy of a ball that hits a
 * pile. Another 500 let a ball roll off one that is jammed, as where friction locks it in a wedge: without them, it hangs there for ever.
 * Another 100 are for the boxes of movers in a save, without which a loaded game could go another way, and for loops that a broken save made endless.
 * Another 50 leave out a press that changes nothing: without them, the key repeat of a keyboard changes a game.
 * Another 250 part by place what a crowd has left in each other: a speed for it would be energy from nothing.
 * Another 300 give the places of balls that are gone back: without them, six balls take up to 4.4 ms a step for ever after a flood of 1,000.
 * Another 100 ask only the parts near a ball what it is in: without them, balls at rest that a crowd has left in each other ask every wall in each step.
 * The seven changes in 0.18, including the fixes for retained pairs, add 702 bytes to the 114,246 measured in 0.17.4.
 * Allow the same 200 bytes for variation in compression across builds, on top of the measured 114,948.
 * Another 346 keep two presses in order that are planned for one moment: without them, a flipper can stay up.
 * Another 598 let a gate start again when what jammed it is gone: without them, 114 of 3,600 random gates with a lot of grip hardly move any more.
 * Less code in many other places takes more away than all of this needs: 115,100 measured, and 5 for the compression of another build.
 */
const MOST_BYTES = 115_105

test(`all files of the main entry are smaller than ${MOST_BYTES} bytes`, () => {
  const files = [...loadedBy('dist/index.js').values()]
  assert.ok(!files.some(({ name }) => name.includes('testing')), 'the help for tests is not in the main entry')
  assert.ok(!files.some(({ name }) => /play|debug/.test(name)), 'what helps to draw is not in the main entry')
  const size = gzipSync(files.map(({ text }) => text).join('\n')).length
  assert.ok(size > 1000, 'the files were found')
  assert.ok(
    size <= MOST_BYTES,
    `It has ${size} bytes.\nFix: make it smaller. Only raise the number for something that games need.`,
  )
})

/** Of `pinertia/play` alone, beside the main entry. The last 100 are for a 2D world, whose balls turn by one angle, and 50 take back the time of a call that failed. */
const MOST_OF_PLAY = 1_850

test(`the entry for a game that draws adds less than ${MOST_OF_PLAY} bytes`, () => {
  const main = loadedBy('dist/index.js')
  const own = [...loadedBy('dist/play.js').values()].filter(({ name }) => !main.has(name))
  const size = gzipSync(own.map(({ text }) => text).join('\n')).length
  assert.ok(size > 500 && size <= MOST_OF_PLAY, `It has ${size} bytes.`)
})

/** Of `pinertia/crowds` alone, beside the main entry. Most games never load it. The last 130 let a member fall from the edge on, and another 120 keep two crowds from flying through each other. */
const MOST_OF_CROWDS = 10_950

test(`the entry for large piles adds less than ${MOST_OF_CROWDS} bytes`, () => {
  const main = loadedBy('dist/index.js')
  assert.ok(![...main.keys()].some((name) => name.includes('crowd')), 'the main entry holds nothing of it')
  const own = [...loadedBy('dist/crowds.js').values()].filter(({ name }) => !main.has(name))
  const size = gzipSync(own.map(({ text }) => text).join('\n')).length
  assert.ok(size > 500 && size <= MOST_OF_CROWDS, `It has ${size} bytes.`)
})

/**
 * Of `pinertia/debug` alone, beside the main entry. A bundler that shortens the names makes 4,500 of them. About 520 are for leaving almost no garbage, 500 for hits
 * that no picture would show, 550 for contacts, 250 of them for those that the engine has not in its list yet, 250 for axes with their stops, 200 for balls that turn, and 150 for the sentence about files of two versions.
 * Drawing centered posts adds 10 gzip bytes, from 5,918 to 5,928. The 5,980-byte budget leaves 52 bytes for compression variation.
 */
const MOST_OF_DEBUG = 5_980

test(`the entry that shows what the engine knows adds less than ${MOST_OF_DEBUG} bytes, and nothing of \`Play\``, () => {
  const main = loadedBy('dist/index.js')
  const all = [...loadedBy('dist/debug.js').values()]
  assert.ok(!all.some(({ name }) => name.includes('play')))
  const own = all.filter(({ name }) => !main.has(name))
  assert.deepEqual(own.map(({ name }) => name), ['dist/debug.js']) // prettier-ignore
  const size = gzipSync(own.map(({ text }) => text).join('\n')).length
  assert.ok(size > 500 && size <= MOST_OF_DEBUG, `It has ${size} bytes.`)
})

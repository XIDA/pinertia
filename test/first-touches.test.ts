// The first touches of balls that fall on a pile are told, with crowds and without. No way can promise it for each of them: two hits a few microseconds apart may
// change their order, and then the balls behind them go other ways. So one game proves nothing, and the share of many games counts. LONG=1 plays 48 of each.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { crowds } from '../src/crowds.ts'
import * as now from '../src/index.ts'
import type { World } from '../src/index.ts'
import { takeOver } from './crowd-scenes.ts'
import { BALLS, box, exact } from './exact-piles.ts'
import { judge, lies, lost, touchesOf, touchingNow, type Touch } from './touch-judge.ts'

const SEEDS = process.env['LONG'] ? 24 : 2
const SIZES = [[12.5], [9, 13, 18, 23, 28]]
/** The game hears nothing below 0.05 m/s, and the speeds of both ways differ a little. */
const HEARD = 0.1
/** Such a hit is loud, and a crowd that takes its hits in a wrong order loses most of these. */
const FAST = 0.2
/** Such a hit is heard and seen. So if it came about, it must be told, at the latest in the next step. */
const HARD = 0.5

interface Count {
  /** Touches that the exact way tells, faster than HEARD. */
  all: number
  /** Of these, the ones that are not told in their step: they come later, or never, or the two touch and nobody hears it. */
  late: number
  /** The same two for those that are faster than FAST. */
  allFast: number
  lateFast: number
  /** Of these, the ones that came about, and nobody hears it. */
  silent: number
  /** Those faster than HARD where the step ended just before the touch, so the next step had to tell it. */
  due: number
  /** Silent ones that are faster than HARD, also those that come one step later. */
  readonly hard: string[]
}
/** Before the judge sees a step of the own way, a test may put a fault into it. */
type Fault = (world: World, step: number) => Pick<World, 'balls' | 'hits' | 'ballHits'>

function play(
  count: Count,
  seed: number,
  sizes: readonly number[],
  options: now.WorldOptions,
  spoil: Fault = (world) => world,
  steps = 60 * BALLS + 240,
): void {
  const [world, drop] = box(now, seed, sizes, options)
  const [other] = box(exact, seed, sizes, { crowds: undefined })
  let due: Touch[] = []
  let open: Touch[] = []
  for (let step = 0; step < steps; step++) {
    drop(step)
    const old = new Set(touchingNow(world).map(({ who }) => who))
    // Both play each step from the same state.
    takeOver(other, world.save(), false)
    world.step()
    other.step()
    const seen = spoil(world, step)
    const own = new Set(touchesOf(seen).map(({ who }) => who))
    const tell = (what: string, { who, speed }: Touch): number =>
      count.hard.push(`${what}: ${who} with ${speed} m/s in step ${step} of seed ${seed}`)
    for (const touch of lost(seen, due)) tell('not told after the step that ended just before it', touch)
    for (const touch of open) if (!own.has(touch.who) && lies(seen, touch)) tell('silent one step later', touch)
    due = []
    open = []
    for (const touch of touchesOf(other)) {
      const { who, speed } = touch
      if (old.has(who) || speed < HEARD) continue
      old.add(who)
      count.all++
      if (speed > FAST) count.allFast++
      if (own.has(who)) continue
      count.late++
      if (speed > FAST) count.lateFast++
      const became = judge(seen, other, touch)
      if (became === 'silent') count.silent++
      if (speed <= HARD) continue
      if (became === 'silent') tell('silent', touch)
      else if (became === 'other') open.push(touch)
      else due.push(...became.due)
      if (typeof became === 'object') count.due++
    }
  }
}

/**
 * The shares that are lost in 48 games. No touch faster than HARD was silent. With a crowd that takes its hits from left to right and not in the order of time,
 * 43 of 9,495 fast ones are late, and LONG=1 fails. A few games do not show that fault, but the shots in crowd.test.ts do.
 */
const LOST = {
  'without crowds': { late: 65 / 14_264, lateFast: 19 / 9357, silent: 19 / 14_264 },
  'with crowds': { late: 85 / 14_326, lateFast: 23 / 9531, silent: 19 / 14_326 },
}
/**
 * So many may come by chance if this share is usual: some times the spread of such a count. So more games make the limit tighter. The few games of the short run need
 * more room, because one unlucky moment loses several touches at once: 15 of 1,256 in one version that loses 81 of 14,196 in all.
 */
const SPREADS = process.env['LONG'] ? 2.5 : 3.5
const most = (share: number, all: number): number => share * all + SPREADS * Math.sqrt(share * all)

const nothing = (): Count => ({ all: 0, late: 0, allFast: 0, lateFast: 0, silent: 0, due: 0, hard: [] })

test('a hit that is not told is found', () => {
  for (const isLost of [({ who }: Touch): boolean => who.endsWith('box'), ({ who }: Touch): boolean => !who.endsWith('box')]) {
    const [right, wrong] = [nothing(), nothing()]
    play(right, 100, SIZES[0]!, {}, undefined, 900)
    let swallowed = 0
    const spoil: Fault = ({ balls, hits, ballHits }) => {
      const keeps = (touch: Touch): boolean => !(isLost(touch) && touch.speed > HARD && ++swallowed % 5 === 0)
      return {
        balls,
        hits: hits.filter((hit) => keeps(touchesOf({ hits: [hit], ballHits: [] })[0]!)),
        ballHits: ballHits.filter((hit) => keeps(touchesOf({ hits: [], ballHits: [hit] })[0]!)),
      }
    }
    play(wrong, 100, SIZES[0]!, {}, spoil, 900)
    assert.deepEqual(right.hard, [])
    assert.ok(wrong.hard.length > 0, `${swallowed} hits, and nobody misses one of five`)
  }
})

for (const [name, usual] of Object.entries(LOST))
  test(`first touches of balls that fall on a pile are told, ${name}`, () => {
    const count = nothing()
    for (let seed = 100; seed < 100 + SEEDS; seed++)
      for (const sizes of SIZES) play(count, seed, sizes, { crowds: name === 'with crowds' ? crowds : undefined })
    const { all, late, allFast, lateFast, silent, hard } = count
    assert.ok(all > 500 * SEEDS, `only ${all} first touches`)
    assert.deepEqual(hard, [], 'these are fast, and nobody hears them')
    assert.ok(late <= most(usual.late, all), `${late} of ${all} are not told in their step`)
    assert.ok(lateFast <= most(usual.lateFast, allFast), `${lateFast} of ${allFast} fast ones are not told in their step`)
    assert.ok(silent <= most(usual.silent, all), `${silent} of ${all} came about, and nobody hears them`)
  })

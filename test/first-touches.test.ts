// The first touches of balls that fall on a pile are told, with crowds and without. No way can promise it for each of them: two hits a few microseconds apart may
// change their order, and then the balls behind them go other ways. So one game proves nothing, and the share of many games counts. LONG=1 plays 48 of each.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { crowds } from '../src/crowds.ts'
import * as now from '../src/index.ts'
import type { World } from '../src/index.ts'
import { takeOver } from './crowd-scenes.ts'
import { BALLS, box, exact, WIDE } from './exact-piles.ts'

const SEEDS = process.env['LONG'] ? 24 : 2
const SIZES = [[12.5], [9, 13, 18, 23, 28]]
/** The game hears nothing below 0.05 m/s, and the speeds of both ways differ a little. */
const HEARD = 0.1
/** Such a hit is loud, and a crowd that takes its hits in a wrong order loses most of these. */
const FAST = 0.2
/** Such a hit is heard and seen. So if it came about, it must be told, at the latest in the next step. */
const HARD = 0.5

type Touch = readonly [name: string, speed: number]
const touchesOf = (world: World): Touch[] => [
  ...world.ballHits.map(({ ball, other, speed }): Touch => [`${Math.min(ball, other)}+${Math.max(ball, other)}`, speed]),
  ...world.hits.map(({ ball, speed }): Touch => [`${ball}+box`, speed]),
]
/** These touch already, so their next hit is no first touch: it only passes on what others do. */
function touching({ balls }: World): Set<string> {
  const found = new Set<string>()
  for (const a of balls) {
    if (Math.min(a.x, WIDE - a.x, a.y) - a.radius < 2.02) found.add(`${a.id}+box`)
    for (const b of balls)
      if (a.id < b.id && Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z) - a.radius - b.radius < 0.02) found.add(`${a.id}+${b.id}`)
  }
  return found
}
/** Do these two touch now, and come no closer? */
function lies(world: World, who: string): boolean {
  if (!touching(world).has(who)) return false
  const [a, b] = who.split('+').map((id) => world.balls.find((ball) => ball.id === Number(id)))
  if (!a || !b) return true
  const [x, y] = [b.x - a.x, b.y - a.y]
  return ((b.vx - a.vx) * x + (b.vy - a.vy) * y) / Math.hypot(x, y) > -0.05
}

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
  /** Silent ones that are faster than HARD, also those that come one step later. */
  readonly hard: string[]
}
function play(count: Count, seed: number, sizes: readonly number[], options: now.WorldOptions): void {
  const [world, drop] = box(now, seed, sizes, options)
  const [other] = box(exact, seed, sizes, { crowds: undefined })
  let open: Touch[] = []
  for (let step = 0; step < 60 * BALLS + 240; step++) {
    drop(step)
    const old = touching(world)
    // Both play each step from the same state.
    takeOver(other, world.save(), false)
    world.step()
    other.step()
    const own = new Set(touchesOf(world).map(([who]) => who))
    const isSilent = ([who]: Touch): boolean => !own.has(who) && lies(world, who)
    const tell = ([who, speed]: Touch): number => count.hard.push(`${who} with ${speed} m/s in step ${step} of seed ${seed}`)
    open.filter(isSilent).forEach(tell)
    open = []
    for (const touch of touchesOf(other)) {
      const [who, speed] = touch
      if (old.has(who) || speed < HEARD) continue
      old.add(who)
      count.all++
      if (speed > FAST) count.allFast++
      if (own.has(who)) continue
      count.late++
      if (speed > FAST) count.lateFast++
      if (isSilent(touch)) {
        count.silent++
        if (speed > HARD) tell(touch)
      } else if (speed > HARD) open.push(touch)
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

for (const [name, usual] of Object.entries(LOST))
  test(`first touches of balls that fall on a pile are told, ${name}`, () => {
    const count: Count = { all: 0, late: 0, allFast: 0, lateFast: 0, silent: 0, hard: [] }
    for (let seed = 100; seed < 100 + SEEDS; seed++)
      for (const sizes of SIZES) play(count, seed, sizes, { crowds: name === 'with crowds' ? crowds : undefined })
    const { all, late, allFast, lateFast, silent, hard } = count
    assert.ok(all > 500 * SEEDS, `only ${all} first touches`)
    assert.deepEqual(hard, [], 'these are fast, and nobody hears them')
    assert.ok(late <= most(usual.late, all), `${late} of ${all} are not told in their step`)
    assert.ok(lateFast <= most(usual.lateFast, allFast), `${lateFast} of ${allFast} fast ones are not told in their step`)
    assert.ok(silent <= most(usual.silent, all), `${silent} of ${all} came about, and nobody hears them`)
  })

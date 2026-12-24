// Pushed solids of any weight, with many corners, and with sharp ones: nothing is ever inside of anything, and all contacts are solved.
// LONG=1 plays more rooms.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { Mm, Solid } from '../src/index.ts'
import { box, LEVEL, MANY, pushed, randomOutline, round } from './pushed-shapes.ts'
import { dice, floor, open, R, solid, state, wall } from './support.ts'
import { WatchPushed } from './watch-pushed.ts'

const ROOM = box(-150, -150, 150, 150)
const WITHIN = box(-144, -144, 144, 144)

interface Kind {
  readonly weights?: readonly number[]
  readonly corners?: number
  readonly r?: Mm
  /** Five, if it does not say so. The judge of this test looks at each corner of two solids, so many corners need fewer solids. */
  readonly solids?: number
  readonly rooms: number
}
const KINDS: Record<string, Kind> = {
  'weights from 0.05 to 50': { weights: [0.05, 1, 50], rooms: 6 },
  'weights from 0.001 to 1000': { weights: [0.001, 1, 1000], rooms: 6 },
  '16 corners': { corners: 16, solids: 3, rooms: 3 },
  '32 corners': { corners: 32, solids: 2, rooms: 3 },
  '100 corners': { corners: 100, solids: 1, rooms: 2 },
  'corners with a radius of 0.5 mm': { r: 0.5, rooms: 6 },
  'corners with a radius of 0.05 mm': { r: 0.05, rooms: 6 },
}

/** Half a second in a room with five balls. Says what was inside of something. */
function play({ weights = [0.2, 1, 10], corners, r, solids: most = 5 }: Kind, seed: number): string | undefined {
  const d = dice(seed)
  const solids: Solid[] = [floor(), solid('room', wall([...ROOM, ROOM[0]!], 5, 0, 80))]
  const physics = open(solids, LEVEL, 5)
  for (let i = 0; solids.length < 2 + most && i < 200; i++) {
    const drawn = corners ? { corners: round(corners, d.between(12, 40), d.between(0, 6)), r: 2 } : randomOutline(d)
    const it = pushed(`p${i}`, [d.between(-100, 100), d.between(-100, 100)], drawn.corners, {
      r: drawn.corners.length > 1 ? (r ?? drawn.r) : drawn.r,
      weight: d.pick(weights),
      brake: d.pick([0, 0.05]),
      within: WITHIN,
      more: { bounce: d.next(), grip: d.pick([0, 0.2]) },
    })
    try {
      physics.put(it)
      solids.push(it)
      physics.push(it.id, [d.between(-5, 5), d.between(-5, 5), 0])
    } catch (error) {
      assert.match(String(error), /inside of/)
    }
  }
  for (let i = 0; physics.balls.length < 5 && i < 200; i++) {
    const at = [d.between(-130, 130), d.between(-130, 130), R] as const
    if (physics.isFree(at, R)) physics.add(state(at, [d.between(-5, 5), d.between(-5, 5), 0]))
  }
  const watch = new WatchPushed(physics, solids)
  for (let step = 0; step < 120; step++) {
    const fault = watch.step()
    if (fault) return `step ${step}: ${fault}`
  }
  return undefined
}

for (const [name, kind] of Object.entries(KINDS)) {
  test(`${name}: nothing is ever inside of anything`, () => {
    for (let seed = 0; seed < kind.rooms * MANY; seed++) assert.equal(play(kind, 3000 + seed), undefined, `seed ${3000 + seed}`)
  })
}

test('a gear with 200 corners takes a push like a circle', () => {
  const speeds = []
  for (const [corners, r] of [
    [round(200, 30), 0.05],
    [[[0, 0]], 30],
  ] as const) {
    // prettier-ignore
    const physics = open([pushed('it', [0, 0], corners, { r, more: { bounce: 1, grip: 0 } })])
    physics.add(state([-60, 0, 20], [2, 0, 0]))
    for (let step = 0; step < 20; step++) physics.step()
    speeds.push(physics.where('it').velocity[0])
  }
  assert.ok(speeds[1]! > 1.9 && Math.abs(speeds[0]! - speeds[1]!) < 0.02, speeds.join(', '))
})

// A full room for speed: 32 balls, two flippers that never rest, and up to 10 pushed solids. Run it to see the times:
// node test/speed-scene.ts [steps]
import { pathToFileURL } from 'node:url'
import type { World, Solid, XYZ } from '../src/index.ts'
import { box, pushed, randomOutline } from './pushed-shapes.ts'
import { dice, flipper, floor, open, post, R, SLOPE, solid, state, wall } from './support.ts'

const BALLS = 32
const WITHIN = box(-235, 15, 235, 985)

export function fullRoom(shapes: number, balls = BALLS, seed = 1): World {
  const d = dice(seed)
  const solids: Solid[] = [
    floor(-300, -50, 300, 1050),
    solid('room', wall([...box(-250, 0, 250, 1000), [-250, 0]], 5, 0, 80), { bounce: 0.6 }),
    flipper('left', -100, 150, 1),
    flipper('right', 100, 150, -1),
    ...[-160, 0, 160].map((x, i) => solid(`post${i}`, post(x, 700, 25), { bounce: 0.9 })),
  ]
  const physics = open(solids, SLOPE, BALLS)
  const placed = (count: number, put: () => void): void => {
    for (let i = 0, tries = 0; i < count; tries++) {
      if (tries > 5000) throw new Error('There is no more room.')
      try {
        put()
        i++
      } catch {
        // Something is there. Try another place.
      }
    }
  }
  let next = 0
  placed(shapes, () => {
    const { corners, r } = randomOutline(d)
    physics.put(
      pushed(`p${next}`, [d.between(-200, 200), d.between(300, 950)], corners, { r, weight: 2, brake: 0.03, within: WITHIN }),
    )
    next++
  })
  placed(balls, () => {
    const at: XYZ = [d.between(-220, 220), d.between(200, 970), R]
    if (!physics.isFree(at, R)) throw new Error('A ball is not free there.')
    physics.add(state(at, [d.between(-2, 2), d.between(-2, 2), 0]))
  })
  return physics
}

export interface Times {
  /** Milliseconds for one step of 1/240 s. */
  readonly middle: number
  readonly mean: number
  /** One step of a hundred takes longer. */
  readonly slow: number
  readonly most: number
}

/** Plays with both flippers. Every half second, all balls get a push, so that nothing comes to rest. */
function play(physics: World, steps: number, times: number[]): void {
  const d = dice(1)
  for (let k = 0; k < steps; k++) {
    if (k % 48 === 0) for (const side of ['left', 'right']) physics.power(side, k % 96 === 0)
    if (k % 120 === 0) for (const { id } of physics.balls) physics.push(id, [d.between(-2, 2), d.between(0, 4), 0])
    const start = performance.now()
    physics.step()
    times[k] = Math.min(times[k] ?? Infinity, performance.now() - start)
  }
}

/** The same steps again and again, and the shortest time of each one counts: other work of the computer only makes it longer. */
export function timesOf(shapes: number, balls: number, steps: number, repeats = 4): Times {
  const times: number[] = []
  for (let i = 0; i < repeats; i++) play(fullRoom(shapes, balls), steps, times)
  const sorted = times.toSorted((a, b) => a - b)
  const at = (share: number): number => sorted[Math.floor(share * (steps - 1))]!
  return { middle: at(0.5), slow: at(0.99), most: at(1), mean: times.reduce((sum, time) => sum + time, 0) / steps }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const steps = Number(process.argv[2] ?? 1200)
  for (const [balls, shapes] of [
    [1, 0],
    [6, 0],
    [6, 5],
    [6, 10],
    [32, 0],
    [32, 5],
    [32, 10],
  ] as const) {
    // prettier-ignore
    const { middle, mean, slow, most } = timesOf(shapes, balls, steps)
    const numbers = [middle, mean, slow, most].map((time) => time.toFixed(3))
    console.log(
      `${balls} balls, ${shapes} shapes: middle ${numbers[0]} ms, mean ${numbers[1]}, 1 of 100 above ${numbers[2]}, longest ${numbers[3]}`,
    )
  }
}

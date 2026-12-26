// What do many balls cost in 2D? The same room with the same balls in 3D on a floor, in 2D from above, and in 2D from the side. docs/many-balls.md quotes what this prints.
// node bench/many-2d.ts [number of balls, ...]
import { createWorld, type World, type World2D, type XY } from '../src/index.ts'
import { box } from '../test/pushed-shapes.ts'
import { dice, R } from '../test/support.ts'
import { at, timeOf } from './play.ts'

const COUNTS = process.argv.slice(2).map(Number)
/** All balls get a push so often, in steps, so that they never come to rest. */
const [EVERY, SPEED] = [60, 1]
const [BEFORE, STEPS] = [120, 240]
/** Each game is the same each time. So the shortest time of each step counts: other work of the computer only makes it longer. */
const PLAYS = 4
/** Milliseconds. One that takes longer plays only twice. */
const LONG = 8000

type View = 'floor' | 'above' | 'side'
const VIEWS: readonly View[] = ['floor', 'above', 'side']
/** From the side, all balls fall on one pile, and a step of 1,000 would take seconds. */
const MOST_IN_PILE = 300

function build(view: View, balls: number): World | World2D {
  // The room grows with the balls, so each ball always has as much of it.
  const side = 65 * Math.ceil(Math.sqrt(balls)) + 40
  const path: XY[] = [...box(0, 0, side, side), [0, 0]]
  const d = dice(1)
  const places = Array.from({ length: balls }, (_, i): XY => {
    const across = Math.ceil(Math.sqrt(balls))
    return [52 + 65 * (i % across) + d.between(-18, 18), 52 + 65 * Math.floor(i / across) + d.between(-18, 18)]
  })
  if (view === 'floor') {
    const world = createWorld()
    const outline = box(-20, -20, side + 20, side + 20)
    world.put({ id: 'floor', shapes: [{ is: 'floor', z: 0, outline }], bounce: 0.3, grip: 0.3 })
    world.put({ id: 'room', shapes: [{ is: 'wall', path, thick: 10, top: 60 }], bounce: 0.8, grip: 0.3 })
    for (const [x, y] of places) world.add({ at: [x, y, R] })
    return world
  }
  const world = createWorld({ is2D: true, gravity: [0, view === 'side' ? -9.81 : 0] })
  world.put({ id: 'room', shapes: [{ is: 'wall', path, thick: 10 }], bounce: 0.8, grip: 0.3 })
  for (const place of places) world.add({ at: place })
  return world
}

function stir(world: World | World2D, step: number): void {
  if (step % EVERY !== 0) return
  const d = dice(step + 1000)
  for (const { id } of world.balls) {
    const [x, y] = [d.between(-SPEED, SPEED), d.between(-SPEED, SPEED)]
    if (world.is2D) world.push(id, [x, y])
    else world.push(id, [x, y, 0])
  }
}

function measure(view: View, balls: number): string {
  if (view === 'side' && balls > MOST_IN_PILE) return 'not measured'
  const world = build(view, balls)
  for (let step = 0; step < BEFORE; step++) {
    stir(world, step)
    world.step()
  }
  const saved = world.save()
  const times: number[] = []
  let end = ''
  const start = performance.now()
  for (let play = 0; play < PLAYS && (play < 2 || performance.now() - start < LONG); play++) {
    world.load(saved)
    for (let step = 0; step < STEPS; step++) {
      stir(world, step)
      const time = 1000 * timeOf(() => world.step())
      times[step] = Math.min(times[step] ?? Infinity, time)
    }
    const now = JSON.stringify(world.balls)
    if (end && end !== now) throw new Error(`${view} with ${balls} balls plays another game each time.`)
    end = now
  }
  const mean = times.reduce((sum, time) => sum + time, 0) / STEPS
  const text = (time: number): string => time.toFixed(time < 100 ? 1 : 0)
  return `${text(mean)} (${text(at(times, 0.99))})`
}

console.log('Microseconds for one step: the mean, and in brackets the slowest of 100.')
console.log(`${'balls'.padEnd(8)}${VIEWS.map((view) => view.padStart(18)).join('')}`)
for (const balls of COUNTS.length > 0 ? COUNTS : [1, 6, 40, 100, 300, 1000])
  console.log(`${String(balls).padEnd(8)}${VIEWS.map((view) => measure(view, balls).padStart(18)).join('')}`)

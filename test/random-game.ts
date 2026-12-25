// One random game for two worlds, which must give the same bits. A step takes everything that a game can call.
import { isDeepStrictEqual } from 'node:util'
import {
  lineOf,
  type Motion,
  type NewBall,
  type Sensor,
  type Shape,
  type Solid,
  type World,
  type XY,
  type XYZ,
} from '../src/index.ts'
import { box, pushed, randomOutline } from './pushed-shapes.ts'
import { dice, flipper, floor, sensor, solid, wall } from './support.ts'

const STEPS = 300
const HALF = 260
type Dice = ReturnType<typeof dice>

/** Every third game has round numbers. Then balls lie on edges, hit two things at once, and stand still, and `Math.round` gives many a -0. */
function diceOf(seed: number): Dice {
  const d = dice(seed)
  if (seed % 3 !== 0) return d
  const between = (low: number, high: number): number => {
    const unit = high - low > 50 ? 20 : 1
    return Math.round(d.between(low, high) / unit) * unit
  }
  return { ...d, between }
}

/** A road that bends up or down, or a floor that leans. */
function randomBend(d: Dice, at: XY): Shape {
  const up = d.pick([360, 180, 60, -60])
  // A loop must come down beside its start.
  const bend = { up, radius: d.pick([30, 60, 100]), shift: up === 360 ? 50 : d.pick([0, 50]) }
  const pieces = [{ go: 40 }, bend, { go: 30, width: 60 }]
  const [x, y] = [at[0] + 90, at[1] + 90]
  return d.pick<Shape>([
    { is: 'road', at: [...at, 0], angle: d.between(0, 360), width: 45, side: d.pick([0, 20]), pieces },
    { is: 'floor', outline: [[...at, 0], [x, at[1], 0], [x, y, 30], [at[0], y, 30]] }, // prettier-ignore
  ])
}

function randomSolid(d: Dice, id: string, hasBends: boolean, hasSpinners: boolean): Solid | Sensor {
  const at: XY = [d.between(-HALF, HALF), d.between(-HALF, HALF)]
  if (hasBends && d.next() < 0.3) return solid(id, randomBend(d, at), { bounce: d.pick([0, 0.5]), grip: d.pick([0, 0.2, 0.8]) })
  const near = (): XY => [at[0] + d.between(-70, 70), at[1] + d.between(-70, 70)]
  const shapes: Shape[] = [
    { is: 'wall', path: [at], thick: 2 * d.between(3, 30), bottom: 0, top: 50 },
    { is: 'wall', path: [at, near()], thick: 2 * d.between(1, 9), bottom: 0, top: 50 },
    { is: 'wall', path: [at, near(), near()], thick: 2 * d.between(1, 9), bottom: d.pick([0, 5]), top: 45 },
    {
      is: 'arc',
      at,
      radius: d.between(20, 120),
      start: d.between(0, 360),
      sweep: d.pick([90, 200, 360]),
      thick: 6,
      bottom: 0,
      top: 50,
    },
    { is: 'road', path: [[...at, 0], [...near(), 30], [at[0] + 130, at[1] + 130, 40]], width: 45, side: 20 }, // prettier-ignore
  ]
  const answer = d.pick([0.5, 2, 'pass', 'bounce'] as const)
  const more: Partial<Solid> = {
    bounce: d.pick([0, 0.5, 0.9, { slow: 0.8, fast: 0.4 }]),
    grip: d.pick([0, 0.2, 0.8]),
    brake: d.pick([0, 0, 0.05]),
    ...(d.next() < 0.3 && { decide: ({ away }) => (away[0] > 0 ? answer : 'bounce') }),
  }
  const kinds = ['still', 'still', 'still', 'turn', 'slide', 'carried', 'hinge', 'sensor', 'pushed']
  const kind = d.pick(hasSpinners ? [...kinds, 'spinner'] : kinds)
  const middle: XYZ = [...at, 0]
  if (kind === 'pushed') {
    const { corners, r } = randomOutline(d)
    const options = { r, weight: d.pick([0.3, 1, 5]), brake: d.pick([0, 0.05]), within: box(-HALF, -HALF, HALF, HALF), more }
    return pushed(id, [at[0] * 0.7, at[1] * 0.7], corners, options)
  }
  if (kind === 'still') return solid(id, d.pick(shapes), more)
  if (kind === 'sensor') return sensor(id, d.pick(shapes))
  if (kind === 'carried') return solid(id, d.pick(shapes.slice(0, 3)), { ...more, motion: { is: 'carried', at: middle } })
  const motions: Record<string, Motion> = {
    turn: { is: 'turn', at: middle, axis: d.pick<XYZ>([[0, 0, 1], [1, 0, 0]]) }, // prettier-ignore
    slide: { is: 'slide', along: d.pick<XYZ>([[0, 0, 1], [1, 0, 0]]) }, // prettier-ignore
    hinge: { is: 'hinge', at: middle, stops: [-40, 40], tipWeight: 0.2, ...(d.next() < 0.5 && { tipSpeed: { up: 9, down: 3 } }) },
    spinner: { is: 'hinge', at: middle, tipWeight: 0.1, tipBrake: d.pick([0.05, 0.3]), ...d.pick([{}, { axis: [1, 0, 0] }, { axis: [1, 0, 0], hang: 0.6 }] as const) }, // prettier-ignore
  }
  return solid(id, d.pick(shapes.slice(0, 3)), { ...more, motion: motions[kind]! })
}

const randomBall = (d: Dice): NewBall => ({
  at: [d.between(-HALF, HALF), d.between(-HALF, HALF), d.pick([13.6, 13.6, 13.6, 60])],
  velocity: [d.between(-3, 3), d.between(-3, 3), 0],
  spin: [d.between(-900, 900), d.pick([0, -0]), 0],
  ...(d.next() < 0.3 && { radius: d.between(6, 13.5), mass: d.between(0.2, 3) }),
  ...(d.next() < 0.1 && { gravity: [0, 2, -5] }),
  ...(d.next() < 0.1 && { tag: 'ghost', ignores: [''] }),
})

/** The answer of the engine, or the code of its error, which must be the same, too. */
function answerOf(ask: () => unknown): unknown {
  try {
    return ask()
  } catch (error) {
    return (error as { code?: string }).code ?? String(error)
  }
}

/**
 * The same game for two worlds. `both` gives each call to both of them, and compares what comes back. False if an error ended it, in both.
 * `before` each step, a test may put another world into the list. Without `hasBends` and `hasSpinners`, all solids are such that also older
 * versions know them.
 */
export function randomGame(
  seed: number,
  worlds: World[],
  before: (step: number) => void = () => {},
  hasBends = true,
  hasSpinners = true,
): boolean {
  const d = diceOf(seed)
  let step = -1
  const both = <T>(what: string, ask: (world: World) => T): T => {
    const [now, then] = worlds.map((world) => answerOf(() => ask(world)))
    if (!isDeepStrictEqual(now, then)) throw new Error(`Seed ${seed}, step ${step}: ${what} is not the same.`)
    return now as T
  }
  const gravity = d.pick<XYZ>([[0, -1.11, -9.74], [0, 0, -9.81], [0, -4, -9]]) // prettier-ignore
  for (const world of worlds) world.gravity = gravity
  const room = solid('room', wall([...box(-HALF - 40, -HALF - 40, HALF + 40, HALF + 40), [-HALF - 40, -HALF - 40]], 6, 0, 90))
  const solids: (Solid | Sensor)[] = [
    floor(-500, -500, 500, 500),
    room,
    flipper('left', -90, -200, 1),
    flipper('right', 90, -200, -1),
  ]
  const count = Math.floor(d.between(0, 25))
  for (let i = 0; i < count; i++) solids.push(randomSolid(d, `s${i}`, hasBends, hasSpinners))
  const placed = solids.filter((one) => both('put', (world) => void world.put(one)) === undefined)
  const moving = placed.filter(({ motion }) => motion)
  const balls = Math.floor(d.pick([d.between(1, 8), d.between(1, 8), d.between(8, 60)]))
  for (let i = 0; i < 3 * balls && worlds[0]!.balls.length < balls; i++) {
    const ball = randomBall(d)
    both('add', (world) => world.add(ball))
  }
  // One ball rolls onto each bend.
  for (const { shapes } of placed) {
    const [road] = shapes
    if (road?.is !== 'road' || !road.pieces) continue
    const { at, along } = lineOf(road)[0]!
    const speed = d.between(1, 5)
    both('add', (world) => world.add({ at: [at[0] + along[0] * 15, at[1] + along[1] * 15, 13.6], velocity: [along[0] * speed, along[1] * speed, 0] })) // prettier-ignore
  }
  // The solids may leave no room for any ball.
  if (worlds[0]!.balls.length === 0) return true
  for (step = 0; step < STEPS; step++) {
    before(step)
    if (step % 48 === 0) for (const side of ['left', 'right']) both('power', (world) => world.power(side, step % 96 === 0, 0.001)) // prettier-ignore
    for (const { id, motion } of moving) {
      const by = d.between(-2, 4)
      const way: XY = [d.between(-4, 4), d.between(-4, 4)]
      if (motion!.is === 'turn') both('aim', (world) => world.aim(id, world.moved(id) + by))
      else if (motion!.is === 'slide')
        both('aim', (world) => world.aim(id, Math.max(-20, Math.min(60, world.moved(id) + by - 1))))
      else if (motion!.is === 'carried')
        both('carry', (world) => {
          const { at, angle } = world.where(id)
          world.carry(id, { at: [at[0] + way[0], at[1] + way[1]], angle: angle + by })
        })
      else if (motion!.is === 'pushed' && step % 60 === 0) both('push', (world) => world.push(id, [way[0] / 3, way[1] / 3, 0]))
    }
    if (step % 40 === 20) {
      const { id } = d.pick(worlds[0]!.balls)
      const by: XYZ = [d.between(-3, 3), d.between(-3, 3), 0]
      both('push', (world) => world.push(id, by))
      const size = d.between(8, 16)
      if (d.next() < 0.3) both('change', (world) => world.change(id, { radius: size }))
      if (d.next() < 0.3) both('hold', (world) => world.hold(id, !world.balls.find((ball) => ball.id === id)!.held))
      const { id: some } = d.pick(placed)
      if (d.next() < 0.2) both('switch', (world) => world.switch(some, step % 80 === 20))
      const other = d.pick(placed)
      if (d.next() < 0.3) both('remove', (world) => world.remove(other.id))
      if (d.next() < 0.5) both('put', (world) => world.put(other))
      both('room', (world) => world.room([by[0] * 80, by[1] * 80, 14], 13.5))
      both('ahead', (world) => world.ahead([by[1] * 80, by[0] * 80, 14], [by[0] * 200, by[1] * 200, 0], 13.5))
    }
    const error = both<unknown>('step', (world) => world.step())
    for (const what of ['balls', 'hits', 'crossings', 'ballHits', 'touches', 'strained', 'freed'] as const)
      both(what, (world) => world[what])
    for (const { id } of moving) both('q', (world) => [world.moved(id), world.blocked(id)])
    if (error) return false
  }
  return true
}

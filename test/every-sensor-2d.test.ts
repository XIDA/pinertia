// A sensor of a 2D world stands on a layer, and a layer is a height far away. Does the engine still find each crossing there, although most balls do not
// ask most sensors? The plain search runs beside it, as in every-sensor.test.ts.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  createWorld,
  type Layer,
  type Motion2D,
  type Sensor2D,
  type Shape2D,
  type World,
  type World2D,
  type XY,
} from '../src/index.ts'
import { EDGE } from '../src/world/crossings.ts'
import { heightOf } from '../src/world/solid-2d.ts'
import { box } from './pushed-shapes.ts'
import { compare, type Inner, type Seen } from './sensor-judge.ts'
import { dice, R } from './support.ts'

const [GAMES, STEPS] = [process.env['LONG'] ? 800 : 40, 400]
const IDS = ['a', 'b', 'c', 'd', 'e', 'f']
const BALLS = 10
const VIEWS: readonly (readonly [name: string, gravity: XY])[] = [
  ['from above', [0, 0]],
  ['from the side', [0, -9.81]],
]
const line = (path: readonly XY[], thick: number): Shape2D => ({ is: 'wall', path, thick })
/** A 2D world has the engine of a 3D world inside. */
const innerOf = (world: World2D): World & Inner => (world as unknown as { world: World & Inner }).world

type Dice = ReturnType<typeof dice>

function randomShapes(d: Dice, [x, y]: XY): Shape2D[] {
  const near = (): XY => [x + d.between(-120, 120), y + d.between(-120, 120)]
  const thick = d.pick([1, 6, 20, 80])
  return d.pick<() => Shape2D[]>([
    () => [line([[x, y]], thick)],
    () => [line([[x, y], near()], thick)],
    () => [line([[x, y], near(), near(), near()], thick)],
    () => [{ is: 'wall', path: [[x, y], near(), near()], thick, thickEnd: d.pick([1, 60]) }],
    () => Array.from({ length: 10 }, (_, i) => line([[x - 150, y + i * 12], [x + 150, y + i * 12]], 13)), // prettier-ignore
    () => [{ is: 'block', corners: [[x, y], [x + thick * 2, y], [x + thick * 3, y + 90], [x - thick, y + 60]], round: d.pick([1, 20]) }], // prettier-ignore
    () => [{ is: 'arc', at: [x, y], radius: d.between(40, 120), start: d.between(0, 360), sweep: d.pick([90, 250, 360]), thick: d.pick([4, 60]) }], // prettier-ignore
  ])()
}

function randomSensor(d: Dice, id: string, layers: readonly [Layer, Layer]): Sensor2D {
  const at: XY = [d.between(-150, 150), d.between(50, 550)]
  const shapes = d.next() < 0.2 ? [...randomShapes(d, at), ...randomShapes(d, at)] : randomShapes(d, at)
  const angle = d.pick([0, Math.PI / 2, d.between(0, 6)])
  const slide: Motion2D = { is: 'slide', along: [Math.cos(angle), Math.sin(angle)] }
  // Also around a point far beside it.
  const turn: Motion2D = { is: 'turn', at: d.pick([at, [at[0] + 100, at[1] - 80]]) }
  const motion = shapes.some(({ is }) => is === 'block') ? slide : d.pick([slide, turn])
  const layer = d.pick([undefined, layers[0], layers[1], layers])
  return {
    id,
    sensor: true,
    shapes,
    ...(d.next() < 0.7 && { motion }),
    ...(layer !== undefined && { layer }),
  }
}

/** A place for a ball where it is inside by a little, by much, or lies at the edge. Null if there is none on this line. */
function atEdge(d: Dice, world: World2D, layer: Layer): XY | null {
  const placed = d.pick(innerOf(world).solidList.sensors)
  const gap = d.pick([0, 0.5 * EDGE, EDGE, 1.5 * EDGE, 2 * EDGE, 2.5 * EDGE, -0.5, -4]) + d.pick([0, 0, 1e-7, -1e-7])
  const isOut = ([x, y]: XY): boolean => placed.gap([x, y, heightOf(layer)], placed.q) > gap
  let [low, high] = [0, 0].map((): XY => [d.between(-180, 180), d.between(20, 580)]) as [XY, XY]
  if (!placed || isOut(low) === isOut(high)) return null
  for (let i = 0; i < 60; i++) {
    const middle: XY = [(low[0] + high[0]) / 2, (low[1] + high[1]) / 2]
    if (isOut(middle) === isOut(low)) low = middle
    else high = middle
  }
  return low
}

function play(seed: number, gravity: XY, seen: Seen, layersSeen: Set<string>): void {
  const d = dice(seed)
  const layers = d.pick([[0, 1], [0, -1], [3, 7], [-99, 99]] as const) // prettier-ignore
  const world = createWorld({ gravity })
  const own = { bounce: 0.9, grip: 0.2 }
  world.put({ id: 'room', shapes: [line([...box(-200, 0, 200, 600), [-200, 0]], 5)], ...own })
  world.put({ id: 'post', shapes: [line([[0, 300]], 40)], ...own, layer: layers[0] }) // prettier-ignore
  world.put({ id: 'bat', shapes: [line([[-40, 120], [30, 120]], 14)], ...own, motion: { is: 'hinge', at: [-40, 120], stops: [-25, 25], tipSpeed: { up: 6 } } }) // prettier-ignore
  compare(innerOf(world), seen)
  const speedOf = (): XY => {
    const most = d.pick([6, 3, 0.5, 0.01, 0])
    return [d.between(-most, most), d.between(-most, most)]
  }
  const add = (): void => {
    const layer = d.pick(layers)
    const at = (d.next() < 0.5 && atEdge(d, world, layer)) || ([d.between(-180, 180), d.between(20, 580)] as const)
    if (world.balls.length < BALLS && world.isFree(at, R, { layer })) world.add({ at, layer, velocity: speedOf() })
  }
  for (const id of IDS) world.put(randomSensor(d, id, layers))
  for (let i = 0; i < 8; i++) add()
  let save = world.save()
  for (let step = 0; step < STEPS; step++) {
    const what = d.next()
    const id = d.pick(IDS)
    if (what < 0.02) world.put(randomSensor(d, id, layers))
    else if (what < 0.04) world.switch(id, d.next() < 0.6)
    else if (what < 0.05) save = world.save()
    else if (what < 0.06) world.load(save, { solidsMayDiffer: true })
    else if (what < 0.08) world.power('bat', d.next() < 0.5, d.between(0, 0.004))
    else if (what < 0.12) add()
    if (world.balls.length > 0) {
      const { id: ball, x, y, layer, radius, held } = d.pick(world.balls)
      const act = d.next()
      if (act < 0.03) {
        const to = atEdge(d, world, layer)
        if (to && world.isFree(to, radius, ball)) world.place(ball, { at: to, velocity: speedOf() })
      } else if (act < 0.06) world.push(ball, speedOf())
      else if (act < 0.07) world.change(ball, { radius: d.between(5, 16) })
      else if (act < 0.08) world.hold(ball, !held)
      else if (act < 0.09) world.remove(ball)
      else if (act < 0.12) {
        const other = layers[layer === layers[0] ? 1 : 0]
        if (world.isFree([x, y], radius, { ball, layer: other })) world.change(ball, { layer: other })
      }
    }
    for (const { id: one, motion } of world.solids)
      if (motion?.is === 'slide' || motion?.is === 'turn')
        world.aim(one, world.moved(one) + d.pick([0, 0, 1, -2, 4, -4, motion.is === 'slide' ? 30 : 0]))
    world.step()
    for (const { solid, ball } of world.crossings) {
      const { motion } = world.solids.find((one) => one.id === solid)!
      layersSeen.add(`${motion?.is ?? 'still'} on ${world.ball(ball)?.layer === 0 ? 'layer 0' : 'another layer'}`)
    }
  }
}

for (const [name, gravity] of VIEWS)
  test(`${name}, no crossing is missed on any layer, also of sensors that slide or turn`, () => {
    const seen: Seen = { events: 0, stays: 0, bends: 0 }
    const layersSeen = new Set<string>()
    for (let seed = 0; seed < GAMES; seed++)
      try {
        play(seed, gravity, seen, layersSeen)
      } catch (error) {
        throw new Error(`Seed ${seed}: ${(error as Error).message}`, { cause: error })
      }
    assert.ok(seen.events > 20 * GAMES && seen.stays > 100 * GAMES && seen.bends > 5 * GAMES, JSON.stringify(seen))
    assert.equal(layersSeen.size, 6, [...layersSeen].join(', '))
  })

test('a ball does not ask a sensor that turns or slides far away, on its layer or on another one', () => {
  const at = (x: number, y: number): XY => [x, y]
  const blade = [line([at(-30, 0), at(30, 0)], 4)]
  const world = createWorld({ is2D: true })
  world.put({ id: 'wheel', sensor: true, shapes: blade, motion: { is: 'turn', at: [0, 0] } })
  world.put({ id: 'door', sensor: true, shapes: blade, motion: { is: 'slide', along: [1, 0] }, layer: [0, 5] })
  for (let i = 0; i < 6; i++) world.put({ id: `lane ${i}`, sensor: true, shapes: [line([at(i * 60, -100)], 10)], layer: 5 })
  let asked = 0
  for (const placed of innerOf(world).solidList.sensors) {
    const least = placed.leastDistance.bind(placed)
    placed.leastDistance = (point) => (asked++, least(point))
  }
  for (const layer of [0, 5]) world.add({ at: at(0, 300), velocity: [1, 0], layer })
  for (let i = 0; i < 24; i++) {
    world.aim('wheel', world.moved('wheel') + 3)
    world.aim('door', i)
    world.step()
  }
  // Both fly 100 mm, and the door slides 24 mm. Nothing is nearer.
  assert.equal(asked, 2 * 8)
})

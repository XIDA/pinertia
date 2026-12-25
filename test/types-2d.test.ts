// The types of both kinds of world: each wrong count of numbers is an error of the compiler. `npm run types` checks this file, because an unused
// `@ts-expect-error` is an error, too. The calls themselves never run.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createWorld, lineOf, slope } from '../src/index.ts'
import type { Ball, Ball2D, Hit, Hit2D, Solid, Solid2D, World, World2D } from '../src/index.ts'
import { Play } from '../src/play.ts'
import { gapTo, insideStep, Stuck, Watch } from '../src/testing.ts'

const stuff = { id: 'it', bounce: 0.5, grip: 0.2 }
const two = { is: 'wall', path: [[0, 0]], thick: 5 } as const
const three = { ...two, top: 40 } as const

function flat(world: World2D): void {
  world.put({ ...stuff, shapes: [two, { is: 'arc', at: [0, 0], radius: 9, start: 0, sweep: 90, thick: 1 }, { is: 'block', corners: [[0, 0]], round: 5 }] }) // prettier-ignore
  world.put({ ...stuff, shapes: [two], motion: { is: 'pushed', at: [0, 0], mass: 1, within: [[0, 0]], brake: 0 } })
  world.put({
    ...stuff,
    shapes: [two],
    motion: { is: 'hinge', at: [0, 0], stops: [0, 9], tipSpeed: { up: 5 } },
    layer: [0, 1],
    brake: 0.1,
  })
  // @ts-expect-error: a height.
  world.put({ ...stuff, shapes: [three] })
  // @ts-expect-error: a point of three numbers.
  world.put({ ...stuff, shapes: [{ ...two, path: [[0, 0, 0]] }] })
  // @ts-expect-error: a floor.
  world.put({ ...stuff, shapes: [{ is: 'floor', outline: [[0, 0]], z: 0 }] })
  // @ts-expect-error: a road.
  world.put({ ...stuff, shapes: [{ is: 'road', path: [[0, 0, 0]], width: 40, side: 5 }] })
  // @ts-expect-error: a layer inside of a shape.
  world.put({ ...stuff, shapes: [{ ...two, layer: 1 }] })
  // @ts-expect-error: `at` of three numbers.
  world.put({ ...stuff, shapes: [two], motion: { is: 'turn', at: [0, 0, 0] } })
  // @ts-expect-error: an axis.
  world.put({ ...stuff, shapes: [two], motion: { is: 'turn', at: [0, 0], axis: [0, 0, 1] } })
  // @ts-expect-error: a direction of three numbers.
  world.put({ ...stuff, shapes: [two], motion: { is: 'slide', along: [1, 0, 0] } })
  // @ts-expect-error: `at` of three numbers.
  world.put({ ...stuff, shapes: [two], motion: { is: 'carried', at: [0, 0, 0] } })
  // @ts-expect-error: `at` of three numbers.
  world.put({ ...stuff, shapes: [two], motion: { is: 'hinge', at: [0, 0, 0] } })
  // @ts-expect-error: nothing hangs.
  world.put({ ...stuff, shapes: [two], motion: { is: 'hinge', at: [0, 0], hang: 1 } })
  // @ts-expect-error: it slides on nothing.
  world.put({ ...stuff, shapes: [two], motion: { is: 'pushed', at: [0, 0], mass: 1, within: [[0, 0]], brake: 0.1 } })
  // @ts-expect-error: no ball turns on the spot.
  world.put({ ...stuff, shapes: [two], spinBrake: 0.1 })
  // @ts-expect-error: a sensor is no ground.
  world.put({ id: 'eye', sensor: true, shapes: [two], brake: 0.1 })
  // @ts-expect-error: three numbers.
  world.gravity = [0, 0, 0]
  // @ts-expect-error: three numbers.
  world.gravity = slope(6.5)
  world.force = ({ vx, vy }) => [-vx, -vy]
  // @ts-expect-error: three numbers.
  world.force = () => [0, 0, 0]
  // @ts-expect-error: one number.
  world.force = () => [0]
  // @ts-expect-error: three numbers.
  world.pull('it', [0, 0, 0])
  // @ts-expect-error: three numbers.
  world.push(1, [0, 0, 0])
  // @ts-expect-error: three numbers.
  world.add({ at: [0, 0, 0] })
  // @ts-expect-error: three numbers.
  world.add({ at: [0, 0], velocity: [0, 0, 0] })
  // @ts-expect-error: a list.
  world.add({ at: [0, 0], spin: [0, 0, 1] })
  // @ts-expect-error: three numbers.
  world.add({ at: [0, 0], gravity: [0, 0, 0] })
  // @ts-expect-error: three numbers.
  world.place(1, { at: [0, 0, 0] })
  // @ts-expect-error: three numbers.
  world.change(1, { gravity: [0, 0, 0] })
  // @ts-expect-error: three numbers.
  world.isFree([0, 0, 0], 5)
  // @ts-expect-error: three numbers.
  world.room([0, 0, 0], 5)
  // @ts-expect-error: three numbers.
  world.ahead([0, 0, 0], [0, 1], 5)
  // @ts-expect-error: three numbers.
  world.ahead([0, 0], [0, 1, 0], 5)
  // @ts-expect-error: three numbers.
  world.fit([0, 0, 0], 5)
  // @ts-expect-error: `fit` has no ball.
  world.fit([0, 0], 5, { ball: 1 })
  // @ts-expect-error: three numbers.
  world.carry('it', { at: [0, 0, 0], angle: 0 })
  // @ts-expect-error: three numbers.
  world.jump('it', { at: [0, 0, 0], angle: 0 })
  // @ts-expect-error: nothing here has a height.
  void world.balls[0]!.z
  // @ts-expect-error: it turns with one number, `spin`, as it comes in.
  void world.balls[0]!.sz
  world.place(1, { at: [0, 0], spin: world.balls[0]!.spin })
  // @ts-expect-error: nothing here has a height.
  void world.hits[0]!.place[2]
  // @ts-expect-error: a ball of a 2D world is no ball of a 3D world.
  const ball: Ball = world.balls[0]!
  // @ts-expect-error: nor is a hit.
  const hit: Hit = world.hits[0]!
  // @ts-expect-error: nor a world.
  const other: World = world
  // @ts-expect-error: nor a solid.
  const solid: Solid = world.solids[0]!
  // @ts-expect-error: three numbers.
  gapTo({ ...stuff, shapes: [two] })([0, 0, 0])
  // @ts-expect-error: one angle.
  void new Play(world).ball(1)!.turned[0]
  // @ts-expect-error: two numbers.
  void insideStep(world)[0]!.balls.get(1)![2]
  void [ball, hit, other, solid]
}

function high(world: World): void {
  world.put({ ...stuff, shapes: [three] })
  // @ts-expect-error: no height.
  world.put({ ...stuff, shapes: [two] })
  // @ts-expect-error: a layer.
  world.put({ ...stuff, shapes: [three], layer: 1 })
  // @ts-expect-error: two numbers.
  world.put({ ...stuff, shapes: [three], motion: { is: 'turn', at: [0, 0] } })
  // @ts-expect-error: two numbers.
  world.put({ ...stuff, shapes: [three], motion: { is: 'slide', along: [1, 0] } })
  // @ts-expect-error: two numbers.
  world.put({ ...stuff, shapes: [three], motion: { is: 'hinge', at: [0, 0] } })
  // @ts-expect-error: two numbers.
  world.put({ ...stuff, shapes: [three], motion: { is: 'carried', at: [0, 0] } })
  // @ts-expect-error: a `pushed` solid says its brake here.
  world.put({ ...stuff, shapes: [three], motion: { is: 'pushed', at: [0, 0, 0], mass: 1, within: [[0, 0]] } })
  // @ts-expect-error: two numbers.
  lineOf({ is: 'road', path: [[0, 0], [9, 9]], width: 40, side: 5 }) // prettier-ignore
  // @ts-expect-error: two numbers.
  world.gravity = [0, 0]
  // @ts-expect-error: two numbers.
  world.force = () => [0, 0]
  // @ts-expect-error: two numbers.
  world.pull('it', [0, 0])
  // @ts-expect-error: two numbers.
  world.push(1, [0, 0])
  // @ts-expect-error: two numbers.
  world.add({ at: [0, 0] })
  // @ts-expect-error: two numbers.
  world.add({ at: [0, 0, 0], velocity: [0, 0] })
  // @ts-expect-error: one number.
  world.add({ at: [0, 0, 0], spin: 5 })
  // @ts-expect-error: two numbers.
  world.add({ at: [0, 0, 0], gravity: [0, 0] })
  // @ts-expect-error: a layer.
  world.add({ at: [0, 0, 0], layer: 1 })
  // @ts-expect-error: two numbers.
  world.place(1, { at: [0, 0] })
  // @ts-expect-error: two numbers.
  world.change(1, { gravity: [0, 0] })
  // @ts-expect-error: two numbers.
  world.isFree([0, 0], 5)
  // @ts-expect-error: a layer.
  world.isFree([0, 0, 0], 5, { layer: 1 })
  // @ts-expect-error: two numbers.
  world.room([0, 0], 5)
  // @ts-expect-error: two numbers.
  world.ahead([0, 0], [0, 1, 0], 5)
  // @ts-expect-error: two numbers.
  world.ahead([0, 0, 0], [0, 1], 5)
  // @ts-expect-error: two numbers.
  world.fit([0, 0], 5)
  // @ts-expect-error: a ball of a 3D world is no ball of a 2D world.
  const ball: Ball2D = world.balls[0]!
  // @ts-expect-error: nor is a hit.
  const hit: Hit2D = world.hits[0]!
  // @ts-expect-error: nor a world.
  const other: World2D = world
  // @ts-expect-error: two numbers.
  gapTo({ ...stuff, shapes: [three] })([0, 0])
  void [ball, hit, other]
}

/** What `createWorld` gives, as TypeScript sees it. */
function kinds(): void {
  const worlds: readonly World[] = [createWorld(), createWorld({}), createWorld({ is2D: false }), createWorld({ gravity: slope(6.5) }), createWorld({ gravity: [0, 0, 0], maxBalls: 4 })] // prettier-ignore
  const flats: readonly World2D[] = [createWorld({ is2D: true }), createWorld({ gravity: [0, 0] }), createWorld({ gravity: [0, 1], is2D: true, maxBalls: 4 })] // prettier-ignore
  // @ts-expect-error: the two disagree.
  createWorld({ is2D: true, gravity: [0, 0, 0] })
  // @ts-expect-error: the two disagree.
  createWorld({ is2D: false, gravity: [0, 0] })
  const usual: ReturnType<typeof createWorld> = worlds[0]!
  const height: number = usual.gravity[2]
  const either: World | World2D = flats[0]!
  if (either.is2D) either.add({ at: [0, 0] })
  // The judges and `Play` take the kind of the world that they get.
  const play: Play<World2D> = new Play(flats[0]!)
  const angle: number = play.ball(1)!.turned
  const watch: Watch<World2D> = new Watch(flats[0]!, { solids: flats[0]!.solids, inside: (world) => insideStep(world) })
  // As the comment of `inside` names it.
  const same: readonly Watch<World2D>[] = [new Watch(flats[0]!, { inside: insideStep })]
  const high: readonly Watch[] = [new Watch(usual, { inside: insideStep }), new Watch(usual, { solids: usual.solids })]
  const stuck: Stuck<World2D> = new Stuck(flats[0]!, { mayRest: ({ layer }) => layer > 0 })
  const both = (world: World | World2D): readonly string[] => (world.step(), world.hits.map(({ solid }) => solid))
  const solid: Solid2D = {
    ...stuff,
    shapes: [two],
    decide: (hit, ball) => (hit.away[1] > 0 && ball.layer === 0 ? 'pass' : 'bounce'),
  }
  void [height, angle, watch, same, high, stuck, both, solid]
}

test('the compiler has read this file', () => {
  assert.deepEqual([flat, high, kinds].map(({ length }) => length), [1, 1, 0]) // prettier-ignore
})

// `Play` with a 2D world draws the same as with the same game in 3D. The turn of a ball is one angle, and another layer is no jump.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { Play } from '../src/play.ts'
import { createWorld } from '../src/index.ts'
import type { Solid2D, World, World2D, XY } from '../src/index.ts'
import { dice, near } from './support.ts'
import { solidByHand } from './twin-worlds.ts'

const table: Solid2D[] = [
  { id: 'room', shapes: [{ is: 'wall', path: [[-250, 0], [250, 0], [250, 600], [-250, 600], [-250, 0]], thick: 10 }], bounce: 0.9, grip: 0.5 },
  { id: 'bat', shapes: [{ is: 'wall', path: [[-150, 100], [-80, 100]], thick: 12 }], motion: { is: 'hinge', at: [-150, 100], stops: [-30, 30], tipSpeed: { up: 6 } }, bounce: 0.5, grip: 0.5 },
  { id: 'cart', shapes: [{ is: 'wall', path: [[0, 450]], thick: 30 }], motion: { is: 'carried', at: [0, 450] }, bounce: 0.5, grip: 0.5 },
] // prettier-ignore

/** The same table and the same game by hand. */
function both(gravity: XY): { flat: World2D; hand: World } {
  const [flat, hand] = [createWorld({ gravity }), createWorld({ gravity: [...gravity, 0] })]
  for (const solid of table) flat.put(solid)
  for (const solid of table) hand.put(solidByHand(solid))
  return { flat, hand }
}

test('every frame is the same as in 3D, and the angle says what the quaternion says', () => {
  const d = dice(5)
  let turns = 0
  for (let game = 0; game < 10; game++) {
    const { flat, hand } = both([0, -1])
    const [play, byHand] = [new Play(flat), new Play(hand)]
    for (let i = 0; i < 4; i++) {
      const [at, velocity, spin]: [XY, XY, number] = [[-200 + i * 60, 300], [d.between(-3, 3), d.between(-3, 3)], d.between(-5000, 5000)] // prettier-ignore
      flat.add({ at, velocity, spin })
      hand.add({ at: [...at, 0], velocity: [...velocity, 0], spin: [0, 0, spin] })
    }
    for (let frame = 0; frame < 120; frame++) {
      const seconds = d.pick([0, 1 / 60, d.between(0, 0.05)])
      const angle = frame * 2
      for (const [one, world] of [
        [play, flat],
        [byHand, hand],
      ] as const)
        // prettier-ignore
        one.go(seconds, (step) => {
          world.power('bat', frame % 20 < 10)
          const from = world.where('cart')
          world.carry('cart', { at: from.at, angle: from.angle + 1 })
          step()
        })
      if (frame % 40 === 7) for (const world of [flat, hand]) world.hold(1, !world.ball(1)!.held)
      if (frame === 60) {
        flat.isFree([0, 200], 13.5, 2) && flat.place(2, { at: [0, 200], spin: 100 })
        hand.isFree([0, 200, 0], 13.5, 2) && hand.place(2, { at: [0, 200, 0], spin: [0, 0, 100] })
      }
      for (const { id } of flat.balls) {
        const [one, other] = [play.ball(id)!, byHand.ball(id)!]
        assert.deepEqual(one.at, other.at.slice(0, 2), `game ${game}, frame ${frame}`)
        const [x, y, z, w] = other.turned
        assert.deepEqual([x, y], [0, 0])
        assert.ok(near(Math.cos(one.turned / 2), w, 1e-9) || near(Math.cos(one.turned / 2), -w, 1e-9), `angle ${angle}`)
        assert.ok(near(Math.abs(Math.sin(one.turned / 2)), Math.abs(z), 1e-9))
        if (Math.abs(one.turned) > 7) turns++
      }
      assert.equal(play.moved('bat'), byHand.moved('bat'))
      assert.deepEqual(play.pose('cart'), byHand.pose('cart'))
    }
  }
  assert.ok(turns > 100, 'it grows on after a whole turn')
})

test('a ball that changes its layer goes on evenly, and one that is put elsewhere is there at once', () => {
  const world = createWorld({ is2D: true })
  const ball = world.add({ at: [0, 0], velocity: [3, 0], spin: 360 })
  const play = new Play(world)
  play.go(2.5 / 240)
  const { at, turned } = play.ball(ball)!
  assert.ok(near(at[0], 3000 * (1.5 / 240), 1e-9) && at.length === 2)
  assert.ok(near(turned, (Math.PI * 2 * 0.5) / 240, 1e-12), 'radians, to the left, from the first step on that it saw')
  assert.equal(world.change(ball, { layer: 5 }), true)
  assert.deepEqual(play.ball(ball), { at, turned })
  world.place(ball, { at: [500, 1] })
  assert.deepEqual(play.ball(ball)!.at, [500, 1])
})

test('an own object around a 2D world is drawn, too, and a `Play` has a type for each kind', () => {
  const inner = createWorld({ is2D: true })
  const ball = inner.add({ at: [1, 2] })
  const own = new Proxy(inner, { get: (world, name) => { const it = Reflect.get(world, name, world) as unknown; return typeof it === 'function' ? it.bind(world) as unknown : it } }) // prettier-ignore
  const play: Play<World2D> = new Play(own)
  play.go(0.1)
  const drawn: { readonly at: XY; readonly turned: number } = play.ball(ball)!
  assert.deepEqual(drawn, { at: [1, 2], turned: 0 })
  const old: Play = new Play(createWorld())
  const three: readonly [number, number, number, number] | undefined = old.ball(1)?.turned
  assert.equal(three, undefined)
  // @ts-expect-error: the ball of a 2D world has no quaternion.
  const wrong: readonly [number, number, number, number] | undefined = play.ball(9)?.turned
  assert.equal(wrong, undefined)
})

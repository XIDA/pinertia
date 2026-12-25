// The recipe of the guide for flippers: each ball that a swing throws is told once, as loud as the shot, whether it lay, rolled, or fell.
import assert from 'node:assert/strict'
import test from 'node:test'
import { createWorld, slope, type Solid, type World } from '../src/index.ts'
import { pieceWith, read } from './guide.ts'
import { dice } from './support.ts'

interface Shots {
  power(on: boolean): void
  afterStep(): void
}
type ShotsOf = (solid: object, reach: number, tell: (ball: number, speed: number, isShot: boolean) => void) => Shots
const { worldIs, shotsOf } = await read<{ worldIs: (now: World) => void; shotsOf: ShotsOf }>(`let world\nconst worldIs = (now) => void (world = now)\n${pieceWith('function shotsOf')}`, 'worldIs', 'shotsOf') // prettier-ignore

const ROUNDS = process.env['LONG'] ? 3000 : 250
const END = 25

for (const is2D of [true, false])
  for (const side of [1, -1])
    test(`a flipper on the ${side > 0 ? 'left' : 'right'} tells each shot once, in ${is2D ? '2D' : '3D'}`, () => {
      const d = dice(is2D ? 5 : 6)
      const at = (x: number, y: number, z = 13.5): never => (is2D ? [x, y] : [x, y, z]) as never
      let [thrown, silent, often, byBall] = [0, 0, 0, 0]
      for (let round = 0; round < ROUNDS; round++) {
        const world = (is2D ? createWorld({ gravity: [0, -1.1] }) : createWorld({ gravity: slope(6.5) })) as World
        worldIs(world)
        if (!is2D) world.put({ id: 'floor', shapes: [{ is: 'floor', z: 0, outline: [[-900, -900], [900, -900], [900, 3000], [-900, 3000]] }], bounce: 0.3, grip: 0.2 }) // prettier-ignore
        const shape = { is: 'wall', path: [[0, 0], [70 * side, 0]], thick: 20, thickEnd: 12, ...(is2D ? {} : { bottom: 3, top: 30 }) } // prettier-ignore
        const motion = { is: 'hinge', at: at(0, 0, 0), stops: [-END * side, END * side], tipSpeed: { up: d.between(2, 9) } }
        const flipper = { id: 'bat', shapes: [shape], motion, bounce: { slow: 0.8, fast: 0.5 }, grip: 0.4 } as unknown as Solid
        world.put(flipper)
        const told: { ball: number; speed: number; isShot: boolean }[] = []
        const shots = shotsOf(flipper, 76, (ball, speed, isShot) => told.push({ ball, speed, isShot }))
        // Every third time, one that lies on the flipper and just begins to roll. Its thickness gets less by 4 mm on each side of 70 mm.
        const lies = round % 3 === 0
        if (lies) {
          const [along, over] = [d.between(15, 60), (END * Math.PI) / 180]
          const high = (10 - (4 * along) / 70 + 13.5) / Math.cos(4 / 70) + 0.01
          world.add({
            at: at(side * (along * Math.cos(over) + high * Math.sin(over)), high * Math.cos(over) - along * Math.sin(over)),
          })
        }
        for (let i = 0; !lies && i <= round % 2; i++) {
          const place = at(side * (d.between(12, 34) + 30 * i), d.between(15, 55))
          if (world.isFree(place, 13.5)) world.add({ at: place, velocity: at(d.between(-0.5, 0.5), d.between(-1.5, 0.1), 0) }) // prettier-ignore
        }
        for (let step = lies ? d.between(0, 5) : d.between(0, 60); step > 0; step--) {
          world.step()
          const before = told.length
          shots.afterStep()
          const landed = world.hits.filter(({ solid }) => solid === 'bat').map(({ ball, speed }) => ({ ball, speed, isShot: false })) // prettier-ignore
          assert.deepEqual(told.slice(before), landed, 'while it rests, each hit is told as it is')
        }
        told.length = 0
        const seen = new Map(world.balls.map(({ id, vy }) => [id, { from: vy, fastest: vy, hits: 0, ballHits: 0 }]))
        shots.power(true)
        for (let step = 0; step < 120 && world.moved('bat') !== END * side; step++) {
          world.step()
          shots.afterStep()
          for (const { id, vy } of world.balls) seen.get(id)!.fastest = Math.max(seen.get(id)!.fastest, vy)
          for (const { ball, solid } of world.hits) if (solid === 'bat') seen.get(ball)!.hits++
          for (const { ball, other } of world.ballHits) for (const id of [ball, other]) seen.get(id)!.ballHits++
        }
        assert.ok(told.every(({ isShot }) => isShot))
        for (const [id, ball] of seen) {
          const mine = told.filter((one) => one.ball === id)
          const which = `round ${round}, ball ${id}`
          assert.ok(mine.length <= 1, `${which} is told ${mine.length} times`)
          if (ball.fastest - ball.from < 0.4) continue
          if (mine.length === 0) {
            assert.ok(ball.hits === 0 && ball.ballHits > 0, `${which} was thrown, and nothing told it`)
            byBall++
            continue
          }
          thrown++
          if (ball.hits > 1) often++
          if (ball.hits === 0) silent++
          assert.ok(mine[0]!.speed > ball.fastest / 2, `${which} is told with ${mine[0]!.speed}, and flies with ${ball.fastest}`)
        }
      }
      // `world.hits` alone would tell many of them twice or more, and many not at all.
      const counts = `${thrown} thrown, ${often} with several hits, ${silent} with none, ${byBall} only by a ball`
      assert.ok(thrown > ROUNDS / 4 && byBall < thrown / 10 && often > thrown / 10 && silent > thrown / 10, counts)
    })

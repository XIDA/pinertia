// `debugLines` only looks: a game with it gives the same bits as without it, asked before each step, and through a `Play`.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createWorld, type Solid, type World, type XY } from '../src/index.ts'
import { debugLines } from '../src/debug.ts'
import { Play } from '../src/play.ts'
import { steer, table90 } from './debug-table.ts'
import { randomGame } from './random-game.ts'
import { dice } from './support.ts'

/** LONG=1 plays ten times as many. */
const MANY = process.env['LONG'] ? 10 : 1

test('random games with each motion, sensors, `decide`, and pushed solids are the same to the last bit', () => {
  const kinds = new Set<string>()
  let lines = 0
  for (let seed = 1; seed <= 14 * MANY; seed++) {
    const [asked, alone] = [createWorld(), createWorld()]
    randomGame(seed, [asked, alone], () => {
      for (const { kind, points } of debugLines(asked)) {
        kinds.add(kind)
        for (const one of points) if (!Number.isFinite(one)) assert.fail(`seed ${seed}: ${kind} has ${one}`)
        lines += points.length / 6
      }
    })
    const [one, other] = [asked, alone].map((world) => {
      try {
        return JSON.stringify(world.save())
      } catch {
        return 'an error stopped it'
      }
    })
    assert.equal(one, other, `seed ${seed}`)
  }
  assert.deepEqual([...kinds].sort(), ['axis', 'ball', 'contact', 'held', 'hit', 'moving', 'off', 'sensor', 'speed', 'still', 'strained'])
  assert.ok(lines > 100_000)
}) // prettier-ignore

for (const is2D of [false, true])
  test(`a whole ${is2D ? '2D' : '3D'} table that a \`Play\` runs is the same with and without`, () => {
    const saves = [false, true].map((isAsked) => {
      const world = table90(is2D) as World
      let asked = 0
      for (const one of world.solids) {
        const { decide } = one as Solid
        if (decide) world.put({ ...one, decide: (hit, ball) => (asked++, decide(hit, ball)) } as Solid)
      }
      const play = new Play(world)
      let k = 0
      for (let picture = 0; picture < 1200; picture++) {
        play.go(picture % 5 ? 1 / 60 : 1 / 11, (step) => {
          steer(world, k++)
          step()
        })
        if (picture === 300) world.load(JSON.parse(JSON.stringify(world.save())) as never)
        if (isAsked && picture % 90 < 60) debugLines(picture % 3 ? play : world)
      }
      assert.ok(asked > 0, 'no rule was asked')
      return JSON.stringify(world.save())
    })
    assert.equal(saves[0], saves[1])
  })

test('random 2D games with everything are the same', () => {
  const box = (half: number): XY[] => [[-half, -half], [half, -half], [half, half], [-half, half]] // prettier-ignore
  for (let seed = 1; seed <= 12 * MANY; seed++) {
    const saves = [false, true].map((isAsked) => {
      const d = dice(seed)
      const world = createWorld({ gravity: [0, -1] })
      const at = (): XY => [d.between(-180, 180), d.between(-180, 180)]
      const layer = (): object => d.pick([{}, {}, { layer: 1 }, { layer: [0, 1] }])
      const put = (one: object): boolean => {
        try {
          world.put({ bounce: d.pick([0.2, 0.8]), grip: 0.3, ...one } as never)
          return true
        } catch (error) {
          assert.equal((error as { code: string }).code, 'place-taken')
          return false
        }
      }
      put({ id: 'room', shapes: [{ is: 'wall', path: [...box(250), [-250, -250]], thick: 10 }] })
      const moves: string[] = []
      for (let i = 0; i < 14; i++) {
        const [x, y] = at()
        const bar = { is: 'wall', path: [[x - 25, y], [x + 25, y + 10]], thick: 8 } // prettier-ignore
        const crate = { is: 'block', corners: box(12).map(([a, b]) => [a + x, b + y]), round: 3 }
        const motion = d.pick([
          undefined,
          { is: 'turn', at: [x, y] },
          { is: 'slide', along: [0, 1] },
          { is: 'hinge', at: [x, y], stops: [-30, 30], tipSpeed: { up: 4 } },
          { is: 'carried', at: [x, y] },
          { is: 'pushed', at: [x, y], mass: 1, within: box(240) },
        ] as const)
        const own = motion?.is === 'pushed' ? { ...(d.next() < 0.5 && { layer: 0 }) } : layer()
        const id = `${motion?.is ?? 'still'} ${i}`
        if (put({ id, shapes: [motion?.is === 'pushed' ? crate : d.pick([bar, bar, motion ? bar : crate])], ...(motion && { motion }), ...own })) moves.push(id) // prettier-ignore
      }
      for (let i = 0; i < 6; i++) {
        const [place, velocity] = [at(), [d.between(-3, 3), d.between(-3, 3)] as const]
        const height = d.pick([0, 1])
        if (world.isFree(place, 13.5, { layer: height } as never))
          world.add({ at: place, velocity, layer: height, spin: d.between(-900, 900) })
      }
      for (let k = 0; k < 400; k++) {
        for (const id of moves) {
          const sign = k % 200 < 100 ? 1 : -1
          if (id.startsWith('turn')) world.aim(id, world.moved(id) + 2)
          if (id.startsWith('slide')) world.aim(id, world.moved(id) + sign / 2)
          if (id.startsWith('hinge') && k % 40 === 0) world.power(id, k % 80 === 0)
          if (id.startsWith('carried')) {
            const { at: middle, angle } = world.where(id)
            world.carry(id, { at: [middle[0] + sign / 2, middle[1]], angle: angle + 1 })
          }
          if (id.startsWith('pushed') && k % 90 === 0) world.push(id, [0.5, 0.3])
        }
        world.step()
        if (isAsked) debugLines(world)
      }
      return JSON.stringify(world.save())
    })
    assert.equal(saves[0], saves[1], `seed ${seed}`)
  }
})

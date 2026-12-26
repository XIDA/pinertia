// The solids of the guide are no traps, and its whole table can be played: a simple player plays it, and no ball gets into a wall or stays somewhere.
import assert from 'node:assert/strict'
import test from 'node:test'
import { type Solid, type World } from '../src/index.ts'
import { slope } from '../src/base/slope.ts'
import { Play } from '../src/play.ts'
import { Stuck } from '../src/testing/stuck.ts'
import { Watch } from '../src/testing/watch.ts'
import { guide, partOf, read, wholeCode } from './guide.ts'
import { dice, floor, near, open, R, run, solid, state, STILL } from './support.ts'

const LONG = process.env['LONG'] ? 20 : 1
const SLOPE = slope(6.5)

/** The table and its rules, without the four seconds that the guide plays at the end. */
const WHOLE = partOf('A whole table').replace(/\nfor \(let step = 0; [^]*$/, '\n')
/** Opens the table. It is a module of its own for each `name`, because the code of the guide opens one world. */
const openWhole = (name: string): Promise<Arcade> => read<Arcade>(`${WHOLE}\n// ${name}`, 'table', 'arcade', 'game', 'stepTable')

interface Arcade {
  table: Solid[]
  arcade: World
  game: { ball: number; balls: number; points: number; isPulled: boolean }
  stepTable: (step?: () => void) => void
}

/** Presses a flipper now and then while a ball is near it, and pulls the plunger when a ball lies there. */
function player(world: World, ball: number, seed: number): { press: () => void; pulls: () => boolean } {
  const d = dice(seed)
  const down = { left: 0, right: 0 }
  let [pull, from] = [0, 0]
  return {
    press() {
      const { x, y, vy, z } = world.ball(ball) ?? { x: 0, y: 0, vy: 0, z: 0 }
      for (const [side, to] of [['left', -1], ['right', 1]] as const) {
        const isNear = x * to > 18 && x * to < (y < 115 ? 75 : 90) && y > 70 && y < 130 && vy < 0.3 && z < 30
        if (down[side] === 0 && isNear && d.next() < 0.12) {
          world.power(`${side} flipper`, true)
          down[side] = 36
        } else if (down[side] > 0 && --down[side] === 0) world.power(`${side} flipper`, false)
      }
    }, // prettier-ignore
    pulls() {
      const { x, y, vy } = world.ball(ball) ?? { x: 0, y: 0, vy: 0 }
      from = world.moved('plunger') > -0.01 ? from + 1 : 0
      if (pull === 0 && x > 255 && y < 62 && Math.abs(vy) < 0.02 && from > 10) pull = Math.round(d.between(80, 125))
      else if (pull > 0) pull--
      return pull > 0
    },
  }
}

for (const part of [0, 1])
  test(`the whole table can be played: games ${part}`, async () => {
    const met = new Map<string, number>()
    let [balls, steps] = [0, 0]
    for (let seed = 0; seed < 12 * LONG; seed++) {
      const { arcade, game, stepTable, table } = await openWhole(`${part} ${seed}`)
      assert.deepEqual(JSON.parse(JSON.stringify(table)), table, 'it is plain data')
      const one = player(arcade, game.ball, 1000 * part + seed)
      const [watch, stuck] = [new Watch(arcade), new Stuck(arcade)]
      let fault: string | undefined
      const step = seed < 1 ? () => void (fault = watch.step()) : undefined
      for (let i = 0; i < 240 * 240 && game.balls > 0; i++, steps++) {
        one.press()
        game.isPulled = one.pulls()
        stepTable(step)
        fault ??= stuck.look()
        assert.equal(fault, undefined, `game ${seed}, step ${i}`)
        for (const { solid: id } of [...arcade.hits, ...arcade.crossings]) met.set(id, (met.get(id) ?? 0) + 1)
        const { x, y, z } = arcade.ball(game.ball)!
        assert.ok(x > -245 && x < 289 && y > -60 && y < 967 && z > 13 && z < 200, `game ${seed}: it left the table at ${x}, ${y}`)
      }
      balls += 3 - game.balls
    }
    assert.ok(balls >= 30 * LONG, `${balls} balls were lost`)
    assert.ok(steps / 240 / balls > 10, `${steps / 240 / balls} s for each ball`)
    for (const id of [
      'bumper 1',
      'bumper 2',
      'bumper 3',
      'target 1',
      'target 3',
      'left slingshot',
      'right slingshot',
      'ramp top',
    ])
      assert.ok(met.get(id)! > 0, `nobody ever met ${id}`)
  })

test('a judge that steps the whole table finds a fault', async () => {
  const { arcade, game, stepTable, table } = await openWhole('fault')
  // Only the judge knows this wall, in the lane of the plunger. So the ball goes through it.
  const wall: Solid = {
    id: 'planted',
    shapes: [
      {
        is: 'wall',
        path: [
          [255, 300],
          [289, 300],
        ],
        thick: 6,
        top: 40,
      },
    ],
    bounce: 0.5,
    grip: 0.2,
  }
  const watch = new Watch(arcade, { solids: [...table, wall] })
  let fault: string | undefined
  for (let i = 0; i < 480 && !fault; i++) {
    game.isPulled = i < 120
    stepTable(() => void (fault = watch.step()))
  }
  assert.match(fault ?? '', /planted/)
})

test('a page can play the whole table with play.go, and the game is the same', async () => {
  const [one, other] = [await openWhole('steps'), await openWhole('play')]
  const play = new Play(other.arcade)
  for (let picture = 0; picture < 240; picture++) {
    one.game.isPulled = other.game.isPulled = picture < 30
    for (let i = 0; i < 4; i++) one.stepTable()
    play.go(1 / 60, other.stepTable)
  }
  assert.ok(one.game.points > 0)
  assert.equal(other.game.points, one.game.points)
  assert.deepEqual(other.arcade.balls, one.arcade.balls)
})

/** Lets balls start all around these solids, and gives those that stay there. */
function stuckAt(solids: readonly Solid[], [x0, y0, x1, y1]: readonly [number, number, number, number]): string[] {
  const left: string[] = []
  const world = open([floor(-1000, -600, 1000, 2000), ...solids], SLOPE)
  const empty = world.save()
  let balls = 0
  for (let x = x0; x <= x1; x += 12)
    for (let y = y0; y <= y1; y += 12)
      for (const velocity of [STILL, [0.2, 0, 0], [-0.2, 0, 0], [0, 0.4, 0]] as const) {
        world.load(empty)
        if (!world.isFree([x, y, R], R)) continue
        balls++
        world.add(state([x, y, R], velocity))
        const stuck = new Stuck(world, { seconds: 3 })
        for (let text; world.balls[0]!.y > y0 - 60;) {
          world.step()
          if (!(text = stuck.look())) continue
          left.push(`${x}, ${y}: ${text}`)
          break
        }
      }
  assert.ok(balls > 300, `${balls} balls`)
  return left
}

test('no ball stays at the ramp and the loop of the guide, and both can be shot', async () => {
  const ramp = /world\.put\((\{\n  id: 'ramp',[^]*?^\})\)/m.exec(guide)![1]!
  const loop = /world\.put\((\{\n  id: 'loop',[^]*?^\})\)/m.exec(guide)![1]!
  const all = await read<{ ramp: Solid; loop: Solid }>(`const ramp = ${ramp}\nconst loop = ${loop}`, 'ramp', 'loop')
  // Balls that start in the closed space under the ramp stay there, and no other one gets in.
  assert.deepEqual(stuckAt([all.ramp], [-260, 320, -100, 820]).filter((text) => !/^-1\d\d, 4[0-5]\d:/.test(text)), [])
  assert.deepEqual(stuckAt([all.loop], [0, 60, 200, 400]), [])
  const shoot = (it: Solid, x: number, y: number): { high: number; world: World } => {
    const world = open([floor(-1000, -600, 1000, 2000), it], SLOPE)
    world.add(state([x, y, R], [0, 2.2, 0], [((-2.2 * 1000) / R) * (180 / Math.PI), 0, 0]))
    let high = 0
    run(world, 480, () => (high = Math.max(high, world.balls[0]!.z)))
    return { high, world }
  }
  assert.ok(shoot(all.ramp, -180, 330).high > 60 + R - 1)
  const { high, world } = shoot(all.loop, 120, 60)
  assert.ok(near(world.balls[0]!.z, R, 1) && high > 140 && world.balls[0]!.x < 90, 'it went around, and came out beside its start')
}) // prettier-ignore

test('a flipper shoots as far as the guide says', () => {
  const rows = [...guide.matchAll(/^\| `tipMass` (0\.\d) \|(.*)\|$/gm)]
  assert.equal(rows.length, 2)
  for (const [, tipMass, cells] of rows) {
    const [, far] = cells!.split('|').map((cell) => parseFloat(cell))
    // The ball rolls down a lane to the flipper, as in a table. Each press comes at another time.
    const turn = (degrees: number): number => (degrees * Math.PI) / 180
    const along = ([way, up]: readonly [number, number]): readonly [number, number] => [
      -100 + way * Math.cos(turn(-25)) - up * Math.sin(turn(-25)),
      100 + way * Math.sin(turn(-25)) + up * Math.cos(turn(-25)),
    ]
    const world = open([
      floor(-3000, -200, 3000, 9000),
      solid('lane', { is: 'wall', path: [along([-150, 2]), along([-13, 2])], thick: 14, top: 30 }),
      solid('bat', { is: 'wall', path: [[-100, 100], [-30, 100]], thick: 18, thickEnd: 12, bottom: 3, top: 30 }, {
        motion: { is: 'hinge', at: [-100, 100, 0], stops: [-25, 25], tipSpeed: { up: 6 }, tipMass: Number(tipMass) },
        bounce: { slow: 0.8, fast: 0.5 },
        grip: 0.4,
      }),
    ], SLOPE)
    world.add(state([...along([-60, 9 + R]), R]))
    let best = 0
    for (let press = 40; press < 200; press++) {
      const trial = open(world.solids, SLOPE)
      trial.load(world.save())
      trial.power('bat', true, press / 240)
      for (let i = 0; i < press + 24 || (trial.balls[0]!.vy > 0 && trial.balls[0]!.y > 60); i++) trial.step()
      best = Math.max(best, (trial.balls[0]!.y - 100) / 1000)
    }
    assert.ok(near(best, far!, 0.15 * far!), `it reaches ${best} m with tipMass ${tipMass}, and the guide says ${far}`)
  }
}) // prettier-ignore

/** Drops balls all over a table, on its floor and from above its walls, and gives the places where one lies for 4 s. */
function restsIn(
  world: World,
  [x0, y0, x1, y1]: readonly [number, number, number, number],
  mayStart = (_: number, _y: number): boolean => true,
): Set<string> {
  const [empty, rests] = [world.save(), new Set<string>()]
  let balls = 0
  // Steps that are no whole mm, because a ball that starts exactly over the tip of a wall can stand on it.
  for (let x = x0 + 0.37; x <= x1; x += 31.1 / Math.sqrt(LONG))
    for (let y = y0; y <= y1; y += 17.3 / Math.sqrt(LONG))
      for (const z of [R, 80]) {
        world.load(empty)
        if (!mayStart(x, y) || !world.isFree([x, y, z], R)) continue
        balls++
        const id = world.add(state([x, y, z]))
        const stuck = new Stuck(world, { seconds: 4 })
        for (let step = 0, text; step < 40 * 240 && world.ball(id)!.y > y0 - 60 && !text; step++) {
          world.step()
          if ((text = stuck.look())) rests.add(`from ${x}, ${y}, ${z}: ${text}`)
        }
      }
  assert.ok(balls > 500, `${balls} balls`)
  return rests
}

test('no solid of the guide holds a ball for ever', async () => {
  const { world } = await read<{ world: World }>(wholeCode, 'world')
  for (const { id } of world.balls) world.remove(id)
  // Who starts in the closed space under the ramp or the loop stays there.
  const isUnder = (x: number, y: number): boolean =>
    (Math.abs(x + 180) < 26 && y > 340 && y < 470) || (Math.abs(x - 110) < 34 && y < 245)
  assert.deepEqual(
    restsIn(world, [-245, 40, 900, 990], (x, y) => !isUnder(x, y)),
    new Set(),
  )
})

test('no place of the whole table holds a ball for ever, but the plunger', async () => {
  const { arcade, game } = await openWhole('rests')
  arcade.remove(game.ball)
  const rests = restsIn(arcade, [-245, -20, 250, 960])
  assert.deepEqual(new Set([...rests].filter((text) => !text.includes('plunger'))), new Set())
})

test('a ball on the one-way gate of the guide rolls off, wherever it comes down', async () => {
  const gate = /world\.put\((\{\n  id: 'gate',[^]*?^\})\)/m.exec(guide)![1]!
  const { it } = await read<{ it: Solid }>(`const it = ${gate}`, 'it')
  const side = solid('side', { is: 'wall', path: [[-250, 0], [-250, 1000]], thick: 10, top: 40 })
  for (let x = -231; x <= -115; x += 5.7)
    for (const vy of [0, -1]) {
      const world = open([floor(-600, -100, 600, 1200), side, it], SLOPE)
      const id = world.add(state([x, 850, R], [0, vy, 0]))
      run(world, 6 * 240)
      assert.ok(world.ball(id)!.y < 600, `from ${x} with ${vy} m/s, it is at ${world.ball(id)!.y}`)
    }
}) // prettier-ignore

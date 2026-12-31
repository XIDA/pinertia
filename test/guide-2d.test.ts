// What the guide says about 2D worlds is true: its bridge, how a flipper shoots there, and how a held ball, a ball that grows, and a picture that moves behave.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createWorld, slope, type Ball2D, type Motion2D, type World, type World2D, type XY } from '../src/index.ts'
import { pieceWith, read } from './guide.ts'
import { dice, near } from './support.ts'

const LONG = process.env['LONG'] ? 20 : 1

test('no ball of the bridge in the guide is on the wrong layer, also not a slow one that rolls back', async () => {
  const { screen, one, stepBridge } = await read<{ screen: World2D; one: number; stepBridge: () => void }>(pieceWith('function stepBridge'), 'screen', 'one', 'stepBridge') // prettier-ignore
  assert.ok(screen.ball(one)!.y > 400 && screen.ball(one)!.layer === 0, 'it went over the street')
  const d = dice(4)
  let [over, back, lost] = [0, 0, 0]
  for (let i = 0; i < 1500 * LONG; i++) {
    // Up the bridge from below and down it from above, mostly too slow to get to the other end.
    const isUp = i % 3 > 0
    const at = [d.between(175, 235), isUp ? d.between(440, 500) : d.between(60, 180)] as const
    if (!screen.isFree(at, 13.5, { ball: one, layer: 0 })) continue
    screen.place(one, { at, velocity: [d.between(-0.2, 0.2), isUp ? -d.between(0.2, 1.4) : d.between(-0.5, 2)], layer: 0 })
    let highest = 0
    for (let step = 0; step < 480; step++) {
      stepBridge()
      const { x, y, layer } = screen.ball(one)!
      if (layer === 1) {
        highest++
        // Between the rails, or just out of an end. The step after that, it is sent down.
        if (x < 180 || x > 230 || y < 170 || y > 450) lost++
      }
    }
    if (highest === 0) continue
    if (screen.ball(one)!.y > 300 !== isUp) over++
    else back++
  }
  assert.equal(lost, 0)
  assert.ok(over > 50 * LONG && back > 50 * LONG, `${over} went over it, and ${back} rolled back`)
})

/** How far up the best shot goes of a ball that rolls along a flipper, in mm. The table leans by 6.5 degrees, or its ball gets the pull of one that rolls there. */
function bestShot(is2D: boolean, up: number): number {
  const at = (x: number, y: number, z: number): never => (is2D ? [x, y] : [x, y, z]) as never
  let most = 0
  for (let far = -70; far < -25; far += 3) {
    const world = (is2D ? createWorld({ gravity: [0, -0.79] }) : createWorld({ gravity: slope(6.5) })) as World
    if (!is2D) world.put({ id: 'floor', shapes: [{ is: 'floor', outline: [[-300, -300], [300, -300], [300, 9000], [-300, 9000]], z: 0 }], bounce: 0.3, grip: 0.2 }) // prettier-ignore
    const shape = { is: 'wall', path: [[-95, 90], [-25, 90]], thick: 18, thickEnd: 12, ...(!is2D && { bottom: 3, top: 30 }) } // prettier-ignore
    world.put({ id: 'flipper', shapes: [shape], motion: { is: 'hinge', at: at(-95, 90, 0), stops: [-25, 25], tipSpeed: { up } }, bounce: { slow: 0.8, fast: 0.5 }, grip: 0.4 } as never) // prettier-ignore
    const ball = world.add({ at: at(-75, 107, 13.5) })
    for (let step = 0; step < 480 && world.ball(ball)!.x < far; step++) world.step()
    world.power('flipper', true)
    for (let step = 0; step < 2400 && (step < 30 || world.ball(ball)!.vy > 0); step++) world.step()
    most = Math.max(most, world.ball(ball)!.y - 90)
  }
  return most
}

test('the same flipper shoots almost twice as far in 2D, and with 3/4 of its speed as far as in 3D', () => {
  for (const up of [5, 8]) {
    const high = bestShot(false, up)
    const [same, less] = [bestShot(true, up) / high, bestShot(true, up * 0.75) / high]
    assert.ok(same > 1.75 && same < 2, `${same} times as far`)
    assert.ok(less > 0.9 && less < 1.15, `with 3/4: ${less} times`)
  }
})

test('no sensor sees a held ball: what changed is told when it is let go, or never if the sensor is gone by then', () => {
  for (const isGone of [false, true]) {
    const world = createWorld({ is2D: true })
    const eye = { id: 'eye', shapes: [{ is: 'wall', path: [[0, 0]], thick: 60 }], sensor: true } as const
    world.put(eye)
    const ball = world.add({ at: [100, 0] })
    world.hold(ball, true)
    world.place(ball, { at: [0, 0] })
    for (let i = 0; i < 9; i++) {
      world.step()
      assert.deepEqual(world.crossings, [])
    }
    if (isGone) world.remove('eye')
    world.hold(ball, false)
    world.step()
    assert.deepEqual(world.crossings.map(({ what }) => what), isGone ? [] : ['enter']) // prettier-ignore
  }
})

test('a ball that gets another size keeps the speed of its edge, and not its spin', () => {
  const world = createWorld({ is2D: true })
  const ball = world.add({ at: [0, 0], velocity: [1, 0], spin: 90 })
  world.change(ball, { radius: 27, mass: (27 / 13.5) ** 3 })
  const { vx, spin, mass } = world.ball(ball)!
  assert.ok(vx === 1 && near(spin, 45, 1e-9) && mass === 8)
  world.change(ball, { mass: 1, layer: 5, bounce: 0.5 })
  assert.ok(near(world.ball(ball)!.spin, 45, 1e-9))
})

test('a picture stands where the solid is, if it moves as the guide says', () => {
  const shapes = [{ is: 'wall', path: [[30, 10], [70, 10]], thick: 10 }] as const // prettier-ignore
  const turned = ([x, y]: XY, [ox, oy]: XY, angle: number): XY => {
    const [c, s] = [Math.cos((angle * Math.PI) / 180), Math.sin((angle * Math.PI) / 180)]
    return [ox + (x - ox) * c - (y - oy) * s, oy + (x - ox) * s + (y - oy) * c]
  }
  const moved: Record<string, (point: XY, world: World2D, motion: Motion2D & { at?: XY; along?: XY }) => XY> = {
    hinge: (point, world, { at }) => turned(point, at!, world.moved('it')),
    turn: (point, world, { at }) => turned(point, at!, world.moved('it')),
    slide: ([x, y], world, { along }) => [x + along![0] * world.moved('it'), y + along![1] * world.moved('it')],
    carried: (point, world, { at }) => {
      const { at: to, angle } = world.where('it')
      const [x, y] = turned(point, at!, angle)
      return [x + to[0] - at![0], y + to[1] - at![1]]
    },
    pushed: ([x, y], world, { at }) => {
      const to = world.where('it').at
      return [x + to[0] - at![0], y + to[1] - at![1]]
    },
  }
  const motions: Motion2D[] = [
    { is: 'hinge', at: [30, 10], stops: [0, 60], tipSpeed: { up: 1 } },
    { is: 'turn', at: [20, 0] },
    { is: 'slide', along: [0.6, 0.8] },
    { is: 'carried', at: [50, 0] },
    { is: 'pushed', at: [40, 0], mass: 1, within: [[-500, -500], [500, -500], [500, 500], [-500, 500]] }, // prettier-ignore
  ]
  for (const motion of motions) {
    const world = createWorld({ is2D: true })
    const block = { is: 'block', corners: shapes[0].path, round: 5 } as const
    world.put({ id: 'it', shapes: motion.is === 'pushed' ? [block] : shapes, motion, bounce: 0.5, grip: 0.2 })
    if (motion.is === 'hinge') world.power('it', true)
    if (motion.is === 'pushed') world.push('it', [0.3, 0.2])
    for (let i = 0; i < 20; i++) {
      if (motion.is === 'turn' || motion.is === 'slide') world.aim('it', world.moved('it') + 1.5)
      if (motion.is === 'carried') world.carry('it', { at: [50 + i, 2 * i], angle: 3 * i })
      world.step()
    }
    // The gap of a tiny ball at its three points: deep inside, and as deep at both ends.
    for (const point of [
      [30, 10],
      [50, 10],
      [70, 10],
    ] as const) {
      // prettier-ignore
      const at = moved[motion.is]!(point, world, motion)
      assert.ok(near(world.room(at, 0), -5, 1e-6), `${motion.is}: ${world.room(at, 0)} at ${at}`)
    }
    assert.ok(Math.hypot(...(moved[motion.is]!([70, 10], world, motion).map((x, i) => x - [70, 10][i]!) as [number, number])) > 5, 'it has moved') // prettier-ignore
  }
})

test('in the arena of the guide, a shot comes home through a wall and enemies, which stop all others', async () => {
  type Arena = { arena: World2D; player: number; enemy: number; shot: number; stick: { x: number; y: number }; aimLine: (from: XY, way: XY, radius: number, ball?: number) => XY[]; freeNear: (at: XY, radius: number) => XY | null } // prettier-ignore
  const { arena, player, enemy, shot, stick, aimLine, freeNear } = await read<Arena>(`const line = (path, thick = 10) => ({ is: 'wall', path, thick })\n${pieceWith('function aimLine')}`, 'arena', 'player', 'enemy', 'shot', 'stick', 'aimLine', 'freeNear') // prettier-ignore
  const steps = (count: number, look = (): void => {}): void => {
    for (let i = 0; i < count; i++) {
      arena.step()
      look()
    }
  }
  const ball = (id: number): Ball2D => arena.ball(id)!
  const far = (a: number, b: number): number => Math.hypot(ball(a).x - ball(b).x, ball(a).y - ball(b).y)

  // An enemy in the way, right behind the wall, and the shot flies through both without a hit.
  arena.place(enemy, { at: [340, 200] })
  let nearest = Infinity
  steps(240, () => {
    nearest = Math.min(nearest, far(shot, player))
    assert.ok(!arena.hits.some((hit) => hit.ball === shot), 'no wall stops it')
    assert.ok(!arena.ballHits.some((hit) => hit.ball === shot || hit.other === shot), 'and no enemy')
  })
  assert.ok(nearest < 18, `it came only as near as ${nearest} mm`)

  // It arrives from everywhere, however the player turns.
  const d = dice(8)
  for (let i = 0; i < 100 * LONG; i++) {
    const turn = d.between(0, 20)
    arena.place(shot, { at: [d.between(20, 580), d.between(20, 380)], velocity: [d.between(-2, 2), d.between(-2, 2)], layer: 2 })
    let step = 0
    for (; step < 480 && far(shot, player) > 18; step++) {
      stick.x = Math.cos((step * turn) / 240)
      stick.y = Math.sin((step * turn) / 240)
      arena.step()
    }
    assert.ok(step < 480, `shot ${i} is still ${far(shot, player)} mm away after 2 s`)
  }
  stick.x = stick.y = 0

  // On layer 0, the enemy and the wall both send it back, and layer 0 is no way out of a wall.
  arena.place(player, { at: [100, 200] })
  arena.place(enemy, { at: [200, 200] })
  arena.place(shot, { at: [150, 200], velocity: [1, 0], layer: 0 })
  steps(12)
  assert.ok(ball(shot).vx < 0, 'the enemy sent it back')
  arena.place(shot, { at: [300, 200], layer: 2 })
  assert.equal(arena.change(shot, { layer: 0 }), false, 'it is still in the wall')
  arena.place(shot, { at: [250, 200], velocity: [1, 0], layer: 0 })
  steps(24, () => assert.ok(ball(shot).x < 290))
  assert.ok(ball(shot).vx < 0, 'the wall sent it back')

  // The player is stopped by the wall and by the edge, and passes the enemy.
  stick.x = 1
  arena.place(enemy, { at: [200, 200] })
  steps(480)
  assert.ok(near(ball(player).x, 283, 0.02), `the wall stops the player at 283, not at ${ball(player).x}`)
  stick.x = -1
  steps(960)
  assert.ok(near(ball(player).x, 17, 0.02), `the edge stops the player at 17, not at ${ball(player).x}`)

  // A shot flies as the aim line says, over three bounces.
  arena.place(enemy, { at: [560, 30] })
  const force = arena.force
  arena.force = null
  arena.place(shot, { at: [120, 60], velocity: [1.3, 0.9], layer: 0 })
  const seconds = 0.5
  const places = aimLine([120, 60], [1300 * seconds, 900 * seconds], 6, shot)
  assert.ok(places.length > 3, 'it bounces')
  const seen: XY[] = []
  steps(seconds * 240, () => seen.push(...arena.hits.map(({ place, away }): XY => [place[0] + 6 * away[0], place[1] + 6 * away[1]])))
  const all = [...seen, [ball(shot).x, ball(shot).y] as const]
  assert.equal(all.length, places.length - 1)
  for (const [i, [x, y]] of all.entries()) assert.ok(near(x, places[i + 1]![0], 0.01) && near(y, places[i + 1]![1], 0.01), `place ${i}: ${x} ${y}, and not ${places[i + 1]}`) // prettier-ignore
  arena.force = force

  // In a corner, no place is outside of the edge.
  for (let i = 0; i < 5; i++) {
    const [x, y] = freeNear([590, 390], 14)!
    assert.ok(x < 581.01 && y < 381.01, `${x} ${y}`)
    arena.add({ at: [x, y], radius: 14, tag: 'enemy' })
  }

  // 200 enemies come to one place, until none is free there.
  let last: XY | null = null
  let count = 0
  for (; count < 200 && (last = freeNear([450, 200], 14)); count++) arena.add({ at: last, radius: 14, tag: 'enemy' })
  assert.ok(count > 20 && last === null, `${count} found a place`)
  assert.ok(arena.balls.every(({ x, y }) => x > 0 && x < 600 && y > 0 && y < 400))
})

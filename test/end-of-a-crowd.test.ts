// A crowd lets its balls be a little in each other and parts them by their place. When it ends, the exact way must not make a speed of what is left: that would be
// energy from nothing. Without gravity one can see it best, because there energy can only get less.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { World, XY } from '../src/index.ts'
import { Watch } from '../src/testing.ts'
import { ballsOf, cup, deepest, make, membersOf } from './crowd-scenes.ts'
import { dice, solid, wall } from './support.ts'

/** Of the mass and the speed of all balls, in J, if a ball of mass 1 has 80 g. */
const energyOf = ({ balls }: World): number =>
  balls.reduce((sum, { mass, vx, vy, vz }) => sum + 0.04 * mass * (vx * vx + vy * vy + vz * vz), 0)
/** The balls that no crowd has now, and that one has left in something. */
const leftOf = (world: World): number => ballsOf(world).filter(({ leftDeep, wasInCrowd }) => leftDeep && !wasInCrowd).length

/** 26 uneven balls in a row, turned by `turn` in radians, and a wall at its end. The first one is shot at the others. */
function row(seed: number, turn = 0): World {
  const d = dice(seed)
  d.next()
  d.next()
  const world = make(true)
  world.gravity = [0, 0, 0]
  world.ballBounce = 0.5
  world.ballGrip = 0
  const radii = Array.from({ length: 26 }, (_, i) => (i === 0 ? 4 : i === 1 ? 25 : d.between(4, 25)))
  const at = (x: number, y = 0): XY => [x * Math.cos(turn) - y * Math.sin(turn), x * Math.sin(turn) + y * Math.cos(turn)]
  const end = radii.reduce((sum, radius) => sum + 2 * radius, 0) + d.between(1, 30) + 50
  world.put(solid('end', wall([at(end + 4, -80), at(end + 4, 80)], 4, -80, 80), { bounce: 1, grip: 0 }))
  let x = 49
  radii.forEach((radius, i) => {
    const mass = i === 1 ? 1 : i === 0 ? 20 : d.between(1, 20)
    const speed = i === 0 ? d.between(4, 20) : 0
    x += radius + (i === 1 ? 1 : 0)
    world.add({ at: [...at(x), 0], radius, mass, velocity: [...at(speed), 0] })
    x += radius
  })
  return world
}

test('a row of uneven balls that has come to rest gets no speed', () => {
  let ended = 0
  for (let seed = 0; seed < 200; seed++) {
    const world = row(seed, seed % 2 ? seed : 0)
    let [before, worst] = [energyOf(world), 0]
    for (let step = 0; step < 60; step++) {
      const was = membersOf(world)
      world.step()
      if (was > 0 && membersOf(world) === 0) ended++
      const now = energyOf(world)
      // The exact way alone gives up to 0.00006 J, from overlaps of its own.
      worst = Math.max(worst, now - before)
      before = now
    }
    assert.ok(worst < 1e-5, `seed ${seed}: ${worst} J from nothing`)
  }
  assert.ok(ended > 50, `only ${ended} crowds ended`)
})

test('what a crowd has left is parted by place, also at walls, where only one of two balls has room', () => {
  for (let seed = 0; seed < 40; seed++) {
    const { world, wide } = seed % 2 ? corner(seed, 2) : { world: row(seed), wide: 0 }
    for (let step = 0; step < 300; step++) world.step()
    assert.ok(deepest(world) < 4e-5, `seed ${seed}, ${wide} wide: ${deepest(world) * 1000} mm deep`)
  }
})

/** Uneven balls that lie along one wall, or along two, up to a corner. A heavy one is shot at them. The room is 90 mm high. */
function corner(seed: number, rows: 1 | 2): { world: World; wide: number } {
  const d = dice(seed)
  const world = make(true)
  world.gravity = [0, 0, 0]
  world.ballBounce = 0.3
  world.ballGrip = 0
  const radii = Array.from({ length: 28 }, () => d.between(6, 20))
  let [x, last] = [0, 0]
  const spots = radii.map((radius, i): readonly [XY, number] => {
    if (i % (28 / rows) === 0) [x, last] = [0, 0]
    x = last > 0 ? x + 2 * Math.sqrt(radius * last) : radius
    last = radius
    return [[x + 0.001, i < 28 / rows ? radius + 0.001 : HIGH - 0.001 - radius], radius]
  })
  const wide = Math.max(...spots.map(([at, radius]) => at[0] + radius))
  const line: XY[] = [[wide + 100, -5], [-5, -5], [-5, HIGH + 5], [wide + 100, HIGH + 5]] // prettier-ignore
  world.put(solid('room', wall(line, 5, -60, 60), { bounce: 0, grip: 0 }))
  for (const [at, radius] of spots) world.add({ at: [...at, 0], radius, mass: d.between(1, 20) })
  world.add({ at: [wide + 30, 60 - 15 * rows, 0], radius: 25, mass: 20, velocity: [-d.between(5, 20), d.between(-3, 3), 0] })
  return { world, wide }
}
const HIGH = 90

test('balls that a crowd has pressed against walls and into corners get no speed and go into no wall', () => {
  let [ended, left] = [0, 0]
  for (let seed = 0; seed < 60; seed++) {
    const { world, wide } = corner(seed, seed % 2 ? 1 : 2)
    let before = energyOf(world)
    for (let step = 0; step < 100; step++) {
      const was = membersOf(world)
      world.step()
      if (was > 0 && membersOf(world) === 0) ended++
      if (leftOf(world) > 0) left++
      const now = energyOf(world)
      assert.ok(now - before < 1e-6, `seed ${seed}, step ${step}: ${now - before} J from nothing`)
      before = now
      // A push may press a ball a little into a wall. The exact way alone gives up to 0.0079 mm here, and with crowds it is 0.0067.
      for (const { x, y, radius } of world.balls)
        if (x < wide) assert.ok(Math.min(x, y, HIGH - y) - radius > -0.008, `seed ${seed}, step ${step}: a ball is in a wall`)
    }
  }
  assert.ok(ended > 10 && left > 100, `${ended} crowds ended, and ${left} steps had something left`)
})

/** Uneven balls that fall into a cup. */
function uneven(seed: number, more: (world: World, wide: number) => void = () => {}): { world: World; wide: number } {
  const d = dice(seed)
  const wide = d.between(150, 300)
  const world = cup(true, wide)
  more(world, wide)
  const balls = d.pick([25, 40, 60])
  for (let i = 0; world.balls.length < balls; i++) {
    const radius = d.between(4, 16)
    const at = [d.between(25, wide - 25), 25 + i / 3, 0] as const
    if (world.isFree(at, radius)) world.add({ at, radius, mass: d.between(1, 20), velocity: [d.between(-0.5, 0.5), 0, 0] })
  }
  return { world, wide }
}
const isStill = ({ balls }: World): boolean => balls.every(({ vx, vy }) => Math.hypot(vx, vy) < 0.02)

const PILES = process.env['LONG'] ? 100 : 8
test(`${PILES} uneven piles come to rest and stay so, and no ball gets energy from nothing`, () => {
  for (let seed = 100; seed < 100 + PILES; seed++) {
    const { world, wide } = uneven(seed)
    const watch = new Watch(world, { deep: 0.3 })
    let last = 0
    for (let step = 1; step - last <= 120; step++) {
      const fault = watch.step()
      if (fault?.includes('energy')) assert.fail(`seed ${seed}, step ${step}: ${fault}`)
      if (!isStill(world)) last = step
      assert.ok(last < 480, `seed ${seed} still moves after 2 s`)
    }
    assert.ok(deepest(world, wide) < 2e-5, `seed ${seed}: ${deepest(world, wide) * 1000} mm deep`)
  }
})

const GATES = process.env['LONG'] ? 20 : 3
test('a gate that opens under such a pile lets it fall, and no ball gets energy from nothing', () => {
  let fell = 0
  for (let seed = 1; seed <= GATES; seed++) {
    // Until the game lets it go, a post holds the free end of the gate.
    const { world } = uneven(seed, (world, wide) => {
      world.put(solid('gate', wall([[wide / 2 - 45, 60], [wide / 2 + 40, 60]], 4, -40, 40), { motion: { is: 'hinge', at: [wide / 2 - 45, 60, 0], stops: [-80, 0], tipMass: 0.3, hang: 0 } })) // prettier-ignore
      world.put(solid('post', wall([[wide / 2 + 40, 40], [wide / 2 + 40, 48]], 3, -40, 40))) // prettier-ignore
    })
    const watch = new Watch(world, { deep: 0.3 })
    for (let step = 0; step < 420; step++) {
      if (step === 200) world.remove('post')
      const fault = watch.step()
      if (fault?.includes('energy')) assert.fail(`seed ${seed}, step ${step}: ${fault}`)
    }
    if (world.moved('gate') < -10) fell++
  }
  assert.ok(fell > GATES / 2, `${fell} gates opened`)
})

test('a save around the end of a crowd goes on with the same bits', () => {
  let ends = 0
  for (const seed of [76, 179, 44, 33, 3, 9]) {
    const build = (): World => (seed > 10 ? row(seed) : corner(seed, 1).world)
    const [world, twin] = [build(), build()]
    for (let step = 0; step < 100; step++) {
      const was = membersOf(world)
      const saved = JSON.parse(JSON.stringify(world.save()))
      twin.load(saved)
      world.step()
      twin.step()
      if (was > 0 && membersOf(world) === 0) ends++
      assert.deepEqual(twin.save(), world.save(), `seed ${seed}, step ${step}`)
    }
  }
  assert.ok(ends >= 4, `${ends} crowds ended`)
})

test('of two balls that a crowd has left in each other, the one with room goes, whichever of them is marked and whichever came first', () => {
  for (const isFirst of [true, false])
    for (const marked of [0, 1]) {
      const world = make(true)
      world.gravity = [0, 0, 0]
      world.put(solid('wall', wall([[-100, -5], [100, -5]], 5, -60, 60))) // prettier-ignore
      // One touches the wall. The other one touches it, and is then moved 0.009 mm into it.
      const places = [13.5, 40.5]
      const [low, high] = (isFirst ? places : places.toReversed()).map((y) => world.add({ at: [0, y, 0] }))
      const balls = ballsOf(world)
      balls[isFirst ? 1 : 0]!.y -= 0.009e-3
      balls[marked]!.leftDeep = true
      for (let step = 0; step < 240; step++) world.step()
      const apart = Math.abs(world.ball(low!)!.y - world.ball(high!)!.y)
      // From a thousandth of a millimeter on, they count as apart.
      assert.ok(apart > 27 - 0.001, `${isFirst}, ${marked}: ${27 - apart} mm are left`)
      assert.ok(balls.every(({ vy }) => vy === 0), `${isFirst}, ${marked}: a ball got speed`) // prettier-ignore
    }
})

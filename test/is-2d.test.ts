// A world is 2D or 3D from its first line on, says which, and never changes it.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createWorld, slope } from '../src/index.ts'
import type { World, World2D, WorldOptions } from '../src/index.ts'

const given = (options: unknown): World | World2D => createWorld(options as WorldOptions)

test('`is2D` or two numbers of gravity open a 2D world, and all else opens a 3D world', () => {
  for (const [options, is2D, gravity] of [
    [undefined, false, [0, 0, -9.81]],
    [{}, false, [0, 0, -9.81]],
    [{ is2D: false }, false, [0, 0, -9.81]],
    [{ is2D: undefined }, false, [0, 0, -9.81]],
    [{ gravity: undefined }, false, [0, 0, -9.81]],
    [{ gravity: slope(6.5) }, false, [...slope(6.5)]],
    [{ gravity: [0, 0, 0], is2D: false }, false, [0, 0, 0]],
    [{ is2D: true }, true, [0, 0]],
    [{ is2D: true, gravity: undefined }, true, [0, 0]],
    [{ is2D: true, gravity: [1, -9.81] }, true, [1, -9.81]],
    [{ gravity: [0, -9.81] }, true, [0, -9.81]],
    [{ gravity: [0, 0], maxBalls: 1, is2D: undefined }, true, [0, 0]],
  ] as const) {
    const world = given(options)
    assert.equal(world.is2D, is2D, JSON.stringify(options))
    assert.deepEqual(world.gravity, gravity)
  }
})

test('options that do not agree are told', () => {
  for (const [options, says] of [
    [{ is2D: true, gravity: [0, 0, -9.81] }, /gravity.*not two normal numbers.*this world is 2D/s],
    [{ is2D: true, gravity: slope(6.5) }, /not two normal numbers/],
    [{ is2D: false, gravity: [0, -9.81] }, /gravity.*not three normal numbers.*createWorld\({ is2D: true }\)/s],
    [{ is2D: true, gravity: null }, /not two normal numbers/],
    [{ gravity: [0] }, /not three normal numbers/],
    [{ gravity: [0, NaN] }, /not two normal numbers/],
    [{ gravity: null }, /not three normal numbers/],
    [{ is2D: 1 }, /"is2D" of "createWorld" is a number/],
    [{ is2D: 'true' }, /"is2D" of "createWorld" is the text/],
    [{ is2D: null }, /is2D/],
    [{ is2D: null, gravity: [0, 0] }, /is2D/],
    [{ is2D: 1, gravity: [0, 1] }, /"is2D" of "createWorld" is a number/],
    [{ is2d: true }, /"createWorld" has no field "is2d".*is2D/s],
    [{ is2D: true, layers: 3 }, /"createWorld" has no field "layers"/],
    [{ is2D: true, maxBalls: 0 }, /0 balls/],
  ] as const)
    assert.throws(
      () => given(options),
      (error: Error & { code: string }) => says.test(error.message) && error.code === 'bad-input',
      JSON.stringify(options),
    )
})

test('a world never changes its kind, and says how to open the other one', () => {
  for (const world of [createWorld(), createWorld({ is2D: true })] as { is2D: boolean }[]) {
    const before = world.is2D
    for (const to of [true, false])
      assert.throws(() => (world.is2D = to), { code: 'bad-input', message: /createWorld\({ is2D: true }\)/ })
    assert.equal(world.is2D, before)
  }
})

test('TypeScript knows the kind of a world', () => {
  const from: ReturnType<typeof createWorld> = createWorld()
  const [three, two]: [World, World2D] = [from, createWorld({ is2D: true })]
  // @ts-expect-error: three numbers in a 2D world.
  assert.throws(() => createWorld({ is2D: true, gravity: [0, 0, -9.81] }))
  // @ts-expect-error: two numbers in a 3D world.
  assert.throws(() => createWorld({ is2D: false, gravity: [0, -9.81] }))
  // @ts-expect-error: only `createWorld` decides it.
  assert.throws(() => (two.is2D = true))
  // @ts-expect-error: only `createWorld` decides it.
  assert.throws(() => (three.is2D = false))
  for (const world of [three, two] as (World | World2D)[]) {
    // The flag alone tells which numbers the calls take.
    const id = world.is2D ? world.add({ at: [1, 2] }) : world.add({ at: [1, 2, 3] })
    assert.equal(world.ball(id)!.x, 1)
  }
})

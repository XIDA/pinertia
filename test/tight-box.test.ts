// The box of a bar, which is each straight wall and each flipper, holds all of it and is hardly wider. Too small, and a ball goes through.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { measurePart } from '../src/solver/bounds.ts'
import { distanceTo } from '../src/solver/shapes.ts'
import { Part } from '../src/solver/world.ts'
import { seeded, type Random } from './random.ts'

/** Wider than this is a waste, narrower than 0 loses balls. */
const HAIR = 1.1e-6

/** A bar that leans in any way, or stands upright, or lies flat. */
function randomBar({ next: random }: Random, lean: 'upright' | 'flat' | 'any'): Part {
  const part = new Part()
  part.kind = 'flipper'
  const [turn, tilt, roll] = [6.3 * random(), lean === 'upright' ? 0 : lean === 'flat' ? Math.PI / 2 : 3.2 * random(), 6.3 * random()]
  const [ct, st, ci, si, cr, sr] = [turn, tilt, roll].flatMap((a) => [Math.cos(a), Math.sin(a)]) as [number, number, number, number, number, number] // prettier-ignore
  const size = { radius: 0.02 * random(), tipRadius: 0.02 * random(), length: 0.03 + 0.2 * random(), halfZ: 0.1 * random() }
  Object.assign(part, size, {
    ox: random() - 0.5, oy: random() - 0.5, oz: random() - 0.5,
    xx: ct * cr - st * ci * sr, xy: st * cr + ct * ci * sr, xz: si * sr,
    yx: -ct * sr - st * ci * cr, yy: -st * sr + ct * ci * cr, yz: si * cr,
    zx: st * si, zy: -ct * si, zz: ci,
  }) // prettier-ignore
  measurePart(part)
  return part
}

for (const lean of ['upright', 'flat', 'any'] as const)
  test(`the box holds each point of a bar and is hardly wider: ${lean}`, () => {
    const random = seeded(7)
    for (let n = 0; n < 400; n++) {
      const part = randomBar(random, lean)
      const low = [Infinity, Infinity, Infinity]
      const high = [-Infinity, -Infinity, -Infinity]
      for (const [along, r] of [[0, part.radius], [part.length, part.tipRadius]] as const) // prettier-ignore
        for (const z of [-part.halfZ, part.halfZ])
          for (let k = 0; k < 720; k++) {
            const x = along + r * Math.cos((k * Math.PI) / 360)
            const y = r * Math.sin((k * Math.PI) / 360)
            const at = [
              part.ox + part.xx * x + part.yx * y + part.zx * z,
              part.oy + part.xy * x + part.yy * y + part.zy * z,
              part.oz + part.xz * x + part.yz * y + part.zz * z,
            ] as const
            if (k % 90 === 0) assert.ok(Math.abs(distanceTo(part, ...at)) < 0.02, 'the point belongs to the bar')
            at.forEach((v, i) => {
              low[i] = Math.min(low[i]!, v)
              high[i] = Math.max(high[i]!, v)
            })
          }
      const box = [[part.minX, part.maxX], [part.minY, part.maxY], [part.minZ, part.maxZ]] as const // prettier-ignore
      box.forEach(([min, max], i) => {
        for (const room of [low[i]! - min, max - high[i]!])
          assert.ok(room > 0 && room < HAIR + 0.02 * 1e-5, `bar ${n}, axis ${i}: ${room} m of room`)
      })
    }
  })

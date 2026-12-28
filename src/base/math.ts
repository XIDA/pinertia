// Math with angles in degrees that gives the same bits in every browser and in Node.
// The language only fixes + - * / % and Math.sqrt, floor, abs, min, and max to the last bit. Math.sin and Math.cos may differ.
import { no } from './errors.ts'
import type { Degrees, XY, XYZ } from './units.ts'

/** The solver multiplies speeds and ways with each other, so the square must be a number, too. */
export const canUse = (value: number): boolean => Number.isFinite(value * value)

/** What a game may give. An area is a square, and the solver needs the square of areas: beyond this number, that is Infinity. No game comes near it. */
export const isNormal = (value: unknown): boolean => typeof value === 'number' && Math.abs(value) <= 1e77

/** One degree in radians. */
export const RADIANS: number = Math.PI / 180

/** 1/3!, 1/5!, and so on with alternating signs. For at most 45 degrees, the next term would be below the last bit. */
const SIN_TERMS = [
  1 / 355687428096000,
  -1 / 1307674368000,
  1 / 6227020800,
  -1 / 39916800,
  1 / 362880,
  -1 / 5040,
  1 / 120,
  -1 / 6,
  1,
]
const COS_TERMS = [1 / 20922789888000, -1 / 87178291200, 1 / 479001600, -1 / 3628800, 1 / 40320, -1 / 720, 1 / 24, -1 / 2, 1]

function series(terms: readonly number[], z: number): number {
  let sum = 0
  for (const term of terms) sum = sum * z + term
  return sum
}
const sinSmall = (radians: number): number => radians * series(SIN_TERMS, radians * radians)
const cosSmall = (radians: number): number => series(COS_TERMS, radians * radians)

/** Takes off quarter turns in degrees, where they are whole numbers. So sin(180) is exactly 0. */
function turned(angle: Degrees, quarterTurns: number): number {
  if (!isNormal(angle))
    no('bad-input', 'An angle', `it is ${typeof angle === 'number' ? angle : 'no number'}`, 'give a normal number, in degrees')
  // Up to there, a number of quarter turns has no rounding. Beyond, there would be no digits left for the part of a turn.
  const inTurn = Math.abs(angle) < 1e15 ? angle : angle % 360
  const quarters = Math.floor(inTurn / 90 + 0.5)
  const rest = (inTurn - quarters * 90) * RADIANS
  const quarter = quarters + quarterTurns - 4 * Math.floor((quarters + quarterTurns) / 4)
  if (quarter === 0) return sinSmall(rest)
  if (quarter === 1) return cosSmall(rest)
  return quarter === 2 ? -sinSmall(rest) : -cosSmall(rest)
}

/** The sine of an angle in degrees, with the same bits in every browser, which `Math.sin` does not promise. So a game can place its solids and lead them with it. `sin(180)` is exactly 0. An angle that is no normal number is an error. */
export const sin = (angle: Degrees): number => turned(angle, 0)

/** The cosine of an angle in degrees, with the same bits in every browser, which `Math.cos` does not promise. `cos(90)` is exactly 0. An angle that is no normal number is an error. */
export const cos = (angle: Degrees): number => turned(angle, 1)

/** Seen from above. */
export const distance = (a: XY | XYZ, b: XY | XYZ): number =>
  Math.sqrt((b[0] - a[0]) * (b[0] - a[0]) + (b[1] - a[1]) * (b[1] - a[1]))

/**
 * Does this closed outline run around the point? It may have dents, run either way, and cross itself. Each side that crosses a ray to the right
 * counts, up as 1 and down as -1, and the sum says how often the outline goes around: the winding number, as "nonzero" fills a shape in SVG.
 * An end of a side counts as below the ray if it lies on it. So a corner is crossed once, a level side never, and each point on the border has one fixed answer.
 */
export function isInside(outline: readonly XY[], x: number, y: number): boolean {
  let rounds = 0
  let [fromX, fromY] = outline[outline.length - 1]!
  for (const [toX, toY] of outline) {
    // It starts from the end of the side. That is part of `behavior`: from the other end, the last bit of the crossing can differ.
    if (fromY > y !== toY > y && x < toX + ((y - toY) * (fromX - toX)) / (fromY - toY)) rounds += toY > y ? 1 : -1
    fromX = toX
    fromY = toY
  }
  return rounds !== 0
}

// Small math helpers.
// Only + - * / and Math.sqrt, floor, abs, min, max are allowed in this solver: the language standard fixes their result to the last bit.
// Math.sin, cos, and atan2 may differ between browsers, so replays would drift apart. That is why they are written here.
// The order of the operations matters for the last bit too. Do not "simplify" a formula in this folder.

const TWO_OVER_PI = 0.6366197723675814
const HALF_PI = 1.5707963267948966
const PI = 3.141592653589793
// Half of pi in two parts, so that no digits get lost when many quarter turns are taken off: its first 33 bits, and the rest.
// This is the usual way to split it, by Cody and Waite.
const HALF_PI_LARGE_PART = 1.5707963267341256
const HALF_PI_SMALL_PART = 6.077100506506192e-11

/** Result of sinCos(). Shared, so that no memory is needed: read it at once. */
export const angle = { sin: 0, cos: 1 }

export function sinCos(radians: number): void {
  const quarterTurns = Math.floor(radians * TWO_OVER_PI + 0.5)
  const y = radians - quarterTurns * HALF_PI_LARGE_PART - quarterTurns * HALF_PI_SMALL_PART
  const z = y * y
  const sin =
    y * (1 + z * (-1 / 6 + z * (1 / 120 + z * (-1 / 5040 + z * (1 / 362880 + z * (-1 / 39916800 + z * (1 / 6227020800)))))))
  const cos =
    1 +
    z *
      (-0.5 + z * (1 / 24 + z * (-1 / 720 + z * (1 / 40320 + z * (-1 / 3628800 + z * (1 / 479001600 + z * (-1 / 87178291200)))))))
  const quarter = quarterTurns - 4 * Math.floor(quarterTurns * 0.25)
  if (quarter === 0) {
    angle.sin = sin
    angle.cos = cos
  } else if (quarter === 1) {
    angle.sin = cos
    angle.cos = -sin
  } else if (quarter === 2) {
    angle.sin = -sin
    angle.cos = -cos
  } else {
    angle.sin = -cos
    angle.cos = sin
  }
}

/** Angle of the direction (x, y), from -pi to pi. Halves the angle three times, then uses a short series. */
export function angleOf(y: number, x: number): number {
  const length = Math.sqrt(x * x + y * y)
  if (length === 0) return 0
  let c = Math.abs(x) / length
  let s = Math.abs(y) / length
  const steep = s > c
  if (steep) {
    const swap = c
    c = s
    s = swap
  }
  let t = s / c
  t = t / (1 + Math.sqrt(1 + t * t))
  t = t / (1 + Math.sqrt(1 + t * t))
  t = t / (1 + Math.sqrt(1 + t * t))
  const z = t * t
  let result =
    8 * t * (1 + z * (-1 / 3 + z * (1 / 5 + z * (-1 / 7 + z * (1 / 9 + z * (-1 / 11 + z * (1 / 13 + z * (-1 / 15))))))))
  if (steep) result = HALF_PI - result
  if (x < 0) result = PI - result
  return y < 0 ? -result : result
}

export function dot(ax: number, ay: number, az: number, bx: number, by: number, bz: number): number {
  return ax * bx + ay * by + az * bz
}

export function lengthOf(x: number, y: number, z: number): number {
  return Math.sqrt(x * x + y * y + z * z)
}

export function clamp(value: number, low: number, high: number): number {
  return value < low ? low : value > high ? high : value
}

/** Not `length = 0`: that throws the room of the list away, and the next step would need new room. */
export function empty(list: unknown[]): void {
  while (list.length > 0) list.pop()
}

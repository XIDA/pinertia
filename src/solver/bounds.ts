// The box around a part. The grid and the contact search use it to skip parts that are far away.
// A box that is too large only costs time. A box that is too small loses balls.

import { FAR } from './constants.ts'
import { angle, angleOf, sinCos } from './math.ts'
import type { Part } from './world.ts'

const ARC_PIECES = 32
/** For rounding, and for what touches a part from just outside. */
const HAIR = 1e-6

/** Also works out the numbers that a triangle needs. */
export function measurePart(part: Part): void {
  measureBox(part)
  measureLayer(part)
}

function measureBox(part: Part): void {
  emptyBox(part)
  switch (part.kind) {
    case 'triangle':
      measureTriangle(part)
      return
    case 'flipper': {
      const pad = Math.max(part.radius, part.tipRadius) + part.halfZ
      include(part, 0, 0, 0, pad)
      include(part, part.length, 0, 0, pad)
      const { minX, minY, maxX, maxY } = part
      part.wide = { minX, minY, maxX, maxY }
      emptyBox(part)
      includeDisc(part, 0, part.radius)
      includeDisc(part, part.length, part.tipRadius)
      return
    }
    case 'line':
      include(part, 0, 0, 0, 0)
      include(part, part.length, 0, 0, 0)
      return
    default:
      measureRoundPart(part)
  }
}

function emptyBox(part: Part): void {
  part.minX = part.minY = part.minZ = FAR
  part.maxX = part.maxY = part.maxZ = -FAR
}

/** One end of a bar: a round disc, as thick as the bar. A wall stands upright, so its height must not make the box wider. */
function includeDisc(part: Part, x: number, radius: number): void {
  const room = (up: number): number => radius * Math.sqrt(Math.max(0, 1 - up * up)) + part.halfZ * Math.abs(up) + HAIR
  include(part, x, 0, 0, room(part.zx), room(part.zy), room(part.zz))
}

function measureLayer(part: Part): void {
  // A bend lies on its side, and nothing of it stands upright.
  if (part.kind === 'triangle' || part.halfAngle > 0 || part.kind === 'line') {
    part.layerLow = part.minZ
    part.layerHigh = part.maxZ
    return
  }
  const upright = Math.abs(part.zz)
  // How much of a radius goes up and down, 0 if the part stands upright.
  const lying = Math.sqrt(part.xz * part.xz + part.yz * part.yz)
  part.layerLow = FAR
  part.layerHigh = -FAR
  const add = (z: number, radius: number, thick: number): void => {
    part.layerLow = Math.min(part.layerLow, z - radius * lying - thick)
    part.layerHigh = Math.max(part.layerHigh, z + radius * lying + thick)
  }
  if (part.kind === 'flipper') {
    add(part.oz, part.radius, part.halfZ * upright)
    add(part.oz + part.length * part.xz, part.tipRadius, part.halfZ * upright)
  } else if (part.kind === 'cylinder') {
    add(part.oz + part.low * part.zz, part.radius, 0)
    add(part.oz + part.high * part.zz, part.radius, 0)
  } else add(part.oz, part.kind === 'ring' ? part.outerRadius : part.radius, part.wireRadius)
}

/** Makes the box large enough for a point of the part (in its frame) with some room around it. */
function include(part: Part, x: number, y: number, z: number, roomX: number, roomY = roomX, roomZ = roomX): void {
  const wx = part.ox + part.xx * x + part.yx * y + part.zx * z
  const wy = part.oy + part.xy * x + part.yy * y + part.zy * z
  const wz = part.oz + part.xz * x + part.yz * y + part.zz * z
  part.minX = Math.min(part.minX, wx - roomX)
  part.maxX = Math.max(part.maxX, wx + roomX)
  part.minY = Math.min(part.minY, wy - roomY)
  part.maxY = Math.max(part.maxY, wy + roomY)
  part.minZ = Math.min(part.minZ, wz - roomZ)
  part.maxZ = Math.max(part.maxZ, wz + roomZ)
}

function measureTriangle(part: Part): void {
  part.sideXX = part.xx * part.xx + part.xy * part.xy + part.xz * part.xz
  part.sideYY = part.yx * part.yx + part.yy * part.yy + part.yz * part.yz
  include(part, 0, 0, 0, 0)
  include(part, 1, 0, 0, 0)
  include(part, 0, 1, 0, 0)
  const cx = part.xy * part.yz - part.xz * part.yy
  const cy = part.xz * part.yx - part.xx * part.yz
  const cz = part.xx * part.yy - part.xy * part.yx
  const length = Math.sqrt(cx * cx + cy * cy + cz * cz)
  part.zx = cx / length
  part.zy = cy / length
  part.zz = cz / length
  // The cross products with the normal keep their digits however narrow the triangle is. The products of the sides would lose them.
  part.shareXx = (part.yy * part.zz - part.yz * part.zy) / length
  part.shareXy = (part.yz * part.zx - part.yx * part.zz) / length
  part.shareXz = (part.yx * part.zy - part.yy * part.zx) / length
  part.shareYx = (part.zy * part.xz - part.zz * part.xy) / length
  part.shareYy = (part.zz * part.xx - part.zx * part.xz) / length
  part.shareYz = (part.zx * part.xy - part.zy * part.xx) / length
}

/** Walks along the arc. The pad covers what the arc sticks out between two points. */
function measureRoundPart(part: Part): void {
  const half = angleOf(Math.sqrt(Math.max(0, 1 - part.cosHalfAngle * part.cosHalfAngle)), part.cosHalfAngle)
  const outer = part.kind === 'ring' ? part.outerRadius : part.radius
  const pad = (outer * half * half) / 2000 + (part.kind === 'wire' ? part.wireRadius : 0)
  for (let i = 0; i <= ARC_PIECES; i++) {
    const at = half * (i / (ARC_PIECES / 2) - 1)
    sinCos(at)
    const cos = angle.cos
    const sin = angle.sin
    if (part.kind === 'cylinder') {
      include(part, outer * cos, outer * sin, part.low + part.lowRise * at, pad)
      include(part, outer * cos, outer * sin, part.high + part.highRise * at, pad)
    } else if (part.kind === 'wire') {
      include(part, outer * cos, outer * sin, part.rise * at, pad)
    } else {
      include(part, outer * cos, outer * sin, part.rise * at, pad)
      include(part, part.innerRadius * cos, part.innerRadius * sin, part.rise * at, pad)
    }
  }
}

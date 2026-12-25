// Random walls, arcs, roads, floors, and loops, and points on them where a hole would be: ends, edges, and corners.
import { lineOf, type Road, type RoadPiece, type Shape, type XY, type XYZ } from '../src/index.ts'
import { facesOf, sectionsOf } from '../src/testing/reference.ts'
import { R, type dice } from './support.ts'

type Dice = ReturnType<typeof dice>
export interface RandomShape {
  readonly shape: Shape
  /** A point on its surface or inside of it. */ readonly spot: () => XYZ
}
export type Kind = Shape['is'] | 'road in pieces' | 'leaning floor' | 'road like a wave' | 'floor with corners on its sides'
export const KINDS: readonly Kind[] = ['wall', 'arc', 'road', 'floor', 'road in pieces', 'leaning floor', 'road like a wave']
/** For scenes in which something rare must happen, which loops leave less room for. */
export const WITHOUT_LOOPS = KINDS.slice(0, 4)

const out = (at: readonly number[], angle: number, far: number): XY => [
  at[0]! + Math.cos(angle) * far,
  at[1]! + Math.sin(angle) * far,
]

export function randomShape(kind: Kind, d: Dice): RandomShape {
  const from = d.between(0, 40)
  const to = from + d.pick([d.between(1, 6), d.between(10, 40), d.between(40, 90)])
  const r = d.pick([d.between(0.5, 3), d.between(3, 12), d.between(12, 30)])
  const height = (): number => d.pick([from, to, d.between(from, to)])
  if (kind === 'wall') return randomWall(d, r, from, to, height)
  if (kind === 'arc') return randomArc(d, r, from, to, height)
  if (kind === 'road in pieces') return randomPieces(d, from)
  if (kind === 'leaning floor') return randomLeaning(d, from)
  if (kind === 'floor with corners on its sides') return randomSides(d, from)
  if (kind === 'road like a wave') return randomRoad(d, from, true)
  return kind === 'road' ? randomRoad(d, from) : randomFloor(d, from)
}

function randomWall(d: Dice, r: number, from: number, to: number, height: () => number): RandomShape {
  const path: XY[] = [[d.between(-30, 30), d.between(-30, 30)]]
  let angle = d.between(0, 6.28)
  for (let points = d.pick([1, 2, 2, 3, 4]); path.length < points; angle += d.between(-2.8, 2.8)) {
    path.push(out(path.at(-1)!, angle, d.between(1, 90)))
  }
  const end = path.length > 1 && d.next() < 0.4 ? { thickEnd: 2 * d.between(0.5, 25) } : {}
  const rEnd = end.thickEnd === undefined ? r : end.thickEnd / 2
  const spot = (): XYZ => {
    const i = Math.floor(d.next() * Math.max(1, path.length - 1))
    const [a, b, share] = [path[i]!, path[Math.min(path.length - 1, i + 1)]!, d.pick([0, 1, d.next(), d.next()])]
    const middle: XY = [a[0] + (b[0] - a[0]) * share, a[1] + (b[1] - a[1]) * share]
    // Only the last piece gets thinner or thicker.
    const here = i >= path.length - 2 ? r + (rEnd - r) * share : r
    return [...out(middle, d.between(0, 6.28), d.pick([here, d.next() * here])), height()]
  }
  return { shape: { is: 'wall', path, thick: 2 * r, bottom: from, top: to, ...end }, spot }
}

function randomArc(d: Dice, r: number, from: number, to: number, height: () => number): RandomShape {
  const at: XY = [d.between(-30, 30), d.between(-30, 30)]
  const radius = r + d.between(0.5, d.pick([15, 120]))
  const start = d.between(-400, 400)
  const sweep = d.pick([360, 360, d.between(1, 60), d.between(60, 360)])
  const spot = (): XYZ => {
    const angle = ((start + d.pick([0, 1, d.next(), d.next(), d.next()]) * sweep) * Math.PI) / 180
    return [...out(at, angle, radius + d.pick([-r, r, d.between(-r, r)])), height()]
  }
  return { shape: { is: 'arc', at, radius, start, sweep, thick: 2 * r, bottom: from, top: to }, spot }
}

/** Bends that climb too: up to 30 degrees steep, with a radius down to one road width. A wave goes up and down on its way, up to 70 degrees steep. */
function randomRoad(d: Dice, z: number, isWave = false): RandomShape {
  const width = d.between(20, 80)
  const isBent = d.next() < 0.6
  const points = isBent ? d.pick([4, 6, 9]) : d.pick([2, 3])
  const piece = isBent ? width * d.between(0.3, 0.8) : Math.max(width * 0.7, d.between(30, 90))
  const radius = width * d.pick([1, d.between(1, 3)])
  const turn = isBent ? d.pick([-1, 1]) * 2 * Math.asin(piece / 2 / radius) : 0
  const climb = d.pick([0, 1, d.between(-1, 1)]) * Math.tan(Math.PI / 6)
  const path: XYZ[] = [[d.between(-20, 20), d.between(-20, 20), z]]
  for (let angle = d.between(0, 6.28); path.length < points; angle += turn) {
    path.push([
      ...out(path.at(-1)!, angle, piece),
      path.at(-1)![2] + piece * (isWave ? d.pick([0.5, 0.5, 2.7]) * d.between(-1, 1) : climb),
    ])
  }
  return onFaces(d, { is: 'road', path, width, side: d.pick([0, d.between(1, 6), d.between(6, 40)]) })
}

function randomFloor(d: Dice, z: number): RandomShape {
  const [points, radius, way] = [Math.floor(d.between(3, 9)), d.between(10, 90), d.pick([1, -1])]
  const outline = Array.from({ length: points }, (_, i): XY => {
    const [x, y] = out([0, 0], ((i + d.between(0.1, 0.9)) / points) * 6.283 * way, radius)
    return [x, y * 0.7]
  })
  return onFaces(d, { is: 'floor', outline, z })
}

function randomLeaning(d: Dice, z: number): RandomShape {
  const { shape } = randomFloor(d, z)
  if (shape.is !== 'floor') throw new Error('no floor')
  const [dx, dy] = [d.pick([0, d.between(-3, 3)]), d.between(-3, 3)]
  // Its plane goes through the middle of its outline, up to almost upright.
  return onFaces(d, { is: 'floor', outline: shape.outline.map(([x, y]): XYZ => [x, y, z + x * dx + y * dy]) })
}

/** Leaning, with more corners on its sides, also beside the first one, and the same corner twice. */
function randomSides(d: Dice, z: number): RandomShape {
  const { shape } = randomLeaning(d, z)
  if (shape.is !== 'floor' || shape.z !== undefined) throw new Error('no leaning floor')
  const { outline } = shape
  const more = outline.flatMap(([x, y, height], i): XYZ[] => {
    const [toX, toY, to] = outline[(i + 1) % outline.length]!
    const shares = d.pick([[], [0], [0.5], [0.25, 0.5], [d.next()]])
    return [0, ...shares].map((share) => [x + (toX - x) * share, y + (toY - y) * share, height + (to - height) * share])
  })
  const first = Math.floor(d.next() * more.length)
  return onFaces(d, { is: 'floor', outline: [...more.slice(first), ...more.slice(0, first)] })
}

/** Loops, waves, half pipes, and hills, also narrow, wide, and to the side as far as a road may. Those that run into themselves are drawn again. */
function randomPieces(d: Dice, z: number): RandomShape {
  for (;;) {
    const found = anyPieces(d, z)
    try {
      lineOf(found.shape as Road)
      return found
    } catch (error) {
      if (!(error as Error).message.includes('runs into itself')) throw error
    }
  }
}

function anyPieces(d: Dice, z: number): RandomShape {
  const side = d.pick([0, d.between(1, 6), d.between(6, 40)])
  let width = d.between(20, 80)
  const first = width
  const pieces = Array.from({ length: d.pick([1, 1, 2, 3]) }, (): RoadPiece => {
    const next = d.pick([width, width, d.between(20, 80)])
    const wider = Math.abs(next - width) / 2
    const mean = (next + width) / 2
    width = next
    const to = d.next() < 0.5 && wider === 0 ? {} : { width }
    if (d.next() < 0.3) return { go: d.between(5, 90), ...to }
    const isLoop = d.next() < 0.3
    const up = d.pick([1, 1, -1]) * (isLoop ? 360 : d.pick([d.between(20, 90), d.between(60, 355)]))
    const radius = (up > 0 ? side : 0) + d.pick([d.between(3, 30), R, d.between(30, 60), d.between(60, 150)])
    const most = (Math.abs(up) * Math.PI * (up > 0 ? radius - side : radius)) / 360 - wider
    // A piece that is too short to become so much wider gets a longer way.
    if (most < 1 || (isLoop && most < mean)) return { go: d.between(5, 90), ...to }
    const far =
      isLoop && (wider > 0 || d.next() < 0.7)
        ? d.between(mean, Math.min(most, mean * 2))
        : isLoop
          ? 0
          : d.pick([0, d.next() * Math.min(most, 60)])
    return { up, radius, ...(far > 0 && { shift: far * d.pick([1, -1]) }), ...to }
  })
  const shape: Shape = {
    is: 'road',
    at: [d.between(-20, 20), d.between(-20, 20), z],
    angle: d.between(-400, 400),
    ...(d.next() < 0.5 && { slope: d.between(-90, 90) }),
    width: first,
    side,
    pieces,
  }
  const sections = sectionsOf(shape)
  const spot = (): XYZ => {
    const [left, right, leftTop, rightTop] = d.pick(sections)(d.pick([0, 1, d.next(), d.next(), d.next(), d.next()]))
    const [a, b] = side > 0 ? d.pick([[left, right], [left, leftTop], [right, rightTop]] as const) : [left, right] // prettier-ignore
    const share = d.pick([0, 1, d.next(), d.next()])
    return [a[0] + (b[0] - a[0]) * share, a[1] + (b[1] - a[1]) * share, a[2] + (b[2] - a[2]) * share]
  }
  return { shape, spot }
}

function onFaces(d: Dice, shape: Parameters<typeof facesOf>[0]): RandomShape {
  const faces = facesOf(shape)
  const mix = (a: XYZ, b: XYZ, share: number): XYZ => [
    a[0] + (b[0] - a[0]) * share,
    a[1] + (b[1] - a[1]) * share,
    a[2] + (b[2] - a[2]) * share,
  ]
  const spot = (): XYZ => {
    const face = d.pick(faces)
    const i = Math.floor(d.next() * face.length)
    const share = (): number => d.pick([0, 1, d.next(), d.next()])
    return mix(mix(face[i]!, face[(i + 1) % face.length]!, share()), face[(i + 2) % face.length]!, d.pick([0, d.next()]))
  }
  return { shape, spot }
}

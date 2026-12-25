// Drawings of the shapes with the names of their fields, as SVG in the pages of the guide. Each one is calculated from numbers like those of a solid.
import { lineOf } from '../../src/index.ts'
import type { RoadPiece, Shape, Solid } from '../../src/base/api.ts'
import { printOf } from '../src/table/print.ts'

type Point = readonly [x: number, y: number]
type Place = readonly [x: number, y: number, z: number]

/** How something of the drawing is painted. src/styles/docs.css knows these names. */
type Paint = 'body' | 'edge' | 'across' | 'middle' | 'size' | 'ghost' | 'dot' | 'ground'

const RADIANS = Math.PI / 180
const round = (x: number): string => String(Math.round(x * 10) / 10)

/** Collects the lines of one drawing. Its places are in mm, with y up. */
class Drawing {
  private readonly parts: string[] = []
  private readonly seen: Point[] = []

  private put(points: readonly Point[]): string {
    this.seen.push(...points)
    return points.map(([x, y]) => `${round(x)},${round(-y)}`).join(' ')
  }

  line(paint: Paint, ...points: readonly Point[]): this {
    this.parts.push(`<polyline class="${paint}" points="${this.put(points)}"/>`)
    return this
  }

  area(paint: Paint, points: readonly Point[]): this {
    this.parts.push(`<polygon class="${paint}" points="${this.put(points)}"/>`)
    return this
  }

  dot(...points: readonly Point[]): this {
    for (const [x, y] of points) this.parts.push(`<circle class="dot" cx="${round(x)}" cy="${round(-y)}" r="2"/>`)
    return this
  }

  /** The name of a field. `side` says on which side of the place the word stands. */
  name(word: string, [x, y]: Point, side: 'left' | 'right' | 'middle' = 'right'): this {
    const anchor = { left: 'end', right: 'start', middle: 'middle' }[side]
    const far = word.length * 6.6
    this.put([[x - (side === 'right' ? 0 : side === 'left' ? far : far / 2), y - 5], [x + (side === 'left' ? 0 : side === 'right' ? far : far / 2), y + 9]])
    this.parts.push(`<text x="${round(x)}" y="${round(-y)}" text-anchor="${anchor}">${word}</text>`)
    return this
  }

  /** The outline of these solids, seen from above, so many times as large. */
  print(solids: readonly Solid[], scale: number): this {
    this.parts.push(`<g class="table" transform="scale(${scale})">${printOf(solids)}</g>`)
    return this
  }

  /** A line with a small bar at each end, from one place to another. */
  size(from: Point, to: Point): this {
    const [x, y] = [to[0] - from[0], to[1] - from[1]]
    const long = Math.hypot(x, y)
    const bar = ([a, b]: Point): Point[] => [[a - (y / long) * 3.5, b + (x / long) * 3.5], [a + (y / long) * 3.5, b - (x / long) * 3.5]]
    return this.line('size', from, to).line('size', ...bar(from)).line('size', ...bar(to))
  }

  /** The picture with its words for somebody who does not see it. */
  svg(about: string): string {
    const [xs, ys] = [this.seen.map(([x]) => x), this.seen.map(([, y]) => -y)]
    const [left, top] = [Math.min(...xs) - 6, Math.min(...ys) - 6]
    const [width, height] = [Math.max(...xs) + 6 - left, Math.max(...ys) + 6 - top]
    // All drawings have the same scale, so their words have one size.
    return `<svg style="width: ${round(width * 1.25)}px" viewBox="${[left, top, width, height].map(round).join(' ')}" role="img" aria-label="${about}">${this.parts.join('')}</svg>`
  }
}

/** The way from one angle to another around a middle. */
const around = ([x, y]: Point, radius: number, from: number, to: number): Point[] => {
  const pieces = Math.max(2, Math.ceil(Math.abs(to - from) / 6))
  return Array.from({ length: pieces + 1 }, (_, i) => {
    const angle = (from + ((to - from) * i) / pieces) * RADIANS
    return [x + radius * Math.cos(angle), y + radius * Math.sin(angle)]
  })
}

/** Seen from the front and a little from above. */
const seen = ([x, y, z]: Place): Point => [x + 0.4 * y, 0.5 * y + 0.85 * z]

/** The outer edge of all points together, without a dent. */
function hull(points: readonly Point[]): Point[] {
  const all = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1])
  const half = (side: readonly Point[]): Point[] => {
    const way: Point[] = []
    for (const point of side) {
      for (let last = way.at(-1), before = way.at(-2); last && before && (last[0] - before[0]) * (point[1] - before[1]) <= (last[1] - before[1]) * (point[0] - before[0]); last = way.at(-1), before = way.at(-2)) way.pop()
      way.push(point)
    }
    return way.slice(0, -1)
  }
  return [...half(all), ...half(all.reverse())]
}

/** The outline of a wall with two points, seen from above. */
const outlineOf = ([x, y]: Point, [toX]: Point, r: number, rEnd: number): Point[] => {
  // Both sides touch the two round ends, so they lean when the ends differ.
  const lean = Math.asin((r - rEnd) / (toX - x)) / RADIANS
  return [...around([x, y], r, 90 - lean, 270 + lean), ...around([toX, y], rEnd, -90 + lean, 90 - lean)]
}

function wall(): string {
  const [from, to]: [Point, Point] = [[0, 0], [150, 0]]
  const [r, rEnd, bottom, top] = [32, 18, 26, 80]
  const outline = outlineOf(from, to, r, rEnd)
  const at = (z: number) => ([x, y]: Point): Point => seen([x, y, z])
  const [a, b] = [at(top)(from), at(top)(to)]
  return new Drawing()
    .area('ground', hull(outline.map(at(0))))
    .area('body', hull([...outline.map(at(bottom)), ...outline.map(at(top))]))
    .area('body', outline.map(at(top)))
    .line('middle', a, b)
    .dot(a, b)
    .name('path', [a[0] + 60, a[1] + 4], 'middle')
    .size(seen([0, -r, top]), seen([0, r, top]))
    .name('thick', [seen([0, r, top])[0] - 2, seen([0, r, top])[1] + 6], 'middle')
    .size(seen([150, -rEnd, top]), seen([150, rEnd, top]))
    .name('thickEnd', [seen([150, rEnd, top])[0] + 4, seen([150, rEnd, top])[1] + 6], 'middle')
    .size([-46, 0], [-46, 0.85 * bottom])
    .name('bottom', [-52, 0.42 * bottom - 3], 'left')
    .size([184, 0], [184, 0.85 * top])
    .name('top', [190, 0.42 * top - 3])
    .line('ground', [-52, 0], [190, 0])
    .svg('A wall with two points, seen from the side. Its path is the middle line, thick is the whole width at the first point, and thickEnd at the last one. Bottom and top are heights from the floor.')
}

function arc(): string {
  const middle: Point = [0, 0]
  const [radius, half, start, sweep] = [92, 9, 20, 130]
  const at = (angle: number, far = radius): Point => around(middle, far, angle, angle)[0]!
  const [first, last] = [at(start), at(start + sweep)]
  return new Drawing()
    .line('ground', middle, [118, 0])
    .line('ghost', middle, first)
    .area('body', [
      ...around(middle, radius + half, start, start + sweep),
      ...around(last, half, start + sweep, start + sweep + 180),
      ...around(middle, radius - half, start + sweep, start),
      ...around(first, half, start - 180, start),
    ])
    .line('middle', ...around(middle, radius, start, start + sweep))
    .line('size', ...around(middle, 52, 0, start))
    .name('start', [58, 5])
    .line('size', ...around(middle, 34, start, start + sweep))
    .line('size', [at(start + sweep, 34)[0] + 1, at(start + sweep, 34)[1] + 8], at(start + sweep, 34), [at(start + sweep, 34)[0] + 8, at(start + sweep, 34)[1] + 5])
    .name('sweep', [2, 40], 'middle')
    .line('size', middle, last)
    .name('radius', [-48, 14], 'left')
    .size(at(65, radius - half), at(65, radius + half))
    .name('thick', at(65, radius + half + 5))
    .dot(middle)
    .name('at', [0, -14], 'middle')
    .svg('An arc, seen from above. At is the middle of its circle, and radius goes from there to the middle of its thickness. Start is the angle of its first end, counted from the right. Sweep is how far it goes on to the left.')
}

function road(): string {
  const path: Place[] = [[0, 0, 0], [70, 0, 34], [150, 0, 34]]
  const [half, side] = [40, 13]
  const edge = (y: number, up = 0): Point[] => path.map(([x, , z]) => seen([x, y, z + up]))
  const [a, b, c] = path.map(seen) as [Point, Point, Point]
  return new Drawing()
    .line('ground', [-20, 0], [196, 0])
    .area('body', [...edge(half), ...edge(half, side).reverse()])
    .area('body', [...edge(-half), ...edge(half).reverse()])
    .line('middle', a, b, c)
    .area('body', [...edge(-half), ...edge(-half, side).reverse()])
    .dot(a, b, c)
    .name('path', [b[0] + 30, b[1] + 4], 'middle')
    .size(seen([160, -half, 34]), seen([160, half, 34]))
    .name('width', [seen([160, 0, 34])[0] + 7, seen([160, 0, 34])[1] - 6])
    .size(seen([160, half, 34]), seen([160, half, 34 + side]))
    .name('side', [seen([160, half, 34])[0] + 7, seen([160, half, 34 + side / 2])[1] - 3])
    .svg('A road that goes up and then level, seen from the side. Its path is the center line with heights, width goes from one side to the other, and side is the height of its two side walls.')
}

/** A road in pieces that goes to the right: its two edges, and in its bends a line across every so many mm. */
function piecesOf(drawing: Drawing, pieces: readonly RoadPiece[], { at = [0, 0, 0], slope = 0, width = 40 }: { at?: Place; slope?: number; width?: number } = {}): void {
  const line = lineOf({ is: 'road', at, angle: 0, slope, pieces, width, side: 0 })
  const beside = ({ at: [x, y, z], left, width: wide }: (typeof line)[number], side: number): Point => seen([x + (left[0] * wide * side) / 2, y + (left[1] * wide * side) / 2, z])
  let [far, next] = [0, 0]
  line.forEach((point, i) => {
    if (i > 0) far += Math.hypot(...point.at.map((x, k) => x - line[i - 1]!.at[k]!))
    if (far < next && i < line.length - 1) return
    drawing.line('across', beside(point, -1), beside(point, 1))
    next = far + 11
  })
  for (const side of [1, -1]) drawing.line('edge', ...line.map((point) => beside(point, side)))
}

function loop(): string {
  const drawing = new Drawing().line('ground', [-10, 0], [186, 0])
  const [radius, shift] = [66, 44]
  piecesOf(drawing, [{ go: 90 }, { up: 360, radius, shift }, { go: 90 }], { at: [0, -20, 0] })
  const middle = seen([90, -20 + shift / 2, radius])
  return drawing
    .dot(middle)
    .line('size', middle, seen([90, -20 + shift / 2, 2 * radius]))
    .name('radius', [middle[0] + 5, middle[1] + 4])
    .name('up: 360', [middle[0] + radius + 12, middle[1] + 22])
    .name('go', seen([45, -26, 0]), 'middle')
    .name('go', seen([152, shift - 26, 0]), 'middle')
    .size(seen([196, -20, 0]), seen([196, -20 + shift, 0]))
    .name('shift', [seen([196, -20 + shift / 2, 0])[0] + 7, seen([196, -20 + shift / 2, 0])[1] - 6])
    .svg('A loop, seen from the side: a straight piece, a bend up by 360 degrees with its radius, and another straight piece. The shift moves the end of the bend to the side, beside its start.')
}

function halfPipe(): string {
  const radius = 62
  const drawing = new Drawing().line('ground', [-24, 0], [2 * radius + 40, 0])
  piecesOf(drawing, [{ up: 180, radius }], { at: [0, 0, radius], slope: -90, width: 60 })
  const middle = seen([radius, 0, radius])
  return drawing
    .dot(middle, seen([0, 0, radius]))
    .line('size', middle, seen([radius, 0, 0]))
    .name('radius', [middle[0] + 6, middle[1] - 26])
    .name('at', [seen([0, 0, radius])[0] - 8, seen([0, 0, radius])[1] - 3], 'left')
    .name('up: 180', [middle[0], middle[1] + 9], 'middle')
    .svg('A half pipe, seen from the side: one bend up by 180 degrees. It starts at its upper edge and goes straight down there.')
}

function hill(): string {
  const [bend, radius] = [40, 70]
  const drawing = new Drawing().line('ground', [-14, 0], [252, 0])
  const wide = radius * Math.sin(bend * RADIANS)
  piecesOf(drawing, [{ up: bend, radius }, { up: -2 * bend, radius }, { up: bend, radius }], { width: 50 })
  const high = 2 * radius * (1 - Math.cos(bend * RADIANS))
  return drawing
    .name(`up: ${bend}`, seen([wide / 2, -62, 0]), 'middle')
    .name(`up: ${-2 * bend}`, [seen([2 * wide, 25, high])[0], seen([2 * wide, 25, high])[1] + 9], 'middle')
    .name(`up: ${bend}`, seen([3.5 * wide, -62, 0]), 'middle')
    .svg('A hill, seen from the side: a bend up, one down of twice as much, and one up again.')
}

function hinge(): string {
  const axis: Point = [0, 0]
  const flipper = outlineOf([0, 0], [120, 0], 17, 10)
  const turned = (by: number) => ([x, y]: Point): Point => [x * Math.cos(by * RADIANS) - y * Math.sin(by * RADIANS), x * Math.sin(by * RADIANS) + y * Math.cos(by * RADIANS)]
  const at = (angle: number, far: number): Point => around(axis, far, angle, angle)[0]!
  return new Drawing()
    .area('ghost', flipper.map(turned(25)))
    .area('ghost', flipper)
    .area('body', flipper.map(turned(-25)))
    .line('ground', axis, [168, 0])
    .line('size', ...around(axis, 146, -25, 25))
    .line('size', [at(25, 146)[0] - 4, at(25, 146)[1] - 9], at(25, 146), [at(25, 146)[0] + 7, at(25, 146)[1] - 7])
    .name('stops[0], rest', [at(-25, 146)[0] + 6, at(-25, 146)[1] - 4])
    .name('0, as the shapes stand', [172, -4])
    .name('stops[1], end', [at(25, 146)[0] + 6, at(25, 146)[1] + 2])
    .dot(axis)
    .name('at', [0, 22], 'middle')
    .svg('A flipper, seen from above, in three positions: at its rest, 25 degrees to the right of the angle 0, at the angle 0, as its shapes stand, and at its end, 25 degrees to the left. It turns around at.')
}

/** The table that the guide builds, made from its own code. */
function wholeTable(text: string): string {
  const [, code] = /^```js\n([^]*?)^```/m.exec(text)!
  const table = new Function(`${code}\nreturn table`)() as Solid[]
  const scale = 0.36
  const at = (x: number, y: number): Point => [x * scale, y * scale]
  const drawing = new Drawing().print(table, scale)
  // What only counts has no outline.
  for (const { shapes, sensor } of table) if (sensor) for (const { path } of shapes as Extract<Shape, { is: 'wall' }>[]) drawing.line('ghost', ...path.map(([x, y]) => at(x, y)))
  const [left, right] = [-280, 324]
  for (const [word, x, y] of [['targets', -238, 375], ['outlane', -226, 205], ['inlane', -184, 165], ['flipper', -75, 82], ['drain', -245, -20]] as const) drawing.line('size', at(left, y), at(x, y)).name(word, [at(left, y)[0] - 5, at(left, y)[1] - 3], 'left')
  for (const [word, x, y] of [['bumper', 85, 710], ['ramp', 215, 585], ['slingshot', 136, 205], ['plunger', 280, 40]] as const) drawing.line('size', at(right, y), at(x, y)).name(word, [at(right, y)[0] + 5, at(right, y)[1] - 3])
  // The walls are thicker than their lines, and the arc is above them.
  return drawing.line('size', at(22, 980)).svg('The whole table, seen from above: three bumpers at the top, a ramp on the right, three targets on the left, and at the bottom two flippers with a slingshot, an inlane, and an outlane on each side. The plunger has its own lane on the right.')
}

const figure = (svg: string, words: string): string => `<figure class="drawing">${svg}<figcaption>${words}</figcaption></figure>`

/** The drawings of a part of the guide, each group before the line that starts with `before`. They get the text of the part. */
export const DRAWINGS: Readonly<Record<string, readonly { readonly before: string; readonly figures: (text: string) => readonly string[] }[]>> = {
  'Solids and their shapes': [
    {
      before: '| Shape | What it is |',
      figures: () => [figure(wall(), '<code>wall</code>, from the side'), figure(arc(), '<code>arc</code>, from above'), figure(road(), '<code>road</code>, from the side')],
    },
    {
      before: '- **A loop** needs',
      figures: () => [figure(loop(), 'A loop'), figure(halfPipe(), 'A half pipe'), figure(hill(), 'A hill')],
    },
  ],
  'A whole table': [{ before: '```js', figures: (text) => [figure(wholeTable(text), 'The table of this page, from above')] }],
  'Moving solids': [{ before: '**`turn` and `slide`**', figures: () => [figure(hinge(), 'A flipper is a <code>hinge</code>, here from above')] }],
}

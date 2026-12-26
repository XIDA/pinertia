// The debug drawing: what the engine knows of a table, as lines that lie exactly on its picture. This file is loaded only when somebody asks for it.
import { debugLines, type DebugKind } from 'pinertia/debug'
import { Color, DynamicDrawUsage, Float32BufferAttribute, InstancedBufferGeometry, InstancedInterleavedBuffer, InterleavedBufferAttribute, Mesh, ShaderMaterial, SRGBColorSpace, Vector2, Vector4, type Group } from 'three'
import type { Game } from './page.ts'
import { LINES, PASSES, type Stage } from './stage.ts'

/** How each kind looks: the name of its color in CSS, and how wide it is in pixels, less than 0 for a line with gaps. Chosen. */
const LOOKS: Readonly<Record<DebugKind, readonly [color: '--debug' | '--ink' | '--press', wide: number]>> = {
  still: ['--debug', 1.5],
  moving: ['--debug', 2.25],
  off: ['--debug', -1.25],
  sensor: ['--debug', -1.5],
  axis: ['--ink', -1.5],
  ball: ['--debug', 1.5],
  held: ['--debug', -1.5],
  strained: ['--press', 2.25],
  speed: ['--ink', 2.25],
  contact: ['--ink', 1.5],
  hit: ['--press', 2.25],
}
const KINDS = Object.keys(LOOKS) as DebugKind[]
/** What is drawn for a line of the engine: the line, an arrowhead at its end, or a dot at its start. */
const [LINE, HEAD, DOT] = [0, 1, 2] as const
/** With more balls than this, each one gets only its first circle, and no speed. Chosen. */
const MANY = 60
/** The floor is the page itself: its edges are far away, and its diagonal would only cross out the words. So would the walls that nobody sees and that only keep the balls on their table. */
const UNSEEN: readonly (string | undefined)[] = ['floor', 'fence', 'page', 'glass']
/** So many lines has this circle: the engine says it. */
const ROUND = 24

/** Each line is a flat piece that always has the same width on the screen. All of them have the depth 0, so nothing hides them. */
const VERTEX = `
attribute vec4 from;
attribute vec4 to;
uniform vec2 screen;
uniform vec4 looks[${KINDS.length}];
uniform vec4 paper;
varying vec3 vColor;
varying vec4 vPlace;
void main() {
  vec4 look = looks[int(from.w)];
  float more = paper.w;
  vec4 a = projectionMatrix * modelViewMatrix * vec4(from.xyz, 1.0);
  vec4 b = projectionMatrix * modelViewMatrix * vec4(to.xyz, 1.0);
  vec2 p = a.xy / a.w * screen * 0.5;
  vec2 q = b.xy / b.w * screen * 0.5;
  float far = length(q - p);
  vec2 along = far > 0.01 ? (q - p) / far : vec2(1.0, 0.0);
  vec2 across = vec2(-along.y, along.x) * position.y;
  float wide = abs(look.w) * 0.5 + more;
  vec2 at;
  vPlace = vec4(0.0);
  if (to.w < 0.5) {
    at = mix(p - along * wide, q + along * wide, position.x) + across * wide;
    if (look.w < 0.0) vPlace.x = position.x * far + 1.0;
  } else if (to.w < 1.5) {
    at = q + along * mix(-6.0 - more, 5.0 + 2.0 * more, position.x) + across * (5.0 + 1.6 * more) * (1.0 - position.x);
    if (far < 4.0) at = q;
  } else {
    vPlace.yzw = vec3(position.x * 2.0 - 1.0, position.y, 1.0);
    at = p + vPlace.yz * (4.5 + more);
  }
  vColor = more > 0.0 ? paper.rgb : look.rgb;
  gl_Position = vec4(at / (screen * 0.5), 0.0, 1.0);
}`
const FRAGMENT = `
varying vec3 vColor;
varying vec4 vPlace;
void main() {
  if (mod(vPlace.x, 8.0) > 5.0 || vPlace.w * length(vPlace.yz) > 1.0) discard;
  gl_FragColor = vec4(vColor, 1.0);
}`

/** So many numbers for each line: both of its ends, its look, and its form. */
const NUMBERS = 8

/** All lines of one table. */
class Sheet {
  private numbers = new Float32Array(NUMBERS * 1024)
  private count = 0
  private readonly geometry = new InstancedBufferGeometry()
  private readonly meshes: readonly Mesh[]

  constructor(group: Group, paints: readonly ShaderMaterial[]) {
    // Along the line from 0 to 1, and across it from -1 to 1.
    this.geometry.setAttribute('position', new Float32BufferAttribute([0, -1, 0, 1, -1, 0, 1, 1, 0, 0, 1, 0], 3))
    this.geometry.setIndex([0, 1, 2, 0, 2, 3])
    this.share()
    this.meshes = paints.map((paint, i) => {
      const mesh = new Mesh(this.geometry, paint)
      mesh.frustumCulled = false
      mesh.renderOrder = PASSES[i]!
      mesh.layers.set(LINES)
      return mesh
    })
    group.add(...this.meshes)
  }

  /** The graphics card reads the same numbers. */
  private share(): void {
    const all = new InstancedInterleavedBuffer(this.numbers, NUMBERS)
    all.setUsage(DynamicDrawUsage)
    this.geometry.setAttribute('from', new InterleavedBufferAttribute(all, 4, 0))
    this.geometry.setAttribute('to', new InterleavedBufferAttribute(all, 4, 4))
  }

  private put(points: Float32Array, i: number, size: number, look: number, form: number): void {
    const at = this.count++ * NUMBERS
    if (at === this.numbers.length) {
      const old = this.numbers
      this.numbers = new Float32Array(old.length * 2)
      this.numbers.set(old)
      this.geometry.dispose()
      this.share()
    }
    const { numbers } = this
    numbers[at] = points[i]!
    numbers[at + 1] = points[i + 1]!
    numbers[at + 2] = size === 3 ? points[i + 2]! : 0
    numbers[at + 3] = look
    numbers[at + 4] = points[i + size]!
    numbers[at + 5] = points[i + size + 1]!
    numbers[at + 6] = size === 3 ? points[i + 5]! : 0
    numbers[at + 7] = form
  }

  draw({ from, is2D = false, high = 1, kinds, balls = 0 }: Game): void {
    this.count = 0
    for (const { scale } of this.meshes) scale.z = high
    const isMany = balls > MANY
    const size = is2D ? 2 : 3
    for (const { kind, points, solid } of debugLines(from, isMany ? ['still', 'moving', 'ball'] : kinds)) {
      if (UNSEEN.includes(solid) && kind !== 'contact' && kind !== 'hit') continue
      const look = KINDS.indexOf(kind)
      const end = isMany && kind === 'ball' ? ROUND * 2 * size : points.length
      for (let i = 0; i < end; i += 2 * size) this.put(points, i, size, look, LINE)
      if (kind === 'speed') this.put(points, 0, size, look, HEAD)
      if (kind === 'hit') this.put(points, 0, size, look, DOT)
    }
    this.geometry.instanceCount = this.count
    const all = (this.geometry.getAttribute('from') as InterleavedBufferAttribute).data
    all.clearUpdateRanges()
    all.addUpdateRange(0, this.count * NUMBERS)
    all.needsUpdate = true
  }
}

export class Debug {
  private readonly stage: Stage
  private readonly sheets = new WeakMap<Group, Sheet>()
  private readonly screen = new Vector2()
  private readonly looks = KINDS.map(() => new Vector4())
  private readonly papers = [new Vector4(), new Vector4(0, 0, 0, 0)]
  /** First their edges in the color of the page, so that one sees them on everything, and then the lines. */
  private readonly paints: readonly ShaderMaterial[]

  constructor(stage: Stage) {
    this.stage = stage
    this.paints = this.papers.map((paper) => new ShaderMaterial({
      vertexShader: VERTEX, fragmentShader: FRAGMENT, depthTest: false, depthWrite: false, transparent: true,
      uniforms: { screen: { value: this.screen }, looks: { value: this.looks }, paper: { value: paper } },
    }))
    this.recolor()
  }

  /** Takes the colors from the page, as the stage does. */
  recolor(): void {
    const style = getComputedStyle(document.documentElement)
    const [color, rgb] = [new Color(), { r: 0, g: 0, b: 0 }]
    const put = (to: Vector4, name: string, w: number): void => {
      const { r, g, b } = color.set(style.getPropertyValue(name).trim() || 'black').getRGB(rgb, SRGBColorSpace)
      to.set(r, g, b, w)
    }
    KINDS.forEach((kind, i) => put(this.looks[i]!, LOOKS[kind][0], LOOKS[kind][1]))
    put(this.papers[0]!, '--paper', 1.25)
  }

  /** Puts the lines of this game where they are now. */
  draw(game: Game): void {
    this.screen.set(this.stage.size.width, this.stage.size.height)
    let sheet = this.sheets.get(game.group)
    if (!sheet) this.sheets.set(game.group, (sheet = new Sheet(game.group, this.paints)))
    sheet.draw(game)
  }
}

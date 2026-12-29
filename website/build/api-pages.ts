// Which public name stands on which page of the API. The words themselves come from the comments in the source.
export interface ApiPage {
  readonly path: string
  readonly title: string
  readonly description: string
  readonly words: string
  readonly names: readonly string[]
}

export const API_PAGES: readonly ApiPage[] = [
  {
    path: 'api',
    title: 'pinertia',
    description: 'What the package exports: createWorld, the numbers of the engine, and its errors.',
    words:
      'The main entry of the package. Lengths are in mm, speeds in m/s, accelerations in m/s², angles in degrees, times in seconds, and weights in steel balls.',
    names: [
      'createWorld',
      'WorldOptions',
      'CrowdWay',
      'slope',
      'sin',
      'cos',
      'STEPS_PER_SECOND',
      'limits',
      'PinertiaError',
      'ErrorCode',
      'behavior',
      'version',
    ],
  },
  {
    path: 'api/world',
    title: 'World',
    description: 'Every call and field of a Pinertia world: steps, solids, balls, events, questions, and saves.',
    words: '',
    names: ['World'],
  },
  {
    path: 'api/solids',
    title: 'Solids',
    description: 'Solids with their shapes, motions, and materials.',
    words: 'Everything that is not a ball. You give a [`Solid`](#solid) to [`put`](%BASE%/api/world/#put).',
    names: [
      'Solid',
      'Sensor',
      'AnySolid',
      'Shape',
      'Road',
      'RoadPiece',
      'lineOf',
      'RoadPoint',
      'Motion',
      'Bounce',
      'Kick',
      'Answer',
      'Pose',
      'PoseNow',
    ],
  },
  {
    path: 'api/balls',
    title: 'Balls',
    description: 'What a ball is, and what you can give it.',
    words:
      'You give a [`NewBall`](#newball) to [`add`](%BASE%/api/world/#add), and read each [`Ball`](#ball) from [`balls`](%BASE%/api/world/#balls).',
    names: ['Ball', 'NewBall', 'BallState', 'BallSize', 'OwnValues'],
  },
  {
    path: 'api/events',
    title: 'Events and answers',
    description: 'What a step reports, and what the questions of a world return.',
    words:
      'What [`hits`](%BASE%/api/world/#hits), [`crossings`](%BASE%/api/world/#crossings), [`ballHits`](%BASE%/api/world/#ballhits), [`pushedHits`](%BASE%/api/world/#pushedhits), [`ahead`](%BASE%/api/world/#ahead), and [`save`](%BASE%/api/world/#save) give you.',
    names: ['Hit', 'Crossing', 'BallHit', 'PushedHit', 'Ahead', 'SavedWorld', 'LoadOptions'],
  },
  {
    path: 'api/2d',
    title: '2D worlds',
    description: 'A world without heights: the same calls as in 3D, with two numbers for each place, speed, and direction.',
    words:
      'What [`createWorld`](%BASE%/api/#createworld) gives for two numbers of gravity or `is2D: true`. See [A 2D world](%BASE%/guide/a-2d-world/).',
    names: [
      'World2D',
      'WorldOptions2D',
      'Solid2D',
      'Sensor2D',
      'AnySolid2D',
      'Shape2D',
      'Motion2D',
      'Layer',
      'Layers',
      'Ball2D',
      'NewBall2D',
      'BallState2D',
      'OwnValues2D',
      'Hit2D',
      'Crossing2D',
      'BallHit2D',
      'PushedHit2D',
      'Ahead2D',
      'Asking',
      'Growing',
    ],
  },
  {
    path: 'api/units',
    title: 'Units',
    description: 'The small types for lengths, speeds, angles, times, and points.',
    words: 'Names for numbers and points, so that a type says its unit.',
    names: ['Mm', 'Degrees', 'Speed', 'Acceleration', 'Seconds', 'XY', 'XYZ'],
  },
  {
    path: 'api/play',
    title: 'pinertia/play',
    description: 'Play makes the steps that are due for a frame, and says where to draw everything between two steps.',
    words: 'An entry of its own, for a game that draws. See [Draw between two steps](%BASE%/guide/draw-between-two-steps/).',
    names: ['Play', 'DrawnBall', 'DrawnBall2D', 'Quaternion'],
  },
  {
    path: 'api/debug',
    title: 'pinertia/debug',
    description: 'debugLines gives the lines of all that the engine knows: solids, axes, balls, contacts, and hits, for a game to draw.',
    words: 'An entry of its own, to look at a table while you build it. See [See what the engine knows](%BASE%/guide/see-what-the-engine-knows/).',
    names: ['debugLines', 'DebugItem', 'DebugKind'],
  },
  {
    path: 'api/crowds',
    title: 'pinertia/crowds',
    description: 'crowds gives a world with large piles of balls a way to solve them that costs less.',
    words: 'An entry of its own, for a game with 40 or more balls in one pile. See [Large piles of balls](%BASE%/guide/balls/#large-piles-of-balls).',
    names: ['crowds'],
  },
  {
    path: 'api/testing',
    title: 'pinertia/testing',
    description: 'A judge with its own geometry that finds a ball inside of a solid, for tests of games.',
    words: 'An entry of its own, for tests. It is slow, and a game never loads it.',
    names: ['Watch', 'WatchOptions', 'Stuck', 'StuckOptions', 'insideStep', 'MomentInStep', 'MomentInStep2D', 'gapTo'],
  },
]

export const WORLD_PARTS: readonly { readonly title: string; readonly words: string; readonly names: readonly string[] }[] = [
  { title: 'Time', words: '', names: ['step', 'save', 'load'] },
  { title: 'Rules for all balls', words: '', names: ['gravity', 'drag', 'ballBounce', 'ballGrip', 'force', 'wake'] },
  { title: 'Its kind', words: '', names: ['is2D'] },
  { title: 'All solids', words: '', names: ['solids', 'put', 'remove', 'switch', 'isOn', 'moved', 'where', 'blocked'] },
  { title: 'Moving solids', words: '', names: ['power', 'isPowered', 'aim', 'carry', 'pull', 'jump'] },
  { title: 'All balls', words: '', names: ['balls', 'ball', 'add', 'place', 'push', 'hold', 'change'] },
  {
    title: 'What happened in the last step',
    words: '',
    names: ['hits', 'crossings', 'ballHits', 'pushedHits', 'events', 'freed', 'strained'],
  },
  {
    title: 'Questions',
    words: 'They change nothing, and also work inside of `decide` and `force`.',
    names: ['isFree', 'room', 'ahead', 'fit', 'touching'],
  },
]

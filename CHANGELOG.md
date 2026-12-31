# Changelog

What the engine cannot do exactly now stands in one list in the guide: [Known limits](docs/guide.md#known-limits). The limits below are those of their own version, and some are repaired since then.

## 0.19.1

Only words: a game plays the same to the last bit, and `behavior`, saves, and all calls are as before.

- The guide shows [a game that is no table](docs/guide.md#a-game-that-is-no-table): an arena in which the player, the enemies, and the shots are balls, and layers say who meets whom, with a shot that comes home through walls, an aim line, and a free place for a new ball.
- It says that `ignores` is only for balls, and how a ball goes through solids. The id of a solid in `ignores` does nothing, and nobody told that.
- It says how far a `carried` solid may go and turn in one step together, what `ahead`, `isFree`, and `room` do not know of a `decide`, and what the `speed` of a hit between two balls is.
- Two more [known limits](docs/guide.md#known-limits), which older versions have as well: a ball that rocks over a gap, and a slow one that comes back from a slope a little too fast.

## 0.19.0

### Breaking

- `behavior` is now 11 and the save format is 6. Use the previous engine to play recordings or load saves from behavior 10.

### 0.18.0 against 0.19.0

The same scenes with both versions. Apart from jams, from the exact moment of a press, and from the age of the world, a game plays the same to the last bit.

| What was counted | 0.18.0 | 0.19.0 |
| --- | --- | --- |
| Random games with planned presses, of 4,000, in which a flipper was wrong after some step | 809 | 0 |
| Gates that hardly move any more after a jam, of 3,600 that pressed one or three balls along a rail against a post | 114 | 0 |
| of 3,000 on tables that lean by 10 to 90 degrees | 39 | 38 |
| of 5,930 straight 2D gates that come down on the balls at any angle | 3,696 | 44 |
| of 3,552 that turn or are `carried` | 1,176 | 0 |
| of 6,000 that lean by up to 85 degrees over one to six balls | 3,244 | 1,405 |
| of 1,800 in 3D that lean over the ball | 254 | 96 |
| Carried gates, of 2,000 before a post that stays, that hold their balls for more than a second | 88 | 0 |
| Balls through a wall, in 10,000 fast shots at walls of 4 mm and 2,001 presses of a flipper | 0 | 0 |
| Energy of 20 balls after ten minutes in a closed box that takes none | -0.06% | the same |
| Error after 2 s down a slope of 6.5 degrees, of a ball that rolls and of one that slides | 0 mm | 0 mm |
| Height of a ball after each of five bounces, from 1 m on | right within 0.02 mm | the same |
| How far a press of another flipper moves a shot, half a meter away | 0.05 mm on average, 1.9 mm at most, of 5,982 | the same |
| Size of the main entry after gzip, in bytes, all files | 115,143 | 115,100 |
| The same in a bundle, minified and after gzip, in bytes | 80,502 | 80,414 |

And the time for a step, on a PC. A minus means faster:

| Scene | All steps | The step that is slower than 99 of 100 | The slowest step of a game |
| --- | --- | --- | --- |
| One ball | +0.2% (±0.7) | -1.1% (±3.3) | -3.4% (±5.3) |
| Six balls | -0.9% (±1.3) | -1.7% (±2.4) | -4.3% (±7.5) |
| 40 balls all over the table | -1.6% (±2.7) | -2.8% (±4.7) | +1.6% (±13) |
| 40 balls in a pile | -2.4% (±1.9) | -4.2% (±3.3) | -11% (±7.9) |
| 100 balls in a pile | -0.1% (±0.4) | +0.1% (±1.5) | -1.4% (±1.2) |

What got worse:

- A step in a jam can take up to twice the time, because the solver tries again without friction before a part waits. The slowest step of a gate that presses 40 balls takes 5 ms on a PC, as before.
- A jammed `carried` solid pushes its balls on more often now, and lets them pass through itself less often. So it goes 61% of its way, in place of 70%. But if its way gets free only in the last 8 steps before the quarter of a second is over, it lets them pass more often: 5 steps before, in 131 of 370 random jams, in place of 98. If the way gets free 20 steps before, it is 32 in place of 73.
- With a `grip` near 1, a gate that starts again can go on in short pushes, as gates with less grip do. Of 300 gates with a grip of 0.99 that pushed two balls without gravity, it went 67% of its way on average, in place of 78%.
- A fast gate, from about 0.5 m/s on, that leans more than 50 degrees over a row of four to eight balls in front of a post makes a ball wait for the rest of a step (`strained`) about twice as often. In 15,000 random scenes of this kind, a ball waited in 563, and before in 289, most of all where the gate turns. None went through a wall.
- A row of balls on a floor that a gate presses tight against a post can buckle, and get a little energy from nothing. Now the gate presses on more often, so this comes more often, too: of 12,645 random rows of 2 to 14 steel balls, 1,450 got more than 0.25 mJ in all steps together, in place of 804, and 7 got 2.5 to 3 mJ, in place of 4. With 3 mJ, two balls roll with 0.16 m/s.
- A gate slower than 0.03 m/s that leans over balls on a floor pushes a ball away more than 1.3 times as fast as itself in 257 of 1,234 random scenes, in place of 78. The ball gets 0.08 m/s at most, before 0.07.
- Single jams end worse than before, while the many get better: of the 5,930 gates, 51 go clearly less far, and 2,584 clearly farther. The worst ones are kept as tests.

### Repaired

- A flipper no longer stays up when `power` switches it off at the very moment for which an earlier call had planned the press. A planned press now waits in steps instead of seconds, and calls for one flipper that are less than a microsecond apart count as one moment, so rounding can no longer turn the two around, or bring a press one step too early. What comes in the last microsecond of a step comes at the start of the next one. In 4,000 random games with planned presses, 809 had a wrong flipper after some step before, and none has now.
- After an error in a rule of the game, a world with `crowds` loads a save without its large pile. Before, the next step could end with a `TypeError`.
- `load` with `solidsMayDiffer` keeps the presses that wait for a flipper which is not in the save. Before, a release was lost there, and the flipper stayed up.
- A gate or another part that the game moves starts again when what jammed it is gone, also with a lot of grip. The table above counts those that went less than 2% of their way in the 240 to 400 steps after it. If a push gets too hard, the solver now tries again without friction before the part waits. Under a gate that leans more than 55 degrees over the ball, friction alone can still lock it. A gate that starts again can also be slow.
- A `carried` solid pushes its balls on after a jam, too. In 1,818 random jams, it let a ball pass through itself in 1,009 before, and in 406 now.
- A solid that comes less than a fifth of its way in a step counts as `blocked`, too. So a `carried` one that only creeps lets its balls pass after a quarter of a second as well.
- A game goes on with the same digits however old its world is. Before, in a world that had run for about an hour, a ball that touched a flipper within about 1e-13 s of the next push of its motor could go another way than in a new one.
- Very long roads and walls work. Before, `put` ended with a `RangeError` for a road of 8,000 points that turns, `remove` for a road of 40,000 points or a wall of 200,000, and a step in which a moving wall of 130,000 points squeezed a ball, or in which a ball got near a sensor of that length.
- `load` refuses a save in which `crowd`, `hops`, `passing`, `through`, or `turns` is something else than a list or has a hole, and one whose next balls would get the same number, before it changes anything. Before, some of them left a world that could not go on.
- A game may step another world in its answer to a hit. Before, if both worlds had balls in a pile at that moment, the first one could go another way, or end with a `TypeError`.
- `Watch` no longer reports a wrong time at the end of a step in a world that is older than 4.5 hours.

### New

- `world.wake()` says that the game shakes the table now. Without it, a shaking of less than 2 mm can look like a ball that swings in one place, and the engine takes its speed. See [Balls](docs/guide.md#balls).
- `sin` and `cos` of an angle in degrees, with the same bits in every browser, for the points of a table and the numbers of a call. `Math.sin` does not promise that, so a recording could play another game elsewhere.
- The guide has a table of [what to check first](docs/guide.md#when-something-looks-wrong), and recipes for a cushion on which a rolling ball hops less than 1 mm in place of 37, a slingshot that throws hardest in its middle, and a first second that is not slow.

### Faster

- `world.ball(id)` finds its ball at once when the game has read `world.balls`. To ask for each of 300 balls by its id takes a fourth of the time, and for each of 40 about half.

### Errors that say more

- A call for a solid, such as `moved` or `aim`, that gets the id of a ball says what to use for a ball.
- A sensor without a `brake` takes no `spinBrake`. Before, nothing used it, and nothing said so.
- A list of `ignores` with a hole in it is an error. Before, the hole counted as nothing.

### Not repaired yet

- With `crowds`, two crowds at once still change each other's last digits, also far apart. `test/crowd-2d.test.ts` holds this as `todo`.

## 0.18.0

### Breaking

- `behavior` is now 10. Use the previous engine to play recordings or load saves from behavior 9.
- The minimum `kick.above` is now 0.05 m/s. Lower values return a `bad-input` error because gravity alone could trigger a kick.
- Save format 5 distinguishes the ends of rotating bars from block corners numbered 100 and above. The engine rejects format 4 saves before reading their contents.
- Each step clears the previous events, `blocked` flags and `strained` before calling `decide` or `force`. Read these results after the step and store any that your rules need for the next step.

### Changes

- Between a load and the next step, `blocked` normally shows which solids had to wait. A switched-off, squeezed `pushed` solid can lose that answer. A replacement starts unblocked.
- With `solidsMayDiffer: true`, unchanged tables still load normally. If the solids differ, a `pushed` solid with the same id and motion reports `blocked` only when the engine detects a squeeze again.
- Mirrored bends now use matching diagonals. Balls can take different paths on bent ramps than in 0.17.4. Replay your boards to check those shots.
- A single post has no preferred direction.
- When few balls change direction, the search moves only their entries in the ordered list.
- Steps with no pairs, sensors or pushed solids skip unused work.

## 0.17.4

- A stable version tag publishes directly to npm, then attaches the same package to the GitHub release.
- The README now features Jingle Balls.

## 0.17.3

The engine of 0.17.2 without a change. Only the way in which a version gets to npm is another one, and 0.17.2 itself never got there.

## 0.17.2

No game changes, and saves and recordings of 0.17.0 and 0.17.1 fit.

### Repaired

- **`Watch` no longer blames a game that answers `force` with the same list for each ball** and only changes its numbers. The world has always copied them, but `Watch` kept the list. With several balls, it gave each one the force of the last one, and told energy from nothing.

## 0.17.1

No game changes, and saves and recordings of 0.17.0 fit.

### Faster

- `debugLines` leaves less garbage in a game with more than four kinds of frames of reference: 7 kB in place of 16 to 25 for a pile of 60 balls, and 1.6 in place of 3.5 to 4.4 for a table.

## 0.17.0

`behavior` is 9 and the `format` of saves is 4, so saves and recordings of older versions do not fit any more. With more than one ball, a game goes another way from the moment on when a ball hits a second one that touches something else at that moment. In 100 random games of 10 seconds with 2 balls, 5 did, and with 6 balls, 47.

### What plays in another way

| Where | What one hears or sees |
| --- | --- |
| A ball rolls off the end of a `wall`, a `block`, an `arc`, or a flipper that rests | It falls from the moment in which it is over the edge, as it did off a `floor` or a `road` since 0.15.0. Before, the fall began up to half a step too early or too late. Seen from the side, with 4 m/s and 60 mm above the ground, it landed up to 8.4 mm beside the end of a throw, and up to 10.5 mm off a wall that rises by 20 degrees. Now it is 0.3 mm and 1.2 mm. This also holds for walls that slide or turn by `aim`, for `pushed` solids, and for balls in a crowd |
| A fast ball rolls over a seam of a `floor`, a `road`, or a `wall` and over the edge in one step, or beside another ball that is just falling off it | It falls from the edge on, too. In 0.16.0, also off a `floor` and a `road`, its speed there was up to 20 mm/s wrong |
| The same on a table with a slope of 6.5 degrees, for example at the end of an inlane | Nobody sees it: 100 mm behind the end, a ball with 1 m/s was up to 0.14 mm beside its true way, and now most are within 0.01 mm. But the last digits differ, and they can grow with the hits that follow |

### Repaired

- **A shot into a pile keeps more of its speed.** Where several things touch, all contacts are solved together, and that solve has no bounce. It took about 40% of the energy of a fast ball that hit a pile. Now all that closes fast there bounces first, the fastest first, as when each hit comes alone, and only the rest is solved together. A ball of 10 m/s that hits 60 lying balls leaves 11.6% of its energy in them after 3 steps in place of 9.0%, and the highest ball jumps 100 mm in place of 72. Stiff springs, which press all balls at the same time as steel does, say 24% and 182 mm. So a pile is still duller than steel.
- These hits are in `world.hits` and `world.ballHits` too, and ask a `kick` or `decide`. A shot into a pile of 100 tells about 35 to 50% more of them.
- A step of a shot into a pile of 100 takes about 15 to 25% more time, because more balls move. One to six balls cost the same.
- **A ball that lies on a wedged one does not hang there any more.** In a wedge narrower than about 25 degrees, friction can lock a ball. If it was up to 0.008 mm too deep in a wall, the solver tried to push it out, and could not: the harder both sides push, the harder they hold it. Then it held this ball in each step, with all that leaned on it, and a ball stood still for ever where it should roll down. Of 2,626 random wedges with a second ball on top it did in 51, and of 2,625 with two more balls in 80, in 0.15.0 as in 0.16.0. Now such a ball stays as deep as it is, and none of them hangs. And where a pile still jams, a ball that only leans on it is not held with it any more, and what touches a held ball is solved like beside a wall.
- **A ball is not thrown out of a gap that is a hair narrower than itself any more.** Two walls that left it 0.004 to 0.02 mm too little room, as where a lane is as wide as the ball, first held it and then threw it up by up to 10 mm. Of random gaps up to 0.3 mm too narrow, 1 of 50 did it, in all versions so far. It is the same between a wall and a flipper, a gate, or a drop target. Now a push never gives a ball more energy than a bounce does, seen from the part that pushes, also if up to five other balls lean on it. What is left is that a ball that was pressed into such a gap creeps out of the walls by up to 0.5 mm.
- **A loaded save goes on with the same bits also beside solids that slide, are carried, or swing.** This is an old fault of all versions so far. A solid that moves has a box with 30 mm of room, and the box decides which balls look again when the solid changes its speed. It was not in the save. So after a load, other balls looked again, a look from a later place found a hit up to 0.007 ms beside the one of the running game, and from there the two went apart. It needs many balls and moving solids close together: of 119 such crowds with a load before each step, 10 parted within half a second. Now none does. A game that nobody loads keeps every bit.
- **A press that asks for what the coil does already changes nothing.** `power('left', true, 0.002)` for a flipper that is pressed, as from a keyboard that repeats its keys, cut the step in two for the whole table. So the last digits of all balls changed, and after some hits it was another game. Now it is left out. Off and on again within one step still counts.
- **Balls that are gone cost nothing any more.** This is an old fault of all versions so far. The place of a removed ball stayed for ever, in the search and in the save, and the time grew with the square of the most balls that the world ever had: six balls took up to 4.4 ms a step after 1,000 others had come and gone, and now 2 to 3 µs, as if they had never been. Their save has 2.5 kB in place of 169. If a ball stays that was added after many that are gone, a step takes about 30 to 40 µs. No other bit of a game changes.
- **Each step ends, also after a load of a broken save with huge speeds.** With more than 1e154 m/s, the search for sensors and the one for the moment when a ball leaves a solid that lets it pass went on for ever, and the page hung.

### New

- **Crowds, for large piles of balls:** `import { crowds } from 'pinertia/crowds'` and `createWorld({ crowds })`. A pile of more than 20 balls that moves is then solved four times in a step: 100 balls that fall into a box take about a third less time, and 200 three quarters less. Without them, nothing changes. See [Large piles of balls](docs/guide.md#large-piles-of-balls).
- `Watch` tells a ball that gets energy from nothing, as one that a corner throws out or that creeps up a wall.

### Faster

- A ball that rolls or hits something where no curve is costs less, and one that leaves an edge, too.
- **`debugLines` leaves little garbage in every game.** With more than four kinds of frames of reference in a game (the world, balls, movers), it left up to 230 kB each time a table was drawn.
- A step leaves about 100 bytes less behind.

## 0.16.0

`behavior` is 8, so saves and recordings of older versions do not fit any more.

### Repaired in 0.16.0

- **A ball does not stick to a slanting wall any more.** In 0.15.0, a ball that had rolled along an `arc` or through a bend and left it could later come to a slanting wall, stop there, and creep up by 1 to 3 mm in each second, until something else hit it. A player saw a ball that hangs where it should roll down. On one table, it was 1 ball of 15. The engine remembered the last small hop of the ball along the curve without an end, and took the pull of gravity for a part of it. Now it forgets a hop when it must be over, wherever the ball is then. Versions before 0.15.0 do not have this fault.
- **A ball that rolls slowly up a gentle slope and turns there** rolls down as it should. Before, up to 1 degree, it could creep down with 3 mm/s for half a second, because the engine took it for a ball that swings in one place for ever.
- `Watch` no longer reports a ball that "turned where nothing is" while it hops along a solid that moves. The solver may push such a ball up to 0.1 mm above that solid. A ball that did not touch the solid just before, or turns more than it did there, is still a fault.
- Errors whose advice did not fit: `isFree`, `room`, `ahead`, and `fit` with a `layer` in a 3D world, a gravity of two numbers in an object or a `Float32Array`, an object in place of the id of a ball, and a `block` in 3D, which may be a sensor, too.
- The guide says how much faster than gravity / `drag` the speed of a falling ball reads, and names a limit that was missing: a ball that rolls off the end of a `wall`, a `block`, or an `arc` falls up to half a step too early or too late.
- The list of what breaks in 0.15.0 had a line for `carry` that TypeScript refuses.

### Faster in 0.16.0

These keep every bit of a game.

- A ball beside moving solids first asks where they are until the next motor tick, and looks only at the parts of those that it can reach. On a PC, a step of 100 balls between 100 flippers takes about an eighth less time.
- `carry` takes less than half of the time, and `jump` about 40% less, because a plain `{ at, angle }` needs no long check. In a recorded game that carries 27 solids in each step, these calls took longer than the step itself.

## 0.15.0

A world can be 2D now, a game can draw what the engine knows, and many balls cost less. `behavior` is 7 and the `format` of saves is 3: **saves and recordings of older versions do not fit any more**. Read [What plays in another way](#what-plays-in-another-way-in-0150) before you update a finished game, and [What breaks](#what-breaks-in-0150) for its code.

### New in 0.15.0

- **A 2D world**, for games seen from above or from the side: `createWorld({ gravity: [0, -9.81] })` or `createWorld({ is2D: true })`. The calls are the same, and each place, speed, and direction has two numbers in place of three. `layer` says what lies above something else. A solid that stands still or slides may be a filled `block`, also with dents, and also if its outline crosses itself. A third number, a `top`, or a `floor` is an error that says what to do. `Play`, `Watch`, `Stuck`, `gapTo`, and `insideStep` take both kinds of world, and `world.is2D` tells which it is. See [A 2D world](docs/guide.md#a-2d-world).
- **See what the engine knows:** `debugLines(play)` from the new entry `pinertia/debug` gives the lines of all solids, axes, balls, speeds, contacts, and hits, for a game to draw over itself. It works in 3D and in 2D, only reads, and a game without it loads nothing of it. See [See what the engine knows](docs/guide.md#see-what-the-engine-knows).
- **`world.drag`** is air for all balls, in 1/s: with 0.6, a ball loses 0.6 times its speed in each second. It costs almost nothing, much less than the same as a `force`. It is in the save.
- **`world.events`** has everything that a step tells in one list by time, for rules in which the order counts. Each event tells its kind in `what`: `'hit'`, `'enter'`, `'leave'`, `'pass'`, `'ballHit'`, or `'pushedHit'`. The four lists are still there, and their events have `what`, too.
- **`createWorld` takes the `gravity`:** `createWorld({ gravity: slope(6.5) })`.
- **A hit in `ballHits` has `away`**, as the other hits do: the direction from `other` to `ball`.
- **A sensor may be a `block`:** one shape covers a whole area. Before, it took walls side by side.
- The guide has a recipe for one sound and one count for each shot of a flipper, see [Moving solids](docs/guide.md#moving-solids).

### What plays in another way in 0.15.0

All other games play as in 0.14.0, to the last digit or nearly so: when a ball touches a moving solid, the last digits can differ, and they can grow with the hits that follow.

| Where | What one hears or sees |
| --- | --- |
| A ball runs along an `arc` or through a bent channel while it lies on a table or a road | **It is silent.** Before, one half circle could give up to 44 hits of as much as 0.7 m/s that nobody had made. A game that hid them, for example with a pause between two sounds or with a least `speed`, may not need that any more. A real hit on the way is heard with its speed |
| Two balls that touch roll along a bend | They are silent, too |
| A ball rolls through a bent channel that is hardly wider than it | It keeps its speed. Before, it lost up to 90% in one half circle |
| A ball jumps off a ramp or rolls over the edge of a floor | It lands where a throw ends. Before, half of the balls landed more than 1.3 mm beside that place, and the worst 11 mm |
| A flipper shoots a ball that rolls over the edge to its round end | It leaves a little faster, because the flipper pushes it until it is there. A shot from rest, from slow rolling, or out of the air is as before |
| A `push` in each step holds a ball in the air, under a ceiling, or on a steep slope | It stays there. Before, it sank by 70 mm in four seconds |
| `change` gives a ball between upright walls a larger `radius` | It only goes to the side. Without room there, the answer is `false`, and nothing changes. Before, it could come out on the other side of a wall |

### What breaks in 0.15.0

**Saves and recordings.** `load` refuses those of older versions with `wrong-save`: play the moment again with this version, and save it anew. A game that keeps saves of its players looks first whether one fits:

```js
// before
world.load(saved)
// now
import { behavior } from 'pinertia'
if (saved.behavior === behavior) world.load(saved)
else startNewGame()
```

**Events that a game or a test makes by itself**, in TypeScript: `what` belongs to each event, and `away` to a hit between two balls. Events that come from the world have both.

```ts
// before
const hit: Hit = { ball: 1, solid: 'post', speed: 1, after: 0, place, away }
const ballHit: BallHit = { ball: 1, other: 2, speed: 1, after: 0, place }
// now
const hit: Hit = { what: 'hit', ball: 1, solid: 'post', speed: 1, after: 0, place, away }
const ballHit: BallHit = { what: 'ballHit', ball: 1, other: 2, speed: 1, after: 0, place, away }
```

**A `velocity` in the pose for `carry` and `jump`**, as the answer of `where` has it, is a list of exactly two numbers, or an error. Before, a third number was ignored. Nobody reads it, so leave it out in a pose that you write. The point of `gapTo` has exactly three numbers for a solid of a 3D world. Before, a missing one could give `NaN`.

```js
// before
world.carry('claw', { at: [0, 0], angle: 0, velocity: [1, 0, 0] })
// now
world.carry('claw', { at: [0, 0], angle: 0 })
```

### Repaired in 0.15.0

- The way of a ball along an `arc` is more exact: compared with steps 16 times as short, half of the balls are less than 0.08% wrong, and before 0.48%. A ball follows a curve in small hops, and each touch of the table made the engine forget with how much speed it hops.
- A ball that bounces along an `arc` gets slower with each hit. Before, it could go on with the same small bounce in each step, and each was heard.
- A ball that rolls from a straight wall into an `arc` of the same solid follows it at once. Before, it got up to 0.4 mm deep into the `arc` and was thrown back.
- The end of an `arc` that points to the left is no bump of a thousandth of a millimeter any more, which a ball could hit.
- A ball that rolls off the end of a road or the edge of a floor falls from that moment on, wherever in a step it is. Before, the fall began always half a step after the end of that step.
- A flipper that moves pushes a ball until it runs over the edge to its round end. Before, the push ended up to half a millisecond too early, so some balls left it by more than 0.12 m/s too slowly.
- A ball that rolls off the round end of a flipper is never held there. Before, it stood still for a step in one of 4,000 random games, and lost most of its speed.
- A ball that a `push` in each step holds in its place is not braked any more. The engine took it for a ball that swings in a hollow, and calmed it. Now it calms only a ball that touches something.
- `Watch` knows how far a flipper reaches whose `thickEnd` is larger than its `thick`. Before, it could miss a ball in its tip. And it looks at a ball beside an upright flipper only when it is near, however high the flipper is.
- A corner on a slanted straight side of a `block` or a level `floor` is no dent any more. Before, rounding could make one of it, and the solid was refused.
- Errors whose advice did not work: the largest way of a step in `too-fast` is rounded down, a direction of length 0 is not to be divided by it, `gapTo` without a solid says how to call it, and a radius of more than 1,000 km gets this limit as an answer, and not "use more than 0". If several fields are missing, the error names all of them at once.
- Four examples of the guide held a ball for ever, and do so no longer: the one-way gate was level at a side wall, the grass braked more than the table leans, the crate was level at its upper side, and a ball from the ramp could lie on top of some walls of the whole table. The guide also says exactly how to close the space under a ramp, and how to put solids into a new world without `place-taken` before `load`.

### Faster in 0.15.0

All numbers are from a PC. [What many balls cost](https://github.com/XIDA/pinertia/blob/main/docs/many-balls.md) has more of them.

- **Many balls that roll and hit each other:** a step of 100 takes about a fifth less time, one of 400 about half as long, and one of 1,000 about 60% less, because a hit changes nothing any more for those far away.
- **Many balls on or beside a moving solid:** 100 balls on a disc that turns take about half the time.
- **A sensor that turns or slides** does not make all other sensors dear any more. Before, each ball asked all of them in each step as soon as one of them moved.
- **Many hits between balls in one step:** a new one does not copy the list of all others any more.
- **`ball(id)` after a change**, such as `place`, finds this ball without a list of all. With 1,000 balls, the two calls take 36 microseconds in place of 243.
- **`ahead`** looks only at the solids near the way. Among 100 solids, a call takes about 6 microseconds in place of 35, and among 1,000, about 21 in place of 347.

### Known limits of 0.15.0

The guide has [the whole list](docs/guide.md#known-limits). New in it:

- In a bent channel exactly as wide as the ball, rounding wedges the ball, and it stops. With 0.01 mm of room, it rolls through, but with a `grip` of 1 it can lose up to a quarter of its speed in half a circle. From 0.1 mm on, the channel is like its outer wall alone.
- Two touching balls that roll from a straight wall into a bend one behind the other can tap each other there once, with up to 0.56 m/s.
- Hundreds of balls on one heap are still too slow for a game, in 3D and in 2D.

## 0.14.0

`behavior` is 6: saves and recordings of older versions do not fit any more. Most games play the same as in 0.13.0, to the last digit. Four kinds play in another way: with `pushed` solids, with piles of more than six balls that jam, with a ball that rolls over a corner of a wall, and those in which one of the repairs below counts, from that moment on, such as a solid that goes back after a squeeze, a refused `put`, or another mass of a ball that touches something. Of the corners, all outer ones count, and also a point on a straight side. Of the inner ones, only those less than 25 degrees out of line do: with the full 9.81 m/s², the speed changes there by less than 0.005 m/s. Beside an `arc` that slides or turns, the last digits can differ, too: in 3 of 1400 games with a fast one.

- Two `pushed` solids that were pressed together do not creep apart any more some seconds later. Before, one of two rows of crates did so after a press. And none stays deeper than 0.008 mm in another one or in a wall: they come apart without a speed, however strong their brakes are.
- Many flippers, gates, and other moving solids cost less: a ball looks only at those beside its way. On a PC, a step of 100 balls between 30 flippers takes about a third of the time.
- Moving solids that stand still cost a step nothing. In a recorded game with one ball among 440 moving solids, of which about 28 move or jump in each step, a step took about a third of the time on a PC.
- A pile of very different balls that lies still is cheap. Before, a heavy ball that was wedged could cost 24 solves in each step without end. Counted in 120 random piles of 28 balls after 6 s, the most expensive one needed 86 events and 43 solves in each step, and now 6 and 4.
- How high a moving solid is costs nothing any more. A few very high hinges between many balls took up to 15 times as long.

**Gone:** the errors that knew the names from before 0.11.0. `world.touches` is `undefined` now: use `pushedHits`. `brake` and `tipWeight` of a `hinge` and `weight` of a `pushed` solid stop like every other wrong field, with a list of the right ones: `tipBrake`, `tipMass`, and `mass`.

**Repaired**

- A slow ball got speed from nothing where a wall has a corner on a straight side: 0.05 m/s became 0.13 in 40 seconds with a corner in every mm. A ball laid down beside such a corner rolled off, and a small fast one could be kicked there by a wall with a `kick`. Now it only feels the side. At the end of a wall, nothing has changed. Right after an outer corner, a ball is up to 0.004 mm away from its old way for each m/s of its speed, so 0.001 mm at 0.3 m/s and 0.04 mm at 10 m/s, and from there on, the two ways go apart.
- In a bowl made of many straight sides, a ball climbed by up to 1.9 mm in a minute. The side that it had just left still carried a part of its weight.
- In a bowl made of straight sides, a small swing over the lowest corner grew: with 90 sides for a half circle of 300 mm, from 0.3 to more than 2 mm to a side in a minute. A ball that rolled over a corner inside of a step kept a part of the speed of the old slope, too much or too little by up to half a step of the difference. Now it has the same speed at whatever moment it passes the corner.
- A `put` that is refused with `place-taken` leaves nothing behind. Before, the parts of later solids got other numbers, and a ball that met two solids at the same moment could hear the other one.
- `change` with another mass, or with the same size, does not make a ball forget what it touches. Before, a ball that rolled along an `arc` was heard as a new hit after it, and an `arc` with a `kick` shot it away.
- A ball waits (`strained`) only after 200 contacts of its own in one step. Before, all balls of a table shared these 200, so two balls in two narrow channels stopped each other. In jams of 40 balls under a press, 6 steps are `strained` in place of 199, and they take as long as before; only the very fullest step has up to three times as many contacts.
- After a squeeze, a `turn`, `slide`, or `carried` solid that the game leads away from the ball goes at its full speed at once. Before, it stuck for five steps, and `blocked` was false.
- A `Play.go` whose function fails takes no time. Before, the next call made up for the steps that did not come.
- A field that comes from the class of a ball or solid, such as `get velocity()`, is refused with a clear error. Before, it was lost without a word, and the ball started with the speed 0.
- `change` refuses a radius of more than 1,000 km, as `add` does.

**`Watch`** says no longer that a ball turned where nothing is, when it ran fast along a flipper that swings and then left it. The turning of the flipper pushes such a ball, too, and the judge did not count that part of its last push.

## 0.13.0

`behavior` is 5: saves and recordings of older versions do not fit any more. A game with up to six balls that touch each other plays the same as before, except for the last digits of its numbers.

- Many balls that come to rest in a pile cost much less. Counted in three games in which 40 balls fall into a box, a frame needs about a third of the work, and the slowest 1 of 100 frames a quarter to a half. On a PC, 100 balls that fall into one pile take half as long.
- More than six balls that touch each other are a pile. Each pile is solved alone, and only as exactly as its speed needs.
- A pile or a jam far away changes nothing any more for a ball, not even the last digit. Before, a jam could move a pile far away by up to 0.2 mm. A flipper or another solid that moves far away still changes last digits, because all motors work in the same ticks. Such digits can grow with the hits that follow: in 200 shots, the largest difference after 0.75 seconds was 0.7 mm.
- Two balls that lie on one flipper always feel each other through it. Before, a ball on another flipper could hide that.
- One to six balls cost as much as before: in 22 timed cases, a step took from 4% less to 2% more time.
- A pile of balls of very different sizes could tremble without end. Now nearly all of them come to rest. A few still tremble by about a millimeter, such as many small balls under a large one.
- How high a flipper or another solid that turns is changes nothing any more for a ball that rolls against its side. Before, two tables that differed only in such a height played two games after a while.
- In a pile, two hits a few microseconds apart can change their order, and then the balls behind them go another way than before.
- A ball that stays inside of a wide sensor made of walls costs almost nothing. On a PC, a step with one ball in an area of 40 walls takes about 43% less time, and with 100 balls about 49% less. Without any sensor, a step with 100 balls that are spread out takes about 23% less.
- Calls with the `id` of a ball find it at once. With 1000 balls, `push` takes as long as with 10, and `place`, which also looks for other balls in its way, about 30 microseconds in place of 3 milliseconds.

**Repaired**

- More than 200 flippers that reached their stops in one step took the rest of this step away from all balls. In a world without a ball, that was a `TypeError`.
- The height of a ball above the axis point of a sensor that turns made the search for the moment of an event much slower, and could change that moment.
- A slow ball that goes to and fro in one place is brought to rest in the same way everywhere. Before, a new ball within 2 mm of the origin was watched one step longer than elsewhere, and a ball that `place` put less than 2 mm away kept the watch of its old place.
- How high a game stands changes nothing any more for a ball at an `arc` that turns or slides, not even the last digit.

## 0.12.0

`behavior` is 4: saves and recordings of older versions do not fit any more.

- A step in which a ball lies on a moving flipper costs much less. Counted in two whole games, the heaviest steps need 45 to 50% less work.
- Shots are more exact: compared with ticks of the motor that are much shorter, their direction is off by 0.033° in the mean, before by 0.046°, and their speed by 0.06%, before by 0.10%.
- Balls that lie on one flipper feel each other through it at once. A shot of three balls lost about 5% of its energy.
- A step with a `force`, and one after which the game reads `balls`, costs less: what comes on top of a step in flight takes about half as long.

**Repaired**

- A strong flipper that pinned a ball to a wall let it hum: the game heard a hit in every step or in every few. Now it hears the first touch, and then nothing.
- A solid far away could change in which order a ball met two near ones that it touched at the same moment, and so its way.
- A flipper whose button was let go just before its stop turned back only in the next tick of its motor.
- A ball in a bend got energy from nothing when a wall, a hinge, or another ball was in its way.
- A flipper far lighter than the ball gave it energy from nothing while its coil was off.
- Many small pushes toward a wall did not bounce like one large push.
- A ball that hit a level floor exactly beside a seam lost speed.
- A ball and a new `pushed` solid stayed in each other after a `load` with `solidsMayDiffer`.
- `Watch` missed a fast solid that went through a `pushed` one between two steps.

**Faster:** `put` of a long road takes time that grows with its length, not with its square.

**`Watch`** allows a ball that has just left a flipper another turn, for as long as before: near the axis a smaller one, and near the tip a larger one, up to 202 mm/s in place of 125 with a `tipSpeed` of 9.

### Known limits

- A press that comes 0.1 ms later should move the shot of a flipper by about 0.4 mm, and still moves it by -1.5 to +2.2 mm.
- The speed of a ball that is shot flat along an arc is off by 0.17% after 0.4 s, in 0.11.0 by 0.14%.
- New in the list, but not in the engine: many balls that come to rest in a pile cost much time.
- All others stand in the guide.

## 0.11.0

Nothing moves in another way, so `behavior` stays 3: recordings of 0.10.0 go on with the same bits, and so do its saves, except of solids that name `tipWeight`. These load with `{ solidsMayDiffer: true }` and go on from the same places, but not always with the same bits.

**Another name:** `tipMass` in place of `tipWeight` for a `hinge`, with the same number. The old one is an error that says the new one.

**Another name:** `world.pushedHits` in place of `world.touches`, and the type `PushedHit` in place of `Touch`. The old one is an error that says the new one.

- The package needs nothing newer than ES2020, so it no longer needs a polyfill in Chrome and Edge from 80, Firefox from 74, and Safari from 13.1 (iOS 13.4). Before, it needed Chrome 110, Firefox 115, or Safari 16. A step takes as long as before.
- The guide says how `tipSpeed` follows from the time of a swing, why a speed in `decide` needs an upper limit, why `aim` needs a new value before each step, and why `put` is not for every frame.
- The guide has a part about flat tables seen from above, a hole that holds a ball, and a magnet that catches one. It says where a ball gets stuck, what a crate meets, and how to put it back.
- The guide has one list of the known limits.
- `place` and `add` with a ball that the world gave, `load` with a save as text, and `fit` with a text in place of a list say what to write.

**Repaired**

- An arc whose `start` is an angle of 1e13 degrees or more was not where it should be, and a ball could go out of a full circle. `put` now refuses a `start` of more than 159 million turns, and `slope` more than 1e9 degrees.

## 0.10.0

`behavior` is 3: saves and recordings of older versions do not fit any more.

**Other names.** They move nothing in another way. The old ones are errors that say the new one, except `by`: TypeScript finds it, but plain JavaScript only gets `undefined`.

- `tipBrake` in place of `brake` for a `hinge`, with the same number.
- `mass` in place of `weight` for a `pushed` solid, as that of a ball, with the same number.
- `otherTag` in place of `by` in `world.touches`.
- The type of `format` in a save is `number`.

**Warning: `world.isPowered(id)` says whether the coil is on now.** A call of `power` counts from the next step on, so right after `power(id, true)` it is still false. For a button that switches a flipper on and off, keep in your game what you ordered.

**Repaired**

- A ball could fall through a floor with a point on a straight side, or with points very close together. Now a very narrow piece holds a ball like any other.
- A light `hinge` without a coil could give a ball energy from nothing, up to 4.5 times its own with a `tipWeight` of 0.001 balls. Now the hinge pays for it with its speed. A shot at a gate of 0.1 balls or more hardly changes.
- A hit on the round end of a moving flipper depended on the exact moment by up to 0.54% of the speed. Now it is about 0.1% at most in the measured scenes.
- A ball that gets a new speed toward a wall that it touches, from `push` or `place`, bounces off it, and so does a pushed solid.
- When a ball knocked a flipper off its stop while another flipper moved, its coil could push it the wrong way for a moment.
- On the whole table of the guide, a ball could fly off the ramp and over the outer walls. They are 150 mm high now, as if a glass lay on them.

### Known limits

- A press that comes 0.1 ms later should move the shot of a flipper by about 0.4 mm, and still moves it by -1.5 to +2.0 mm, as 0.9.1 says.
- A `floor` or `road` that moves, and what rises, sinks, or swings up, goes through a `pushed` solid. `Watch` tells it.
- A `hinge` with a `hang` that is very short for its gravity turns without end: a plate of 10 mm at 2000 m/s², and one of 0.5 mm from somewhere between 60 and 300 m/s² on.

## 0.9.3

Nothing moves in another way, so `behavior` stays 2: saves and recordings of 0.9.0 and later go on with the same bits.

- `Watch` tells when a moving solid goes through a `pushed` one. Only a `wall` or an `arc` that keeps its height pushes a crate. The guide promised it for all that moves.
- Balls that go through each other (`ignores`) cost no more than balls that hit each other. With 400 of them, a step was six times slower.

**Repaired**

- A damaged save could stop a game for ever. Now `load` refuses each number that no running game can have.
- `put`, `add`, and all other calls refuse numbers that nobody can calculate with, such as a `mass` of 1e-320 or `stops` that are no numbers. They ended in `lost-number` later.
- A save in which balls ignore each other can be loaded into a table with a new crate (`solidsMayDiffer`), and a table that is edited again and again does not grow.
- `ignores: undefined`, `load(save, null)`, `change(1, 20)`, `tipSpeed: false`, `createWorld(null)`, and a wrong key in `carry` are errors with a repair, or the same as leaving it out. Some of them did nothing without a word.
- TypeScript knows the type of `decide` in a list with the type `AnySolid[]`.
- `new Stuck(world, { mayrest })` and `new Watch(world, { deeep })` are errors. So is a missing world, also for `Play`.
- The errors of `where`, `aim`, and `place` name the call that you need.

### Known limits

- A `floor` or `road` that moves, and what rises, sinks, or swings up, goes through a `pushed` solid.
- A `hinge` with a `hang` that is very short for its gravity turns without end: a plate of 10 mm at 2000 m/s², and one of 0.5 mm from somewhere between 60 and 300 m/s² on.

## 0.9.2

Less work in a step, and not one bit is different: `behavior` stays 2, so saves and recordings go on. Counted in two whole games, one step in a hundred that costs most needs 13 and 20% less work.

- A high wall no longer counts as near for a ball that is far beside it. The higher the walls, the more this helps: on a flat table with 5 balls, a step takes about 0.8 of the time with walls of 40 mm, and half with walls of 100 mm.
- A ball that lies on a moving flipper needs a few looks where it needed up to 127.
- A ball that leaves a solid which let it pass asks only the shapes of this solid, and no longer all shapes of the table.
- A step calls nothing for what is empty, such as pushed solids in a world without any.

## 0.9.1

The engine is the same, so `behavior` stays 2: saves and recordings of 0.8.0 and 0.9.0 go on with the same bits.

- The comments of the API say which errors a game may meet with a call, and five of them have a short example that a test runs. They cost a game nothing: they are only in the types.
- `llms.txt` has the names of the API with their types, and one small table with everything around it, so an AI agent can write a game from it alone.
- The guide answers what people stumbled over with their first table: a glass over it, a ball that hops at a wall, a bumper that plays for ever, buttons that are held in a save, and why `bounce` hardly changes the shot of a flipper.
- In the examples, A and D move the flippers, too, on any keyboard. A flipper does not stay up any more when somebody presses Shift in the middle of a press.

### Known limits

- A press that comes 0.1 ms later should move the shot of a flipper by about 0.4 mm, measured half a meter up the table. Because the coil works in small ticks, one such step moves it by -1.5 to +2.0 mm instead: measured with 500 presses, one after the other, on the flipper table of the website.
- The one of 0.9.0 is still there.

## 0.9.0

Nothing moves in another way, so `behavior` stays 2: saves and recordings of 0.8.0 go on with the same bits.

- A `hinge` without a coil may have a `brake`, from 0 to 1: its far end loses `brake` x 9.81 m/s in each second, and then it rests. So a spinner comes to rest, and a gate stops where a ball left it. Without `brake`, it moves as before.
- A `hinge` without a coil may leave out its `stops`. Then it begins at 0 and turns both ways, round and round. In TypeScript, `stops` can be missing now, so code that reads the `stops` of any solid has to ask for them.
- Such a `hinge` may also have a `hang`, from 0 to 1: this share of its `tipWeight` is at its far end, and the gravity of the world pulls it down. So a spinner comes to rest upright, and a flap falls back. Without `hang`, gravity does not pull it, as before.
- The guide has a spinner that counts its half turns.

**Repaired**

- `world.touches` told the last touch of a pushed solid again in every step, if that solid was then removed and no other pushed one was left.

### Known limit

As in 0.8.0: a ball that slides along a very light `hinge` without a `brake` while it turns fast can add a very small energy (0.002 of 5.2 J per kg measured in one step, with a `tipWeight` of 0.05).

## 0.8.0

What the engine can do:

- Balls in 3D that roll, spin, bounce, and hit each other, of any weight and with a radius from 0.5 mm on. The moment of each hit is worked out inside of a step.
- Solids from walls, arcs, roads, floors, and blocks, with bounce, rubber, grip, and brakes.
- Roads that bend up and down exactly round: loops, half pipes, ramps, and hills, with a floor that can get wider or narrower on its way. `lineOf` gives the finished line of each road, to draw it. Floors that lean.
- Flippers and gates that balls push back, with presses at an exact time.
- Solids that a game moves: turning, sliding, or anywhere.
- Solids that balls push around.
- Sensors, grounds such as sand and ice, one-way walls, and bumpers.
- Own gravity, forces, held balls, and balls that go through each other.
- Hits with their time, place, and speed.
- Questions: free places, free space, and what is ahead.
- Saves that go on exactly, and recordings that stay valid for the same `behavior`.
- `pinertia/testing`: judges that find a ball inside of a solid, or one that got stuck, for tests of games.

### Since 0.1.0-dev.4

**Other names.** They move nothing in another way.

- `wall` and `arc`: `thick` in place of `r`, and it is the whole thickness, so twice as large. The same for `thickEnd` in place of `rEnd`.
- `block`: `round` in place of `r`, with the same value.
- `wall`, `arc`, and `block`: `bottom` and `top` in place of `from` and `to`. `bottom` is 0 if you leave it out.
- The motion `carried` in place of `led`, and `world.carry` in place of `world.lead`.
- `world.moved` in place of `world.q`, and `world.ballGrip` in place of `world.ballFriction`.
- `world.remove(ball)` in place of `world.take`, and `world.change(ball, { tag })` in place of `world.tag`.
- `after` in place of `at` for the time in `hits`, `touches`, `ballHits`, and the moments of `pinertia/testing`.
- The types `Pose` and `PoseNow` in place of `Place` and `PlaceNow`, and `World` in place of `PlayingWorld`.
- `new Watch(world)` reads the solids from the world. All else is one object: `new Watch(world, { solids, deep, inside })`.
- `world.free` is gone. It released nothing that JavaScript does not release by itself.

**Warning: `world.hits` has only bounces now.** `enter` and `leave` of a sensor are in the new list `world.crossings`, and so is `pass`, for a ball that `decide` lets through. A `Hit` has no `what` and no `passed` any more. A game in JavaScript that only reads `hits` hears nothing of its drains and lanes, and gets no error. This gives one list by time again: `[...world.hits, ...world.crossings].sort((a, b) => a.after - b.after)`.

**Other motion.** `behavior` is 2, so recordings and saves from before do not fit any more.

- Two balls that hit each other keep 0.92 of their speed and grip each other with 0.15, as measured with steel balls. For duller balls, as before, set `world.ballBounce = 0.5` and `world.ballGrip = 0.2`.
- A ball falls exactly as far as the formula says. Before, it fell 20 mm too far in one second.
- A solid that you move and that starts at once hits the ball that lies on it, with its `bounce`. A plunger at 2.4 m/s with `bounce: 0.8` shoots it with 4.3 m/s. Before, a ball that also lay on the floor left with 2.4 m/s.
- An `axis` or `along` with a few digits, such as `[0.707, 0.707, 0]`, is made exactly 1 long. A ball got faster or slower at each bounce on such a solid.
- `side` of a road with a `path` is measured square to the floor, along the center line. Before, it was measured straight up, and the walls of a steep road were too low.
- A new ball does not feel the `force` that pulled a removed one.
- A light gate at its stop between two balls, and a `pushed` solid with a `brake` at the border of its area, add no energy any more.
- Balls that lie on each other do not jump any more when a press comes at the very start or end of a step.

**New**

- `pinertia/play`, for a game that draws: `Play` does the steps that are due, and says where each ball and solid is between the last two of them, and how a ball is turned.
- `kick` of a solid makes a bumper without a function: `kick: 1.6`, or `kick: { speed: 1.6, above: 0.15 }`. So a table with bumpers can be plain data.
- `slope(6.5)` gives the gravity of a table that leans by 6.5 degrees, with the same bits in every browser.
- `world.solids`, `world.isOn(id)`, `world.isPowered(id)`, and `world.ball(id)`, and the types `Sensor` and `AnySolid`.
- `world.load(saved, { solidsMayDiffer: true })` lets a game go on in a table that you have changed: the ball flies on, and a held flipper stays up.
- `isFree`, `room`, and `ahead` take the ball that asks as `ball`: itself, and what it passes now, are not in its way. So `place` can give a ball a new speed inside of a gate that lets it pass.
- `Stuck` in `pinertia/testing` finds a ball that stays at one place for 10 s.
- `tipWeight` is 0.2 if you leave it out, and `down` of `tipSpeed` is half of `up`.
- `dist/pinertia.min.js` has the main entry and `pinertia/play` in one file, for pages without a bundler: 63 kB after gzip, in place of 76 files with 108 kB.
- The guide is in the package, as `docs/guide.md`. It has a whole table to copy, numbers for four materials, and the reach of a flipper.
- Node 22.18 or newer in place of Node 20, whose support has ended. So npm can install the package from Git and build it.

**Errors in place of silence**

- Wrong values of plain JavaScript: a number as text, `true` or a list where one number belongs, an unknown option, a `force` or `decide` that is no function, and a `decide` that answers nothing.
- `world.step(1 / 60)`, `world.gravity[1] = -5`, and a wrong name such as `world.ballbounce = 0.9`. So nothing can be added to a world, also no other function in place of a method.
- `world.put` throws `place-taken` while a ball is in the way, as `add` does. It returned false.
- A sensor has no `bounce`, `grip`, `kick`, or `decide` any more: they did nothing.
- `world.load` throws `wrong-save` if a solid is not the one of the save, or if any value of the save is broken. A `load` that is refused changes nothing in the world.

**Repaired**

- A save fits every world with the same solids, also if others were removed before, or if they or their fields were written in another order. Numbers that differ only by their last digit are the same: `Math.sin` may give another one in each browser.
- `world.isPowered` is the state after all presses, also those that wait.
- A ball at rest that `decide` kicks away is in `hits`.
- `world.room` at a place inside of several solids gives the depth in the deepest one, in whatever order they came.
- `room`, `isFree`, `fit`, and `add` answer for the place that they get, also if a game asks with the same list again after it wrote another place into it. At a road in `pieces`, they could answer for the place before.
- A floor may have corners in the middle of its straight sides. A ball on such a floor could stop the game with `lost-number`.
- A ball that rolls along the border of a sensor of walls needs about 40 looks in a step. It needed up to 4,000.
- `Watch` finds no fault any more at a drop target that is down, or in a ball that leaves a powered flipper over its tip. It does not ask `force` for a held ball, and it always ends.

### Known limits

- A road bends exactly round only up and down. To a side, it turns at the points of a `path`. A solid that balls push cannot be where one bends.
- Gravity acts once in each step. A ball that swings between two high walls without any friction loses a third of its height in a minute by that.
- Eight balls that fall together into a lane hardly wider than one ball can need more than 200 contacts in one step. The busiest one then waits for the
  rest of this step, and `strained` names it.
- Eight balls that a `force` of 60 m/s² or more presses to one post tremble and do not come to rest.
- A ball that rolls around the round end of a very light gate, here 0.02 balls, can have up to 4% too much energy for a few steps.
- The same solids in another order, or the whole table turned by 90 degrees, can play differently after a while: hits at the same moment then come in
  another order, and a round post is 0.001 mm longer in x than in y.
- A ball that touched something in a step shows its speed without the last half step of gravity: up to 0.002 m/s on a slope of 6.5 degrees. Its place
  is exact. One that lay on a solid and is set free is faster by as much.
- A `push` toward a wall that the ball already touches is lost if the ball also lies on a floor: it does not bounce. From 0.01 mm away, it does.
- While a `force` pulls a ball, the ball moves with the speed at the end of the step. So with 1 m/s² it is 2 mm too far after a second.
- A row of loose solids with brakes that something pressed together can need up to a second until it lies still. In one of 75 random rows, one of them
  moved by 0.01 mm in that time.
- Balls that jam at one end of a table can move a pile that lies still at the other end, by up to 0.2 mm.

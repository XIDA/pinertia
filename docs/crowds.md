# Crowds

A crowd is a pile of more than 20 balls. Today's way finds the exact moment of each touch, and in a pile each touch solves the
whole pile again: 100 balls that fall into a tray meet 20,000 times in 5 seconds. A crowd is solved only four times in a step, for
everything that will meet until the next time.

**Only a game that asks for them has crowds:** `createWorld({ crowds })`, with `crowds` from `pinertia/crowds`. The
[guide](guide.md#large-piles-of-balls) says when that pays. The main entry loads nothing of it, and a world without them plays the
same bits as if they did not exist. A save says whether its world had them, and `load` refuses one of the other kind.

**Leave crowds off in narrow tubes. Balls can pass each other or escape through a wall.**
In the [tube test described in the guide](guide.md#large-piles-of-balls), two balls escaped with crowds on and none with crowds off.

`node --import ./test/crowds-on.ts --test <files>` plays any test with crowds.

## How it works

- [crowd.ts](../src/solver/crowd.ts) decides at the start of each step who belongs together, and gives each ball its way for this
  step. Up to 20 balls, balls of very different mass, and piles that lie still keep the exact way, to the last bit. So does a pile
  with something in it that is no free ball: a gate or a spinner, a block that balls push, or a ball that the game holds. The
  rounds cannot move these. Flippers and what the game moves are no problem.
- [crowd-lists.ts](../src/solver/crowd-lists.ts) lists the pairs that may meet, and the walls and movers nearby. **No pair of
  members gets lost**, although nothing else looks for their hits. A list holds each pair whose straight ways come nearer than 3
  mm in the rest of the step. Before and after each solve, the crowd checks that each member stays within half of that beside the
  way that the list believed, so two that are not on it cannot touch. If a ball leaves its way, the pairs are listed and solved
  again, and after five times for a shorter and shorter time. `test/crossing.test.ts` compares the lists with all pairs, and lets
  crowds fly at each other.
- [crowd-solve.ts](../src/solver/crowd-solve.ts) solves them in four parts: it moves apart what is inside of each other, without a
  speed. It lets fast pairs bounce one after the other, in the order of time. It solves all contacts together in rounds, in which
  nothing bounces. It tells the game each touch. Two that will pass each other are solved in the direction in which they are
  nearest: seen from where they are, they come closer, and that would be a hit that never happens.
- **What a crowd leaves in each other never becomes speed.** Uneven balls may still be a little in each other when their crowd
  ends. The exact way parts an overlap with a speed, and the balls keep it: 26 balls that had come to rest flew off with up to
  0.12 m/s. So each ball of a crowd is marked (`leftDeep`) until it is in nothing any more by more than a thousandth of a
  millimeter. All that it is in counts as a contact, like for a ball that the game puts into another one, and a contact with
  another ball or with a solid that stands still gets no speed for its depth. One with a solid that can move does, as without
  crowds. The end of each step parts it by place, half of it and at most 1 mm, and only as far as nothing else is in the way. If
  one of two balls has no room, the other one goes, whichever of them is marked.
- Where gravity or a force pulls, such a contact does get a speed, but at most 0.2 mm/s: a pile that lies sinks by a hair in each
  step, and has no room to part. `test/end-of-a-crowd.test.ts` holds the energy and the walls.
- The engine still checks contacts with walls and movers between rounds. An early turn can trigger a wall rule that the ball
  would otherwise miss. A group hitting a wall head-on can lose most of its energy.

## What it brings

The same seeds in turns with the exact way, on a PC with other work. A visit is one look at a contact, and no other work changes
its count. `node --test test/crowd.test.ts` holds the limits.

| Scene                                                             | Visits | Time | Slowest 1 of 100 steps |
| ----------------------------------------------------------------- | ------ | ---- | ---------------------- |
| 100 equal balls fall into an upright tray (3 games)               | -43%   | -36% | 19.6 to 9.9 ms         |
| 200 of them (3 games)                                             | -63%   | -75% | 75 to 8.4 ms           |
| 100 balls of three sizes (2 games)                                | -53%   | -55% | 34 to 8.5 ms           |
| 100 balls in a funnel over two flippers that shake them (3 games) | -50%   | -29% | 32 to 8.9 ms           |
| 40 of them (3 games)                                              | -22%   | -18% | 17 to 6.5 ms           |
| 40 balls on flippers (4 games)                                    | -27%   | -10% | 6.9 to 4.5 ms          |
| 100 balls on a disc that turns (2 games)                          | -24%   | -3%  | 15.3 to 16.8 ms        |
| 100 balls spread over 30 flippers (8 games)                       | +10%   | +10% | 8.8 to 12.3 ms         |

The times come from a PC with much other work, so trust the visits more. In one more game with 200 balls, the pile lay down so
that the exact way trembled with 0.011 m/s without end, see the known limits in the [guide](guide.md#known-limits). A crowd that
lies still goes back to the exact way, so this game took 2.5 times as many visits as without crowds.

A lid that presses 80 to 121 balls, also for 5 seconds, leaves them at most 0.16 mm deep in each other, and the slowest step takes
5 to 29 ms, and 81 to 133 in the exact way.

**Uneven crowds that are hit fast can be some millimeters deep in each other.** Two rows of 24 balls, with radii of 5 to 11 mm and
masses of 1 to 15 normal balls, meet end-on. The deepest overlap of 80 games was 0.27 mm if each row flies with 3 m/s, 0.55 with
12, 2.0 with 30, and 1.9 with 60. It is worse where nothing can give way: two rows of 30 balls, with radii of 6 to 20 mm and
masses of 1 to 20, lie in a room without gravity, and a ball of mass 20 hits them with 5 to 20 m/s. In 124 of 360 such games, two
balls were more than 0.25 mm deep in each other, in 3 of them more than 3 mm, and at most 6.3 mm. It can last about a second until
they are apart. In the exact way, played for 60 of them, it was at most 0.008 mm.

It grows with the masses, without a clear border. The same rows, 120 games each, with the heaviest ball as the shot:

| Heaviest ball, if the lightest has 1 | The rows have 1 to this mass | All in the rows have 1 |
| ------------------------------------ | ---------------------------- | ---------------------- |
| 1                                    | 0.35 mm, 1 game over 0.25 mm | the same               |
| 3                                    | 0.33 mm, 3 games             | 0.57 mm, 17 games      |
| 5                                    | 0.63 mm, 11 games            | 0.72 mm, 38 games      |
| 10                                   | 0.74 mm, 23 games            | 2.6 mm, 78 games       |
| 20                                   | 6.3 mm, 42 games             | 4.9 mm, 96 games       |

So for very uneven masses, leave crowds off, or keep the heaviest ball at most about 3 times as heavy as the lightest one.

## Other things in a pile

80 to 90 balls, 3 games each, 480 or 600 steps, with crowds and without. No ball got lost in any of them.

| In the pile                                | Deepest overlap, crowds | Without  | Hits that the game hears |
| ------------------------------------------ | ----------------------- | -------- | ------------------------ |
| A round bowl and a round hill (`arc`)      | 0.033 mm                | 0.008 mm | 14,424, without 13,007   |
| Three plates that swing, in a tray         | 0.008 mm                | 0.008 mm | the same                 |
| Three light plates with stops, in a tray   | 0.008 mm                | 0.008 mm | the same                 |
| Three gates that hang over a shaken table  | 0.009 mm                | 0.005 mm | 12,049, without 11,876   |
| Eight blocks with 0 to 8 corners, shaken   | 0.002 mm                | 0.002 mm | the same                 |
| Three balls that the game holds, then none | 0.033 mm                | 0.008 mm | 9,420, without 8,318     |

With gates, blocks, and held balls, the pile keeps the exact way, so it also costs as much. With bends, the game takes 60% less
time. As crowds, blocks went 0.7 mm into balls and the game took five times as long, and a pile at gates never came to rest.

## What a game can trust

A ball in a crowd gets no sudden speed without a hit that is told: with 40 to 100 balls over two flippers that shake them, the
most without one was 0.14 m/s in a step.

**That each touch over 0.1 m/s is told is not a promise, of neither way.** Of the first touches of two balls in 24 games in which
40 balls fall into a box, so many are not told in their step:

| Speed of the touch  | Today | Crowds |
| ------------------- | ----- | ------ |
| Below 0.1 m/s       | 4.3%  | 4.2%   |
| 0.1 to 0.2 m/s      | 0.8%  | 1.5%   |
| 0.2 to 0.5 m/s      | 0.4%  | 0.7%   |
| Faster than 0.5 m/s | 0.04% | 0.5%   |

That was before a crowd took its hits in the order of time. Since then, 5 of 3,070 touches faster than 0.5 m/s come one step later
(0.16%), and none is lost, and of those faster than 0.2 m/s 0.25% are not told in their step. `test/crowd.test.ts` holds both.
Which of two hits at nearly the same moment comes first can still differ, and then the other one may not happen at all.

- **A flipper that lifts a row of balls** pushes the last ball of the row evenly, by 0.01 to 0.15 m/s in each step. In a frame,
  that can be more than 0.3 m/s without a hit that the game hears. The exact way moves the ball just the same, and only tells some
  touches of 0.05 to 0.09 m/s on the way.
- **100 falling balls** tell 23% more hits than in the exact way, and 60 balls that fast ones hit 10% more, because the crowd also
  tells hits that go on through balls that touch already. They are real touches. Of 102 hits that only the crowd told, played
  again in the exact way from the same state, 44 were told there up to three steps earlier or later, in 57 the two balls touched
  without a told hit, and in 1 (0.22 m/s) they did not touch. Their mean speed was 0.11 m/s.

## How long until a pile lies

Until no ball is faster than 0.02 m/s, from the same starts, in seconds:

| Scene                                      | Today: middle, 95 of 100 | Crowds: middle, 95 of 100 |
| ------------------------------------------ | ------------------------ | ------------------------- |
| 100 balls fall (50 starts, crowds 35)      | 0.75, 1.03               | 0.70, 1.20                |
| 10 m/s into 60 balls that lie (200 starts) | 0.55, 0.89               | 0.55, 1.05                |

Nearly all late ones wait for one ball on top that slowly leans off another one. A ball laid 0.3, 1, 3, or 6 degrees beside the
top of another one has 0.1 m/s after 67, 49, 33, and 23 steps, in both ways and by the formula of a ball that rolls off. So no
contact lets go too early. After a shot, a crowd leaves such a ball a little more often: 19 of 200 piles moved for more than 0.9
s, and 7 in the exact way. A real fault was that a slow pile could sink without an end, by less than the rounds took for enough.
It is repaired: the longest one took 2.7 s and now 1.7.

## What is not good yet

- **A hit of two members comes at the start of its small step,** up to 1.04 ms early, 0.55 ms in the mean of 31 moments. Two
  columns that fly at each other with 4 m/s each turn up to 8 mm before they touch, with 12 m/s 24 mm, and with 30 m/s 60 mm. A
  small step that ends at the first fast hit would be exact, but each such hit would then solve the whole crowd once more. This is
  not built.
- **Loose groups on many flippers** cost about 7% more since 0.16.0 (18 games, ±5), and 10% before. A third of the steps there
  have a crowd. A crowd follows the motor of each flipper that it touches, so it is solved 8.2 times in a step, and 4.1 times when
  balls only fall. Without that, the time is 5% less, but balls get 0.30 mm deep in place of 0.17, so it stays.
- **Not each first touch is told in its step.** Neither way can promise it: two hits a few microseconds apart may change their
  order, and then the balls behind them go other ways. `test/first-touches.test.ts` counts them in 48 games of 40 balls: without
  crowds, 65 of 14,264 touches over 0.1 m/s come later or never, and with them 85 of 14,326. None over 0.5 m/s came about without
  being told.
- **A fast ball that hits a crowd** leaves 10.3% of its energy in it after 3 steps. The exact way leaves 11.6% since what closes
  fast there bounces before it is solved together (9.0% before), and stiff springs 24%. A crowd lets each pair bounce twice in a
  small step, and more than that brought nothing: hits in turn take more than balls that all press at the same time.
- **Two crowds at once change each other's last digits,** also far apart or on two layers of a 2D world, because all crowds are
  solved together: the rounds end when both are settled, and a hit in one solves both. A ball outside of a crowd feels nothing of
  it. In the exact way, a pile far away changes no digit. Each crowd would need its own lists and its own next tick, and two
  crowds that meet would have to become one. `test/crowd-2d.test.ts` holds this as `todo`.
- **Without gravity, some balls stay a little deep:** no speed parts them, and there may be no room. Uneven balls that have come
  to rest stay up to 0.03 mm in each other, and 0.001 mm in the exact way. A pile under its weight lies as in the exact way.
- **Not measured:** a phone and a browser.

## Only a small exact part around a gate

A pile with a gate, a pushed block, or a held ball in it keeps the exact way as a whole. Better would be that only the balls close
to it do. This is not built. How it could go:

- At the start of a step, the balls that touch the solid, and those that touch these, stay out of the crowd. The rest is the
  crowd.
- For the crowd, an exact ball is a wall that moves with the speed of that ball for this small step, with its true mass in the
  hit. For the exact part, a crowd ball is an event, as a crowd is today for what comes from outside.
- After each small step, the pushes at the border go to both sides, so that the weight of the pile above reaches the gate.

What could go wrong:

- **Weight at the border.** The rounds of the crowd and the exact solve each see only half of a chain of pushes. If they pass it
  on once in a small step, a high pile sinks at the border, or trembles there. That was the fault of the gates in a crowd, too.
- **Energy.** A push that both sides count gives energy from nothing. It needs one owner for each contact at the border.
- **Cost.** Each event in the exact part changes the speed of a border ball, so the crowd has to solve again. With many, it costs
  more than the exact way alone, as with loose groups on flippers.
- **Bits.** Which ball is exact changes from step to step. A save must hold it, and a ball must not jerk when it changes sides.

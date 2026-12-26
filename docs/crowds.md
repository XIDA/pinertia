# Crowds

**No game uses this yet.** It is a trial in this repository: switched off, not in the package, and not on the website.

A crowd is a pile of more than 20 balls. Today's way finds the exact moment of each touch, and in a pile each touch solves the
whole pile again: 100 balls that fall into a tray meet 20,000 times in 5 seconds. A crowd is solved only four times in a step, for
everything that will meet until the next time.

**It is switched off.** No game can switch it on, the main entry does not load it, and the package does not hold it. Tests and
measurements put it into `crowdsIn`, see [world.ts](../src/solver/world.ts). `node --import ./test/crowds-on.ts --test <files>`
plays any test with crowds.

## How it works

- [crowd.ts](../src/solver/crowd.ts) decides at the start of each step who belongs together, and gives each ball its way for this
  step. Up to 20 balls, balls of very different mass, and piles that lie still keep the exact way, to the last bit. So does a pile
  with something in it that is no free ball: a gate or a spinner, a block that balls push, or a ball that the game holds. The
  rounds cannot move these. Flippers and what the game moves are no problem.
- [crowd-lists.ts](../src/solver/crowd-lists.ts) lists the pairs that may meet, and the walls and movers nearby.
- [crowd-solve.ts](../src/solver/crowd-solve.ts) solves them in four parts: it moves apart what is inside of each other, without a
  speed. It lets fast pairs bounce one after the other. It solves all contacts together in rounds, in which nothing bounces. It
  tells the game each touch.
- What comes from outside is still an event at its exact moment: a ball that hits the crowd, a wall, a mover. So no ball goes
  through a wall.

## What it brings

The same seeds in turns with the exact way, on a PC with other work. A visit is one look at a contact, and no other work changes
its count. `node --test test/crowd.test.ts` holds the limits.

| Scene                                                             | Visits | Time | Slowest 1 of 100 steps |
| ----------------------------------------------------------------- | ------ | ---- | ---------------------- |
| 100 equal balls fall into an upright tray (3 games)               | -43%   | -50% | 14.5 to 3.0 ms         |
| 200 of them (2 games)                                             | -67%   | -78% | 67 to 6.3 ms           |
| 100 balls of three sizes (2 games)                                | -61%   | -67% | 24 to 4.2 ms           |
| 100 balls in a funnel over two flippers that shake them (3 games) | -50%   | -53% | 26 to 4.2 ms           |
| 40 of them (3 games)                                              | -23%   | -9%  | 5.4 to 2.7 ms          |
| 40 balls on flippers (4 games)                                    | -30%   | -18% | 3.6 to 1.8 ms          |
| 100 balls on a disc that turns (2 games)                          | -25%   | -12% | 12.2 to 13.0 ms        |
| 100 balls spread over 30 flippers (8 games)                       | +8%    | +6%  | 3.7 to 3.4 ms          |

A lid that presses 80 to 121 balls, also for 5 seconds, leaves them at most 0.16 mm deep in each other, and the slowest step takes
5 to 29 ms, and 81 to 133 in the exact way.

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
most without one was 0.14 m/s in a step. Smaller touches are not certain in a pile, in both ways: of the first touches slower than
0.1 m/s, 4% are not told, and of the faster ones 0.4% without crowds and 0.9% with them. Which of two hits at nearly the same
moment comes first can also differ, and then the other one may not happen at all.

- **A flipper that lifts a row of balls** pushes the last ball of the row evenly, by 0.01 to 0.15 m/s in each step. In a frame,
  that can be more than 0.3 m/s without a hit that the game hears. The exact way moves the ball just the same, and only tells some
  touches of 0.05 to 0.09 m/s on the way.
- **100 falling balls** tell 23% more hits than in the exact way, and 60 balls that fast ones hit 10% more, because the crowd also
  tells hits that go on through balls that touch already.

## What is not good yet

- **Loose groups on many flippers** cost about 6% more. A third of the steps there have a crowd. The search for groups is only
  1.5% of the time. To search only where a pile was before, or where a ball touches more than two others, saved no single search.
  So the reason is still open.
- **One test in `test/piles.test.ts`** asks that each touch over 0.1 m/s is told. Neither way keeps that in all games: without
  crowds, 6 of 22 seeds break it, and with them 9. It passes or fails by chance.
- **Not measured:** a phone and a browser.

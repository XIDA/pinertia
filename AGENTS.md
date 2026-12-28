# Working on Pinertia

3D and 2D physics engine for pinball and other fast-paced ball games, as the npm package `pinertia`. Read [README.md](README.md) for what it does, [docs/guide.md](docs/guide.md) for how a game uses it, and [llms.txt](llms.txt) for the shortest way in.

## Principles

- A ball never goes through a wall, and nothing gives it energy out of nothing. That comes before speed, and speed before new features.
- It is for any ball game. Nothing of one game, theme, or drawing library goes in.
- Simple first: strong defaults, few settings, plain words. No option, dependency, or abstraction without a present need.
- Fix the cause, not the symptom.
- No maximum in the engine that a game could want to pass. A limit belongs to the game.
- No backward compatibility: breaking changes are fine. Change or remove the old way, and leave no alias, fallback, or conversion of old data. The changelog names each break.

## Where things are

| Path | What it is |
| --- | --- |
| `src/index.ts`, `src/play.ts`, `src/crowds.ts`, `src/debug.ts`, `src/testing.ts` | The five entries. Only what they export is public. `play.ts` and `debug.ts` are all of their entries |
| `src/base/` | The types of the interface, units, limits, errors, and small math |
| `src/solver/` | The motion of a step, in meters |
| `src/world/` | The interface around the solver: names, checks, and questions, in mm |
| `src/testing/` | The judge for tests, with its own geometry |
| `test/` | Tests. A slow file is called `*.slow.test.ts` |
| `tools/` | Makes the one file for pages without a bundler, and writes a new version |
| `docs/`, `examples/` | For users |
| `website/` | The homepage and the documentation, a package of its own. See its [README](website/README.md), and its [design](website/DESIGN.md) before you change what a visitor sees |
| `website/src/locales/` | The words of the homepage in ten languages. Change only `en.json`, then translate what `npx whisper-i18n todo` lists, as [TRANSLATING.md](website/src/locales/TRANSLATING.md) says, and run `npm run check:locales`. Never write a word of the homepage into a component or a script |

Imports go only down: `testing`, `crowds`, `debug`, `play`, and `index`, `world`, `solver`, `base`. A test checks it.

## Commands

```sh
npm run types       # types
npm test            # the fast tests, before each commit
npm run test:all    # all tests, before a pull request
npm run test:long   # all tests with many more scenes, after a change of the solver
npm run test:browsers # do Node, Chromium, Firefox, and WebKit give the same bits? CI asks it for `main` and each pull request, on ARM too
npm run bench:pair -- main # is a step, or a call in the scenes `calls-...`, faster than in that commit, and is that more than chance?
npm run bench:shots # does a ball go through a wall or a flipper? The documents may quote this table
```

## Code

- Start each file with one comment line that says its job. Comments explain why.
- Only the language itself: no page, network, storage, clock, or random numbers, and no package at runtime.
- In `src/base`, `src/solver`, and `src/world`, use only math with one exact result: `+ - * /`, `Math.sqrt`, and the functions of `src/base/math.ts` and `src/solver/math.ts`. So the same game gives the same bits.
- Every error goes through `no` in `src/base/errors.ts`, with a code, the name of the thing, and a repair.
- Delete dead code.

## Tests

- Repeat a bug with a test that fails before you repair it.
- Never make a test weaker so that it passes.
- If `test/version.test.ts` fails, the same calls give other bits. If that is wanted, raise `behavior`, because old saves and recordings do not fit any more.
- The judge in `src/testing` shares no geometry with the engine. Never repair it to match the engine.
- Claims in the documents, such as the size, need a measurement of this repository.

## Clean origin

- Never copy code from another project, whatever its license is.
- Who has read the source of a pinball program under the GPL writes no code here.
- Each new constant and method says where it comes from: a calculation, a measurement, a paper, or "chosen". Add it to old ones when you touch them. A number in `src` without such a word is chosen: the tests check what the engine does with it, not the number itself.

## Writing

- American English, simple words, short sentences, no em dashes.
- Change `docs/`, `llms.txt`, and `CHANGELOG.md` together with the code. A test runs the code in them.
- Each public name and each field has a comment in `src`: it is the text of the API on the website, and of every editor. A test checks it.
- No private paths, and no names of people.

## Git

- Conventional Commits: `type(scope): imperative summary`. One logical change for each commit, with the reason in the body if it is not obvious.
- `main` is the only branch here. Work happens on a short local branch or in a fork, with one purpose, and joins `main` within a day or two.
- Whoever merges or gives up a branch removes it and its worktree in the same step. Work that has to wait for something is kept as a patch, not as a branch.
- Never commit a secret, and never force-push `main`.
- Each merge into `main` that changes `src` raises the version: `npm version patch` for a repair or more speed, `npm version minor` for anything new, renamed, or with a new `behavior`. 1.0.0 comes when it is ready for production.

## License

[MIT](LICENSE). A dependency for development needs a license that allows this use. There are none at runtime.

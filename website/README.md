# Website

The homepage, the guide, and the API pages: <https://xida.github.io/pinertia/>. It is a package of its own, and nothing of it is in the npm package.

Why it looks and behaves as it does, and what each change must keep, stands in [DESIGN.md](DESIGN.md). Read it before you change something that a visitor sees.

```sh
npm ci                   # in the repository: this also builds the engine, which the examples of the site load
cd website
npm ci
npm run dev              # the site while you change it
npm test                 # plays the tables of the homepage in Node
npm run build            # the finished site in out/
npm run preview          # looks at it. Astro may need 20 seconds to start
npm run types            # after a build
npm run check            # after a build: does each link inside of the site work, does nothing come from another server, and is the homepage still small, and complete in each language?
npm run llms             # writes the names of the API into ../llms.txt
npm run check:locales    # is each text of the homepage there in each language, and made from the English one of today? npm test asks it, too
```

## Where the words come from

| Page | Source |
| --- | --- |
| API | The `/** comments */` in `src`, read by TypeDoc. A public name or field without one stops the build. Each name has a link to its line in the source. The constructor of `PinertiaError` is not shown, because only the engine calls it |
| Guide | `docs/guide.md`, one page for each `##` |
| First steps | `README.md` |
| 2D, the brand, the changelog | `docs/2d.md`, `docs/brand.md`, `CHANGELOG.md` |
| Examples | `examples/`, running as they are |
| Homepage | `src/locales/en.json`, and one file for each other language |

The comments cost a game nothing: the build of the engine takes them out of the JavaScript, and only the types keep them.

**To change a word of the homepage**, change it in `src/locales/en.json`. Then `npx whisper-i18n todo` lists what the other nine languages need. How to translate it, with the words of pinball and the tone of each language, stands in [TRANSLATING.md](src/locales/TRANSLATING.md). Never type a word into a component or a script: a test finds it.

`llms.txt` in the root of the repository is written by hand, but for three parts: the description comes from `package.json`, the install from `README.md`, and all names from the same reader as the API pages. After a change there, run `npm run llms` here. A test fails until then.

## The homepage

One canvas lies above the whole page, and the page is the floor of the table. The camera looks straight down through a lens that is moved to the side. So the height 0 is exactly the page, and everything higher leans away from it.

| Path | What it is |
| --- | --- |
| `src/components/Home.astro` | The page in one language. `src/pages/` makes one address for each of them |
| `src/languages.ts` | The languages: their names, their addresses, and all of their texts. Only for the build and the tests |
| `src/choice.ts` | The name under which the browser keeps the language that somebody chose. The menu writes it, and the first visit reads it |
| `src/words.ts`, `src/rich.ts` | A text with its values, as the language writes numbers, and the same with a link in it |
| `src/table/words.ts` | The texts that the tables need, in the language of the page. The build puts them into the page |
| `src/table/menu.ts`, `src/components/Languages.astro` | The menu of languages |
| `src/components/FirstVisit.astro` | The root address leads a new visitor to their language |
| `build/homepages.ts` | Looks at the finished page in all languages |
| `src/table/hero.ts`, `shot.ts`, `thin.ts`, `tape.ts`, `loop.ts`, `crowd.ts` | The tables and their rules, without a picture. They name what to say, and have no words of their own. The tests play these |
| `src/table/bot.ts` | Plays the first table while nobody else does |
| `src/table/logo.ts` | The logo as solids and as a way for the ball |
| `src/table/*-view.ts` | Their pictures |
| `src/table/mesh.ts` | From a shape of the engine to triangles |
| `src/table/stage.ts`, `clock.ts` | The one canvas, and the one clock. Only a table on the screen runs. Long work without a picture is done in small pieces |
| `src/table/pace.ts` | A simpler picture for a slow device. The game stays the same |
| `src/table/first-screen.ts`, `*-station.ts` | The buttons, sliders, and touches of each table |
| `src/table/lead.ts` | Which table plays now, and when it plays its next round by itself |
| `src/table/home.ts` | Builds a table when the visitor comes near it |
| `src/table/keys.ts` | Gives the keys to the table that plays now |
| `src/table/page.ts` | What all tables need: a slider, a button that is held, a press on a table, and the values of the show |
| `src/table/live.ts` | The three values in the list of features that come from this visit |
| `src/table/copy.ts` | A press on a command copies it, or marks it if the browser does not allow that |
| `src/table/lens.ts` | How far the camera stands, and how much the walls lean |
| `src/components/FitBar.astro` | Decides what has room in the bar, before the first picture |
| `src/table/bar.ts`, `closes.ts` | Marks the part of the page that one sees, and fills the menu with what has no room in the bar |
| `src/components/DemoButtons.astro`, `src/table/demo-button.ts` | The two buttons of each demo: the debug drawing and pause. One press counts for all demos |
| `src/components/Source.astro` | The code of a table, cut out of its file, or any other code that opens and closes |
| `src/components/Command.astro` | A command. A press on it copies it |
| `src/components/ThemeStart.astro`, `Theme.astro` | Light and dark, for the homepage and the documentation |
| `src/components/GitHub.astro` | The link to GitHub, for both, too |
| `build/outside.ts` | Links to other servers open in a new tab |

Without WebGL or a script, the page still has its words, the outlines of the smaller tables, and the lines of the shots.

A push to `main` puts the site online if the variable `PAGES` of the repository is `on`, see `.github/workflows/pages.yml`.

## The brand

`build/brand.ts` makes the badge, the logo, and the icon that [docs/brand.md](../docs/brand.md) offers, in all sizes. It reads `docs/logo-light.svg` and `public/favicon.svg`, and writes into `public/brand/`, which is not committed. So change one of those two, and all files follow. Their addresses are in games and pages of others: never change one.

`public/share.png` is taken by hand, from the first screen in dark. GitHub shows the same file for the repository, and only somebody with the right to its settings can put it there: Settings, General, Social preview.

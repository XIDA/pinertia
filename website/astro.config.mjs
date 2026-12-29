// The homepage is src/components/Home.astro, at one address for each language. Everything else is documentation by Starlight.
import sitemap from '@astrojs/sitemap'
import starlight from '@astrojs/starlight'
import { defineConfig } from 'astro/config'
import { rmSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import engine from '../package.json' with { type: 'json' }
import { openOutsideInNewTabs } from './build/outside.ts'
import { BASE, shareTags, SITE } from './site.ts'
import { ALTERNATES, wordsIn } from './src/languages.ts'

export default defineConfig({
  site: SITE,
  base: BASE,
  trailingSlash: 'always',
  integrations: [
    // The map says of the homepage in which languages it is there. Starlight takes this map in place of its own.
    sitemap({ serialize: (page) => (ALTERNATES.some(({ url }) => url === page.url) ? { ...page, links: ALTERNATES } : page) }),
    starlight({
      title: 'Pinertia',
      description: engine.description,
      logo: { light: '../docs/logo-light.svg', dark: '../docs/logo-dark.svg', replacesTitle: true },
      favicon: '/favicon.svg',
      customCss: ['./src/styles/fonts.css', './src/styles/docs.css'],
      sidebar: [
        { label: 'Start', items: ['start', 'examples'] },
        { label: 'Guide', items: [{ autogenerate: { directory: 'guide' } }] },
        { label: 'API', items: [{ autogenerate: { directory: 'api' } }] },
        { label: 'More', items: [{ slug: '2d', label: '2D' }, 'changelog', 'brand'] },
      ],
      components: { Footer: './src/components/Footer.astro', SocialIcons: './src/components/GitHub.astro', ThemeProvider: './src/components/ThemeStart.astro', ThemeSelect: './src/components/Theme.astro' },
      routeMiddleware: './src/shared.ts',
      credits: false,
      // A long line of code is easier to read with a break than behind the edge.
      expressiveCode: { defaultProps: { wrap: true } },
      head: [
        { tag: 'link', attrs: { rel: 'apple-touch-icon', href: `${BASE}/brand/icon-180.png` } },
        ...shareTags(wordsIn('en').t('page.picture')).map((attrs) => ({ tag: 'meta', attrs })),
      ],
    }),
    { name: 'outside-in-new-tabs', hooks: { 'astro:build:done': ({ dir }) => openOutsideInNewTabs(fileURLToPath(dir)) } },
    {
      // Pagefind also writes other windows for its search. Starlight has its own, so no page loads them.
      name: 'without-unused-search-windows',
      hooks: {
        'astro:build:done': ({ dir }) => {
          for (const name of ['highlight.js', 'ui.js', 'ui.css', 'modular-ui.js', 'modular-ui.css', 'component-ui.js', 'component-ui.css']) rmSync(new URL(`pagefind/pagefind-${name}`, dir))
        },
      },
    },
  ],
  vite: {
    // The site always runs the engine as it is in this repository.
    resolve: { alias: Object.fromEntries([['pinertia/play', 'play'], ['pinertia/debug', 'debug'], ['pinertia/crowds', 'crowds'], ['pinertia', 'index']].map(([name, file]) => [name, fileURLToPath(new URL(`../src/${file}.ts`, import.meta.url))])) },
    server: { fs: { allow: ['..'] } },
    // Most parts of the homepage load their code later. Without this, Three.js would be cut in two for them, and that costs 4 kB.
    environments: { client: { build: { rolldownOptions: { output: { codeSplitting: { groups: [{ name: 'three', test: /[\\/]three[\\/]/ }] } } } } } },
  },
})

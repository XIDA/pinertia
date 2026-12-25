// Links to other servers open in a new tab, and those inside of the site do not.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { withNewTabs } from '../build/outside.ts'

test('only a link that leaves the site opens in a new tab, and says so', () => {
  assert.equal(
    withNewTabs('<a href="https://github.com/XIDA/pinertia" rel="me"><b>GitHub</b></a>'),
    '<a target="_blank" href="https://github.com/XIDA/pinertia" rel="me"><b>GitHub</b><span class="sr-only"> (opens in a new tab)</span></a>',
  )
  for (const own of ['<a href="/pinertia/api/">API</a>', '<a href="#shot">Shot</a>', '<a href="https://xida.github.io/pinertia/">Home</a>', '<a id="place">Place</a>', '<abbr href="https://a.b/">x</abbr>'])
    assert.equal(withNewTabs(own), own)
  const both = withNewTabs('<a class="x"\n href="https://a.b/">one</a> <a href="/pinertia/">two</a>')
  assert.equal(both, '<a target="_blank" class="x"\n href="https://a.b/">one<span class="sr-only"> (opens in a new tab)</span></a> <a href="/pinertia/">two</a>')
  assert.equal(withNewTabs(both), both, 'a second time changes nothing')
  assert.equal(withNewTabs('<a href="https://a.b/" aria-label="Source of World">S</a>'), '<a target="_blank" href="https://a.b/" aria-label="Source of World (opens in a new tab)">S</a>')
})

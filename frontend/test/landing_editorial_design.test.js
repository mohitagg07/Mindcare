import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { createServer } from 'vite'

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8')
const jsx = read('src/pages/Landing.jsx')
const css = read('src/pages/Landing.css') + read('src/pages/LandingHero.css')

test('the real signed-out page renders the sign-in, preview, support and registration paths', async () => {
  const server = await createServer({ server: { middlewareMode: true, hmr: false }, optimizeDeps: { noDiscovery: true } })
  try {
    const { default: Landing } = await server.ssrLoadModule('/src/pages/Landing.jsx')
    const html = renderToStaticMarkup(createElement(Landing))
    for (const copy of ['Sign in', 'Give your', 'Start a conversation', 'Just listen', 'Explore', 'Next step', 'Reflect',
      'Privacy notice', 'Terms of use', 'Support in India', 'prewritten', 'AI companion']) assert.ok(html.includes(copy), copy)
    for (const [, id] of html.matchAll(/href="#([^"]+)"/g)) assert.ok(html.includes('id="' + id + '"'), id)
    assert.equal(html.match(/aria-pressed="true"/g).length, 1)
  } finally { await server.close() }
})

test('all three local photographs are compressed WebP assets with alternative text', () => {
  const photos = Array.from(jsx.matchAll(/photo: '(\w+)', title: '[^']+', alt: '[^']+'/g), match => match[1])
  assert.equal(photos.length, 3)
  for (const file of photos) {
    const bytes = readFileSync(new URL('../public/landscapes/' + file + '.webp', import.meta.url))
    assert.equal(bytes.toString('ascii', 8, 12), 'WEBP')
    assert.ok(bytes.length < 450 * 1024)
  }
  assert.doesNotMatch(jsx, /images\.pexels|images\.unsplash|setInterval/)
})

test('manual photograph navigation works in both directions with live captions', () => {
  assert.match(jsx, /move\(-1\)/)
  assert.match(jsx, /move\(1\)/)
  assert.match(jsx, /% places.length/)
  assert.match(jsx, /aria-live="polite"/)
  assert.match(jsx, /alt=\{place.alt\}/)
})

test('menu has a keyboard exit, focus return and distinct sign-in callback', () => {
  for (const item of ['onSignIn || onGetStarted', 'onClick={onGetStarted}', 'aria-expanded={open}',
    'aria-controls="mc-nav"', "event.key === 'Escape'", 'toggle.current?.focus()']) assert.ok(jsx.includes(item), item)
})

test('small views stack the photograph and text and keep the menu reachable', () => {
  assert.match(css, /@media \(max-width: 760px\)/)
  assert.match(css, /grid-template-columns: 1fr;/)
  assert.match(css, /nav.is-open/)
  assert.doesNotMatch(css, /linear-gradient|radial-gradient/)
})

test('sample selections are local and never call chat or persist messages', () => {
  assert.match(jsx, /select\(i\)/)
  assert.match(jsx, /examples\[selected\].reply/)
  assert.doesNotMatch(jsx, /sendChat|fetch\(|localStorage/)
})

test('legal controls open the correct notice', () => {
  for (const item of ["setLegalView('privacy')", "setLegalView('terms')", '<LegalNotice view={legalView}', "setLegalView('')"]) {
    assert.ok(jsx.includes(item))
  }
})

test('the public demo renders before the account provider and cannot restore private history', () => {
  const app = read('src/App.jsx').split('export default function App()')[1]
  assert.match(app, /window.location.pathname === '\/demo'[\s\S]*return \([\s\S]*<Landing[\s\S]*return <AuthProvider>/)
})

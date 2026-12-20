import test from 'node:test'
import assert from 'node:assert/strict'
import { messageCitations } from '../src/chat/citations.js'
import { readFileSync } from 'node:fs'

const corpus = JSON.parse(readFileSync(new URL('../../backend/documents/passages.json', import.meta.url)))
const assistant = { role: 'assistant', content: 'Notice one thought. [S1]' }
const source = { ...corpus.relaxation.passages[3], label: 'S1', title: corpus.relaxation.title,
  source: 'relaxation', version: corpus.relaxation.sha256.slice(0, 12) }

test('live and restored citations use the same document, page and fixed link', () => {
  for (const [key, doc] of Object.entries(corpus)) {
    for (const item of doc.passages) {
      const citations = [{ ...item, label: 'S1', source: key, title: doc.title,
        version: doc.sha256.slice(0, 12), url: 'https://example.invalid' }]
      const live = messageCitations({ ...assistant, citations })
      assert.deepEqual(live, messageCitations({ ...assistant, metadata: { citations } }))
      const url = new URL(live[0].url)
      assert.equal(url.origin, 'https://github.com')
      assert.ok(url.pathname.endsWith('/backend/documents/' + doc.file))
      assert.equal(url.hash, '#page=' + item.page)
    }
  }
})

test('ignore bad metadata, missing markers, user messages and old tool-only flags', () => {
  const get = (...citations) => messageCitations({ ...assistant, citations })
  assert.deepEqual(get(null, {}, { ...source, source: 'unknown' }, { ...source, page: 16 }), [])
  assert.deepEqual(get({ ...source, label: 'S2' }, { ...source, version: 'stale' }), [])
  assert.equal(get(source, source).length, 1)
  assert.deepEqual(messageCitations({ ...assistant, role: 'user', citations: [source] }), [])
  assert.deepEqual(messageCitations({ ...assistant, metadata: { rag_used: true } }), [])
})

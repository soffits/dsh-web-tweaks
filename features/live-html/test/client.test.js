import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readFile } from 'node:fs/promises'

async function loadModule() {
  const source = await readFile(new URL('../client.js', import.meta.url), 'utf8')
  const registrations = []
  globalThis.window = { __ModuleLoader__: { load: (registration) => registrations.push(registration) } }
  new Function(source)()
  assert.equal(registrations.length, 1)
  assert.equal(registrations[0].id, 'dsh-live-html')
  return registrations[0].factory((specifier) => {
    if (specifier === 'react') return { createElement: () => null }
    throw new Error(`unexpected module request ${specifier}`)
  })
}

function observable(value) {
  const listeners = new Set()
  return {
    getSnapshot: () => value,
    subscribe: (listener) => { listeners.add(listener); return () => listeners.delete(listener) },
    set: (next) => { value = next; for (const listener of listeners) listener() },
    listeners,
  }
}

test('registers under its own id with the services it uses', async () => {
  const { apply, inject } = await loadModule()
  assert.equal(typeof apply, 'function')
  assert.deepEqual(inject, ['slots', 'locale', 'documentPreviews', 'configForms', 'remote', 'remote.workspaceFiles'])
})

test('the definition takes HTML ahead of the builtin and owns its loading', async () => {
  const { definition } = await loadModule()
  const made = definition(key => `t:${key}`)
  assert.deepEqual(made.extensions, ['html', 'htm'])
  assert.equal(made.priority, 'extension')
  assert.equal(made.loading, 'renderer')
  assert.equal(made.title(), 't:title')
})

test('fileOf reads session file addresses, absolute and relative', async () => {
  const { fileOf } = await loadModule()
  assert.deepEqual(fileOf('dsh-resource://file/session/s%201/%2Fhome/a/dash%20board.html?x=1'),
    { sessionId: 's 1', path: '/home/a/dash board.html' })
  assert.deepEqual(fileOf('dsh-resource://file/session/abc/docs/报告.html'), { sessionId: 'abc', path: 'docs/报告.html' })
  assert.throws(() => fileOf('dsh-resource://file/absolute/home/a.html'))
  assert.throws(() => fileOf('https://example.com/a.html'))
})

test('fileAddress round-trips through fileOf', async () => {
  const { fileAddress, fileOf } = await loadModule()
  for (const path of ['/home/a/x y/z.js', 'rel/a:b.css', 'C:/Users/a/b.js']) {
    assert.deepEqual(fileOf(fileAddress('sess', path)), { sessionId: 'sess', path })
  }
})

test('relativeReference accepts only paths next to the document', async () => {
  const { relativeReference } = await loadModule()
  for (const ok of ['a.js', 'lib/a.css', '../b.js?v=2']) assert.equal(relativeReference(ok), true, ok)
  for (const no of ['', '/a.js', '\\a.js', '#x', '?a', 'https://x/a.js', 'data:text/javascript,1', 'blob:x']) {
    assert.equal(relativeReference(no), false, no)
  }
})

test('frameDocument carries the page as base64 so markup in it cannot end the bootstrap', async () => {
  const { frameDocument } = await loadModule()
  const bundle = { html: '<p>水</p></script><script>alert(1)</script>', assets: [{ kind: 'script', reference: 'a.js', text: 'x="</script>"' }] }
  const document = frameDocument(bundle)
  assert.equal(document.match(/<\/script>/gu).length, 1)
  const payload = document.match(/atob\("([^"]+)"\)/u)[1]
  assert.deepEqual(JSON.parse(Buffer.from(payload, 'base64').toString('utf8')), bundle)
})

test('viewOf keeps scroll offsets and a fragment, and drops anything else', async () => {
  const { viewOf } = await loadModule()
  assert.deepEqual(viewOf({ x: 3, y: '40', hash: '#tab=stx&open=a,b' }), { x: 3, y: 40, hash: '#tab=stx&open=a,b' })
  assert.deepEqual(viewOf({ x: 'nope', hash: 'javascript:alert(1)' }), { x: 0, y: 0, hash: '' })
  assert.deepEqual(viewOf({ hash: `#${'a'.repeat(5000)}` }), { x: 0, y: 0, hash: '' })
  assert.deepEqual(viewOf({ hash: 7 }), { x: 0, y: 0, hash: '' })
})

test('the frame reports its fragment and takes the kept one back before it shows', async () => {
  const { frameDocument } = await loadModule()
  const document = frameDocument({ html: '<p>x</p>', assets: [] })
  assert.match(document, /addEventListener\('hashchange',report\)/u)
  assert.match(document, /hash:location\.hash/u)
  assert.match(document, /if\(hash!==location\.hash\)location\.replace\(hash\|\|'#'\);[\s\S]*scrollTo/u)
})

test('a page without a background of its own gets the preview background, so a newly shown frame never lets the old one through', async () => {
  const { frameDocument } = await loadModule()
  const document = frameDocument({ html: '<p>x</p>', assets: [] })
  assert.match(document, /event\.data\.background&&clear\(document\.documentElement\)&&clear\(document\.body\)/u)
  assert.match(document, /document\.documentElement\.style\.backgroundColor=event\.data\.background/u)
})

test('registerWhile follows the preference both ways and cleans up', async () => {
  const { registerWhile } = await loadModule()
  const enabled = observable(false)
  const calls = []
  const stop = registerWhile(enabled, () => { calls.push('register'); return () => calls.push('dispose') })
  assert.deepEqual(calls, [])
  enabled.set(true)
  enabled.set(true)
  assert.deepEqual(calls, ['register'])
  enabled.set(false)
  assert.deepEqual(calls, ['register', 'dispose'])
  enabled.set(true)
  stop()
  assert.deepEqual(calls, ['register', 'dispose', 'register', 'dispose'])
  assert.equal(enabled.listeners.size, 0)
})

test('a swap keeps the previous frame underneath, retired, and drops older ones', async () => {
  const { promote } = await loadModule()
  const old = { url: 'a', ready: true, retired: true }
  const shown = { url: 'b', ready: true }
  const next = { url: 'c', ready: false }
  assert.deepEqual(promote([old, shown, next], next), [{ url: 'b', ready: true, retired: true }, { url: 'c', ready: true }])
  assert.deepEqual(promote([next], next), [{ url: 'c', ready: true }])
  const gone = { url: 'd', ready: false }
  const list = [shown]
  assert.equal(promote(list, gone), list)
})

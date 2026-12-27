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
  assert.deepEqual(inject, ['slots', 'locale', 'documentPreviews', 'configForms', 'remote', 'remote.workspaceFiles', 'typert'])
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
    assert.deepEqual(fileOf(fileAddress({ sessionId: 'sess' }, path)), { sessionId: 'sess', path })
    assert.deepEqual(fileOf(fileAddress({ sessionId: 'sess', hostId: 'a b' }, path)), { sessionId: 'sess', path, hostId: 'a b' })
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
  assert.deepEqual(viewOf({ x: 3, y: '40', hash: '#tab=stx&open=a,b' }), { x: 3, y: 40, hash: '#tab=stx&open=a,b', pointer: { x: 0, y: 0, kind: 'mouse', buttons: 0, inside: false } })
  assert.deepEqual(viewOf({ x: 'nope', hash: 'javascript:alert(1)' }), { x: 0, y: 0, hash: '', pointer: { x: 0, y: 0, kind: 'mouse', buttons: 0, inside: false } })
  assert.deepEqual(viewOf({ hash: `#${'a'.repeat(5000)}` }), { x: 0, y: 0, hash: '', pointer: { x: 0, y: 0, kind: 'mouse', buttons: 0, inside: false } })
  assert.deepEqual(viewOf({ hash: 7 }), { x: 0, y: 0, hash: '', pointer: { x: 0, y: 0, kind: 'mouse', buttons: 0, inside: false } })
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

function runFrame(frameDocument) {
  const source = frameDocument({ html: '<p>x</p>', assets: [] }).match(/<script>([\s\S]*)<\/script>/u)[1]
  const listeners = new Map()
  const tasks = []
  const posted = []
  const view = { x: 0, y: 0, height: 0, viewport: 800 }
  let observed
  const win = {
    atob: text => Buffer.from(text, 'base64').toString('binary'),
    TextDecoder,
    DOMParser: class {},
    URL, Blob,
    document: {
      open() {}, write() {}, close() {}, readyState: 'complete', documentElement: { addEventListener() {} }, body: {},
      elementFromPoint: (x, y) => ({ dispatchEvent: event => posted.push({ type: 'dispatched', event, x, y }) }),
    },
    PointerEvent: class { constructor(type, init) { Object.assign(this, init, { type }) } },
    location: { hash: '', replace(hash) { this.hash = hash === '#' ? '' : hash } },
    parent: { postMessage: message => posted.push(message) },
    addEventListener: (type, listener) => { listeners.set(type, [...(listeners.get(type) ?? []), listener]) },
    requestAnimationFrame: step => tasks.push(step),
    setTimeout: (step, ms) => { if (ms <= 50) tasks.push(step) },
    performance: { now: () => 0 },
    getComputedStyle: () => ({ backgroundColor: 'rgb(1, 2, 3)' }),
    ResizeObserver: class { constructor(callback) { observed = callback } observe() {} },
    scrollTo: (x, y) => {
      const next = Math.max(0, Math.min(y, view.height - view.viewport))
      if (next !== view.y) tasks.push(() => fire('scroll'))
      view.y = next
    },
  }
  Object.defineProperty(win, 'scrollX', { get: () => 0 })
  Object.defineProperty(win, 'scrollY', { get: () => view.y })
  const fire = (type, data) => { for (const listener of listeners.get(type) ?? []) listener({ source: win.parent, data }) }
  const flush = () => { for (let round = 0; round < 20 && tasks.length > 0; round++) for (const step of tasks.splice(0)) step() }
  new Function(...Object.keys(win), `with (arguments[arguments.length - 1]) {${source}}`)(...Object.values(win), win)
  return { posted, view, fire, flush, grow: (height) => { view.height = height; observed() } }
}

test('a new frame is revealed only once its scroll position has stuck, and holds it until the reader acts', async () => {
  const { frameDocument } = await loadModule()
  const frame = runFrame(frameDocument)
  assert.deepEqual(frame.posted.map(message => message.type), ['loaded'])
  frame.fire('message', { source: 'dsh-live-html', type: 'restore', x: 0, y: 900, hash: '' })
  frame.flush()
  assert.equal(frame.posted.some(message => message.type === 'ready'), false)
  frame.grow(3000)
  frame.flush()
  assert.equal(frame.view.y, 900)
  assert.equal(frame.posted.filter(message => message.type === 'ready').length, 1)
  frame.view.y = 0
  frame.fire('scroll')
  assert.equal(frame.view.y, 900)
  assert.equal(frame.posted.some(message => message.type === 'view'), false)
  frame.fire('pointerdown')
  frame.flush()
  assert.deepEqual(frame.posted.filter(message => message.type === 'view').map(message => message.y), [900])
})

test('a view without a pointer keeps the pointer known before', async () => {
  const { viewOf } = await loadModule()
  const inside = { x: 5, y: 6, kind: 'mouse', buttons: 0, inside: true }
  assert.deepEqual(viewOf({ x: 1, y: 2, hash: '' }, inside).pointer, inside)
  assert.equal(viewOf({ x: 1, y: 2, hash: '', pointer: { inside: false } }, inside).pointer.inside, false)
})

test('pointerOf keeps a pointer inside the page and treats anything else as away', async () => {
  const { pointerOf } = await loadModule()
  assert.deepEqual(pointerOf({ x: 10.5, y: 20, kind: 'mouse', buttons: 0, inside: true }), { x: 10.5, y: 20, kind: 'mouse', buttons: 0, inside: true })
  assert.deepEqual(pointerOf({ x: 1, y: 2, kind: 'pen', buttons: 999, inside: true }), { x: 1, y: 2, kind: 'pen', buttons: 0, inside: true })
  for (const bad of [undefined, null, 'x', { x: 1, y: 2, kind: 'mouse', inside: false }, { x: NaN, y: 2, kind: 'mouse', inside: true }, { x: 1, y: 2, kind: 'eye', inside: true }]) {
    assert.equal(pointerOf(bad).inside, false)
  }
})

test('a new frame replays the kept pointer as a pointermove before it is revealed', async () => {
  const { frameDocument } = await loadModule()
  const frame = runFrame(frameDocument)
  frame.grow(3000)
  frame.fire('message', { source: 'dsh-live-html', type: 'restore', x: 0, y: 100, hash: '', pointer: { x: 30, y: 40, kind: 'mouse', buttons: 0, inside: true } })
  frame.flush()
  const order = frame.posted.map(message => message.type)
  assert.ok(order.indexOf('dispatched') !== -1 && order.indexOf('dispatched') < order.indexOf('ready'))
  const { event, x, y } = frame.posted.find(message => message.type === 'dispatched')
  assert.deepEqual([event.type, event.clientX, event.clientY, event.pointerType, event.bubbles, x, y], ['pointermove', 30, 40, 'mouse', true, 30, 40])
  const again = runFrame(frameDocument)
  again.grow(3000)
  again.fire('message', { source: 'dsh-live-html', type: 'restore', x: 0, y: 0, hash: '', pointer: { x: 30, y: 40, kind: 'mouse', buttons: 0, inside: false } })
  again.flush()
  assert.equal(again.posted.some(message => message.type === 'dispatched'), false)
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

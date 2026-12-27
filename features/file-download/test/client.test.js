import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readFile } from 'node:fs/promises'

async function loadModule() {
  const source = await readFile(new URL('../client.js', import.meta.url), 'utf8')
  const registrations = []
  globalThis.window = { __ModuleLoader__: { load: (registration) => registrations.push(registration) } }
  new Function(source)()
  assert.equal(registrations.length, 1)
  assert.equal(registrations[0].id, 'dsh-file-download')
  return registrations[0].factory((specifier) => {
    if (specifier === 'react') return { createElement: () => null, useState: () => [false, () => {}], useRef: () => ({ current: null }), useLayoutEffect: () => {}, useSyncExternalStore: (_subscribe, get) => get() }
    if (specifier === '@deepseek-ai/dsh-client-ui-primitives') return { Button: 'Button', Tooltip: 'Tooltip', IconDownloadOutlineRegular: 'Icon' }
    throw new Error(`unexpected module request ${specifier}`)
  })
}

const MB = 1024 * 1024
const pattern = length => new Uint8Array(length).map((_, index) => index % 251)
const job = (more = {}) => ({ sessionId: 's1', path: '/f.bin', mediaType: 'application/octet-stream', window: MB, total: undefined, version: undefined, loaded: 0, parts: [], ...more })
const never = () => new AbortController().signal
const tick = (ms = 0) => new Promise(done => setTimeout(done, ms))

function fakeFile(bytes, { cap = 2 * MB, sized = true } = {}) {
  const file = { bytes, version: 'v1', calls: [], running: 0, most: 0, fail: () => undefined }
  file.readBytes = async (sessionId, { path }, { range: { offset, length } }, signal) => {
    file.calls.push({ sessionId, path, offset, length })
    file.running += 1
    file.most = Math.max(file.most, file.running)
    await tick(1)
    file.running -= 1
    if (signal.aborted) return { ok: false, error: { code: 'gateway/cancelled' } }
    const code = file.fail(offset)
    if (code !== undefined) return { ok: false, error: { code } }
    if (length > cap) return { ok: false, error: { code: 'workspace-file/too-large', details: { path, limit: cap } } }
    const data = file.bytes.subarray(offset, offset + length)
    return { ok: true, value: { data, version: file.version, offset, eof: offset + data.byteLength >= file.bytes.byteLength, ...(sized ? { bytes: file.bytes.byteLength } : {}) } }
  }
  return file
}

test('registers under its own id with the services it uses', async () => {
  const { apply, inject } = await loadModule()
  assert.equal(typeof apply, 'function')
  assert.deepEqual(inject, ['slots', 'locale', 'fileActions', 'contextMenus', 'remote', 'remote.workspaceFiles', 'typert'])
})

test('basenameOf handles POSIX and Windows paths', async () => {
  const { basenameOf } = await loadModule()
  assert.equal(basenameOf('/home/a/Duo-signing.zip'), 'Duo-signing.zip')
  assert.equal(basenameOf('C:\\Users\\a\\报告 1.pdf'), '报告 1.pdf')
  assert.equal(basenameOf('/x/dir/'), 'dir')
})

test('mediaTypeOf knows common suffixes and leaves the rest empty', async () => {
  const { mediaTypeOf } = await loadModule()
  assert.equal(mediaTypeOf('a.ZIP'), 'application/zip')
  assert.equal(mediaTypeOf('a.pdf'), 'application/pdf')
  assert.equal(mediaTypeOf('a.unknownext'), '')
  assert.equal(mediaTypeOf('.bashrc'), '')
})

const reading = async (file, target, signal = never()) => {
  const { createReader } = await loadModule()
  const changes = []
  const read = createReader({ readBytes: file.readBytes, pause: async () => {} })
  const blob = await read(target, signal, () => { changes.push([target.loaded, target.struggling.size]) })
  return { blob, changes }
}
const same = async (blob, bytes) => assert.ok(Buffer.from(await blob.arrayBuffer()).equals(Buffer.from(bytes)))

test('a file is read in parallel windows and comes out whole', async () => {
  const file = fakeFile(pattern(9 * MB + 7))
  const target = job()
  const { blob, changes } = await reading(file, target)
  await same(blob, file.bytes)
  assert.equal(blob.type, 'application/octet-stream')
  assert.equal(file.calls.length, 10)
  assert.equal(file.most, 4)
  assert.equal(target.loaded, target.total)
  assert.deepEqual(changes.map(([loaded]) => loaded), changes.map(([loaded]) => loaded).sort((a, b) => a - b))
})

test('two downloads share the lanes evenly', async () => {
  const { createReader } = await loadModule()
  const file = fakeFile(pattern(12 * MB))
  const read = createReader({ readBytes: file.readBytes })
  await Promise.all([read(job({ path: '/first' }), never(), () => {}), read(job({ path: '/second' }), never(), () => {})])
  assert.equal(file.most, 4)
  const half = file.calls.slice(0, file.calls.length / 2).filter(call => call.path === '/second').length
  assert.ok(half >= 4, `the second had ${half} of the first ${file.calls.length / 2} windows`)
})

test('a tighter window cap, a missing size and an empty file are read too', async () => {
  for (const file of [fakeFile(pattern(300 * 1024), { cap: 128 * 1024 }), fakeFile(pattern(3 * MB + 5), { sized: false }), fakeFile(new Uint8Array(0)), fakeFile(new Uint8Array(0), { sized: false })]) {
    const { blob } = await reading(file, job())
    await same(blob, file.bytes)
  }
})

test('a dropped window is asked for again, and says so meanwhile', async () => {
  const file = fakeFile(pattern(3 * MB))
  let drops = 2
  file.fail = offset => (offset === MB && drops-- > 0 ? 'gateway/internal' : undefined)
  const { blob, changes } = await reading(file, job())
  await same(blob, file.bytes)
  assert.ok(changes.some(([, struggling]) => struggling === 1))
  assert.equal(changes.at(-1)[1], 0)
})

test('a read that fails for good keeps what it has, and going on asks only for the rest', async () => {
  const file = fakeFile(pattern(5 * MB))
  const target = job()
  file.fail = offset => (offset === 3 * MB ? 'gateway/internal' : undefined)
  await assert.rejects(reading(file, target), error => error.reason === 'connection')
  const missing = 5 - Object.keys(target.parts).length
  assert.ok(missing >= 1 && missing < 5)
  file.fail = () => undefined
  file.calls.length = 0
  const { blob } = await reading(file, target)
  await same(blob, file.bytes)
  assert.equal(file.calls.length, missing)
})

test('a file that is gone or changes on the way fails with that reason, without another try', async () => {
  const gone = fakeFile(pattern(10))
  gone.fail = () => 'workspace-file/not-found'
  await assert.rejects(reading(gone, job()), error => error.reason === 'gone')
  assert.equal(gone.calls.length, 1)
  const changing = fakeFile(pattern(4 * MB))
  changing.fail = (offset) => { if (offset > 0) changing.version = 'v2' }
  await assert.rejects(reading(changing, job()), error => error.reason === 'changed')
})

async function applied({ file, inject = () => {}, save = async () => ({ status: 'requested' }) }) {
  const { apply } = await loadModule()
  const slots = {}
  const notices = []
  const saves = []
  const menus = {}
  const disposers = []
  class FileActions {
    async save(source, mode) {
      saves.push({ source, mode, blob: await source.read?.() })
      return save(source, mode)
    }
  }
  const fileActions = new FileActions()
  const native = fileActions.save
  apply({
    effect: (fn) => { disposers.push(fn()) },
    inject,
    locale: { register: () => () => {}, bind: () => key => key },
    slots: { inject: (_name, fn) => fn(), register: (options) => { slots[options.name] = options; return () => {} } },
    remote: { workspaceFiles: { readBytes: file.readBytes } },
    typert: { remotes: { get: () => ({ parameters: [{ name: 'location' }] }) } },
    fileActions,
    contextMenus: { notify: (text, ok) => { notices.push([text, ok]) }, register: (entry) => { menus[entry.target] = entry; return () => {} } },
  })
  return { slots, notices, saves, menus, fileActions, native, downloads: slots['deliverables.file.actions'].inject().downloads, dispose: () => { for (const dispose of disposers) dispose?.() } }
}

test('the card, the header and the empty state share one download per file, saved through fileActions', async () => {
  const file = fakeFile(pattern(3))
  const { slots, saves, notices, downloads } = await applied({ file })
  assert.deepEqual(Object.keys(slots), ['sidebar.right.tab.document.actions', 'sidebar.right.tab.document.unpreviewable', 'deliverables.file.actions'])
  assert.deepEqual(slots['sidebar.right.tab.document.actions'].inject('session-1'), { downloads, sessionId: 'session-1' })
  const first = downloads.start('session-1', '/home/a/results.zip')
  assert.equal(downloads.start('session-1', '/home/a/results.zip'), undefined)
  assert.equal(downloads.get('session-1', '/home/a/results.zip').status, 'running')
  await first
  assert.equal(downloads.list().length, 0)
  assert.equal(saves.length, 1)
  assert.equal(saves[0].mode, 'download')
  assert.equal(saves[0].source.name, 'results.zip')
  assert.equal(saves[0].source.mediaType, 'application/zip')
  assert.match(saves[0].source.url, /api\/file\?path=%2Fhome%2Fa%2Fresults\.zip$/)
  assert.equal(saves[0].blob.size, 3)
  assert.deepEqual(notices, [['downloaded', true]])
})

test('a failed download stays with its reason until it is retried', async () => {
  const file = fakeFile(pattern(3))
  file.fail = () => 'workspace-file/not-found'
  const { downloads, notices, saves } = await applied({ file })
  const { warn } = console
  console.warn = () => {}
  try { await downloads.start('s', '/x/a.zip') } finally { console.warn = warn }
  assert.deepEqual([downloads.get('s', '/x/a.zip').status, downloads.get('s', '/x/a.zip').reason], ['failed', 'gone'])
  assert.deepEqual(notices, [['gone', false]])
  file.fail = () => undefined
  await downloads.start('s', '/x/a.zip')
  assert.equal(saves.length, 1)
})

test('with the transfers card, a slow download is a row that cancel removes, and a fast one only a toast', async () => {
  const shown = []
  const feed = { set: (jobs) => { shown.push(jobs) }, dispose: () => {} }
  const inject = (names, fn) => { assert.deepEqual(names, ['transfers']); fn({ transfers: { feed: () => feed }, effect: (run) => { run() } }) }
  const file = fakeFile(pattern(2 * MB))
  const { downloads, saves, notices } = await applied({ file, inject })
  await downloads.start('s', '/x/fast.zip')
  assert.ok(shown.every(jobs => jobs.length === 0))
  assert.deepEqual(notices, [['downloaded', true]])
  const { readBytes } = file
  file.fail = () => undefined
  let release
  const held = new Promise((done) => { release = done })
  downloads.dispose()
  const slow = await applied({ file: { readBytes: async (...args) => { if (args[2].range.offset > 0) await held; return readBytes(...args) } }, inject })
  const running = slow.downloads.start('s', '/x/slow.zip')
  await tick(600)
  const row = shown.at(-1)[0]
  assert.deepEqual([row.name, row.direction, row.status, row.loaded, row.total], ['slow.zip', 'down', 'running', MB, 2 * MB])
  row.actions.cancel()
  release()
  await running
  assert.deepEqual(shown.at(-1), [])
  assert.equal(slow.saves.length, 0)
  assert.equal(saves.length, 1)
})

test('the right-click Download of a Session file takes the same road, everything else stays DSH’s', async () => {
  const file = fakeFile(pattern(40))
  const { menus, fileActions, native, saves, downloads, dispose } = await applied({ file })
  assert.deepEqual(menus.file.resolve({ sessionId: 's7', path: 'x/a b.zip' }), [])
  assert.deepEqual(await fileActions.save({ url: 'http://localhost/api/file?path=%2Fx%2Fa%20b.zip' }, 'download'), { status: 'cancelled' })
  assert.equal(downloads.get('s7', '/x/a b.zip').status, 'running')
  await tick(20)
  assert.equal(saves.at(-1).source.name, 'a b.zip')
  assert.deepEqual(await fileActions.save({ url: 'https://example.com/api/file?path=%2Fx' }, 'download'), { status: 'requested' })
  assert.deepEqual(await fileActions.save({ url: 'http://localhost/api/file?path=%2Fx' }, 'saveAs'), { status: 'requested' })
  dispose()
  assert.equal(fileActions.save, native)
})

test('a file on another host keeps its host, and its right-click Download stays DSH’s', async () => {
  const calls = []
  const file = fakeFile(pattern(3))
  const { downloads, menus, fileActions } = await applied({ file: { readBytes: (...args) => { calls.push(args[1]); return file.readBytes(...args) } } })
  await downloads.start('s', '/x/a.zip', 'builder')
  assert.deepEqual(calls, [{ path: '/x/a.zip', hostId: 'builder' }])
  menus.file.resolve({ sessionId: 's', path: '/x/a.zip', hostId: 'builder' })
  assert.deepEqual(await fileActions.save({ url: 'http://localhost/api/file?path=%2Fx%2Fa.zip' }, 'download'), { status: 'requested' })
})

test('fileReader passes the file the way this DSH declares it', async () => {
  const { fileReader } = await loadModule()
  const sent = parameter => fileReader({
    remote: { workspaceFiles: { readBytes: (_session, file) => file } },
    typert: { remotes: { get: () => ({ parameters: [{ name: 'workspaceFileScope' }, { name: parameter }] }) } },
  })('s', { path: '/a' }, {})
  assert.equal(sent('path'), '/a')
  assert.deepEqual(sent('location'), { path: '/a' })
})

test('sessionIdOf reads the Session a delivery card names', async () => {
  const { sessionIdOf } = await loadModule()
  assert.equal(sessionIdOf('api/present.open?sessionId=abc-1&seq=4&index=0'), 'abc-1')
  assert.equal(sessionIdOf('api/present.open?seq=4'), '')
})

test('cardPathOf reads the absolute path from the card the button sits in', async () => {
  const { cardPathOf } = await loadModule()
  const card = (title) => ({ closest: (selector) => (selector === '[data-presented-file]' ? { querySelector: () => ({ getAttribute: () => title }) } : null) })
  assert.equal(cardPathOf(card('/home/a/Duo-signing.zip')), '/home/a/Duo-signing.zip')
  assert.equal(cardPathOf(card('C:\\out\\报告.pdf')), 'C:\\out\\报告.pdf')
  assert.equal(cardPathOf(card('relative/file.zip')), '')
  assert.equal(cardPathOf({ closest: () => null }), '')
  assert.equal(cardPathOf(null), '')
})

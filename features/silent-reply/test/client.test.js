import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

function loadModule() {
  let registered
  const window = { __ModuleLoader__: { load: (entry) => { registered = entry } } }
  new Function('window', readFileSync(new URL('../client.js', import.meta.url), 'utf8'))(window)
  return { id: registered.id, module: registered.factory(() => { throw new Error('no imports expected') }) }
}

const { id, module } = loadModule()
const STEP = '[data-chat-flow-kind="assistant-step"]'

function node(text = '', { step = false, children = [], parent = null } = {}) {
  const attributes = new Map()
  const self = {
    nodeType: 1,
    text,
    step,
    children,
    parentElement: parent,
    get textContent() { return self.text + self.children.map(child => child.textContent).join('') },
    setAttribute: (name, value) => attributes.set(name, value),
    removeAttribute: (name) => attributes.delete(name),
    hasAttribute: (name) => attributes.has(name),
    matches: (selector) => { assert.equal(selector, STEP); return self.step },
    closest: (selector) => {
      assert.equal(selector, STEP)
      for (let at = self; at; at = at.parentElement) if (at.step) return at
      return null
    },
    querySelectorAll: (selector) => {
      assert.equal(selector, STEP)
      return self.children.flatMap(child => [...(child.step ? [child] : []), ...child.querySelectorAll(selector)])
    },
  }
  for (const child of children) child.parentElement = self
  return self
}

function textNode(parent, text) {
  return { nodeType: 3, textContent: text, parentElement: parent }
}

function page(items) {
  const body = node('', { children: items })
  const frames = []
  const styles = []
  let observed
  const win = {
    requestAnimationFrame: (fn) => { frames.push(fn); return frames.length },
    cancelAnimationFrame: (handle) => { frames[handle - 1] = null },
    MutationObserver: class {
      constructor(callback) { observed = { callback, options: null, live: true }; this.state = observed }
      observe(target, options) { observed.target = target; observed.options = options }
      disconnect() { observed.live = false }
    },
  }
  const doc = {
    defaultView: win,
    body,
    head: { appendChild: (style) => styles.push(style) },
    createElement: () => ({ remove() { styles.splice(0) } }),
    querySelectorAll: (selector) => selector === STEP
      ? body.querySelectorAll(selector)
      : (assert.equal(selector, '[data-silent-reply]'), allMarked(body)),
  }
  const stop = module.start(doc)
  const flush = () => { for (const fn of frames.splice(0)) fn?.() }
  return { body, doc, stop, flush, observed: () => observed, styles, scheduled: () => frames.filter(Boolean).length }
}

function allMarked(root) {
  return [...root.children.flatMap(child => [child, ...allMarked(child)])].filter(item => item.hasAttribute('data-silent-reply'))
}

test('registers under its own id with no injected services', () => {
  assert.equal(id, 'dsh-silent-reply')
  assert.deepEqual(module.inject, [])
})

test('only a message that is exactly [SILENT] counts, whatever surrounds it with space', () => {
  assert.equal(module.isSilentReply('[SILENT]'), true)
  assert.equal(module.isSilentReply('  [SILENT]\n'), true)
  assert.equal(module.isSilentReply('[SILENT] done'), false)
  assert.equal(module.isSilentReply('the answer is [SILENT]'), false)
  assert.equal(module.isSilentReply('[silent]'), false)
  assert.equal(module.isSilentReply(''), false)
})

test('the style hides marked rows and nothing else', () => {
  assert.equal(module.STYLE, '[data-silent-reply] { display: none; }\n')
})

test('rows already on the page are read once the first frame comes', () => {
  const silent = node('[SILENT]', { step: true })
  const spoken = node('Done.', { step: true })
  const other = node('[SILENT]')
  const view = page([silent, spoken, other])
  assert.equal(silent.hasAttribute('data-silent-reply'), false)
  view.flush()
  assert.equal(silent.hasAttribute('data-silent-reply'), true)
  assert.equal(spoken.hasAttribute('data-silent-reply'), false)
  assert.equal(other.hasAttribute('data-silent-reply'), false)
  view.stop()
})

test('a streamed reply is hidden when it becomes [SILENT] and shown again if it grows', () => {
  const inner = node('[SIL')
  const row = node('', { step: true, children: [inner] })
  const view = page([row])
  view.flush()
  assert.equal(row.hasAttribute('data-silent-reply'), false)
  inner.text = '[SILENT]'
  view.observed().callback([{ target: textNode(inner, '[SILENT]'), addedNodes: [] }])
  view.flush()
  assert.equal(row.hasAttribute('data-silent-reply'), true)
  inner.text = '[SILENT] and more'
  view.observed().callback([{ target: inner, addedNodes: [] }])
  view.flush()
  assert.equal(row.hasAttribute('data-silent-reply'), false)
  view.stop()
})

test('a row that DSH adds later, alone or inside a larger block, is read too', () => {
  const view = page([])
  const alone = node('[SILENT]', { step: true })
  const nested = node('[SILENT]', { step: true })
  const block = node('', { children: [nested] })
  view.observed().callback([{ target: view.body, addedNodes: [alone, block, textNode(view.body, 'x')] }])
  view.flush()
  assert.equal(alone.hasAttribute('data-silent-reply'), true)
  assert.equal(nested.hasAttribute('data-silent-reply'), true)
  view.stop()
})

test('a change that touches no assistant row schedules no work', () => {
  const view = page([])
  view.flush()
  const outside = node('[SILENT]')
  view.observed().callback([{ target: outside, addedNodes: [] }])
  assert.equal(view.scheduled(), 0)
  view.flush()
  assert.equal(outside.hasAttribute('data-silent-reply'), false)
  view.stop()
})

test('stopping removes the markers, the style and the observer', () => {
  const silent = node('[SILENT]', { step: true })
  const view = page([silent])
  view.flush()
  assert.equal(view.styles.length, 1)
  view.stop()
  assert.equal(silent.hasAttribute('data-silent-reply'), false)
  assert.equal(view.styles.length, 0)
  assert.equal(view.observed().live, false)
})

test('the page is watched for added nodes and text changes below the body', () => {
  const view = page([])
  assert.equal(view.observed().target, view.body)
  assert.deepEqual(view.observed().options, { childList: true, subtree: true, characterData: true })
  view.stop()
})

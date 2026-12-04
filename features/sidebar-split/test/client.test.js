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
const { listLimit, stateForHeight, parseState, listKeepsWheel, isRail, STYLE } = module

function rule(selector) {
  const start = STYLE.indexOf(`\n${selector} {`)
  assert.notEqual(start, -1, `no rule for ${selector}`)
  return STYLE.slice(start, STYLE.indexOf('}', start))
}

function element(className, parent = null, slot = false) {
  return { className, parentElement: parent, tagName: 'DIV', hasAttribute: (name) => slot && name === 'data-slot' }
}

test('registers under its own id with no injected services', () => {
  assert.equal(id, 'dsh-sidebar-split')
  assert.deepEqual(module.inject, [])
})

test('a list that fits keeps its full height by default', () => {
  assert.equal(listLimit({ ratio: null, hidden: false }, { total: 800, natural: 200 }), 200)
})

test('a long list gets half the area by default and the workspaces the rest', () => {
  assert.equal(listLimit({ ratio: null, hidden: false }, { total: 600, natural: 450 }), 300)
})

test('the workspaces always keep their minimum', () => {
  assert.equal(listLimit({ ratio: 1, hidden: false }, { total: 300, natural: 450 }), 204)
})

test('a hidden list has no height', () => {
  assert.equal(listLimit({ ratio: 0.8, hidden: true }, { total: 600, natural: 450 }), 0)
})

test('dragging near the top hides the list, and a later drag brings it back', () => {
  assert.deepEqual(stateForHeight(10, { total: 600, natural: 450 }), { ratio: null, hidden: true })
  assert.deepEqual(stateForHeight(150, { total: 600, natural: 450 }), { ratio: 0.25, hidden: false })
})

test('dragging past the last row remembers "show every row"', () => {
  const state = stateForHeight(500, { total: 900, natural: 450 })
  assert.deepEqual(state, { ratio: 1, hidden: false })
  assert.equal(listLimit(state, { total: 900, natural: 450 }), 450)
})

test('a drag is clamped to the room the workspaces leave', () => {
  const state = stateForHeight(560, { total: 600, natural: 900 })
  assert.equal(listLimit(state, { total: 600, natural: 900 }), 504)
})

test('in DSH\'s grid sidebar the split gives list, sash and workspaces their own rows, the workspaces the rest', () => {
  assert.match(rule('[data-sidebar-split]'), /grid-template-rows: \S+ auto auto minmax\(0, 1fr\);/)
  assert.match(rule('[data-sidebar-split] > nav'), /grid-row: 2;/)
  assert.match(rule('[data-sidebar-split] > .dsh-sidebar-split-sash'), /grid-row: 3;\s+grid-column: 2;/)
  const region = rule('[data-sidebar-split] > [data-sidebar-split-region]')
  assert.match(region, /grid-row: 4;/)
  assert.match(region, /container-type: size;/)
})

test('a wheel over a list the split cut short stays with the list', () => {
  assert.equal(listKeepsWheel(true, { scrollHeight: 400, clientHeight: 200 }), true)
  assert.equal(listKeepsWheel(true, { scrollHeight: 200, clientHeight: 200 }), false)
  assert.equal(listKeepsWheel(false, { scrollHeight: 400, clientHeight: 200 }), false)
})

test('the icon rail is found on the sidebar root above the scroll viewport, not beyond the slot', () => {
  const slot = element('', element('frame_collapsed'), true)
  const viewport = (rootClass) => element('x_scrollArea', element('x_scrollRegion', element(rootClass, slot)))
  assert.equal(isRail(viewport('x_root x_collapsed x_railIn')), true)
  assert.equal(isRail(viewport('x_root x_quietBars')), false)
})

test('stored state is validated', () => {
  assert.deepEqual(parseState(null), { ratio: null, hidden: false })
  assert.deepEqual(parseState('not json'), { ratio: null, hidden: false })
  assert.deepEqual(parseState('{"ratio":2,"hidden":"yes"}'), { ratio: null, hidden: false })
  assert.deepEqual(parseState('{"ratio":0.4,"hidden":true}'), { ratio: 0.4, hidden: true })
})

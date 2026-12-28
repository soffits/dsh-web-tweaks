import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const hooks = { state: [] }
const Fragment = Symbol('Fragment')
const React = {
  Fragment,
  createElement: (type, props, ...children) => ({ type, props: props ?? {}, children: children.filter(child => child !== false) }),
  useSyncExternalStore: (_subscribe, get) => get(),
  useState: (initial) => {
    hooks.state.push(initial)
    return [initial, (next) => { hooks.state.push(next) }]
  },
}
const Check = () => null
const imports = { react: React, '@deepseek-ai/dsh-client-ui-primitives': { IconCheckOutlineRegular: Check } }

function loadModule() {
  let registered
  const window = { __ModuleLoader__: { load: (entry) => { registered = entry } } }
  new Function('window', readFileSync(new URL('../client.js', import.meta.url), 'utf8'))(window)
  return { id: registered.id, module: registered.factory(name => imports[name]) }
}

const { id, module } = loadModule()

const groups = [
  {
    id: 'claude-code',
    name: 'Claude Code',
    models: [
      {
        id: 'claude-opus-5-5',
        name: 'Claude Opus 5.5',
        reasoning: { efforts: [{ id: 'medium', name: 'Medium' }, { id: 'high', name: 'High' }], defaultEffort: 'medium' },
      },
      { id: 'claude-haiku-5-5', name: 'Claude Haiku 5.5' },
    ],
  },
]
const ready = value => ({ status: 'ready', writable: true, value })
const opusHigh = { provider: 'claude-code', model: 'claude-opus-5-5', reasoningEffort: 'high' }

test('the module registers under its own id', () => {
  assert.equal(id, 'dsh-session-model')
  assert.deepEqual(module.inject, ['slots', 'locale'])
})

test('a chat on the default shows the default row', () => {
  const row = module.rowState({ chat: { current: opusHigh, groups }, defaults: ready({ ...opusHigh }) })
  assert.equal(row.isDefault, true)
  assert.equal(row.current, 'Claude Opus 5.5 · High')
})

test('a chat on another model offers to set it, naming the current default', () => {
  const row = module.rowState({
    chat: { current: { provider: 'claude-code', model: 'claude-opus-5-5', reasoningEffort: 'medium' }, groups },
    defaults: ready(opusHigh),
  })
  assert.equal(row.isDefault, false)
  assert.equal(row.current, 'Claude Opus 5.5 · High')
  assert.equal(row.chosen, 'Claude Opus 5.5 · Medium')
})

test('an unset effort counts as the model\'s own default effort', () => {
  const row = module.rowState({
    chat: { current: { provider: 'claude-code', model: 'claude-opus-5-5' }, groups },
    defaults: ready({ provider: 'claude-code', model: 'claude-opus-5-5', reasoningEffort: 'medium' }),
  })
  assert.equal(row.isDefault, true)
})

test('names fall back to ids for models outside the catalog', () => {
  assert.equal(module.selectionName(groups, { provider: 'gone', model: 'old-model', reasoningEffort: 'low' }), 'old-model · low')
  assert.equal(module.selectionName(groups, { provider: 'claude-code', model: 'claude-haiku-5-5' }), 'Claude Haiku 5.5')
})

test('no row while the default or the chat is unknown, or the profile cannot be written', () => {
  const chat = { current: opusHigh, groups }
  assert.equal(module.rowState({ chat, defaults: { status: 'loading', writable: false, value: undefined } }), null)
  assert.equal(module.rowState({ chat, defaults: { ...ready(opusHigh), writable: false } }), null)
  assert.equal(module.rowState({ chat: { current: null, groups }, defaults: ready(opusHigh) }), null)
})

test('saving writes provider, model and effort in one mutation', () => {
  assert.deepEqual(module.defaultOps(opusHigh), [
    { op: 'set', path: ['provider'], value: 'claude-code' },
    { op: 'set', path: ['model'], value: 'claude-opus-5-5' },
    { op: 'set', path: ['reasoningEffort'], value: 'high' },
  ])
  assert.deepEqual(module.defaultOps({ provider: 'claude-code', model: 'claude-haiku-5-5' })[2], { op: 'unset', path: ['reasoningEffort'] })
})

function render({ chat, defaults, locked = false, failures = [], child = false }) {
  const store = value => ({ subscribe: () => () => {}, get: () => value })
  return module.DefaultModelRow({
    chat: store(chat),
    defaults: { ...store(defaults.state), mutate: defaults.mutate },
    locked,
    reportFailure: message => failures.push(message),
    t: key => module.en[key],
    useSession: select => select({ subagent: child ? {} : null }),
  })
}

test('a chat off the default shows the default and a Set as default button that saves it', async () => {
  const sent = []
  const failures = []
  const chat = { current: { provider: 'claude-code', model: 'claude-haiku-5-5' }, groups }
  const element = render({ chat, defaults: { state: ready(opusHigh), mutate: async (ops) => { sent.push(ops); return false } }, failures })
  assert.equal(element.type, Fragment)
  const [current, set] = element.children
  assert.equal(current.type, 'div')
  assert.equal(current.props['aria-disabled'], true)
  assert.deepEqual(current.children.slice(0, 2).map(part => part.children[0]), ['Default model', 'Claude Opus 5.5 · High'])
  assert.equal(current.children.length, 2)
  assert.equal(set.type, 'button')
  assert.equal(set.props.role, 'menuitem')
  assert.equal(set.props.disabled, false)
  assert.equal(set.props['aria-label'], 'Start new chats on Claude Haiku 5.5')
  assert.equal(set.children[0].children[0], 'Set as default')
  set.props.onClick()
  await new Promise(resolve => setTimeout(resolve, 0))
  assert.deepEqual(sent, [module.defaultOps(chat.current)])
  assert.deepEqual(failures, ['Could not save the default model'])
})

test('a chat on the default shows only the default with a check, and subagent chats get nothing', () => {
  const chat = { current: opusHigh, groups }
  const element = render({ chat, defaults: { state: ready(opusHigh), mutate: async () => true } })
  assert.equal(element.children.length, 1)
  assert.equal(element.children[0].children[2].type, Check)
  assert.equal(render({ chat, locked: true, defaults: { state: ready({ ...opusHigh, reasoningEffort: 'medium' }), mutate: async () => true } }).children[1].props.disabled, true)
  assert.equal(render({ chat, child: true, defaults: { state: ready(opusHigh), mutate: async () => true } }), null)
})

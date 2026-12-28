window.__ModuleLoader__.load({
  id: 'dsh-session-model',
  factory: (require) => {
    const module = { exports: {} }
    const exports = module.exports
    Object.defineProperty(exports, Symbol.toStringTag, { value: 'Module' })

    const React = require('react')
    const { IconCheckOutlineRegular } = require('@deepseek-ai/dsh-client-ui-primitives')

    const NS = 'sessionModel'
    const ENTRY = 'agent-default-model'
    const SLOT = 'conversation.input.model.options'
    const STYLE_ID = 'dsh-session-model-style'

    const en = {
      set: 'Set as default',
      isDefault: 'Default model',
      setTitle: 'New chats start on {current}. Use {model} instead.',
      isDefaultTitle: 'New chats start on {current}.',
      refused: 'Could not save the default model',
      failed: 'Could not save the default model: {message}',
    }
    const zh = {
      set: '设为默认',
      isDefault: '默认模型',
      setTitle: '新会话现在默认用 {current}，改用 {model}',
      isDefaultTitle: '新会话默认用 {current}',
      refused: '默认模型保存失败',
      failed: '默认模型保存失败：{message}',
    }

    const CSS = `
.dsh-sm-row { box-sizing: border-box; display: flex; align-items: center; gap: 6px; width: auto; min-width: 100%;
  height: 34px; padding: 0 8px; border: none; border-radius: var(--dsw-radius-md); background: transparent;
  color: var(--dsw-alias-label-primary); font: inherit; font-size: 13px; font-weight: 400; line-height: 20px;
  text-align: left; cursor: pointer; outline: none; -webkit-user-select: none; user-select: none;
  transition: background-color 0.12s ease-out; }
.dsh-sm-row:focus-visible { background: var(--dsw-alias-interactive-bg-hover); }
@media (hover: hover) { .dsh-sm-row:hover:not(:disabled) { background: var(--dsw-alias-interactive-bg-hover); } }
.dsh-sm-row:active:not(:disabled) { background: var(--dsw-alias-interactive-bg-pressed, var(--dsw-alias-interactive-bg-hover)); }
.dsh-sm-row:disabled { cursor: default; }
.dsh-sm-row[aria-busy="true"] .dsh-sm-value { opacity: 0.5; }
.dsh-sm-label { flex: 0 0 auto; white-space: nowrap; }
.dsh-sm-value { flex: 1 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
  text-align: right; color: var(--dsw-alias-label-tertiary); transition: opacity 0.12s ease-out; }
.dsh-sm-check { flex: 0 0 auto; width: 12px; height: 12px; color: var(--dsw-alias-label-tertiary); }
@media (prefers-reduced-motion: reduce) { .dsh-sm-row, .dsh-sm-value { transition: none; } }
`

    const fill = (text, vars) => text.replace(/\{(\w+)\}/gu, (_, key) => vars[key])

    function catalogModel(groups, selection) {
      return groups.find(group => group.id === selection.provider)?.models.find(model => model.id === selection.model)
    }

    function effectiveEffort(groups, selection) {
      return selection.reasoningEffort ?? catalogModel(groups, selection)?.reasoning?.defaultEffort
    }

    function selectionName(groups, selection) {
      const model = catalogModel(groups, selection)
      const effort = effectiveEffort(groups, selection)
      const name = model?.name ?? selection.model
      if (effort === undefined) return name
      return `${name} · ${model?.reasoning?.efforts.find(level => level.id === effort)?.name ?? effort}`
    }

    function sameSelection(groups, a, b) {
      return a.provider === b.provider && a.model === b.model && effectiveEffort(groups, a) === effectiveEffort(groups, b)
    }

    function rowState({ chat, defaults }) {
      if (chat.current === null || defaults.status !== 'ready' || !defaults.writable) return null
      const { provider, model, reasoningEffort } = defaults.value ?? {}
      if (typeof provider !== 'string' || typeof model !== 'string') return null
      const current = { provider, model, ...typeof reasoningEffort === 'string' ? { reasoningEffort } : {} }
      return {
        isDefault: sameSelection(chat.groups, chat.current, current),
        current: selectionName(chat.groups, current),
        chosen: selectionName(chat.groups, chat.current),
        selection: chat.current,
      }
    }

    function defaultOps(selection) {
      return [
        { op: 'set', path: ['provider'], value: selection.provider },
        { op: 'set', path: ['model'], value: selection.model },
        selection.reasoningEffort === undefined
          ? { op: 'unset', path: ['reasoningEffort'] }
          : { op: 'set', path: ['reasoningEffort'], value: String(selection.reasoningEffort) },
      ]
    }

    function installStyle() {
      if (typeof document === 'undefined' || document.getElementById(STYLE_ID) !== null) return () => {}
      const style = document.createElement('style')
      style.id = STYLE_ID
      style.textContent = CSS
      document.head.append(style)
      return () => { style.remove() }
    }

    function DefaultModelRow(props) {
      const { chat, defaults, locked, reportFailure, t } = props
      const child = props.useSession(snapshot => snapshot.subagent !== null)
      const chatState = React.useSyncExternalStore(chat.subscribe, chat.get)
      const defaultsState = React.useSyncExternalStore(defaults.subscribe, defaults.get)
      const [saving, setSaving] = React.useState(false)
      const row = child ? null : rowState({ chat: chatState, defaults: defaultsState })
      if (row === null) return null
      const save = () => {
        setSaving(true)
        defaults.mutate(defaultOps(row.selection)).then((saved) => {
          if (!saved) reportFailure(t('refused'))
        }, (error) => {
          reportFailure(fill(t('failed'), { message: error instanceof Error ? error.message : String(error) }))
        }).finally(() => { setSaving(false) })
      }
      const h = React.createElement
      const title = row.isDefault
        ? fill(t('isDefaultTitle'), { current: row.current })
        : fill(t('setTitle'), { current: row.current, model: row.chosen })
      return h('button', {
        type: 'button',
        role: 'menuitem',
        className: 'dsh-sm-row',
        'data-session-model': row.isDefault ? 'default' : 'set',
        disabled: row.isDefault || locked || saving,
        'aria-busy': saving,
        'aria-label': title,
        title,
        onClick: row.isDefault ? undefined : save,
      },
      h('span', { className: 'dsh-sm-label' }, t(row.isDefault ? 'isDefault' : 'set')),
      h('span', { className: 'dsh-sm-value' }, row.current),
      row.isDefault && h(IconCheckOutlineRegular, { className: 'dsh-sm-check', 'aria-hidden': true }))
    }

    function storeView(store) {
      return {
        subscribe: listener => store.subscribe(listener),
        get: () => store.getSnapshot(),
      }
    }

    const inject = ['slots', 'locale']

    function apply(ctx) {
      ctx.effect(installStyle, 'session-model: style')
      ctx.effect(() => ctx.locale.register(NS, { en, zh }), 'session-model: dictionaries')
      ctx.inject(['configForms', 'modelDirectories'], (scope) => {
        const form = scope.configForms.get(ENTRY)
        const defaults = { ...storeView(form), mutate: ops => form.mutate(ops) }
        const chats = new Map()
        const chatOf = (sessionId) => {
          const store = scope.modelDirectories.directoryFor(sessionId).store
          const known = chats.get(sessionId)
          if (known?.store === store) return known.view
          const view = storeView(store)
          chats.set(sessionId, { store, view })
          return view
        }
        scope.effect(() => scope.configForms.whileServed([ENTRY], () => scope.slots.inject(SLOT, () => scope.slots.register({
          name: SLOT, id: 'session-model.default', order: 100, locale: NS,
          inject: sessionId => ({ chat: chatOf(sessionId), defaults }),
        }, DefaultModelRow))), 'session-model: default model row')
        scope.effect(() => () => { chats.clear() }, 'session-model: chat views')
      })
    }

    exports.apply = apply
    exports.inject = inject
    exports.rowState = rowState
    exports.defaultOps = defaultOps
    exports.selectionName = selectionName
    exports.DefaultModelRow = DefaultModelRow
    exports.en = en
    exports.zh = zh
    return module.exports
  },
})

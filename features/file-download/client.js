window.__ModuleLoader__.load({
  id: 'dsh-file-download',
  factory: (require) => {
    const module = { exports: {} }
    const exports = module.exports
    Object.defineProperty(exports, Symbol.toStringTag, { value: 'Module' })

    const React = require('react')
    const { Button, Tooltip, IconDownloadOutlineRegular } = require('@deepseek-ai/dsh-client-ui-primitives')

    const NS = 'fileDownload'
    const STYLE_ID = 'dsh-file-download-style'
    const WINDOW_BYTES = 2 * 1024 * 1024

    const en = {
      download: 'Download',
      downloading: 'Preparing download…',
      started: 'Download started',
      failed: 'Could not download the file. Try again.',
    }
    const zh = {
      download: '下载',
      downloading: '正在准备下载…',
      started: '已开始下载',
      failed: '无法下载文件，请重试',
    }

    const MEDIA_TYPES = {
      pdf: 'application/pdf', zip: 'application/zip', json: 'application/json', txt: 'text/plain',
      md: 'text/markdown', csv: 'text/csv', html: 'text/html', png: 'image/png', jpg: 'image/jpeg',
      jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', svg: 'image/svg+xml', mp3: 'audio/mpeg',
      mp4: 'video/mp4', mov: 'video/quicktime', docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
      ipa: 'application/octet-stream', apk: 'application/vnd.android.package-archive',
    }

    function basenameOf(path) {
      const trimmed = path.replace(/[\\/]+$/u, '')
      return trimmed.slice(Math.max(trimmed.lastIndexOf('/'), trimmed.lastIndexOf('\\')) + 1)
    }

    function mediaTypeOf(name) {
      const dot = name.lastIndexOf('.')
      return dot <= 0 ? '' : MEDIA_TYPES[name.slice(dot + 1).toLowerCase()] ?? ''
    }

    function fileUrl(path) {
      const base = typeof document === 'undefined' ? 'http://localhost/' : document.baseURI
      return new URL(`api/file?path=${encodeURIComponent(path)}`, base).href
    }

    function eitherSignal(first, second) {
      const controller = new AbortController()
      for (const signal of [first, second]) {
        if (signal.aborted) controller.abort(signal.reason)
        else signal.addEventListener('abort', () => { controller.abort(signal.reason) }, { once: true })
      }
      return controller.signal
    }

    async function readWhole(readBytes, sessionId, path, mediaType, signal) {
      const parts = []
      let offset = 0
      let length = WINDOW_BYTES
      for (;;) {
        signal.throwIfAborted()
        const result = await readBytes(sessionId, path, { range: { offset, length } }, signal)
        if (!result.ok) {
          const limit = result.error?.code === 'workspace-file/too-large' ? result.error.details?.limit : undefined
          if (Number.isSafeInteger(limit) && limit > 0 && limit < length) {
            length = limit
            continue
          }
          throw new Error(`File read failed: ${result.error?.code ?? 'unknown'}`)
        }
        const data = result.value.data
        if (data.byteLength > 0) parts.push(data)
        offset += data.byteLength
        if (result.value.eof || data.byteLength === 0) break
      }
      return new Blob(parts, { type: mediaType })
    }

    function sessionIdOf(actionUrl) {
      try { return new URL(actionUrl, 'http://localhost/').searchParams.get('sessionId') ?? '' } catch { return '' }
    }

    function cardPathOf(element) {
      const title = element?.closest?.('[data-presented-file]')?.querySelector('button[title]')?.getAttribute('title')
      if (typeof title !== 'string') return ''
      return title.startsWith('/') || /^[A-Za-z]:[\\/]/u.test(title) ? title : ''
    }

    const CSS = `
.dsh-fd-icon { display: inline-flex; align-items: center; justify-content: center; width: 24px; height: 24px;
  padding: 0; border: 0; border-radius: 6px; background: transparent; color: inherit; cursor: pointer; }
.dsh-fd-icon:hover:not(:disabled) { background: var(--dsw-alias-button-ghost-bg-hover, rgba(127, 127, 127, 0.14)); }
.dsh-fd-icon:disabled { opacity: 0.5; cursor: default; }
.dsh-fd-icon svg { width: 16px; height: 16px; }
.dsh-fd-card { display: inline-flex; align-items: center; gap: 4px; height: 28px; padding: 0 10px; border-radius: 8px;
  border: 0.5px solid var(--dsw-alias-border-l1, rgba(127, 127, 127, 0.3)); background: transparent; color: inherit;
  font: inherit; font-size: 12px; line-height: 20px; cursor: pointer; white-space: nowrap; }
.dsh-fd-card:hover:not(:disabled) { background: var(--dsw-alias-button-ghost-bg-hover, rgba(127, 127, 127, 0.14)); }
.dsh-fd-card:disabled { opacity: 0.5; cursor: default; }
.dsh-fd-card svg { width: 14px; height: 14px; }
`

    function installStyle() {
      if (typeof document === 'undefined' || document.getElementById(STYLE_ID) !== null) return () => {}
      const style = document.createElement('style')
      style.id = STYLE_ID
      style.textContent = CSS
      document.head.append(style)
      return () => { style.remove() }
    }

    function useDownload(props) {
      const [busy, setBusy] = React.useState(false)
      const running = React.useRef(null)
      React.useEffect(() => () => { running.current?.abort() }, [])
      const onClick = React.useCallback(() => {
        if (running.current !== null) return
        const controller = new AbortController()
        running.current = controller
        setBusy(true)
        void props.start(props.absolutePath, controller.signal).finally(() => {
          if (running.current === controller) running.current = null
          if (!controller.signal.aborted) setBusy(false)
        })
      }, [props.absolutePath, props.start])
      return { busy, onClick }
    }

    function HeaderDownload(props) {
      const { busy, onClick } = useDownload(props)
      if (typeof props.absolutePath !== 'string') return null
      const label = busy ? props.t('downloading') : props.t('download')
      return React.createElement(Tooltip, { portal: true, label, side: 'bottom', delayMs: 500 },
        React.createElement('button', {
          type: 'button', className: 'dsh-fd-icon', disabled: busy, 'aria-label': label,
          'data-file-download': 'header', onClick,
        }, React.createElement(IconDownloadOutlineRegular, null)))
    }

    function EmptyDownload(props) {
      const { busy, onClick } = useDownload(props)
      if (typeof props.absolutePath !== 'string') return null
      return React.createElement(Button, {
        variant: 'outline', disabled: busy, 'data-file-download': 'empty', onClick,
        icon: React.createElement(IconDownloadOutlineRegular, null),
      }, busy ? props.t('downloading') : props.t('download'))
    }

    function CardDownload(props) {
      const anchor = React.useRef(null)
      const [busy, setBusy] = React.useState(false)
      const running = React.useRef(null)
      React.useEffect(() => () => { running.current?.abort() }, [])
      const onClick = React.useCallback(() => {
        if (running.current !== null) return
        const path = cardPathOf(anchor.current)
        if (path === '') return
        const controller = new AbortController()
        running.current = controller
        setBusy(true)
        void props.start(sessionIdOf(props.actionUrl), path, controller.signal).finally(() => {
          if (running.current === controller) running.current = null
          if (!controller.signal.aborted) setBusy(false)
        })
      }, [props.actionUrl, props.start])
      const label = busy ? props.t('downloading') : props.t('download')
      return React.createElement('button', {
        ref: anchor, type: 'button', className: 'dsh-fd-card', disabled: busy, 'aria-label': label,
        'data-file-download': 'card', onClick,
      }, React.createElement(IconDownloadOutlineRegular, null), props.t('download'))
    }

    const inject = ['slots', 'locale', 'fileActions', 'contextMenus', 'remote', 'remote.workspaceFiles']

    function apply(ctx) {
      ctx.effect(installStyle, 'file-download: style')
      ctx.effect(() => ctx.locale.register(NS, { en, zh }), 'file-download: dictionaries')
      const t = ctx.locale.bind(NS)
      const download = async (sessionId, absolutePath, signal) => {
        const name = basenameOf(absolutePath)
        const mediaType = mediaTypeOf(name)
        try {
          const result = await ctx.fileActions.save({
            url: fileUrl(absolutePath), name, mediaType,
            read: (readSignal) => readWhole(
              (...args) => ctx.remote.workspaceFiles.readBytes(...args), sessionId, absolutePath, mediaType,
              eitherSignal(signal, readSignal)),
          }, 'download')
          if (result.status !== 'cancelled') ctx.contextMenus.notify(t('started'), true)
        } catch (error) {
          if (signal.aborted) return
          console.warn('dsh-file-download:', error)
          ctx.contextMenus.notify(t('failed'), false)
        }
      }
      const injected = (sessionId) => ({ start: (absolutePath, signal) => download(sessionId, absolutePath, signal) })
      for (const [name, component] of [
        ['sidebar.right.tab.document.actions', HeaderDownload],
        ['sidebar.right.tab.document.unpreviewable', EmptyDownload],
      ]) {
        ctx.effect(() => ctx.slots.inject(name, () => ctx.slots.register({
          name, id: 'file-download', order: 100, locale: NS, inject: injected,
        }, component)), `file-download: ${name}`)
      }
      ctx.effect(() => ctx.slots.inject('deliverables.file.actions', () => ctx.slots.register({
        name: 'deliverables.file.actions', id: 'file-download', order: 100, locale: NS,
        inject: () => ({ start: download }),
      }, CardDownload)), 'file-download: deliverables.file.actions')
    }

    exports.apply = apply
    exports.inject = inject
    exports.basenameOf = basenameOf
    exports.sessionIdOf = sessionIdOf
    exports.cardPathOf = cardPathOf
    exports.mediaTypeOf = mediaTypeOf
    exports.readWhole = readWhole
    return module.exports
  },
})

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
    const WINDOW_BYTES = 1024 * 1024
    const LANES = 4
    const WINDOW_TIMEOUT_MS = 120_000
    const RETRY_MS = [1000, 3000, 8000]
    const CARD_AFTER_MS = 500

    const en = {
      download: 'Download',
      save: 'Save',
      downloading: 'Downloading {name}: {percent}%',
      downloaded: 'Downloaded {name}',
      reconnecting: 'Reconnecting…',
      failed: 'Could not download the file',
      connection: 'The connection was lost',
      changed: 'The file changed while downloading',
      gone: 'The file is no longer there',
    }
    const zh = {
      download: '下载',
      save: '保存',
      downloading: '正在下载 {name}：{percent}%',
      downloaded: '已下载 {name}',
      reconnecting: '正在重新连接…',
      failed: '无法下载文件',
      connection: '连接断开了',
      changed: '下载时文件有改动',
      gone: '文件已经不在了',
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

    function pathOfFileUrl(url) {
      try {
        const { origin, pathname, searchParams } = new URL(url)
        const own = new URL(fileUrl(''))
        return origin === own.origin && pathname === own.pathname ? searchParams.get('path') ?? '' : ''
      } catch { return '' }
    }

    class DownloadError extends Error {
      constructor(reason, detail = reason) {
        super(`Download failed: ${detail}`)
        this.reason = reason
      }
    }

    const READ_BYTES = 'workspaceFiles/readBytes'

    function fileReader({ remote, typert }) {
      return (sessionId, { path, hostId }, options, signal) => {
        const byLocation = typert.remotes.get(READ_BYTES)?.parameters.some(({ name }) => name === 'location')
        const file = byLocation ? { path, ...(hostId === undefined ? {} : { hostId }) } : path
        return remote.workspaceFiles.readBytes(sessionId, file, options, signal)
      }
    }

    function sleep(ms, signal) {
      return new Promise((resolve, reject) => {
        const stop = () => { clearTimeout(timer); reject(signal.reason) }
        const timer = setTimeout(() => { signal.removeEventListener('abort', stop); resolve() }, ms)
        signal.addEventListener('abort', stop, { once: true })
      })
    }

    async function untilOnline(signal) {
      while (typeof navigator !== 'undefined' && navigator.onLine === false) await sleep(1000, signal)
    }

    function createLanes(count) {
      let free = count
      const waiting = []
      return async (run) => {
        if (free > 0) free -= 1
        else await new Promise((resolve) => { waiting.push(resolve) })
        try { return await run() } finally {
          const next = waiting.shift()
          if (next === undefined) free += 1
          else next()
        }
      }
    }

    function createReader({ readBytes, lane = createLanes(LANES), pause = sleep }) {
      async function readWindow(job, offset, length, signal) {
        const result = await readBytes(job.sessionId, { path: job.path, hostId: job.hostId }, { range: { offset, length } }, AbortSignal.any([signal, AbortSignal.timeout(WINDOW_TIMEOUT_MS)]))
        signal.throwIfAborted()
        if (result.ok) return result.value
        const code = result.error?.code ?? 'unknown'
        const limit = result.error?.details?.limit
        if (code === 'workspace-file/too-large' && limit > 0 && limit < length) return { limit }
        if (code === 'workspace-file/not-found') throw new DownloadError('gone', code)
        if (code.startsWith('workspace-file/')) throw new DownloadError('failed', code)
        throw new Error(code)
      }

      async function patientWindow(job, offset, length, signal, onChange) {
        for (let attempt = 0; ; attempt += 1) {
          try {
            const value = await readWindow(job, offset, length, signal)
            if (job.struggling.delete(offset)) onChange()
            return value
          } catch (error) {
            signal.throwIfAborted()
            if (error instanceof DownloadError) throw error
            if (attempt === RETRY_MS.length) throw new DownloadError('connection', error.message)
            job.struggling.add(offset)
            onChange()
            await pause(RETRY_MS[attempt], signal)
            await untilOnline(signal)
          }
        }
      }

      function keep(job, index, { data, version, bytes, eof }) {
        if (job.version === undefined) Object.assign(job, { version, total: bytes ?? (eof ? data.byteLength : undefined) })
        const known = job.total !== undefined
        if (version !== job.version || (known && data.byteLength !== Math.min(job.window, job.total - index * job.window))) throw new DownloadError('changed')
        job.parts[index] = new Blob([data])
        job.loaded += data.byteLength
        if (!known && eof) job.total = job.loaded
      }

      async function first(job, signal, onChange) {
        const value = await lane(() => patientWindow(job, 0, job.window, signal, onChange))
        if (value.limit === undefined) return keep(job, 0, value)
        job.window = value.limit
        return first(job, signal, onChange)
      }

      return async function read(job, outer, onChange) {
        const stop = new AbortController()
        const signal = AbortSignal.any([outer, stop.signal])
        job.struggling = new Set()
        try {
          if (job.version === undefined) await first(job, signal, onChange)
          onChange()
          while (job.total === undefined) {
            keep(job, job.parts.length, await lane(() => patientWindow(job, job.loaded, job.window, signal, onChange)))
            onChange()
          }
          const missing = Array.from({ length: Math.ceil(job.total / job.window) }, (_, index) => index).filter(index => job.parts[index] === undefined)
          const next = missing.values()
          await Promise.all(Array.from({ length: LANES }, async () => {
            for (const index of next) {
              keep(job, index, await lane(() => patientWindow(job, index * job.window, job.window, signal, onChange)))
              onChange()
            }
          }))
          return new Blob(job.parts, { type: job.mediaType })
        } catch (error) {
          stop.abort(error)
          throw error
        }
      }
    }

    const blank = () => ({ window: WINDOW_BYTES, total: undefined, version: undefined, loaded: 0, parts: [], struggling: new Set() })

    function createDownloads({ readBytes, handOver, onDone, onFailed }) {
      const read = createReader({ readBytes })
      const jobs = new Map()
      const listeners = new Set()
      const keyOf = (sessionId, path, hostId = '') => `${sessionId}\n${hostId}\n${path}`
      const publish = () => { for (const listener of listeners) listener() }

      const remove = (job) => {
        job.controller.abort()
        clearTimeout(job.timer)
        if (jobs.get(job.key) === job) jobs.delete(job.key)
        publish()
      }

      const finish = (job) => {
        job.status = 'done'
        publish()
        onDone(job)
        remove(job)
      }

      async function save(job) {
        const { signal } = job.controller
        const outcome = await handOver(job)
        if (signal.aborted) return
        if (outcome === 'done') finish(job)
        else if (outcome === 'cancelled') remove(job)
        else {
          Object.assign(job, { status: 'ready', shown: true })
          publish()
        }
      }

      async function run(job) {
        job.controller = new AbortController()
        const { signal } = job.controller
        job.status = 'running'
        job.timer = setTimeout(() => { job.shown = true; publish() }, CARD_AFTER_MS)
        publish()
        try {
          job.blob ??= await read(job, signal, publish)
          job.parts = []
          await save(job)
        } catch (error) {
          if (signal.aborted) return
          console.warn('dsh-file-download:', error)
          const reason = error instanceof DownloadError ? error.reason : 'failed'
          if (reason === 'changed') Object.assign(job, blank())
          Object.assign(job, { status: 'failed', reason, shown: true })
          publish()
          onFailed(job)
        } finally {
          clearTimeout(job.timer)
        }
      }

      return {
        subscribe(listener) {
          listeners.add(listener)
          return () => { listeners.delete(listener) }
        },
        get: (...file) => jobs.get(keyOf(...file)),
        list: () => [...jobs.values()],
        start(sessionId, path, hostId) {
          const key = keyOf(sessionId, path, hostId)
          const name = basenameOf(path)
          const job = jobs.get(key) ?? { key, sessionId, path, hostId, name, mediaType: mediaTypeOf(name), shown: false, ...blank() }
          jobs.set(key, job)
          if (job.status === 'ready') return save(job)
          return job.status === 'running' ? undefined : run(job)
        },
        remove,
        dispose() { for (const job of [...jobs.values()]) remove(job) },
      }
    }

    const isAppleTouch = () => /iPhone|iPad|iPod/u.test(navigator.userAgent) || (navigator.userAgent.includes('Macintosh') && navigator.maxTouchPoints > 1)

    async function share({ blob, name, mediaType }) {
      const files = [new File([blob], name, { type: mediaType || 'application/octet-stream' })]
      if (navigator.canShare?.({ files }) !== true) return undefined
      if (navigator.userActivation?.isActive === false) return 'ready'
      try {
        await navigator.share({ files })
        return 'done'
      } catch (error) {
        if (error.name === 'AbortError' || error.name === 'NotAllowedError') return 'ready'
        throw error
      }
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
  margin-inline-start: 4px; padding: 0; border: 0; border-radius: 6px; background: transparent; color: inherit; cursor: pointer; }
.dsh-fd-icon svg { width: 16px; height: 16px; }
.dsh-fd-card { position: relative; overflow: hidden; display: inline-flex; align-items: center; justify-content: center;
  gap: 4px; height: 28px; margin-inline-start: 8px; padding: 0 10px; border-radius: 8px;
  border: 0.5px solid var(--dsw-alias-border-l1); background: transparent; color: inherit;
  font: inherit; font-size: 12px; line-height: 20px; cursor: pointer; white-space: nowrap;
  -webkit-user-select: none; user-select: none; }
.dsh-fd-card svg { width: 14px; height: 14px; }
.dsh-fd-label { display: inline-grid; justify-items: center; font-variant-numeric: tabular-nums; }
.dsh-fd-label > * { grid-area: 1 / 1; }
.dsh-fd-label > [aria-hidden] { visibility: hidden; }
.dsh-fd-fill { position: absolute; inset: 0; transform-origin: left; transition: transform 0.4s ease-out; pointer-events: none;
  background: color-mix(in srgb, var(--dsw-alias-state-business-primary) 16%, transparent); }
.dsh-fd-ring { transform: rotate(-90deg); fill: none; stroke-width: 2; stroke: var(--dsw-alias-border-l2); }
.dsh-fd-ring circle + circle { stroke: var(--dsw-alias-state-business-primary); stroke-linecap: round; transition: stroke-dasharray 0.4s ease-out; }
.dsh-fd-icon:disabled, .dsh-fd-card:disabled { cursor: default; }
@media (hover: hover) { .dsh-fd-icon:hover:not(:disabled), .dsh-fd-card:hover:not(:disabled) { background: var(--dsw-alias-interactive-bg-hover); } }
@media (prefers-reduced-motion: reduce) { .dsh-fd-fill, .dsh-fd-ring circle { transition: none; } }
`

    function installStyle() {
      if (typeof document === 'undefined' || document.getElementById(STYLE_ID) !== null) return () => {}
      const style = document.createElement('style')
      style.id = STYLE_ID
      style.textContent = CSS
      document.head.append(style)
      return () => { style.remove() }
    }

    const percentOf = job => (job.total > 0 ? Math.floor((job.loaded / job.total) * 100) : 0)
    const fill = (text, vars) => text.replace(/\{(\w+)\}/gu, (_, key) => vars[key])

    function useDownload({ downloads, hostId, t }, sessionId, path) {
      const state = React.useSyncExternalStore(downloads.subscribe, () => {
        const job = downloads.get(sessionId, path, hostId)
        return job === undefined ? '' : `${job.status} ${percentOf(job)}`
      })
      const [status, percent] = state.split(' ')
      const busy = status === 'running'
      return {
        busy,
        percent: Number(percent),
        word: busy ? `${percent}%` : t(status === 'ready' ? 'save' : 'download'),
        label: busy ? fill(t('downloading'), { name: basenameOf(path), percent }) : t(status === 'ready' ? 'save' : 'download'),
        onClick: () => { if (path !== '') void downloads.start(sessionId, path, hostId) },
      }
    }

    function ProgressRing({ percent }) {
      return React.createElement('svg', { width: 16, height: 16, viewBox: '0 0 16 16', className: 'dsh-fd-ring', 'aria-hidden': true },
        React.createElement('circle', { cx: 8, cy: 8, r: 6 }),
        React.createElement('circle', { cx: 8, cy: 8, r: 6, pathLength: 100, strokeDasharray: `${Math.max(2, percent)} 100` }))
    }

    function HeaderDownload(props) {
      const { busy, percent, label, onClick } = useDownload(props, props.sessionId, props.absolutePath ?? '')
      if (typeof props.absolutePath !== 'string') return null
      return React.createElement(Tooltip, { portal: true, label, side: 'bottom', delayMs: 500 },
        React.createElement('button', {
          type: 'button', className: 'dsh-fd-icon', disabled: busy, 'aria-label': label,
          'data-file-download': 'header', onClick,
        }, busy ? React.createElement(ProgressRing, { percent }) : React.createElement(IconDownloadOutlineRegular, null)))
    }

    function EmptyDownload(props) {
      const { busy, percent, word, label, onClick } = useDownload(props, props.sessionId, props.absolutePath ?? '')
      if (typeof props.absolutePath !== 'string') return null
      return React.createElement(Button, {
        variant: 'outline', disabled: busy, 'aria-label': label, 'data-file-download': 'empty', onClick,
        icon: busy ? React.createElement(ProgressRing, { percent }) : React.createElement(IconDownloadOutlineRegular, null),
      }, word)
    }

    function CardDownload(props) {
      const anchor = React.useRef(null)
      const [path, setPath] = React.useState('')
      React.useLayoutEffect(() => { setPath(cardPathOf(anchor.current)) })
      const { busy, percent, word, label, onClick } = useDownload(props, sessionIdOf(props.actionUrl), path)
      return React.createElement('button', {
        ref: anchor, type: 'button', className: 'dsh-fd-card', disabled: busy, 'aria-label': label,
        'data-file-download': 'card', onClick,
      }, busy && React.createElement('span', { className: 'dsh-fd-fill', style: { transform: `scaleX(${percent / 100})` } }),
      React.createElement(IconDownloadOutlineRegular, null),
      React.createElement('span', { className: 'dsh-fd-label' },
        React.createElement('span', { 'aria-hidden': true }, props.t('download')), React.createElement('span', null, word)))
    }

    const inject = ['slots', 'locale', 'fileActions', 'contextMenus', 'remote', 'remote.workspaceFiles', 'typert']

    function apply(ctx) {
      ctx.effect(installStyle, 'file-download: style')
      ctx.effect(() => ctx.locale.register(NS, { en, zh }), 'file-download: dictionaries')
      const t = ctx.locale.bind(NS)
      const { fileActions } = ctx
      const saveNatively = fileActions.save.bind(fileActions)
      let feed = null

      const downloads = createDownloads({
        readBytes: fileReader(ctx),
        async handOver(job) {
          const shared = isAppleTouch() ? await share(job) : undefined
          if (shared !== undefined) return shared
          const { path, name, mediaType, blob } = job
          const { status } = await saveNatively({ url: fileUrl(path), name, mediaType, read: async () => blob }, 'download')
          return status === 'cancelled' ? 'cancelled' : 'done'
        },
        onDone(job) { if (feed === null || !job.shown) ctx.contextMenus.notify(fill(t('downloaded'), { name: job.name }), true) },
        onFailed(job) { if (feed === null) ctx.contextMenus.notify(t(job.reason), false) },
      })

      const transferOf = (job) => {
        const again = () => { void downloads.start(job.sessionId, job.path, job.hostId) }
        const stop = () => { downloads.remove(job) }
        return {
          key: job.key, name: job.name, direction: 'down', status: job.status, loaded: job.loaded, total: job.total, lostOnLeave: true,
          note: job.status === 'failed' ? t(job.reason) : job.struggling.size > 0 ? t('reconnecting') : undefined,
          actions: { cancel: stop, dismiss: stop, retry: again, save: again },
        }
      }

      ctx.effect(() => () => { downloads.dispose() }, 'file-download: downloads')
      ctx.inject(['transfers'], (scope) => {
        scope.effect(() => {
          feed = scope.transfers.feed()
          const show = () => { feed.set(downloads.list().filter(job => job.shown).map(transferOf)) }
          show()
          const unsubscribe = downloads.subscribe(show)
          return () => {
            unsubscribe()
            feed.dispose()
            feed = null
          }
        }, 'file-download: transfers card')
      })

      let menuSession = ''
      for (const target of ['file', 'image']) {
        ctx.effect(() => ctx.contextMenus.register({
          id: `file-download.${target}`, target, order: 0,
          resolve({ sessionId, hostId }) {
            menuSession = hostId === undefined ? sessionId ?? '' : ''
            return []
          },
        }), `file-download: ${target} menu`)
      }
      ctx.effect(() => {
        fileActions.save = (source, mode) => {
          const path = mode === 'download' && menuSession !== '' ? pathOfFileUrl(source.url) : ''
          if (path === '') return saveNatively(source, mode)
          void downloads.start(menuSession, path)
          return Promise.resolve({ status: 'cancelled' })
        }
        return () => { delete fileActions.save }
      }, 'file-download: menu Download')

      for (const [name, component] of [
        ['sidebar.right.tab.document.actions', HeaderDownload],
        ['sidebar.right.tab.document.unpreviewable', EmptyDownload],
      ]) {
        ctx.effect(() => ctx.slots.inject(name, () => ctx.slots.register({
          name, id: 'file-download', order: 100, locale: NS, inject: sessionId => ({ downloads, sessionId }),
        }, component)), `file-download: ${name}`)
      }
      ctx.effect(() => ctx.slots.inject('deliverables.file.actions', () => ctx.slots.register({
        name: 'deliverables.file.actions', id: 'file-download', order: 100, locale: NS, inject: () => ({ downloads }),
      }, CardDownload)), 'file-download: deliverables.file.actions')
    }

    exports.apply = apply
    exports.inject = inject
    exports.basenameOf = basenameOf
    exports.sessionIdOf = sessionIdOf
    exports.cardPathOf = cardPathOf
    exports.mediaTypeOf = mediaTypeOf
    exports.pathOfFileUrl = pathOfFileUrl
    exports.fileReader = fileReader
    exports.createReader = createReader
    exports.createDownloads = createDownloads
    return module.exports
  },
})

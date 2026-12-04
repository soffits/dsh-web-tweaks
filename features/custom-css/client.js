window.__ModuleLoader__.load({
  id: 'dsh-custom-css',
  factory: function self() {
    const LINK_ID = 'dsh-custom-css'
    const PROBE_ID = 'dsh-custom-css-probe'
    const SETTING = '--dsh-custom-css-'
    const RELOADED_KEY = 'dsh-custom-css-reloaded'
    const UNSENT_KEY = 'dsh-custom-css-unsent'
    const REVISION_HEADER = 'x-custom-css-revision'
    const SIDES = ['Top', 'Right', 'Bottom', 'Left']
    const DISPLAY_MODES = ['standalone', 'fullscreen', 'minimal-ui', 'browser']
    const MARK_MS = 4000
    const QUIET_MS = 400
    const LATE_MS = 2500
    const TRY_MS = 700
    const TAP_MS = 30000
    const TAP_COUNT = 20
    const TOUCH_ASK_MS = 5000
    const EVENTS = {
      window: ['resize', 'orientationchange', 'pageshow', 'pagehide', 'scroll'],
      document: ['visibilitychange'],
      viewport: ['resize', 'scroll'],
    }

    function fnv1a(text) {
      let hash = 0x811c9dc5
      for (let i = 0; i < text.length; i += 1) hash = Math.imul(hash ^ text.charCodeAt(i), 0x01000193)
      return (hash >>> 0).toString(16).padStart(8, '0')
    }
    const BUILD = fnv1a(self.toString())

    const EDGE_META = [
      ['viewport', content => [...content.split(',').map(part => part.trim()).filter(part => part !== '' && !part.startsWith('viewport-fit')), 'viewport-fit=cover'].join(', ')],
      ['apple-mobile-web-app-capable', () => 'yes'],
      ['apple-mobile-web-app-status-bar-style', () => 'black-translucent'],
    ]

    const RECOVERIES = {
      meta(doc) {
        const meta = doc.querySelector('meta[name="viewport"]')
        if (meta === null) return
        const content = meta.content
        meta.content = content.includes('viewport-fit=cover') ? content.replace('viewport-fit=cover', 'viewport-fit=auto') : `${content}, viewport-fit=cover`
        doc.defaultView.setTimeout(() => { meta.content = content }, 50)
      },
      style(doc) {
        const root = doc.documentElement
        const height = root.style.height
        root.style.height = 'calc(100% + 1px)'
        void root.offsetHeight
        root.style.height = height
      },
      scroll(doc) {
        doc.defaultView.scrollTo(0, 1)
        doc.defaultView.scrollTo(0, 0)
      },
      reload(doc) {
        doc.defaultView.location.reload()
      },
      cover(doc) {
        const { body, defaultView: { visualViewport: vv } } = doc
        const placed = { 'margin-top': `${vv.pageTop}px`, 'margin-left': `${vv.pageLeft}px`, width: `${vv.width}px`, height: `${vv.height}px` }
        const before = Object.keys(placed).map(name => [name, body.style.getPropertyValue(name)])
        for (const [name, value] of Object.entries(placed)) body.style.setProperty(name, value)
        return () => { for (const [name, value] of before) body.style.setProperty(name, value) }
      },
    }

    const round = (value) => Math.round(value * 10) / 10
    const rect = (el) => {
      const r = el.getBoundingClientRect()
      return [r.x, r.y, r.width, r.height].map(round)
    }
    const box = ([x, y, width, height]) => `${x},${y} ${width}×${height}`

    function listen(doc, handler) {
      const targets = { window: doc.defaultView, document: doc, viewport: doc.defaultView.visualViewport }
      const each = (method) => {
        for (const [where, types] of Object.entries(EVENTS)) for (const type of types) targets[where]?.[method](type, handler, { passive: true })
      }
      each('addEventListener')
      return () => each('removeEventListener')
    }

    function readSettings(doc) {
      const root = doc.defaultView.getComputedStyle(doc.documentElement)
      const value = (name) => root.getPropertyValue(SETTING + name).trim().replace(/^"|"$/g, '')
      return {
        edge: value('edge') === '1',
        probe: value('probe') === '1',
        report: value('report') === '1',
        recover: value('recover').split(/\s+/).filter(name => Object.hasOwn(RECOVERIES, name)),
        build: value('build'),
        revision: value('revision'),
      }
    }

    function claimScreen(doc) {
      const undo = EDGE_META.map(([name, next]) => {
        const existing = doc.querySelector(`meta[name="${name}"]`)
        if (existing === null) {
          const meta = doc.createElement('meta')
          meta.name = name
          meta.content = next('')
          doc.head.appendChild(meta)
          return () => meta.remove()
        }
        const before = existing.content
        existing.content = next(before)
        return () => { existing.content = before }
      })
      return () => { for (const restore of undo) restore() }
    }

    function createTally(win) {
      let held = null
      try { held = JSON.parse(win.localStorage.getItem(UNSENT_KEY)) } catch { }
      const keep = (value) => {
        held = value
        try { if (value === null) win.localStorage.removeItem(UNSENT_KEY); else win.localStorage.setItem(UNSENT_KEY, JSON.stringify(value)) } catch { }
      }
      return {
        note(what, error, line) {
          const t = new Date().toISOString()
          keep({ count: (held?.count ?? 0) + 1, since: held?.since ?? t, last: { t, what, error: String(error?.message ?? error), ...(line ? { line } : {}) } })
        },
        pending: () => held,
        sent(count) { keep(held !== null && held.count > count ? { ...held, count: held.count - count } : null) },
        clear() { keep(null) },
      }
    }

    function createReader(doc) {
      const win = doc.defaultView
      const meter = doc.createElement('div')
      meter.style.cssText = 'position:absolute;visibility:hidden;pointer-events:none;padding:env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left)'
      doc.body.append(meter)
      return {
        read() {
          const vv = win.visualViewport
          const root = doc.getElementById('root')
          const padding = win.getComputedStyle(meter)
          const display = DISPLAY_MODES.find(mode => win.matchMedia(`(display-mode: ${mode})`).matches) ?? null
          const standalone = win.navigator.standalone ?? null
          const html = doc.documentElement
          const shifted = win.scrollX < 0 || win.scrollY < 0 || (vv ? vv.pageLeft < 0 || vv.pageTop < 0 : false)
          const short = html.clientWidth < win.innerWidth - 1 || html.clientHeight < win.innerHeight - 1
          return {
            window: [win.innerWidth, win.innerHeight],
            html: [html.clientWidth, html.clientHeight],
            dpr: win.devicePixelRatio,
            visual: vv ? { size: [vv.width, vv.height].map(round), offset: [vv.offsetLeft, vv.offsetTop].map(round), page: [vv.pageLeft, vv.pageTop].map(round), scale: round(vv.scale) } : null,
            screen: { size: [win.screen.width, win.screen.height], orientation: win.screen.orientation?.type ?? null, angle: win.screen.orientation?.angle ?? null },
            insets: SIDES.map(side => round(parseFloat(padding[`padding${side}`]) || 0)),
            body: rect(doc.body),
            root: root ? rect(root) : null,
            scroll: [win.scrollX, win.scrollY],
            standalone,
            display,
            visibility: doc.visibilityState,
            meta: Object.fromEntries(EDGE_META.map(([name]) => [name, doc.querySelector(`meta[name="${name}"]`)?.content ?? null])),
            popups: [...doc.querySelectorAll('body > [style*="top:"][style*="left:"]')].slice(0, 3).map(el => ({ inline: [el.style.left, el.style.top], rect: rect(el) })),
            stale: shifted || ((standalone === true || display === 'standalone') && short),
          }
        },
        stop: () => meter.remove(),
      }
    }

    function frameMeter(win) {
      let frames = 0
      let since = 0
      let frame = null
      const tick = () => { frames += 1; frame = win.requestAnimationFrame(tick) }
      return {
        start() {
          if (frame !== null) return
          frames = 0
          since = win.performance.now()
          frame = win.requestAnimationFrame(tick)
        },
        rate() {
          const elapsed = win.performance.now() - since
          const rate = frame === null || elapsed < 100 ? null : Math.round(frames * 1000 / elapsed)
          frames = 0
          since = win.performance.now()
          return rate
        },
        stop() {
          if (frame !== null) win.cancelAnimationFrame(frame)
          frame = null
        },
      }
    }

    function describe(target, { text = true } = {}) {
      const el = target?.nodeType === 1 ? target : null
      const named = el?.closest('[aria-label]')
      const label = named?.getAttribute('aria-label') ?? (text ? el?.textContent?.trim().slice(0, 24) : undefined) ?? ''
      return `${el?.tagName.toLowerCase() ?? '?'}${label ? ` "${label}"` : ''}${el ? ` @${box(rect(named ?? el))}` : ''}`
    }

    function startPanel(doc, reader) {
      const win = doc.defaultView
      const panel = doc.createElement('pre')
      panel.id = PROBE_ID
      panel.style.cssText = 'position:absolute;z-index:2147483647;inset:40% auto auto 50%;transform:translateX(-50%);margin:0;padding:6px 8px;max-width:90vw;white-space:pre-wrap;font:11px/1.35 ui-monospace,monospace;color:#fff;background:rgba(0,0,0,.78);border:1px solid #f0f;border-radius:6px;pointer-events:none'
      doc.body.append(panel)
      const marks = new Set()
      const log = []
      const frames = frameMeter(win)
      let lastTap = ''
      let fps = 0
      frames.start()

      const render = () => {
        const r = reader.read()
        const size = ([width, height]) => `${width}×${height}`
        panel.textContent = [
          `window ${size(r.window)}  html ${size(r.html)}  dpr ${r.dpr}`,
          r.visual ? `visual ${size(r.visual.size)} offset ${r.visual.offset} page ${r.visual.page} scale ${r.visual.scale}` : 'visual (none)',
          `screen ${size(r.screen.size)} ${r.screen.orientation ?? ''} ${r.screen.angle ?? ''}`,
          `scroll ${r.scroll}  safe-area t r b l ${r.insets.join(' ')}`,
          `body ${box(r.body)}  root ${r.root ? box(r.root) : '-'}`,
          `standalone ${r.standalone ?? '-'} display ${r.display ?? '-'}  ${r.visibility}  frames/s ${fps}${r.stale ? '  STALE' : ''}`,
          `tap ${lastTap}`,
          ...log,
        ].join('\n')
      }
      const note = (event) => {
        log.unshift(`${new Date().toISOString().slice(11, 23)} ${event.type} ${win.innerWidth}×${win.innerHeight}`)
        log.length = Math.min(log.length, 4)
        render()
      }
      const onTap = (event) => {
        const mark = doc.createElement('div')
        const origin = doc.body.getBoundingClientRect()
        mark.style.cssText = `position:absolute;z-index:2147483647;inset:${event.clientY - origin.y - 12}px auto auto ${event.clientX - origin.x - 12}px;width:22px;height:22px;border:2px solid #f0f;border-radius:50%;pointer-events:none`
        doc.body.append(mark)
        marks.add(mark)
        win.setTimeout(() => { mark.remove(); marks.delete(mark) }, MARK_MS)
        lastTap = `${round(event.clientX)},${round(event.clientY)} → ${describe(event.target)}`
        render()
      }
      const second = win.setInterval(() => { fps = frames.rate() ?? 0; render() }, 1000)
      const unlisten = listen(doc, note)
      doc.addEventListener('pointerdown', onTap, { capture: true, passive: true })
      render()

      return () => {
        frames.stop()
        win.clearInterval(second)
        unlisten()
        doc.removeEventListener('pointerdown', onTap, { capture: true })
        for (const mark of marks) mark.remove()
        panel.remove()
      }
    }

    function startWatch(doc, { url, settings, reader, page, tally, onRevision }) {
      const win = doc.defaultView
      const frames = frameMeter(win)
      const timers = new Set()
      const after = (ms, fn) => {
        const timer = win.setTimeout(() => { timers.delete(timer); fn() }, ms)
        timers.add(timer)
        return timer
      }
      const cancel = (timer) => { win.clearTimeout(timer); timers.delete(timer) }
      const gaveUp = new Set()
      let burst = null
      let settledAs = ''
      let trying = false
      let undoTry = null
      let tapsUntil = 0
      let tapsLeft = 0
      const memory = {
        get: () => { try { return win.sessionStorage.getItem(RELOADED_KEY) === '1' } catch { return false } },
        set: (on) => { try { if (on) win.sessionStorage.setItem(RELOADED_KEY, '1'); else win.sessionStorage.removeItem(RELOADED_KEY) } catch { } },
      }
      let reloaded = memory.get()

      const send = (line) => {
        const unsent = tally.pending()
        win.fetch(url, { method: 'POST', keepalive: doc.visibilityState === 'hidden', headers: { 'content-type': 'application/json' }, body: JSON.stringify(unsent ? { ...line, unsent } : line) })
          .then(async (response) => {
            if (!response.ok) throw new Error(`HTTP ${response.status}`)
            const answer = await response.json()
            if (unsent) tally.sent(unsent.count)
            onRevision(answer.revision)
          })
          .catch(error => tally.note('report', error, line))
      }
      const look = (event, extra = {}) => {
        const reading = reader.read()
        if (!reading.stale && reloaded) {
          reloaded = false
          memory.set(false)
        }
        if (settings.report) {
          page.seq += 1
          const line = { seq: page.seq, page: page.id, t: new Date().toISOString(), ms: Math.round(win.performance.now()), event, ...extra, ...reading, fps: frames.rate(), settings: { edge: settings.edge, probe: settings.probe, recover: settings.recover }, revision: settings.revision, build: settings.build, client: BUILD, ua: win.navigator.userAgent }
          send(line)
        }
        return reading
      }

      const recover = async (size) => {
        trying = true
        for (const name of settings.recover) {
          if (name === 'reload' && reloaded) continue
          look(`before:${name}`)
          if (name === 'reload') {
            reloaded = true
            memory.set(true)
          }
          const undo = RECOVERIES[name](doc)
          await new Promise((resolve) => { after(TRY_MS, resolve) })
          const cleared = !look(`after:${name}`).stale
          if (undo) undoTry = { name, undo }
          if (cleared || undo) {
            trying = false
            return
          }
        }
        gaveUp.add(size)
        trying = false
      }
      const follow = (stale) => {
        if (undoTry === null || trying) return
        undoTry.undo()
        if (stale) {
          undoTry.undo = RECOVERIES[undoTry.name](doc)
        } else {
          look(`dropped:${undoTry.name}`)
          undoTry = null
        }
      }
      const onTap = (event) => {
        const stale = reader.read().stale
        if (!settings.report || tapsLeft <= 0 || (!stale && win.performance.now() > tapsUntil)) return
        tapsLeft -= 1
        const at = doc.elementFromPoint(event.clientX, event.clientY)
        const hit = event.target?.nodeType === 1 ? event.target.getBoundingClientRect() : null
        look('tap', { tap: {
          client: [event.clientX, event.clientY].map(round),
          page: [event.pageX, event.pageY].map(round),
          target: describe(event.target, { text: false }),
          inside: hit !== null && event.clientX >= hit.left && event.clientX <= hit.right && event.clientY >= hit.top && event.clientY <= hit.bottom,
          drawnThere: describe(at, { text: false }),
        } })
      }

      const settle = () => {
        const events = burst.events
        burst.quiet = null
        burst.settled = true
        follow(reader.read().stale)
        const reading = look('settled', { events })
        settledAs = JSON.stringify(reading)
        tapsUntil = win.performance.now() + TAP_MS
        tapsLeft = TAP_COUNT
        const size = reading.window.join('x')
        if (reading.stale && settings.recover.length > 0 && !trying && undoTry === null && !gaveUp.has(size)) recover(size)
        burst.late = after(LATE_MS, () => {
          burst = null
          const now = reader.read()
          if (JSON.stringify(now) !== settledAs) look('late')
          frames.stop()
        })
      }
      const onEvent = (event) => {
        if (burst === null || burst.settled) {
          if (burst !== null) cancel(burst.late)
          burst = { events: [], quiet: null, late: null, settled: false }
          frames.start()
          follow(look(event.type).stale)
        } else {
          cancel(burst.quiet)
        }
        burst.events.push(event.type)
        burst.quiet = after(QUIET_MS, settle)
      }

      const unlisten = listen(doc, onEvent)
      doc.addEventListener('pointerdown', onTap, { capture: true, passive: true })
      onEvent({ type: reloaded ? 'after:reload' : page.seq === 0 ? 'load' : 'settings' })
      return () => {
        unlisten()
        doc.removeEventListener('pointerdown', onTap, { capture: true })
        frames.stop()
        for (const timer of timers) win.clearTimeout(timer)
        undoTry?.undo()
      }
    }

    function startFeatures(doc, settings, shared) {
      const stops = []
      const stop = () => { for (const each of stops.splice(0).reverse()) each() }
      try {
        if (settings.edge) stops.push(claimScreen(doc))
        if (settings.build !== '' && !settings.report) shared.tally.clear()
        const watching = settings.report || settings.recover.length > 0
        if (settings.probe || watching) {
          const reader = createReader(doc)
          stops.push(reader.stop)
          if (settings.probe && doc.getElementById(PROBE_ID) === null) stops.push(startPanel(doc, reader))
          if (watching) stops.push(startWatch(doc, { url: new URL('custom-css/report', doc.baseURI).href, settings, reader, ...shared }))
        }
      } catch (error) {
        stop()
        throw error
      }
      return stop
    }

    function start(doc) {
      if (doc.querySelector(`link#${LINK_ID}[rel="stylesheet"]`)) return () => {}
      const win = doc.defaultView
      const page = { id: Math.random().toString(36).slice(2, 10), seq: 0 }
      const href = `${new URL('custom-css/style.css', doc.baseURI).href}?p=${page.id}`
      const tally = createTally(win)
      let current = null
      let loaded = false
      let arriving = null
      let stalled = false
      let asking = false
      let touchAsked = -Infinity
      let settings = readSettings(doc)
      let running = ''
      let stopFeatures = () => {}

      const onRevision = (latest) => {
        if (latest && latest !== settings.revision && loaded && arriving === null) link(`${href}&r=${encodeURIComponent(latest)}`)
      }
      const sync = () => {
        settings = readSettings(doc)
        if (settings.build !== '') loaded = true
        const wanted = JSON.stringify(settings)
        if (wanted === running) return
        try {
          stopFeatures()
          stopFeatures = () => {}
          running = ''
          stopFeatures = startFeatures(doc, settings, { page, tally, onRevision })
          running = wanted
        } catch (error) {
          tally.note('start', error)
        }
      }
      function link(address) {
        const next = doc.createElement('link')
        next.rel = 'stylesheet'
        next.href = address
        next.onload = () => {
          if (next === arriving) {
            if (current !== null) drop(current)
            current = next
            arriving = null
          }
          next.id = LINK_ID
          loaded = true
          sync()
        }
        next.onerror = () => {
          next.remove()
          if (current === next) current = null
          if (arriving === next) arriving = null
          tally.note('stylesheet', 'did not load')
        }
        if (current === null) {
          next.id = LINK_ID
          current = next
          loaded = false
        } else {
          arriving = next
        }
        doc.head.appendChild(next)
      }
      const drop = (node) => {
        node.onload = null
        node.onerror = null
        node.remove()
      }
      const ask = () => {
        if (doc.visibilityState !== 'visible') return
        if (stalled) {
          stalled = false
          if (arriving !== null) drop(arriving)
          arriving = null
          sync()
          if (current !== null && !loaded) {
            drop(current)
            current = null
          }
        }
        if (current === null) return void link(href)
        sync()
        if (!loaded || asking || arriving !== null) return
        asking = true
        win.fetch(href, { method: 'HEAD', cache: 'no-store' })
          .then((response) => {
            asking = false
            if (!response.ok) throw new Error(`HTTP ${response.status}`)
            onRevision(response.headers.get(REVISION_HEADER))
          })
          .catch((error) => {
            asking = false
            tally.note('revision', error)
          })
      }
      const onVisibility = () => {
        if (doc.visibilityState === 'visible') ask()
        else if (arriving !== null || (current !== null && !loaded)) stalled = true
      }
      const onTouch = () => {
        sync()
        if (settings.build === BUILD || win.performance.now() - touchAsked < TOUCH_ASK_MS) return
        touchAsked = win.performance.now()
        ask()
      }

      link(href)
      doc.addEventListener('visibilitychange', onVisibility)
      win.addEventListener('pageshow', ask)
      win.addEventListener('online', ask)
      doc.addEventListener('pointerdown', onTouch, { capture: true, passive: true })
      return () => {
        doc.removeEventListener('visibilitychange', onVisibility)
        win.removeEventListener('pageshow', ask)
        win.removeEventListener('online', ask)
        doc.removeEventListener('pointerdown', onTouch, { capture: true })
        stopFeatures()
        arriving?.remove()
        current?.remove()
      }
    }

    return {
      inject: [],
      apply(ctx) {
        ctx.effect(() => (typeof document === 'undefined' ? () => {} : start(document)), 'custom-css: page')
      },
    }
  },
})

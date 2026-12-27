window.__ModuleLoader__.load({
  id: 'dsh-live-html',
  factory: (require) => {
    const module = { exports: {} }
    const exports = module.exports
    Object.defineProperty(exports, Symbol.toStringTag, { value: 'Module' })

    const React = require('react')
    const h = React.createElement

    const NS = 'liveHtml'
    const BODY_ID = '@soffits/dsh-web-tweaks/live-html'
    const EXTENSIONS = ['html', 'htm']
    const FILE_PREFIX = 'dsh-resource://file/'
    const MESSAGE = 'dsh-live-html'
    const READY_FALLBACK_MS = 1500
    const SWAP_FALLBACK_MS = 4000
    const STEP_FALLBACK_MS = 50
    const SETTLE_MS = 1000
    const GUARD_MS = 1500
    const RETIRE_MS = 1000
    const MAX_ASSET_BYTES = 4 * 1024 * 1024
    const MAX_TOTAL_BYTES = 32 * 1024 * 1024
    const MAX_ASSETS = 64

    const en = { title: 'HTML (live)', frame: 'HTML preview', loading: 'Loading…', failed: 'This HTML file could not be shown.' }
    const zh = { title: 'HTML（实时）', frame: 'HTML 预览', loading: '正在加载…', failed: '无法显示这个 HTML 文件。' }

    const MAX_HASH_LENGTH = 4096
    const POINTER_KINDS = ['mouse', 'pen', 'touch']
    const views = new Map()

    const AWAY = Object.freeze({ x: 0, y: 0, kind: 'mouse', buttons: 0, inside: false })

    function pointerOf(data) {
      if (typeof data !== 'object' || data === null || data.inside !== true) return AWAY
      const { x, y, kind, buttons } = data
      if (!Number.isFinite(x) || !Number.isFinite(y) || !POINTER_KINDS.includes(kind)) return AWAY
      return { x, y, kind, buttons: Number.isInteger(buttons) && buttons >= 0 && buttons < 64 ? buttons : 0, inside: true }
    }

    function viewOf(data, previous = AWAY) {
      const hash = typeof data.hash === 'string' && data.hash.length <= MAX_HASH_LENGTH && (data.hash === '' || data.hash.startsWith('#')) ? data.hash : ''
      return { x: Number(data.x) || 0, y: Number(data.y) || 0, hash, pointer: data.pointer === undefined ? previous : pointerOf(data.pointer) }
    }

    function viewFor(tabId) {
      return views.get(tabId) ?? { x: 0, y: 0, hash: '', pointer: AWAY }
    }

    const READ_BYTES = 'workspaceFiles/readBytes'

    function fileReader({ remote, typert }) {
      return (sessionId, { path, hostId }, options, signal) => {
        const byLocation = typert.remotes.get(READ_BYTES)?.parameters.some(({ name }) => name === 'location')
        const file = byLocation ? { path, ...(hostId === undefined ? {} : { hostId }) } : path
        return remote.workspaceFiles.readBytes(sessionId, file, options, signal)
      }
    }

    function fileOf(address) {
      if (!address.startsWith(FILE_PREFIX)) throw new Error(`live-html: not a file address "${address}"`)
      const end = address.search(/[?#]/u)
      const [scope, id, ...segments] = address.slice(FILE_PREFIX.length, end === -1 ? undefined : end).split('/')
      if (scope !== 'session' || id === undefined || id === '' || segments.length === 0) {
        throw new Error(`live-html: not a session file address "${address}"`)
      }
      const hostId = new URLSearchParams(end === -1 ? '' : address.slice(end).replace(/#.*$/u, '')).get('host') ?? undefined
      return { sessionId: decodeURIComponent(id), path: segments.map(decodeURIComponent).join('/'), ...(hostId === undefined ? {} : { hostId }) }
    }

    function fileAddress({ sessionId, hostId }, path) {
      const encode = segment => encodeURIComponent(segment).replace(/%3A/giu, ':')
      const normalized = path.replace(/\\/gu, '/').replace(/^(?:\.\/)+/u, '')
      const query = hostId === undefined ? '' : `?host=${encodeURIComponent(hostId)}`
      return `${FILE_PREFIX}session/${encode(sessionId)}/${normalized.split('/').map(encode).join('/')}${query}`
    }

    function relativeReference(reference) {
      return reference.length > 0 && !/^(?:[a-z][a-z\d+.-]*:|[/\\#?])/iu.test(reference) && !reference.includes('\0')
    }

    function referencePath(reference) {
      const suffix = reference.search(/[?#]/u)
      return suffix === -1 ? reference : reference.slice(0, suffix)
    }

    function decodeUtf8(data) {
      return new TextDecoder('utf-8', { fatal: true }).decode(data)
    }

    function base64Utf8(text) {
      const bytes = new TextEncoder().encode(text)
      let binary = ''
      for (let at = 0; at < bytes.length; at += 0x8000) binary += String.fromCharCode(...bytes.subarray(at, at + 0x8000))
      return btoa(binary)
    }

    function assetReferences(html) {
      const template = document.createElement('template')
      template.innerHTML = html
      if (template.content.querySelector('base[href]') !== null) return []
      const found = []
      const seen = new Set()
      for (const element of template.content.querySelectorAll('script[src],link[href]')) {
        const script = element.localName === 'script'
        const type = element.getAttribute('type')?.trim().toLowerCase() ?? ''
        if (script && !['', 'text/javascript', 'application/javascript'].includes(type)) continue
        if (!script && !(element.getAttribute('rel') ?? '').toLowerCase().split(/\s+/u).includes('stylesheet')) continue
        const reference = element.getAttribute(script ? 'src' : 'href')
        if (!relativeReference(reference) || !(script ? /\.js$/iu : /\.css$/iu).test(referencePath(reference))) continue
        const kind = script ? 'script' : 'stylesheet'
        const key = `${kind}:${reference}`
        if (seen.has(key)) continue
        seen.add(key)
        found.push({ kind, reference })
      }
      return found
    }

    async function packHtml(data, references, readRelative, signal) {
      let total = data.byteLength
      if (total > MAX_TOTAL_BYTES) throw new Error('live-html: document exceeds its byte limit')
      if (references.length > MAX_ASSETS) throw new Error('live-html: too many scripts and stylesheets')
      const assets = []
      for (const { kind, reference } of references) {
        signal.throwIfAborted()
        const asset = await readRelative(decodeURIComponent(referencePath(reference)), signal)
        if (asset.byteLength > MAX_ASSET_BYTES) throw new Error('live-html: asset exceeds its byte limit')
        total += asset.byteLength
        if (total > MAX_TOTAL_BYTES) throw new Error('live-html: document exceeds its byte limit')
        assets.push({ kind, reference, text: decodeUtf8(asset) })
      }
      return { html: decodeUtf8(data), assets }
    }

    function frameDocument(bundle) {
      const payload = base64Utf8(JSON.stringify(bundle))
      return `<!doctype html><meta charset="utf-8"><script>(()=>{
const bytes=Uint8Array.from(atob("${payload}"),c=>c.charCodeAt(0));
const bundle=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes));
let html=bundle.html;
if(bundle.assets.length){
  const parsed=new DOMParser().parseFromString(html,'text/html');
  for(const asset of bundle.assets){
    const script=asset.kind==='script';
    const url=URL.createObjectURL(new Blob([asset.text],{type:script?'application/javascript':'text/css'}));
    const attribute=script?'src':'href';
    for(const element of parsed.querySelectorAll(script?'script[src]':'link[rel~="stylesheet" i][href]')){
      if(element.getAttribute(attribute)===asset.reference)element.setAttribute(attribute,url);
    }
  }
  html='<!doctype html>'+parsed.documentElement.outerHTML;
}
document.open();document.write(html);document.close();
const tag=${JSON.stringify(MESSAGE)};
const post=message=>parent.postMessage({source:tag,...message},'*');
let loaded=false,shown=false,guard=false,target={x:0,y:0},queued=false,pointer,moved=false;
const load=()=>{if(!loaded){loaded=true;post({type:'loaded'})}};
if(document.readyState==='complete')load();else addEventListener('load',load,{once:true});
setTimeout(load,${READY_FALLBACK_MS});
const next=step=>{let done=false;const run=()=>{if(!done){done=true;step()}};requestAnimationFrame(run);setTimeout(run,${STEP_FALLBACK_MS})};
const reached=()=>Math.abs(scrollX-target.x)<=1&&Math.abs(scrollY-target.y)<=1;
const hold=()=>{if(guard&&!reached())scrollTo(target.x,target.y)};
const report=()=>{
  if(!shown||queued)return;queued=true;
  requestAnimationFrame(()=>{queued=false;const at=guard?target:{x:scrollX,y:scrollY};post({type:'view',x:at.x,y:at.y,hash:location.hash,...(moved?{pointer}:{})});moved=false});
};
const track=event=>{if(!event.isTrusted)return;pointer={x:event.clientX,y:event.clientY,kind:event.pointerType,buttons:event.buttons,inside:true};moved=true;report()};
for(const type of ['pointermove','pointerdown','pointerup'])addEventListener(type,track,{capture:true,passive:true});
const away=event=>{if(event.isTrusted&&pointer?.inside){pointer={...pointer,inside:false};moved=true;report()}};
addEventListener('pointerout',event=>{if(!event.relatedTarget)away(event)},{capture:true,passive:true});
document.documentElement.addEventListener('pointerleave',away,{passive:true});
const release=()=>{if(guard){guard=false;report()}};
for(const type of ['wheel','touchstart','pointerdown','keydown'])addEventListener(type,release,{capture:true,passive:true});
addEventListener('scroll',()=>{if(guard)hold();else report()},{passive:true});
const hover=at=>{
  if(at?.inside!==true)return;
  const element=document.elementFromPoint(at.x,at.y);
  if(element)element.dispatchEvent(new PointerEvent('pointermove',{clientX:at.x,clientY:at.y,pointerType:at.kind,buttons:at.buttons,bubbles:true,composed:true}));
};
addEventListener('hashchange',report);
new ResizeObserver(hold).observe(document.documentElement);
addEventListener('message',event=>{
  if(event.source!==parent||event.data?.source!==tag||event.data.type!=='restore'||shown)return;
  shown=true;guard=true;
  const hash=String(event.data.hash??'');
  if(hash!==location.hash)location.replace(hash||'#');
  const clear=element=>!element||/^(transparent|rgba\(.*,\s*0\))$/.test(getComputedStyle(element).backgroundColor);
  if(event.data.background&&clear(document.documentElement)&&clear(document.body))document.documentElement.style.backgroundColor=event.data.background;
  target={x:Number(event.data.x)||0,y:Number(event.data.y)||0};
  const started=performance.now();
  const settle=()=>{
    scrollTo(target.x,target.y);
    if(!reached()&&performance.now()-started<${SETTLE_MS})return next(settle);
    hover(event.data.pointer);
    next(()=>next(()=>{post({type:'ready'});setTimeout(release,${GUARD_MS})}));
  };
  settle();
});
})()</script>`
    }

    function frameStyle(role) {
      return {
        position: 'absolute', inset: 0, display: 'block', width: '100%', height: '100%', border: 'none',
        background: role === 'shown' ? 'transparent' : 'var(--dsw-alias-bg-base)',
        zIndex: role === 'shown' ? 2 : role === 'retired' ? 1 : 0, pointerEvents: role === 'shown' ? 'auto' : 'none',
      }
    }

    function promote(current, frame) {
      if (!current.includes(frame)) return current
      const previous = current.findLast(candidate => candidate.ready && !candidate.retired)
      return [...(previous ? [{ ...previous, retired: true }] : []), { ...frame, ready: true }]
    }

    function LiveHtmlBody({ content, resourceAddress, setResources, useTabInfo, read, t }) {
      const { tab } = useTabInfo()
      const frameName = `dsh-sidebar-html-${tab.id}`
      const revision = content.kind === 'renderer' ? content.revision : undefined
      const contentRef = React.useRef(content)
      contentRef.current = content
      const [frames, setFrames] = React.useState([])
      const [failed, setFailed] = React.useState(false)
      const elements = React.useRef(new Map())
      const box = React.useRef(null)

      React.useEffect(() => {
        const away = (event) => {
          if (box.current?.contains(event.target)) return
          const view = views.get(tab.id)
          if (view?.pointer.inside) views.set(tab.id, { ...view, pointer: AWAY })
        }
        for (const type of ['pointerover', 'pointermove']) window.addEventListener(type, away, { capture: true, passive: true })
        return () => { for (const type of ['pointerover', 'pointermove']) window.removeEventListener(type, away, { capture: true }) }
      }, [tab.id])

      React.useEffect(() => {
        const forget = () => { views.delete(tab.id) }
        tab.signal.addEventListener('abort', forget, { once: true })
        return () => { tab.signal.removeEventListener('abort', forget) }
      }, [tab.id, tab.signal])

      React.useEffect(() => {
        if (revision === undefined) return undefined
        const controller = new AbortController()
        const signal = AbortSignal.any([tab.signal, controller.signal])
        let url
        void (async () => {
          const file = fileOf(resourceAddress)
          const result = await read(file.sessionId, file, {}, signal)
          if (!result.ok) throw new Error(result.error.message)
          const resources = new Set()
          const readRelative = async (path, readSignal) => {
            const related = await read(file.sessionId, { ...file, path }, { baseFile: file.path }, readSignal)
            const at = related.ok ? related.value.absolutePath : related.error.details?.path
            if (typeof at === 'string') resources.add(fileAddress(file, at))
            if (!related.ok) throw new Error(related.error.message)
            return related.value.data
          }
          const html = decodeUtf8(result.value.data)
          try {
            const bundle = await packHtml(result.value.data, assetReferences(html), readRelative, signal)
            signal.throwIfAborted()
            url = URL.createObjectURL(new Blob([frameDocument(bundle)], { type: 'text/html' }))
          } finally {
            if (!signal.aborted) setResources([...resources])
          }
          contentRef.current.loaded(result.value.version)
          setFailed(false)
          const src = `${url}${viewFor(tab.id).hash}`
          setFrames(current => [...current.filter(frame => frame.ready), { url, src, ready: false }])
          url = undefined
        })().catch((error) => {
          if (signal.aborted) return
          console.warn('live-html:', error)
          contentRef.current.failed()
          setFailed(true)
        })
        return () => {
          controller.abort()
          if (url !== undefined) URL.revokeObjectURL(url)
        }
      }, [revision, resourceAddress, tab.id, tab.signal, read, setResources])

      React.useEffect(() => {
        const onMessage = (event) => {
          if (event.data?.source !== MESSAGE) return
          const frame = frames.find(candidate => elements.current.get(candidate.url)?.contentWindow === event.source)
          if (frame === undefined) return
          if (event.data.type === 'view' && frame === frames.findLast(candidate => candidate.ready && !candidate.retired)) {
            views.set(tab.id, viewOf(event.data, viewFor(tab.id).pointer))
          } else if (event.data.type === 'loaded' && !frame.ready) {
            const element = elements.current.get(frame.url)
            event.source.postMessage({ source: MESSAGE, type: 'restore', ...viewFor(tab.id), background: getComputedStyle(element).backgroundColor }, '*')
          } else if (event.data.type === 'ready' && !frame.ready) {
            setFrames(current => promote(current, frame))
          }
        }
        window.addEventListener('message', onMessage)
        return () => { window.removeEventListener('message', onMessage) }
      }, [frames, tab.id])

      const pending = frames.at(-1)?.ready === false ? frames.at(-1) : undefined
      React.useEffect(() => {
        if (pending === undefined) return undefined
        const timer = setTimeout(() => {
          setFrames(current => promote(current, pending))
        }, SWAP_FALLBACK_MS)
        return () => { clearTimeout(timer) }
      }, [pending])

      const retired = frames.some(frame => frame.retired)
      React.useEffect(() => {
        if (!retired) return undefined
        const timer = setTimeout(() => { setFrames(current => current.filter(frame => !frame.retired)) }, RETIRE_MS)
        return () => { clearTimeout(timer) }
      }, [retired])

      const live = React.useRef(new Set())
      React.useEffect(() => {
        const urls = new Set(frames.map(frame => frame.url))
        for (const url of live.current) if (!urls.has(url)) URL.revokeObjectURL(url)
        live.current = urls
      }, [frames])
      React.useEffect(() => () => { for (const url of live.current) URL.revokeObjectURL(url) }, [])

      if (frames.length === 0) {
        return h('p', { style: { margin: 0, padding: 10, color: 'var(--dsw-alias-label-secondary)' }, role: failed ? 'alert' : undefined },
          failed ? t('failed') : t('loading'))
      }
      const shown = frames.findLast(frame => frame.ready && !frame.retired) ?? frames.at(-1)
      return h('div', { ref: box, style: { position: 'relative', width: '100%', height: '100%', minHeight: 240 }, 'data-live-html': '' },
        frames.map(frame => h('iframe', {
          key: frame.url,
          ref: (element) => { if (element === null) elements.current.delete(frame.url); else elements.current.set(frame.url, element) },
          src: frame.src,
          name: frameName,
          sandbox: 'allow-scripts',
          title: t('frame'),
          'aria-hidden': frame === shown ? undefined : true,
          tabIndex: frame === shown ? undefined : -1,
          style: frameStyle(frame === shown ? 'shown' : frame.retired ? 'retired' : 'pending'),
          'data-html-preview': '',
        })))
    }

    function definition(t) {
      return { id: BODY_ID, extensions: EXTENSIONS, priority: 'extension', title: () => t('title'), loading: 'renderer', wrap: false }
    }

    function registerWhile(enabled, register) {
      let dispose
      const sync = () => {
        const on = enabled.getSnapshot()
        if (on && dispose === undefined) dispose = register()
        else if (!on && dispose !== undefined) {
          dispose()
          dispose = undefined
        }
      }
      sync()
      const unsubscribe = enabled.subscribe(sync)
      return () => {
        unsubscribe()
        dispose?.()
      }
    }

    const inject = ['slots', 'locale', 'documentPreviews', 'configForms', 'remote', 'remote.workspaceFiles', 'typert']

    function apply(ctx) {
      ctx.effect(() => ctx.locale.register(NS, { en, zh }), 'live-html: dictionaries')
      const t = ctx.locale.bind(NS)
      const read = fileReader(ctx)
      ctx.effect(() => ctx.slots.inject('sidebar.right.tab.document', () => ctx.slots.register({
        name: 'sidebar.right.tab.document', key: BODY_ID, locale: NS, inject: () => ({ read }),
      }, LiveHtmlBody)), 'live-html: body')
      ctx.effect(() => registerWhile(ctx.configForms.developerTools.enabled,
        () => ctx.documentPreviews.register(definition(t))), 'live-html: definition')
    }

    exports.apply = apply
    exports.inject = inject
    exports.fileReader = fileReader
    exports.fileOf = fileOf
    exports.fileAddress = fileAddress
    exports.relativeReference = relativeReference
    exports.frameDocument = frameDocument
    exports.registerWhile = registerWhile
    exports.viewOf = viewOf
    exports.pointerOf = pointerOf
    exports.promote = promote
    exports.definition = definition
    return module.exports
  },
})

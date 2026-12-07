window.__ModuleLoader__.load({
  id: 'dsh-silent-reply',
  factory() {
    const STYLE_ID = 'dsh-silent-reply-style'
    const MARK = 'data-silent-reply'
    const SENTINEL = '[SILENT]'
    const ASSISTANT_STEP = '[data-chat-flow-kind="assistant-step"]'
    const STYLE = `[${MARK}] { display: none; }\n`

    function isSilentReply(text) {
      return text.trim() === SENTINEL
    }

    function start(doc) {
      const win = doc.defaultView
      const pending = new Set(doc.querySelectorAll(ASSISTANT_STEP))
      let frame = 0

      const style = doc.createElement('style')
      style.id = STYLE_ID
      style.textContent = STYLE
      doc.head.appendChild(style)

      const settle = () => {
        frame = 0
        for (const item of pending) {
          if (isSilentReply(item.textContent)) item.setAttribute(MARK, '')
          else item.removeAttribute(MARK)
        }
        pending.clear()
      }
      const schedule = () => {
        if (frame === 0) frame = win.requestAnimationFrame(settle)
      }
      const collect = (record) => {
        const origin = record.target.nodeType === 1 ? record.target : record.target.parentElement
        const item = origin?.closest(ASSISTANT_STEP)
        if (item) pending.add(item)
        for (const node of record.addedNodes) {
          if (node.nodeType !== 1) continue
          if (node.matches(ASSISTANT_STEP)) pending.add(node)
          for (const inner of node.querySelectorAll(ASSISTANT_STEP)) pending.add(inner)
        }
      }
      const page = new win.MutationObserver((records) => {
        for (const record of records) collect(record)
        if (pending.size > 0) schedule()
      })
      page.observe(doc.body, { childList: true, subtree: true, characterData: true })
      schedule()

      return () => {
        if (frame !== 0) win.cancelAnimationFrame(frame)
        page.disconnect()
        for (const item of doc.querySelectorAll(`[${MARK}]`)) item.removeAttribute(MARK)
        style.remove()
      }
    }

    return {
      inject: [],
      apply(ctx) {
        if (typeof document === 'undefined') return
        ctx.effect(() => start(document), 'silent-reply: hide')
      },
      isSilentReply,
      start,
      STYLE,
    }
  },
})

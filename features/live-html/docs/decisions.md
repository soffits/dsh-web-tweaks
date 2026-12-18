# Decisions

## How it hooks in
- A `documentPreviews` definition (`html`, `htm`, priority `extension`, loading `renderer`) plus a keyed body in `sidebar.right.tab.document`, the extension point DSH documents for renderers. In `renderer` mode the preview keeps the body mounted across reloads and only advances `content.revision`; in `bytes-complete` mode it drops the content first, which is what unmounts the built-in frame. No DSH code is copied or patched, and the built-in viewer stays selectable.
- The definition is registered only while `configForms.developerTools.enabled` is true, the same preference the built-in viewer reads to choose between its scripted and its sanitized static preview, so turning interactive previews off still means no scripts.
- Bytes come from `remote.workspaceFiles.readBytes`, the dependencies with `baseFile` set to the document, as the built-in viewer reads them; their addresses go to `setResources` so a changed stylesheet or script reloads the preview.

## Swapping without a blank frame
- Two stacked frames: the one on screen on top, the next one underneath with `pointer-events: none`. A hidden (`visibility: hidden`) frame was tried first: Chromium throttles rendering in hidden cross-origin frames, so its `requestAnimationFrame` stalled for about two seconds and every new version was superseded before it could show.
- The new frame says `loaded` after its `load` event (or 1.5 s), the parent answers with the scroll position, the frame scrolls there and says `ready` two animation frames later, and only then does it go on top. The parent swaps anyway after 4 s, so a page that breaks the handshake (calling `document.open` again) still updates.
- The scroll position and `location.hash` are reported by the frame on screen (on `scroll` and `hashchange`) and kept per preview tab in memory, so they also survive switching tabs; they are forgotten when the tab closes.
- The fragment is the page's channel for its own view state, since the sandbox gives it no storage: a new frame's blob URL carries the kept fragment, so the page reads it at startup, and the `restore` answer applies a newer one with `location.replace` before scrolling. A fragment over 4096 characters or not starting with `#` is dropped. Same behaviour as a reload of a file opened directly, so a page works the same in both.
- Messages are matched by `event.source` against our own frames; the contents are only scroll offsets and two signals, so a page posting look-alike messages can only move its own scroll position.

- A swap keeps the previously shown frame mounted underneath for a second, and the shown frame has no background of its own: a frame that was hidden behind another may not have painted yet when it comes to the top, and until it does the old page shows through instead of a blank panel (measured: about 70 ms of blank preview on a large content change). So that the old page never shows through a page with a transparent canvas (any page that sets no background), the `restore` answer carries the preview's background colour and the frame paints its root with it when neither `html` nor `body` has a background, which is what the built-in viewer shows behind such a page.

## Not adopted
- A data channel from the page to DSH (fetching a JSON next to the file): the sandboxed frame has an opaque origin, the DSH session cookie is `SameSite=Strict` and DSH refuses cross-site API requests, so the file's bytes are the only way data reaches the page.
- Changing the built-in renderer: belongs upstream; this feature is the shape such a change would take.

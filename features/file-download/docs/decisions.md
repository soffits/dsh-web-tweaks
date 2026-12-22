# Decisions

## Where the button lives
- Document preview header and unpreviewable state (`sidebar.right.tab.document.actions` / `.unpreviewable`): both pass the file's `absolutePath` and are Session-scoped, so `inject(sessionId)` gets the Session.
- Delivery card (`deliverables.file.actions`): the slot gets only an action URL (Session id, event seq, file index), no path. The Session id comes from that URL; the path is read at click time from the card's own preview button `title` (the absolute path DSH sets), found with `closest('[data-presented-file]')`. Chosen over a Host route that resolves seq/index, which would need the Session log and its authorisation; if the markup changes the button does nothing rather than download a wrong file. Button is a short labelled "Download" with an icon, 28px high, so the card stays tidy on a phone.

## How it downloads
- The page reads the file and shows it, instead of handing the browser an attachment URL. DSH has no route for that: `api/file` buffers the whole file, answers 413 above `maxImageBytes` and sends no attachment header, so a new Host route with its own authorisation would be needed. And in a home-screen web app on iPhone or iPad an attachment opens a full-screen page with no way back ([WebKit 236943](https://bugs.webkit.org/show_bug.cgi?id=236943)). One way that works everywhere beats two halves.
- Windows of `workspaceFiles.readBytes`, following a tighter `too-large` limit the Host names. A complete read is capped at `maxFileBytes` (32 MiB); windows are not.
- Four windows of 1 MiB at once, measured with 90 MB over 200 ms round trip and 80 Mbit/s (the line alone needs 9 s): 1 MiB x1 28.7 s, x3 10.8 s, x4 10.4 s, x6 9.8 s; 2 MiB x1 19.4 s, x2 10.7 s, x4 9.8 s. Smaller windows move the progress in finer steps and lose less when one drops, and four leave two of the six connections a browser allows on HTTP/1.1. The four are shared by all downloads, which take turns.
- A window that fails in transport is asked for again after 1, 3 and 8 seconds, waiting for the browser to be online; `workspace-file/*` answers are final. Every window carries the file's version, so a file that changes on the way fails instead of being saved as a mix.
- Downloads belong to the plugin, keyed by Session and path, not to the button: buttons come and go with scrolling, the preview and the Session, and all buttons of a file show the same download.
- The finished file goes through DSH's `fileActions.save`: it owns name and MIME normalisation, the browser hand-off and the Desktop adapter. On iPhone and iPad it goes to the share sheet; `navigator.share` needs a recent tap, so after a long download the row offers Save.

## What it shows
- One transfers card for the page, `ctx.transfers` of the plugin SDK, shared with other plugins that move files, so two corner cards never stack.
- The card waits half a second: a small file is done by then and gets DSH's toast, so nothing flashes.
- DSH's right-click Download is the same act for the person, so `fileActions.save(…, 'download')` of a Session file is routed here. The Session comes from a menu contribution that adds no action, the path from the `api/file` URL. It answers `cancelled`, which DSH's menu takes as "say nothing", since the card speaks.

## Not adopted
- XJPeng12/dsh-client-ui-file-download (MIT): same placement, but written for 0.2.1 before `fileActions` existed, with its own download code and a build step; one commit, no upkeep.

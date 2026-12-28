# Changelog

## 0.9.4

- `sessionModel`: the **Default model** row has no check mark. It took the room the name needed, so "Claude Opus 5.5 high" was cut off whenever the chat already used the default. A chat on the default is still easy to tell: it has no **Set as default** row.

## 0.9.3

- `sessionModel`: the default reads like the composer's model button ("Claude Opus 5.5 high", no dot), so the usual name fits the menu's fixed width next to **Default model**. A longer one still ends in an ellipsis, and hovering shows it in full.

## 0.9.2

- `sessionModel`: the default's row in the model menu is labelled **Default model** (默认模型). Plain "Default" sat right under the Effort row, whose value is also often "Default", and read like an effort.

## 0.9.1

- `sessionModel`: the current default has its own **Default** row in the model menu, and **Set as default** is a separate row below it that shows only when the chat uses another model or effort. With both on one row, the default's name next to "Set as default" read as the model about to be set.

## 0.9.0

- `sessionModel`: the model menu has a Set as default row. It makes the chat's model and reasoning effort the default for new sessions and shows the current default; a pick in the menu still changes only its own chat. The default is saved in the profile's `agent-default-model` row through DSH's settings, so it holds after a restart.

## 0.8.1

- Runs on DSH 0.4 as well as 0.2.2 and 0.3: `engines.dsh` now ends below 0.5.0. DSH 0.4 takes a file as a location on a host instead of a bare path; File download and Live HTML preview ask in the form the running DSH declares. Checked on 0.4.0-rc.1.
- File download and Live HTML preview keep the host of a file that lives on another execution host. The right-click Download of such a file stays DSH's own.
- File download: the button keeps a small distance from DSH's own open button next to it.

## 0.8.0

- File download: you can see it. The button shows the percentage from the first click, and a card in the corner shows progress, time left, cancel and retry, then whether it finished. The card is `ctx.transfers` of [@soffits/dsh-plugin-sdk](https://github.com/soffits/dsh-plugin-sdk) 0.5.0 or later, which has to be installed in the profile; without it the button and the end notice still work.
- File download: a download keeps going when you scroll away, close the preview or switch session; each of these used to stop it without a word.
- File download: about twice as fast over a long line. Four 1 MiB windows are read at once instead of one 2 MiB window after another (90 MB at 200 ms round trip and 80 Mbit/s: 10.4 s instead of 19.9 s).
- File download: a dropped connection is retried, and Retry goes on from what is already there. A file that changes on the way fails with that reason instead of being saved as a mix.
- File download: the right-click Download takes the same road, so it works above 32 MiB, where it used to fail.
- File download: iPhone and iPad save through the share sheet.

## 0.7.0

- The subagent model label (`subagentModel`) is gone: DSH 0.3 shows a subagent session's model in the composer itself, so the label showed it twice. A `subagentModel` key left in the row's config is ignored.
- `sessionModel`: the README no longer says the default model can be set on the Settings page; DSH 0.3 has no such control, so it is set in the profile's `agent-default-model` row.

## 0.6.0

- Live HTML preview: hover survives updates. With the mouse resting over the page, each new version receives a `pointermove` at the same point before it shows, so a chart's hover readout stays up while the data changes underneath; once the pointer leaves the preview, new versions get none. Only `pointermove` is replayed, never a press or click.

## 0.5.2

- Live HTML preview: scrolled down in a page whose height arrives a little after it loads (a script that renders the page, fonts, sections it opens), a new version could come to the front higher up than where you were and jump back later. A new version now comes to the front only once its scroll position has been reached, and holds it until you scroll or tap.

## 0.5.1

- Live HTML preview: no blank panel when a new version comes to the front. A frame that waited behind the one on screen could take a moment to paint once raised, and the preview showed an empty panel for about 70 ms on a large change; the old version now stays underneath for a second and shows until the new one has painted. A page without a background of its own is painted with the preview's background, as the built-in viewer shows it, so the old version never shows through it.

## 0.5.0

- Live HTML preview: the page's URL fragment carries over to each new version, as the scroll position already did. A page can keep its own view state (an open tab, an expanded row) in `location.hash`, changed with `location.replace('#…')`, and find it again after the file is rewritten, as it would after reloading the file opened directly.

## 0.4.0

- Live HTML preview: a new feature (`liveHtml`). DSH's document preview rebuilt an HTML file from scratch on every change, so a page a script rewrites every few seconds blinked and jumped back to the top each time. The new **HTML (live)** viewer, picked before the built-in one while interactive HTML previews are on, loads each new version behind the one on screen, swaps once it has painted and keeps the scroll position.

## 0.3.0

- Runs on DSH 0.3 as well as 0.2.2. DSH 0.3 checks the sign-in itself and hands each route the signed-in Peer; `connection.admit` no longer works there, so every web-tweaks and custom CSS request answered 400 and the custom CSS and phone layout fixes were not applied. The routes now take the Peer DSH passes and stay owner-only.
- Silent replies: a new feature (`silentReply`). A scheduled job that has nothing to report ends with the answer `[SILENT]`, and the Web UI showed that as a message; an assistant message that is only `[SILENT]` is now hidden.
- Custom CSS: a new built-in fix (`fixSidebarHandle`, on by default). DSH's sidebar resize handle lay over the right edge of the Workspaces scrollbar, so a drag on that part of the bar resized the sidebar; the handle's grab strip now starts 2px further right.

## 0.2.1

- Sidebar split: works again with DSH 0.2.2-rc.5, whose sidebar now scrolls the panel list and Workspaces as one column. The divider was out of sight and both lists moved together; now the divider is back, the panel list and Workspaces each scroll on their own (trackpad, mouse wheel, touch or their scrollbars), and the icon rail gets its divider again.

## 0.2.0

- File download: the card of a file the agent delivers now has its own short Download button, for every file type. It was in the preview header only, so a phone needed an extra tap and, on some files, a preview that could not open. (Published as 0.1.1 first; re-released as a minor bump because it adds a feature. The code is the same.)

## 0.1.1

- File download: the card of a file the agent delivers now has its own short Download button, for every file type. It was in the preview header only, so a phone needed an extra tap and, on some files, a preview that could not open.

## 0.1.0

- First release: dsh-custom-css, dsh-sidebar-split, dsh-file-download, dsh-subagent-model and @soffits/dsh-session-model as one plugin with one row (`web-tweaks`) and a switch per feature (`customCss`, `sidebarSplit`, `fileDownload`, `subagentModel`, `sessionModel`), all on by default. Custom CSS settings move under `customCss`; its routes, report folder and the sidebar split saved in each browser are unchanged. The browser half starts only the features that are on and follows a changed switch when the page comes back to the front.

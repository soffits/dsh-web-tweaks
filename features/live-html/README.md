# Live HTML preview (`liveHtml`)

A feature of [@soffits/dsh-web-tweaks](../../README.md), switched by `liveHtml.enabled` in the `web-tweaks` row.

The [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness) (DSH) document preview reloads an HTML file whenever it changes on disk. The built-in renderer drops the page, shows a loading line and builds a new frame, so a report or dashboard that a script rewrites every few seconds blinks on every write and jumps back to the top.

This feature registers an HTML viewer, **HTML (live)**, that DSH picks before its own for `.html` and `.htm` files:

- the new version loads in a second frame behind the one on screen, and replaces it only once it has loaded and painted, so the preview never goes blank;
- the scroll position and the page's URL fragment (`#…`) carry over to the new version, and back when you return to the tab;
- a mouse or pen resting over the page stays there: the new version gets a `pointermove` at the same point before it shows, so a chart's hover readout stays up while the data underneath changes;
- relative scripts and stylesheets next to the file are loaded as the built-in viewer loads them, and a change to one of them updates the preview too.

The page runs in the same sandbox as in the built-in viewer (`allow-scripts`, its own opaque origin). The built-in viewer stays in the preview's viewer menu.

It is offered only while DSH's interactive HTML preview is on (the Developer tools setting). With that off, DSH shows its static, script-free preview and this viewer is not registered.

## For page authors

Nothing is needed: any HTML file the preview shows gets this. A page that counts down or shows a clock can tick in its own script between writes, so the file only has to change when its data does.

A page with its own view state (an open tab, an expanded row) can keep it in the fragment: change it with `location.replace('#…')` and read `location.hash` at startup. Each new version starts with the fragment the last one had, the same way a browser keeps it when it reloads a file opened directly.

A page that shows something on hover only needs to react to `pointermove` (at `clientX`/`clientY`); after each update it receives one at the pointer's place while the pointer is over the preview, and none once it has left. Presses and clicks are never replayed.

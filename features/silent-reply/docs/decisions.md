# Decisions

## What is hidden

- The whole message row is hidden with `display: none` through a marker attribute, not just its text: an empty row would still take a gap in DSH's chat column. The turn's own tail row (time, copy, feedback) stays, since it belongs to the turn and not to the message.
- A message counts as silent only when its trimmed text is exactly `[SILENT]`. This is the convention the job runner uses (`exactly [SILENT] sends nothing`), and the same test on the Web side means a normal message that mentions the word is never touched.
- Hidden, not replaced by a "no message" note: the turn already shows the work and the time, and a note for every quiet run would be the same noise in another form.

## How it finds messages

- By DSH's `data-chat-flow-kind="assistant-step"` marker on the chat rows, which DSH's own stylesheet relies on, not by its hashed class names. When the markers go, the feature does nothing.
- One observer on the page, notified of added nodes and text changes; only the rows a change touched are read again, once per frame. A streaming reply is read once per frame, a long chat is not scanned again for every change.
- The marker is a plain attribute DSH does not manage, so DSH's re-renders leave it alone, and a row DSH replaces is read again as an added node. Nothing is kept anywhere: on dispose the markers and the style are removed.

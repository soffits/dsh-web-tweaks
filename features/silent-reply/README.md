# Silent replies (`silentReply`)

A feature of [@soffits/dsh-web-tweaks](../../README.md), switched by `silentReply.enabled` in the `web-tweaks` row.

A scheduled job that has nothing to report can end with the answer `[SILENT]`, which the job runner takes as "send no message". The Web UI knows nothing about that convention, so the session shows `[SILENT]` as an ordinary assistant message. This feature hides such a message.

- A message is hidden only when its whole text is `[SILENT]` (spaces around it are ignored). `[SILENT]` inside a longer message, or in a code block, stays as it is.
- The turn keeps its other rows: the work the agent did, its "done" line, the time and the copy and feedback buttons.
- It hides a message as it appears, including one that is streaming in, and shows nothing of it again after a reload. Turning the switch off brings the messages back without a reload.

## Limits

- The feature finds a message by DSH's own markers on the chat rows (`data-chat-flow-kind="assistant-step"`), the same ones DSH's stylesheet uses. If an update renames them, nothing is hidden and `[SILENT]` shows as before.
- Only the Web UI is touched. What a job runner or a chat bridge sends to other apps is up to them.

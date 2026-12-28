# Session-scoped model picks (`sessionModel`)

A feature of [@soffits/dsh-web-tweaks](../../README.md), switched by `sessionModel.enabled` in the `web-tweaks` row. Its history before the merge is in the archived [soffits/dsh-session-model](https://github.com/soffits/dsh-session-model) repository.

A [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness) plugin that keeps a model picked in a session in that session.

Out of the box, every pick in the Web UI's model picker is also saved as the default for new sessions (`agentDefaultModel.saveSelection` rewrites the `agent-default-model` row of the profile). Switching one chat to a smaller model for a quick job then quietly moves every session opened afterwards to that model too.

With this plugin loaded, the picker changes only the session it is in. The default for new sessions is whatever the profile's `agent-default-model` row says.

The model menu shows the current default in its **Default model** row. When the chat uses another model or effort, a **Set as default** row appears below it. To change it, open the menu in a chat that uses the model and effort you want and choose **Set as default**. The choice is saved in the profile's `agent-default-model` row, so it holds after a restart.

## How it works

The plugin waits for the `agentDefaultModel` service and replaces its `saveSelection` with a function that stores nothing, the same thing the service already does when no configuration editor is mounted. Unloading the plugin puts the original method back. If the default-model plugin reloads, this plugin reloads with it and covers the new instance.

The Set as default row is a contribution to the composer model menu (`conversation.input.model.options`). It writes provider, model and reasoning effort in one change through DSH's own settings form for the `agent-default-model` entry, the same path every settings page uses: DSH's configuration editor updates the profile patch and the new default applies to sessions created afterwards. The row appears only when DSH serves that settings entry and the profile can be written. Writing replaces the row's `config` block in the patch, so a comment inside that block is lost; comments above the row stay. The `/model` command has no place for extra rows, so the row is in the composer menu only.

This also covers the one other caller in DSH, which saves the first account model after a login when no API key is configured; set the default in the profile instead.

Upstream discussion about making this a built-in option: [deepseek-harness#13657](https://github.com/deepseek-ai/deepseek-harness/discussions/13657).

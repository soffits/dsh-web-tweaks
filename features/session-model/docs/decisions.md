# Decisions

## Setting the default
- Rows in the composer model menu (`conversation.input.model.options`) instead of a second menu or a settings page: the default is set where the model is chosen, from a chat that already runs it. A static Default model row shows the current default; a Set as default row below it appears only when the chat differs, since a value beside an action reads as the action's object.
- Written through `configForms.get('agent-default-model').mutate(...)`, DSH's own settings path to the configuration editor, rather than a Host route that calls the original `saveSelection`: no new endpoint or authorisation, one atomic write of provider, model and effort, and the form's live snapshot is also what the row shows as the current default.
- The row is registered through `configForms.whileServed`, so a DSH that serves no `agent-default-model` settings entry shows nothing.
- An unset reasoning effort counts as the model's advertised default effort when comparing the chat with the default, the same rule the menu uses for its effort caption; the write stores exactly what the chat has.
- Subagent sessions get no row: their pick belongs to the child.
- `/model` is a command popup without an extension slot, so it has no row.

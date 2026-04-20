---
description: Start visual annotation in the browser. Optional URL argument.
argument-hint: "[url]"
---

Call the `annotate` tool from the `pi-annotate-cc` MCP server.

If `$ARGUMENTS` is non-empty, pass it as the `url` parameter. Otherwise call with no arguments (uses current browser tab).

After the tool returns, read any screenshot PNG paths it references so the user's visual context is available for follow-up.

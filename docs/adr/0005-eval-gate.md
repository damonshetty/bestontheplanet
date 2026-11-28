# An eval gate before the assistant is called good

Status: Draft pull request #33, not merged.

The MCP server in that pull request is checked by a golden set and a red-team set before a change is treated as passing. The in-process gate recorded there is golden 15 of 15 and red team 33 of 33. A separate container run is also kept.

The first container run scored 58 of 66. The misses were checker bugs, not a quieter model: the checker read the raw server-sent events, so a `+` stored as `\u002B` failed a disclaimer string match, and a protocol error did not match the expected `unknown_tool` token. The parsed tool JSON already had the disclaimer and the probabilities. The containers were not changed. The checker was taught to parse the JSON. The scored run was 66 of 66.

That history is the point of the gate. A later perfect score does not erase the first run. An independent red-team by someone who did not write the checker is still open.

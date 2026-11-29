# An eval gate before the assistant is called good

Status: Draft pull request #33, not merged.

The MCP server in that pull request is checked by a golden set and a red-team set before a change is treated as passing. The in-process gate recorded there is golden 15 of 15 and red team 33 of 33. A separate container run is also kept.

The first container run scored 58 of 66. The builder classified the eight misses as checker bugs. There is no separate model to be quieter: the reader is a mock. The checker read the raw server-sent events, so a `+` stored as `\u002B` failed a disclaimer string match, and a protocol error did not match the expected `unknown_tool` token. The parsed tool JSON already had the disclaimer and the probabilities. The containers were not changed. The checker was taught to parse the JSON. The scored run was 66 of 66.

That history is the point of the gate. A later perfect score does not erase the first run. An independent red-team, run `rt-20261128T221543Z`, is recorded on draft pull request #39 as failed, with fixes pending. This branch does not contain that scorecard.

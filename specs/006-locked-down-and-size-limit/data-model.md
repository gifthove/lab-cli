# Data Model: Accept Locked Down and Set an Honest Size Limit

Nothing is stored.

## NetworkDefault

What sbx does with a host that no rule for one sandbox mentions. It replaces the preset name among the facts about the machine.

| Value | When | `network preset` check |
|---|---|---|
| `open` | A machine-wide rule allows almost any host, whatever else is there | FAIL |
| `deny` | Otherwise, if an active machine-wide rule denies TCP connections to `**` | OK |
| unknown (`null`) | Otherwise, or if the rules cannot be read | FAIL |

## SizeLimit

| Part | Counted | Limit in lines |
|---|---|---|
| Code | Every `.js` file in `bin` and `src`, with comments and blank lines | 1,400 |
| README | `README.md` | 500 |

Tests, specifications and `speckit/files` do not count.

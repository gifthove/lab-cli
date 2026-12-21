# Contract: Configuration

`lab.config.json` sits at the root of the lab-cli repository. It is found relative to the tool, not the
current folder, and is validated before every command.

```json
{
  "allowedHosts": ["api.anthropic.com", "claude.ai"],
  "agent": "claude"
}
```

The hosts above are an example. The platform team owns the real list.

| Setting | Environment variable | Rules |
|---|---|---|
| `allowedHosts` | `LAB_ALLOWED_HOSTS`, comma-separated | At least one; no duplicates |
| `agent` | `LAB_AGENT` | Lowercase letters, digits and hyphens; starts with a letter |

- A host is a host name, optionally with a leading `*.` and a trailing `:port`. URLs and bare
  wildcards such as `**` are invalid.
- An override replaces the file's value entirely and follows the same rules. It may name hosts that
  are not in the file.
- An environment variable that is set but empty is invalid.
- The file must be present and valid even when both settings are overridden.
- Unknown settings are invalid, so spelling mistakes are caught.
- Invalid configuration exits with code 2, naming the setting and a one-line fix.

# Curtis' Plugin Marketplace

A Claude Code plugin marketplace.

## Install

Add the marketplace, then install a plugin from it:

```
/plugin marketplace add <owner>/plugin-marketplace
/plugin install <plugin-name>@curtis-plugin-marketplace
```

To test a local checkout, pass the directory path instead:

```
/plugin marketplace add ./path/to/plugin-marketplace
```

## Layout

```
.claude-plugin/marketplace.json   Marketplace catalogue
plugins/<plugin-name>/            One directory per plugin
  .claude-plugin/plugin.json      Plugin manifest
  skills/, commands/, agents/, hooks/, .mcp.json
```

## Adding a plugin

1. Create `plugins/<plugin-name>/.claude-plugin/plugin.json` with at least a `name`.
2. Add the plugin's components (skills, commands, agents, hooks, MCP servers).
3. Add an entry to `plugins` in `.claude-plugin/marketplace.json`:

   ```json
   {
     "name": "<plugin-name>",
     "source": "./plugins/<plugin-name>",
     "description": "What the plugin does."
   }
   ```

4. Run `claude plugin validate .` to check the marketplace.

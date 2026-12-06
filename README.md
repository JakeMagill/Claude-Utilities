# Jake's Plugin Marketplace

My personal Claude Code plugin marketplace.

## Install

Add the marketplace, then install the plugins you want:

```
/plugin marketplace add JakeMagill/plugin-marketplace
/plugin install message-bubbles@curtis-plugin-marketplace
/plugin install readable-replies@curtis-plugin-marketplace
/plugin install loop-runner@curtis-plugin-marketplace
```

| | Plugin | What it does |
| :---: | --- | --- |
| <img src="plugins/message-bubbles/.claude-plugin/icon.png" width="48" alt="message-bubbles icon"> | [message-bubbles](plugins/message-bubbles) | Draws your own prompts as right-aligned bubbles with a "You" label. |
| <img src="plugins/readable-replies/.claude-plugin/icon.png" width="48" alt="readable-replies icon"> | [readable-replies](plugins/readable-replies) | Draws headings, tables, code blocks, callouts and list labels in Claude's replies with colour, weight and aligned columns. Adds a Copy button to code blocks and a `/readable` command for settings. |
| <img src="plugins/loop-runner/.claude-plugin/icon.png" width="48" alt="loop-runner icon"> | [loop-runner](plugins/loop-runner) | A **Loops** pane: define repeatable agent loops in `.claude/loops/*.md`, then start, watch and stop them against the current project. |

To test a local checkout, pass the directory path instead:

```
/plugin marketplace add ./path/to/plugin-marketplace
```

## Layout

```
.claude-plugin/marketplace.json   Marketplace catalogue
plugins/<plugin-name>/            One directory per plugin
  .claude-plugin/plugin.json      Plugin manifest
  .claude-plugin/icon.png         Plugin icon, 512 x 512
  hooks/hooks.json                Lists the hooks modules to load
  hooks/register.tsx              Hooks module that draws the rows
  tests/                          Tests run by `claude plugin test`
  README.md                       What the plugin draws and its settings
```

## Adding a plugin

1. Create `plugins/<plugin-name>/.claude-plugin/plugin.json` with a `name`, `version` and `description`.
2. Add `icon.png` next to the manifest.
3. Add the hooks module and list it in `hooks/hooks.json`.
4. Add an entry to `plugins` in `.claude-plugin/marketplace.json`:

   ```json
   {
     "name": "<plugin-name>",
     "description": "What the plugin does.",
     "source": "./plugins/<plugin-name>",
     "category": "productivity"
   }
   ```

5. Add a row for the plugin to the table in the Install section of this file.
6. Check the marketplace and the plugin:

   ```
   claude plugin validate .
   claude plugin validate plugins/<plugin-name>
   claude plugin test plugins/<plugin-name>
   ```

## Licence

MIT. See [LICENSE](LICENSE).

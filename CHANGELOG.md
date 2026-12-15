# Changelog

## Unreleased

- **Breaking:** renamed to **DTJson Editor**. The extension id is now `duytc.dtjson-editor`, and commands, settings and the editor id moved from `jsonEditor.*` to `dtjsonEditor.*`. Uninstall the old `duytc.vscode-json-editor`, and move any `jsonEditor.*` settings or custom keybindings to the new names.
- The compare pane is hidden by default; each editor tab remembers whether it is open.
- New command **DTJson Editor: Toggle Compare** with the shortcut `Ctrl+Cmd+C` (macOS) / `Ctrl+Alt+C` (Windows, Linux).
- Commands for every other toolbar action and for the view mode, so each can get its own shortcut: Expand All, Collapse All, Copy JSON, Search, Refresh, Show Text View, Show Tree View (no default keys).

## 0.1.0

First release.

- Custom editor for `.json` files, opened from the Command Palette, the Explorer context menu or *Reopen Editor With…*. The built-in JSON editor stays the default.
- Editor pane with a `text | tree` switch; both views stay in sync with the original `TextDocument`.
- Compare pane: side-by-side text diff between the document and pasted, typed or loaded JSON.
- Toolbar: Format, Minify, Validate, Expand All, Collapse All, Copy JSON, Search, Refresh.
- Status bar: validity, object/array/property/item counts, line count, saved state.
- Native save, undo/redo, dirty state, Save As; external changes are picked up.
- Invalid JSON is never rewritten; the tree freezes on the last valid value.
- Follows light, dark and high-contrast themes. No network access, no CDN.

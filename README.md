# JSON Editor for VS Code

Edit `.json` files as a **tree** or as **text**, and **compare** them with another JSON side by side, without leaving VS Code.

The editor works directly on the file's VS Code document. Save, Undo/Redo, the dirty indicator, Save As and Revert behave exactly as in the normal text editor. Everything runs locally: no server, no CDN, no network access.

## Features

- **Two ways to edit, one document.** A `text | tree` switch at the top of the editor pane changes the view. Both views stay synchronized with the file, and switching keeps the cursor, scroll position and expanded nodes.
- **Compare.** The right-hand pane shows a side-by-side diff between the document (left, read-only, always up to date) and any JSON you paste, type or load with **Open File…** (right, editable, never saved anywhere). Use ↑ / ↓ to jump between differences.
- **Tools.** Format, Minify, Validate, Expand All, Collapse All, Copy JSON, Search and Refresh.
- **Status bar.** Shows whether the JSON is valid, object/array/property/item counts, line count, and Modified/Saved state.
- **Safe with invalid JSON.** Text you type is written to the document exactly as typed, even while it is invalid. The error and its position are shown, and the tree freezes (read-only) on the last valid value until the text is valid again.
- **Theme aware.** Follows light, dark and high-contrast themes.
- **Large files.** Files over 10 MB open with a warning; changes are then synchronized after a longer pause.

## Installation

The extension is distributed as a `.vsix` file (for example `vscode-json-editor-0.1.0.vsix`).

- **From VS Code:** open the Extensions view (`Cmd+Shift+X` / `Ctrl+Shift+X`), click the `…` menu, choose **Install from VSIX…** and select the file.
- **From a terminal:**

  ```sh
  code --install-extension vscode-json-editor-0.1.0.vsix
  ```

Requires VS Code 1.90 or newer. To remove the extension, uninstall it from the Extensions view.

## Usage

### Opening a file

The built-in JSON text editor stays the default. Open the JSON Editor in any of these ways:

- **Explorer:** right-click one or more `.json` files and choose **Open JSON Editor**.
- **Command Palette:** with a `.json` file active, run **JSON Editor: Open JSON Editor**.
- **Reopen Editor With…:** from the editor tab's context menu, choose **JSON Editor**.

### Editor pane (left)

- Click **text** or **tree** to change how the document is shown. The initial view is set by `jsonEditor.defaultMode`. After that, the editor remembers your choice for that tab.
- In **tree** mode you can edit keys and values, add, remove and reorder items, and use the tree's context menu.
- In **text** mode you edit the JSON source. Syntax errors are underlined, and the error banner shows the message with its line and column.

### Compare pane (right)

- Toggle it with the **Compare** button at the right of the toolbar.
- Paste or type JSON on the right side, or click **Open File…** to load a file.
- **Format** reformats the compare side using the configured indentation. **Clear** empties it.
- The difference count is shown in the pane header. The diff compares text, so format both sides the same way (for example with **Format**) to compare content rather than layout.
- Undo/Redo inside the compare side only affect the compare side.

### Toolbar

| Button | Action |
| --- | --- |
| Format | Pretty-print the document with `jsonEditor.indentation` spaces (one undo step) |
| Minify | Remove all whitespace from the document (one undo step) |
| Validate | Check the document; on an error, the cursor jumps to it |
| Expand All / Collapse All | Expand or collapse the tree (tree mode) |
| Copy JSON | Copy the whole document to the clipboard |
| Search | Search the current view |
| Refresh | Re-render the editor from the document |
| Compare | Show or hide the compare pane |

Format, Minify and Validate are also available in the Command Palette (**JSON Editor: …**) while a JSON Editor is active. Format and Minify refuse invalid JSON and leave the text untouched.

### Keyboard shortcuts

| Shortcut (macOS / Windows, Linux) | Action |
| --- | --- |
| `Cmd+S` / `Ctrl+S` | Save |
| `Cmd+Z` / `Ctrl+Z` | Undo |
| `Cmd+Shift+Z` / `Ctrl+Y`, `Ctrl+Shift+Z` | Redo |
| `Cmd+Shift+F` / `Ctrl+Shift+F` | Format JSON |
| `Cmd+Shift+M` / `Ctrl+Shift+M` | Minify JSON |
| `Cmd+F` / `Ctrl+F` | Search in the focused view |

Format and Minify shortcuts only apply while a JSON Editor tab is active. Elsewhere, VS Code's own bindings (Search in Files, Problems) are unchanged.

## Settings

| Setting | Default | Description |
| --- | --- | --- |
| `jsonEditor.indentation` | `2` | Spaces used by Format and by edits made in the tree (0–8) |
| `jsonEditor.syncDebounce` | `300` | Delay in ms before text edits are written to the document (0–2000) |
| `jsonEditor.showStatusBar` | `true` | Show the status bar at the bottom of the editor |
| `jsonEditor.defaultMode` | `tree` | View shown when a JSON Editor opens: `tree` or `text` |
| `jsonEditor.autoExpandTree` | `false` | Expand the tree on open, down to `maxAutoExpandDepth` levels |
| `jsonEditor.maxAutoExpandDepth` | `2` | Depth used by `autoExpandTree` (1–20) |

## Known limitations

- Values are parsed with JavaScript's `JSON.parse`. Integers beyond ±2^53 lose precision in the tree, and duplicate keys keep only the last value. The text view always shows the file as written.
- Only strict JSON in `*.json` files is supported: comments and trailing commas are reported as errors, and `.jsonc` files are not offered.
- Files of several MB take a moment to open (about 1 s for 6 MB, 2 s for 16 MB), and very large documents make tree editing slower.
- The compare text is kept when the tab is hidden only up to 1 MB.
- The diff is textual, not structural: key order and formatting differences count as differences.

## Development

Requirements: Node.js 20.12 or newer and npm.

```sh
npm install
npm run build            # development build to dist/
npm run watch            # rebuild on change
npm test                 # typecheck + unit tests (Vitest) + integration tests (VS Code)
npm run package          # production build + vscode-json-editor-<version>.vsix
```

Press `F5` in VS Code (**Run Extension**) to start an Extension Development Host with the test fixtures workspace.

Architecture in short: `src/` is the extension host (custom text editor provider, document writes, message validation, JSON services). `webview/` is the UI (vanilla-jsoneditor for tree and text, CodeMirror merge view for compare), bundled by esbuild. The `TextDocument` is the single source of truth. The webview sends whole-text snapshots, which the host applies as minimal `WorkspaceEdit`s. See `VS-Code-JSON-Editor-Extension.md` for the full specification.

## License

[MIT](LICENSE)

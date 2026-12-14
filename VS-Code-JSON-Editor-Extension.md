# VS Code JSON Editor Extension
## Technical Specification & Implementation Plan

**Project:** VSCode JSON Editor  
**Type:** Visual Studio Code Extension  
**Language:** TypeScript  
**Architecture:** Custom Text Editor + Webview  
**UI:** Split View (Tree View + Text View)  
**Status:** Ready for implementation

---

# 1. Project Overview

## 1.1. Objective

Build a Visual Studio Code extension inspired by [JSON Editor Online](https://jsoneditoronline.org/).

The extension allows developers to open, view, format, validate, and edit JSON files directly inside VS Code.

The primary goal is to provide an integrated JSON editing experience without requiring developers to open an external website.

## 1.2. Main Requirements

- Create a new VS Code extension from scratch.
- Use TypeScript.
- Reuse an existing JSON Editor library.
- Provide a split-screen editing interface.
- Support bidirectional synchronization between Tree View and Code View.
- Edit the original JSON file directly.
- Support standard VS Code Save, Undo, and Redo workflows.
- Work offline without an external server.
- Preserve JSON data types and structure.

## 1.3. Opening Methods

Support both methods:

**Method A – Command Palette**

Command:

`JSON Editor: Open JSON Editor`

The extension opens the currently active JSON file using the custom editor.

**Method B – File Context Menu**

Add an action to the Explorer context menu:

`Open with JSON Editor`

The original VS Code JSON editor must remain available.

Do not automatically replace the default editor for every `.json` file.

---

# 2. Technology Stack

| Component | Technology |
|---|---|
| Extension runtime | VS Code Extension API |
| Language | TypeScript |
| UI | HTML, CSS, TypeScript |
| Custom editor | CustomTextEditorProvider |
| JSON Tree Editor | svelte-jsoneditor |
| Text Editor | svelte-jsoneditor Text Mode (CodeMirror) |
| JSON parsing | Native JSON.parse |
| JSON serialization | Native JSON.stringify |
| Build | esbuild or Vite |
| Testing | Vitest |
| Extension testing | @vscode/test-electron |

## 2.1. JSON Editor Library

Use:

https://github.com/josdejong/svelte-jsoneditor

NPM package:

`svelte-jsoneditor`

Reasons:

- Official successor to the original JSONEditor.
- Supports Tree, Text, and Table modes.
- Supports editing JSON structures.
- Supports JSON validation.
- Supports undo and redo.
- Supports large JSON documents.
- Supports invalid JSON text while editing.
- Uses CodeMirror for text editing.

Important:

Do not use the old `jsoneditor` package unless a specific compatibility issue makes it necessary.

Before implementation, inspect the current package version, API, peer dependencies, and bundling requirements.

Use a locally bundled dependency. Do not load scripts or styles from a CDN.

## 2.2. VS Code API

Use:

- `vscode.window.registerCustomEditorProvider`
- `vscode.CustomTextEditorProvider`
- `vscode.workspace.applyEdit`
- `vscode.workspace.onDidChangeTextDocument`
- `vscode.commands.registerCommand`
- `vscode.window.showTextDocument` only when needed for normal editor fallback.

Reference:

https://code.visualstudio.com/api/extension-guides/custom-editors

---

# 3. Architecture

## 3.1. High-Level Architecture

```text
VS Code
   |
   +-- Extension Host
   |      |
   |      +-- extension.ts
   |      |
   |      +-- Commands
   |      |     +-- openJsonEditor
   |      |
   |      +-- JsonCustomEditorProvider
   |      |
   |      +-- DocumentManager
   |      |
   |      +-- MessageHandler
   |
   +-- Webview
          |
          +-- Application
          |
          +-- Toolbar
          |
          +-- Split Layout
          |     |
          |     +-- Tree Editor
          |     |
          |     +-- Text Editor
          |
          +-- Sync Manager
          |
          +-- Status Bar
```

## 3.2. Data Flow

The original VS Code TextDocument must be the single source of truth.

```text
                TextDocument
                     |
                     |
                Extension Host
                     |
                  Webview
                     |
          +----------+----------+
          |                     |
       Tree View             Code View
          |                     |
          +----------+----------+
                     |
                User changes
                     |
                Sync Manager
                     |
                Extension Host
                     |
              WorkspaceEdit
                     |
                TextDocument
```

### Critical Rules

1. Do not maintain separate permanent JSON documents for Tree and Code editors.
2. Do not write directly to the filesystem.
3. All persisted edits must go through VS Code WorkspaceEdit.
4. External changes must be synchronized back into the Webview.
5. Prevent synchronization loops.
6. Invalid JSON must not crash or destroy the current editor state.

## 3.3. Split View Design

Default layout:

```text
+-------------------------------------------------------------+
| JSON Editor                    [Format] [Minify] [Validate]  |
+-----------------------------+-------------------------------+
| TREE VIEW                    | CODE VIEW                     |
|                              |                               |
| ▼ root                       | {                             |
|   ▼ user                     |   "user": {                   |
|     name: "John"             |     "name": "John",           |
|     age: 25                  |     "age": 25                 |
|     active: true             |     "active": true            |
|   ▼ settings                 |   },                          |
|     theme: "dark"            |   "settings": {               |
|     language: "en"           |     "theme": "dark",          |
|                              |     "language": "en"          |
|                              |   }                           |
|                              | }                             |
+-----------------------------+-------------------------------+
| Valid JSON | 2 Objects | 2 Arrays | 15 Lines | Saved         |
+-------------------------------------------------------------+
```

Requirements:

- Default split ratio: 50/50.
- Allow resizing the divider.
- Both panels must have independent scrolling.
- Both panels must fill the available Webview area.
- Support VS Code light and dark themes.
- Responsive behavior when the editor width is small.
- Keep toolbar and status bar visible.

---

# 4. Feature Specification

## Phase 1 – MVP

### 4.1. Open JSON Editor

Implement:

- Command Palette integration.
- Explorer context menu integration.
- Open the currently selected `.json` file.
- Open the selected file in the custom editor.
- Preserve the default VS Code editor option.
- Support multiple JSON files simultaneously.

Command identifier:

`jsonEditor.open`

Custom editor identifier:

`jsonEditor.editor`

### 4.2. Tree View

Use svelte-jsoneditor in Tree mode.

Features:

- Expand and collapse Object nodes.
- Expand and collapse Array nodes.
- Edit key names.
- Edit values.
- Add new properties.
- Delete properties.
- Add and remove Array elements.
- Drag and drop/reorder where supported by the library.
- Display data types.
- Display Object and Array child counts.
- Search keys and values.
- Copy values.

All changes must synchronize with Code View.

### 4.3. Code View

Use svelte-jsoneditor in Text mode.

Features:

- Syntax highlighting.
- Line numbers if supported by the editor configuration.
- JSON formatting.
- Code editing.
- Automatic synchronization with Tree View.
- Display parsing errors.
- Preserve invalid JSON while the user is typing.
- Support standard keyboard editing.

### 4.4. Bidirectional Synchronization

This is the most important feature.

**Scenario A – Tree to Code**

1. User changes a value in Tree View.
2. Tree Editor emits an onChange event.
3. Sync Manager receives the new JSON content.
4. Serialize JSON into formatted text.
5. Update Code View.
6. Notify Extension Host.
7. Extension Host updates TextDocument.
8. File becomes dirty in VS Code.

**Scenario B – Code to Tree**

1. User changes JSON text in Code View.
2. Text Editor emits an onChange event.
3. Sync Manager receives the new content.
4. Check whether the JSON is valid.
5. If valid, update Tree View.
6. Notify Extension Host.
7. Extension Host updates TextDocument.
8. File becomes dirty in VS Code.

**Scenario C – Invalid JSON**

Example:

```json
{
  "name": "John",
  "age":
}
```

Expected behavior:

- Keep the user's text unchanged.
- Display a parsing error.
- Do not update Tree View with invalid content.
- Keep the last valid Tree View state visible.
- Disable operations that require valid JSON.
- Allow the user to continue editing.
- Synchronize Tree View again when JSON becomes valid.

Never replace invalid user input with the last valid JSON.

### 4.5. Toolbar

Create a toolbar above both panels.

Required buttons:

| Button | Action |
|---|---|
| Format | Beautify JSON |
| Minify | Compact JSON |
| Validate | Validate current JSON |
| Expand All | Expand all Tree nodes |
| Collapse All | Collapse all Tree nodes |
| Copy JSON | Copy complete JSON |
| Search | Focus JSON search |
| Refresh | Reload editor from current document |

Format behavior:

- Use configurable indentation.
- Default indentation: 2 spaces.
- Preserve JSON data types.
- Format the entire document.
- Update both views.
- Save through TextDocument synchronization, not direct filesystem writes.

Minify behavior:

Use compact JSON serialization without unnecessary whitespace.

### 4.6. Status Bar

Display:

- JSON validity.
- Number of Objects.
- Number of Arrays.
- Total properties/items.
- Current line count.
- Dirty/Saved state.

Example:

`Valid JSON | Objects: 3 | Arrays: 2 | Lines: 25 | Modified`

---

# 5. Synchronization Design

## 5.1. Message Protocol

All Webview-to-extension communication must use a typed message protocol.

Example:

```typescript
type WebviewMessage =
  | {
      type: 'documentChanged';
      editId: string;
      text: string;
    }
  | {
      type: 'ready';
    }
  | {
      type: 'format';
    }
  | {
      type: 'minify';
    }
  | {
      type: 'validate';
    };
```

Extension-to-Webview:

```typescript
type ExtensionMessage =
  | {
      type: 'updateDocument';
      text: string;
      version: number;
      editId?: string;
    }
  | {
      type: 'validationResult';
      valid: boolean;
      error?: string;
    }
  | {
      type: 'documentSaved';
    };
```

Adapt these types as implementation requires.

## 5.2. Synchronization Rules

Implement:

- Debounce text changes (approximately 300 ms).
- Track document versions.
- Track edit IDs.
- Ignore acknowledgements for changes already processed.
- Prevent update loops.
- Avoid resetting CodeMirror selection and cursor on every document update.
- Avoid resetting Tree expansion state unnecessarily.
- Handle multiple Webviews associated with the same TextDocument.
- Handle external file changes.
- Handle Undo and Redo from VS Code.

## 5.3. TextDocument Updates

Use:

`vscode.workspace.applyEdit`

The extension must update the TextDocument through a WorkspaceEdit.

For MVP, replacing the document content is acceptable, but implement it carefully.

Before applying an edit:

- Verify the document is still open.
- Check the current document version.
- Avoid applying stale updates.
- Avoid unnecessary writes when content has not changed.

Use `workspace.onDidChangeTextDocument` to propagate changes back to Webviews.

Do not create an infinite update loop.

---

# 6. Invalid JSON Handling

Invalid JSON is a core requirement, not an edge case.

The Code View must allow temporary invalid JSON while editing.

Implement a dedicated validation service.

Example error:

```text
Invalid JSON

Unexpected token at line 4, column 10.
```

Requirements:

- Preserve original invalid text.
- Display a readable error message.
- Show line and column when available.
- Highlight the relevant position if supported.
- Keep Tree View on the latest valid document.
- Disable Format and Minify when the current text is invalid.
- Do not automatically overwrite the invalid document.
- Restore synchronization after the text becomes valid.

---

# 7. Project Structure

Use a modular structure.

```text
vscode-json-editor/
│
├── .vscode/
│   ├── launch.json
│   └── tasks.json
│
├── src/
│   │
│   ├── extension.ts
│   │
│   ├── commands/
│   │   ├── openJsonEditor.ts
│   │   └── registerCommands.ts
│   │
│   ├── providers/
│   │   └── JsonCustomEditorProvider.ts
│   │
│   ├── managers/
│   │   ├── DocumentManager.ts
│   │   └── WebviewManager.ts
│   │
│   ├── services/
│   │   ├── JsonParser.ts
│   │   ├── JsonFormatter.ts
│   │   ├── JsonValidator.ts
│   │   └── MessageHandler.ts
│   │
│   ├── types/
│   │   ├── JsonTypes.ts
│   │   └── MessageTypes.ts
│   │
│   └── utils/
│       ├── debounce.ts
│       ├── nonce.ts
│       └── html.ts
│
├── webview/
│   ├── src/
│   │   ├── main.ts
│   │   ├── App.svelte
│   │   │
│   │   ├── components/
│   │   │   ├── Toolbar.svelte
│   │   │   ├── SplitEditor.svelte
│   │   │   ├── TreePanel.svelte
│   │   │   ├── CodePanel.svelte
│   │   │   ├── ErrorPanel.svelte
│   │   │   └── StatusBar.svelte
│   │   │
│   │   ├── stores/
│   │   │   └── editorStore.ts
│   │   │
│   │   ├── services/
│   │   │   ├── SyncManager.ts
│   │   │   ├── JsonEditorService.ts
│   │   │   └── VsCodeBridge.ts
│   │   │
│   │   └── styles/
│   │       ├── global.css
│   │       ├── layout.css
│   │       └── theme.css
│   │
│   └── index.html
│
├── tests/
│   ├── unit/
│   │   ├── JsonParser.test.ts
│   │   ├── JsonFormatter.test.ts
│   │   └── JsonValidator.test.ts
│   │
│   └── integration/
│       ├── customEditor.test.ts
│       └── synchronization.test.ts
│
├── resources/
│   └── icon.png
│
├── package.json
├── tsconfig.json
├── esbuild.js
├── .gitignore
├── README.md
└── LICENSE
```

You may adjust the structure if the selected build setup requires it, but preserve separation between Extension Host and Webview responsibilities.

---

# 8. VS Code Configuration

## 8.1. package.json Contributions

Register the custom editor and commands.

Expected configuration concept:

```json
{
  "contributes": {
    "commands": [
      {
        "command": "jsonEditor.open",
        "title": "JSON Editor: Open JSON Editor"
      }
    ],
    "customEditors": [
      {
        "viewType": "jsonEditor.editor",
        "displayName": "JSON Editor",
        "selector": [
          {
            "filenamePattern": "*.json"
          }
        ],
        "priority": "option"
      }
    ],
    "menus": {
      "explorer/context": [
        {
          "command": "jsonEditor.open",
          "when": "resourceExtname == .json",
          "group": "navigation"
        }
      ]
    }
  }
}
```

This is a configuration reference, not necessarily the complete package.json.

Important:

- Use `priority: "option"` so the default editor remains available.
- Verify the correct `vscode` contribution-point syntax.
- Ensure the command can open a file URI passed from the Explorer context menu.
- Ensure the command can also use the active editor document URI.

## 8.2. Open Command

Expected behavior:

```text
JSON Editor: Open JSON Editor
        |
        v
Get selected/active JSON URI
        |
        v
Validate file extension
        |
        v
Open custom editor
        |
        v
Initialize Webview
        |
        v
Load TextDocument content
```

Use VS Code's `vscode.openWith` command with the custom editor identifier where appropriate.

---

# 9. UI/UX Requirements

## 9.1. Visual Design

Use JSON Editor Online as the primary visual reference.

Design requirements:

- Clean developer-oriented interface.
- Minimal toolbar.
- Clear panel separation.
- Readable typography.
- Compact tree rows.
- Consistent spacing.
- No unnecessary animations.
- No external website branding.

## 9.2. Theme Integration

Use VS Code theme variables.

Examples:

```css
--vscode-editor-background
--vscode-editor-foreground
--vscode-editorWidget-background
--vscode-sideBar-background
--vscode-panel-border
--vscode-focusBorder
--vscode-descriptionForeground
```

Support:

- Dark theme.
- Light theme.
- High contrast theme where possible.

Do not hardcode a dark-only color palette.

## 9.3. Keyboard Shortcuts

Initial shortcuts:

| Shortcut | Action |
|---|---|
| Cmd/Ctrl + S | Save document using VS Code |
| Cmd/Ctrl + F | Focus search |
| Cmd/Ctrl + Shift + F | Format JSON |
| Cmd/Ctrl + Shift + M | Minify JSON |

Use platform-aware keybindings and avoid conflicting with existing VS Code shortcuts.

---

# 10. Settings

Register the following extension settings:

| Setting | Default | Description |
|---|---|---|
| `jsonEditor.indentation` | 2 | Number of spaces |
| `jsonEditor.defaultLayout` | split | Initial layout |
| `jsonEditor.syncDebounce` | 300 | Synchronization delay in ms |
| `jsonEditor.showStatusBar` | true | Display status bar |
| `jsonEditor.autoExpandTree` | false | Automatically expand tree |
| `jsonEditor.maxAutoExpandDepth` | 2 | Initial expansion depth |

The MVP must support indentation and layout settings at minimum.

---

# 11. Performance Requirements

The extension should remain responsive for normal API response JSON files.

Initial performance targets:

- Small JSON (< 1 MB): responsive editing.
- Medium JSON (1–10 MB): avoid unnecessary full-document updates.
- Large JSON (> 10 MB): show a performance warning and avoid repeated expensive parsing.
- Avoid unnecessary Tree View re-rendering.
- Debounce synchronization.
- Dispose Webview listeners and editor instances properly.
- Do not repeatedly serialize the entire JSON document on every insignificant UI event.

These are initial engineering targets, not guaranteed performance benchmarks.

Test using realistic nested API response data.

Large JSON optimization can be improved in a later phase.

---

# 12. Security Requirements

- Use a restrictive Content Security Policy.
- Generate a unique nonce for Webview scripts.
- Use `localResourceRoots` only for required bundled assets.
- Never use remote CDN scripts.
- Do not execute arbitrary HTML from JSON values.
- Do not use `eval`.
- Validate messages received from Webview.
- Do not expose filesystem access directly to Webview.
- Do not transmit JSON data to external services.
- Keep all processing local.

---

# 13. Testing Plan

## 13.1. JSON Test Cases

Test the following JSON structures:

### Simple Object

```json
{
  "name": "John",
  "age": 25
}
```

### Nested Object

```json
{
  "user": {
    "profile": {
      "name": "John",
      "address": {
        "city": "Hanoi"
      }
    }
  }
}
```

### Array

```json
{
  "users": [
    {
      "id": 1,
      "name": "John"
    },
    {
      "id": 2,
      "name": "Jane"
    }
  ]
}
```

### Mixed Data Types

```json
{
  "string": "Hello",
  "number": 123,
  "float": 12.5,
  "boolean": true,
  "null": null,
  "array": [],
  "object": {}
}
```

### Special Characters

```json
{
  "unicode": "Tiếng Việt",
  "emoji": "😀",
  "escaped": "Line 1\nLine 2",
  "special": "A \"quoted\" value"
}
```

### Invalid JSON

```json
{
  "name": "John",
  "age":
}
```

## 13.2. Functional Testing

- Open JSON through Command Palette.
- Open JSON through Explorer context menu.
- Open multiple JSON files.
- Edit Tree View and verify Code View updates.
- Edit Code View and verify Tree View updates.
- Type invalid JSON and verify content is preserved.
- Restore valid JSON and verify synchronization resumes.
- Format JSON.
- Minify JSON.
- Validate JSON.
- Save file.
- Undo and Redo.
- Modify the file through the standard VS Code editor and verify synchronization.
- Close and reopen the editor.
- Restart VS Code and verify saved content persists.

## 13.3. Acceptance Criteria

The MVP is considered complete only when:

- [ ] Extension installs and activates successfully.
- [ ] Command Palette opens the JSON Editor.
- [ ] Explorer context menu opens the JSON Editor.
- [ ] Original VS Code JSON editor remains available.
- [ ] Tree View renders nested JSON.
- [ ] Code View renders formatted JSON.
- [ ] Tree to Code synchronization works.
- [ ] Code to Tree synchronization works.
- [ ] Invalid JSON is preserved.
- [ ] Format works.
- [ ] Minify works.
- [ ] Validate works.
- [ ] VS Code Save works.
- [ ] Undo/Redo works.
- [ ] External document changes are synchronized.
- [ ] Dark and Light themes work.
- [ ] No external server or CDN is required.

---

# 14. Implementation Roadmap

## Phase 1 – Project Initialization

Tasks:

1. Initialize VS Code extension project.
2. Configure TypeScript.
3. Configure bundler.
4. Install required dependencies.
5. Create Extension Host and Webview entry points.
6. Register custom editor.
7. Implement basic activation and command.

Deliverable:

A working extension that can open a JSON file in a custom Webview.

## Phase 2 – UI Implementation

Tasks:

1. Create application layout.
2. Create toolbar.
3. Implement Split View.
4. Integrate svelte-jsoneditor Tree Mode.
5. Integrate svelte-jsoneditor Text Mode.
6. Implement responsive layout.
7. Integrate VS Code theme variables.

Deliverable:

A visually functional two-panel JSON Editor.

## Phase 3 – Synchronization

Tasks:

1. Implement typed messaging.
2. Implement document initialization.
3. Implement Tree to Code synchronization.
4. Implement Code to Tree synchronization.
5. Implement TextDocument updates.
6. Implement external document synchronization.
7. Handle invalid JSON.
8. Prevent update loops.

Deliverable:

A fully synchronized JSON editor connected to the original file.

## Phase 4 – Core Tools

Tasks:

1. Format.
2. Minify.
3. Validate.
4. Expand All.
5. Collapse All.
6. Copy JSON.
7. Search.
8. Status Bar.

Deliverable:

A usable JSON editing tool.

## Phase 5 – Stability and Testing

Tasks:

1. Test multiple documents.
2. Test Save.
3. Test Undo/Redo.
4. Test external document modifications.
5. Test invalid JSON.
6. Test large JSON.
7. Test Dark/Light themes.
8. Fix performance and synchronization issues.

Deliverable:

An MVP ready for daily development use.

## Phase 6 – Packaging

Tasks:

1. Prepare README.
2. Add extension icon.
3. Configure version and publisher metadata.
4. Build production bundle.
5. Generate `.vsix`.
6. Test installation using VS Code.
7. Document installation and usage.

Deliverable:

An installable VS Code extension package.

---

# 15. Future Features – Phase 2 and Phase 3

Do not implement these features before the MVP is stable.

## Advanced JSON Editing

- JSONPath copy.
- Add/Delete/Duplicate nodes.
- Sort Object keys.
- Reorder Array elements.
- Search and replace.
- JSON Schema validation.
- Import/Export.
- Custom context menu.

## Developer Tools

- JSON Diff.
- Compare two JSON files.
- Highlight added, removed, and modified values.
- JSON to Swift Model.
- JSON to Codable structs.
- JSONPath Query.
- JSON transformation.

---

# 16. Instructions for Claude Code

You are implementing a production-quality VS Code extension.

Follow these rules:

### Architecture

1. Follow the architecture in this document.
2. Keep Extension Host and Webview responsibilities separate.
3. Use CustomTextEditorProvider.
4. Keep TextDocument as the single source of truth.
5. Use typed message interfaces.
6. Use modular services.
7. Avoid unnecessary dependencies.

### Implementation

1. Start by inspecting the existing repository.
2. If the repository is empty, initialize the extension.
3. Verify the current APIs of svelte-jsoneditor before integration.
4. Verify compatibility with the current stable VS Code Extension API.
5. Implement one phase at a time.
6. Do not implement future features prematurely.
7. Do not generate placeholder functionality and mark it as complete.
8. Do not skip tests for synchronization logic.
9. Keep the extension fully offline.

### Code Quality

- Use strict TypeScript.
- Avoid `any` unless absolutely necessary.
- Use clear naming conventions.
- Prefer small, focused classes and functions.
- Handle errors explicitly.
- Dispose event listeners and resources.
- Avoid duplicate synchronization logic.
- Add comments for non-obvious synchronization mechanisms.

### Progress Reporting

After each phase, provide:

1. What was implemented.
2. Files created or modified.
3. Dependencies added.
4. Commands executed.
5. Tests performed.
6. Known issues.
7. Remaining tasks.

Do not proceed to the next phase if the current phase has critical failures.

### Final Deliverables

- Complete source code.
- Working VS Code extension.
- README.md.
- Test coverage for core functionality.
- Production `.vsix` package.
- Installation instructions.
- Known limitations.

---

# 17. First Task – Start Implementation

Begin with Phase 1 only.

Before writing code:

1. Inspect the current workspace and existing files.
2. Check the installed Node.js, npm, and VS Code environment.
3. Verify the latest compatible svelte-jsoneditor package and its integration API.
4. Design the Extension Host/Webview communication interfaces.
5. Present the proposed initial implementation structure.

Then implement:

- Extension initialization.
- CustomTextEditorProvider.
- `JSON Editor: Open JSON Editor` command.
- Explorer context menu.
- Basic Webview initialization.
- Initial JSON document loading.

At the end, run the build and extension tests.

**Do not implement Phase 2 until Phase 1 is working successfully.**

The primary objective is to establish a reliable foundation before implementing the editor UI and synchronization system.
# Changelog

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

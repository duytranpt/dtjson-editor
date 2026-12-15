/** Must match `contributes.customEditors[].viewType` in package.json. */
export const EDITOR_VIEW_TYPE = 'dtjsonEditor.editor';

/** Must match `contributes.commands[].command` in package.json. */
export const COMMAND_OPEN = 'dtjsonEditor.open';

/** Commands that act on the active DTJson Editor; must match package.json. */
export const COMMAND_FORMAT = 'dtjsonEditor.format';
export const COMMAND_MINIFY = 'dtjsonEditor.minify';
export const COMMAND_VALIDATE = 'dtjsonEditor.validate';
export const COMMAND_TOGGLE_COMPARE = 'dtjsonEditor.toggleCompare';
export const COMMAND_EXPAND_ALL = 'dtjsonEditor.expandAll';
export const COMMAND_COLLAPSE_ALL = 'dtjsonEditor.collapseAll';
export const COMMAND_COPY = 'dtjsonEditor.copy';
export const COMMAND_SEARCH = 'dtjsonEditor.search';
export const COMMAND_REFRESH = 'dtjsonEditor.refresh';
export const COMMAND_SHOW_TEXT = 'dtjsonEditor.showText';
export const COMMAND_SHOW_TREE = 'dtjsonEditor.showTree';

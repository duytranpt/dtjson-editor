/** Must match `contributes.customEditors[].viewType` in package.json. */
export const EDITOR_VIEW_TYPE = 'jsonEditor.editor';

/** Must match `contributes.commands[].command` in package.json. */
export const COMMAND_OPEN = 'jsonEditor.open';

/** Commands that act on the active JSON Editor; must match package.json. */
export const COMMAND_FORMAT = 'jsonEditor.format';
export const COMMAND_MINIFY = 'jsonEditor.minify';
export const COMMAND_VALIDATE = 'jsonEditor.validate';

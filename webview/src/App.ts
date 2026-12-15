import { computeJsonStats, countLines } from '../../src/services/JsonStats';
import { describeJsonError, type JsonSyntaxError, type JsonValidationResult } from '../../src/services/JsonValidator';
import type { EditorAction, EditorMode, EditorSettings, ExtensionMessage } from '../../src/types/MessageTypes';
import { CODE_VIEW_INPUT_DELAY_MS, CodePanel } from './components/CodePanel';
import { ComparePanel } from './components/ComparePanel';
import { EditorPane } from './components/EditorPane';
import { ErrorPanel } from './components/ErrorPanel';
import { InfoBanner } from './components/InfoBanner';
import { SplitLayout } from './components/SplitLayout';
import { StatusBar } from './components/StatusBar';
import { Toolbar } from './components/Toolbar';
import { TreePanel } from './components/TreePanel';
import { installDocumentShortcuts } from './services/KeyboardShortcuts';
import { TOGGLE_COMPARE_SHORTCUT } from './platform';
import { DEFAULT_SETTINGS, LARGE_DOCUMENT_LENGTH, SyncManager, type SyncView } from './services/SyncManager';
import { MAX_PERSISTED_COMPARE_LENGTH, type VsCodeBridge } from './services/VsCodeBridge';

/**
 * Root of the webview UI: toolbar, error banner, Editor (text | tree) | Compare
 * split, status bar.
 * All synchronization decisions live in SyncManager; App adapts them to the
 * components and dispatches toolbar actions.
 */
export class App implements SyncView {
  private readonly tree: TreePanel;
  private readonly code: CodePanel;
  private readonly toolbar: Toolbar;
  private readonly errorPanel = new ErrorPanel();
  private readonly infoBanner = new InfoBanner();
  private readonly statusBar = new StatusBar();
  private readonly editorPane: EditorPane;
  private readonly compare: ComparePanel;
  private readonly setComparePressed: (pressed: boolean) => void;
  private readonly split: SplitLayout;
  private readonly sync: SyncManager;
  private hasDocument = false;
  private isValid = false;
  /** Undefined until the first settings arrive (then: saved state, else `defaultMode`). */
  private mode: EditorMode | undefined;
  private compareOpen: boolean;

  constructor(
    root: HTMLElement,
    private readonly bridge: VsCodeBridge,
  ) {
    const onError = (error: unknown): void => bridge.reportError(error);
    this.sync = new SyncManager(this, (message) => bridge.post(message), {
      codeInputDelayMs: CODE_VIEW_INPUT_DELAY_MS,
    });

    this.code = new CodePanel({ onTextChange: (text) => this.sync.codeEdited(text), onError });
    this.tree = new TreePanel({
      onValueChange: (value) => this.sync.treeEdited(value),
      onTextChange: (text) => {
        this.code.showText(text);
        this.sync.codeEdited(text);
      },
      onError,
    });
    const state = bridge.getState();
    this.compare = new ComparePanel(
      {
        onOpenFile: () => bridge.post({ type: 'openCompareFile' }),
        onCompareChange: (text, label) => {
          const persist = text.length <= MAX_PERSISTED_COMPARE_LENGTH;
          bridge.updateState({ compareText: persist ? text : undefined, compareLabel: persist ? label : undefined });
        },
        onNotice: (message, kind) => this.statusBar.flash(message, kind),
      },
      { text: state.compareText, label: state.compareLabel },
    );
    this.editorPane = new EditorPane({ text: this.code.element, tree: this.tree.element }, [this.tree.staleBadge], (mode) =>
      this.selectMode(mode),
    );

    this.toolbar = new Toolbar((action) => this.runAction(action));
    this.setComparePressed = this.toolbar.addToggle(
      'Compare',
      `Show or hide the compare panel (${TOGGLE_COMPARE_SHORTCUT})`,
      () => this.toggleCompare(),
    );

    this.split = new SplitLayout(this.editorPane.element, this.compare.element, {
      initialRatio: state.splitRatio,
      onRatioCommitted: (splitRatio) => bridge.updateState({ splitRatio }),
    });
    // Closed until opened once in this editor; the choice is then remembered per tab.
    this.compareOpen = state.compareOpen ?? false;
    this.setCompareOpen(this.compareOpen);
    // Show exactly one view before the settings arrive; `defaultMode` still applies then.
    this.editorPane.setMode(state.mode ?? DEFAULT_SETTINGS.defaultMode);

    root.append(
      this.toolbar.element,
      this.infoBanner.element,
      this.errorPanel.element,
      this.split.element,
      this.statusBar.element,
    );
    bridge.onMessage((message) => this.handleMessage(message));

    installDocumentShortcuts(
      window,
      (command) => this.sync.runCommand(command),
      () => this.sync.flush(),
      (target, command) => this.compare.handleHistoryShortcut(target, command),
    );
    // The webview is torn down when its tab is hidden: never lose debounced edits.
    window.addEventListener('blur', () => this.sync.flush());
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) this.sync.flush();
    });
  }

  start(): void {
    this.bridge.post({ type: 'ready' });
  }

  // ---- SyncView ----

  showText(text: string): void {
    this.code.showText(text);
  }

  showTree(value: unknown): void {
    this.tree.showValue(value);
  }

  flushPendingInput(): void {
    this.code.flushPendingInput();
  }

  showValidation(result: JsonValidationResult, text: string): void {
    this.isValid = result.valid;
    this.compare.setDocumentText(text);
    if (text.length > LARGE_DOCUMENT_LENGTH) {
      const megabytes = (text.length / (1024 * 1024)).toFixed(1);
      this.infoBanner.show(
        `Large document (${megabytes} MB): editing may be slower, and changes are synchronized after a longer pause.`,
      );
    } else {
      this.infoBanner.hide();
    }
    this.statusBar.setContent(result.valid, result.valid ? computeJsonStats(result.value) : undefined, countLines(text));
    if (result.valid) {
      this.errorPanel.hide();
      this.tree.setOutdated(false);
    } else {
      this.errorPanel.show(describeJsonError(result.error));
      this.tree.setOutdated(true);
    }
    this.updateToolbar();
  }

  // ---- Toolbar actions ----

  private runAction(action: EditorAction): void {
    switch (action) {
      case 'format':
      case 'minify':
      case 'validate':
      case 'copy':
        this.sync.runCommand(action);
        return;
      case 'refresh':
        // Flush first so nothing typed is lost, then rebuild both editors from the document.
        this.sync.runCommand('refresh');
        this.sync.forgetDocument();
        this.tree.reset();
        this.code.reset();
        this.updateToolbar();
        return;
      case 'expandAll':
      case 'collapseAll':
        // From a command or keybinding the tree may be hidden: show it, so the result is visible.
        this.selectMode('tree');
        if (action === 'expandAll') this.tree.expandAll();
        else this.tree.collapseAll();
        return;
      case 'showText':
        this.selectMode('text');
        return;
      case 'showTree':
        this.selectMode('tree');
        return;
      case 'toggleCompare':
        this.toggleCompare();
        return;
      case 'search':
        // Search the visible view; the tree may not exist yet (invalid JSON).
        if (this.mode === 'text' || !this.tree.openSearch()) this.code.openSearch();
        return;
    }
  }

  private setMode(mode: EditorMode): void {
    this.mode = mode;
    this.editorPane.setMode(mode);
    this.updateToolbar();
  }

  /** A mode chosen by the user (switch, command, error reveal): applied and remembered for this tab. */
  private selectMode(mode: EditorMode): void {
    if (mode === this.mode) return;
    this.setMode(mode);
    this.bridge.updateState({ mode });
  }

  private toggleCompare(): void {
    this.setCompareOpen(!this.compareOpen);
    this.bridge.updateState({ compareOpen: this.compareOpen });
  }

  private setCompareOpen(open: boolean): void {
    this.compareOpen = open;
    this.split.setSecondVisible(open);
    this.compare.setVisible(open);
    this.setComparePressed(open);
  }

  private applySettings(settings: EditorSettings): void {
    this.sync.configure(settings);
    this.code.setIndentation(settings.indentation);
    this.compare.setIndentation(settings.indentation);
    this.tree.setAutoExpand(settings.autoExpandTree, settings.maxAutoExpandDepth);
    this.statusBar.setVisible(settings.showStatusBar);
    if (this.mode === undefined) {
      // `defaultMode` is the initial mode only; a choice made in this editor wins.
      this.setMode(this.bridge.getState().mode ?? settings.defaultMode);
    }
  }

  private updateToolbar(): void {
    const loaded = this.hasDocument;
    this.toolbar.setEnabled({
      format: loaded && this.isValid,
      minify: loaded && this.isValid,
      validate: loaded,
      copy: loaded,
      search: loaded,
      refresh: loaded,
      expandAll: this.tree.hasValue && this.mode === 'tree',
      collapseAll: this.tree.hasValue && this.mode === 'tree',
    });
  }

  private revealError(error: JsonSyntaxError): void {
    this.errorPanel.show(describeJsonError(error));
    if (error.position === undefined) return;
    // The error position only exists in the text view.
    this.selectMode('text');
    this.code.revealOffset(error.position);
  }

  // ---- Host messages ----

  private handleMessage(message: ExtensionMessage): void {
    try {
      switch (message.type) {
        case 'configure':
          this.applySettings(message.settings);
          return;
        case 'updateDocument':
          if (this.sync.receiveDocument(message.text, message.version)) {
            this.hasDocument = true;
            this.updateToolbar();
            this.bridge.post({ type: 'rendered', version: message.version });
          }
          return;
        case 'editAck':
          this.sync.receiveAck(message.applied, message.version);
          return;
        case 'documentState':
          this.statusBar.setDirty(message.isDirty);
          return;
        case 'validationResult':
          if (message.valid) {
            this.statusBar.flash('✓ Valid JSON', 'success');
          } else if (message.error) {
            this.revealError(message.error);
            this.statusBar.flash('✗ Invalid JSON', 'error');
          }
          return;
        case 'commandResult':
          this.statusBar.flash(message.message, message.ok ? 'success' : 'error');
          return;
        case 'invokeAction':
          this.runAction(message.action);
          return;
        case 'compareFile':
          if (message.ok) {
            if (!this.compareOpen) {
              this.setCompareOpen(true);
              this.bridge.updateState({ compareOpen: true });
            }
            this.compare.setCompareText(message.text, message.label);
          } else {
            this.statusBar.flash(message.message, 'error');
          }
          return;
      }
    } catch (error) {
      this.bridge.reportError(error);
    }
  }
}

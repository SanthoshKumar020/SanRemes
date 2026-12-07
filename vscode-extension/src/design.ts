/** Shared panel styles for the chat panel and the Hub view: one design
 * system, Alpme-style Direct-mode aesthetic, on VS Code theme variables so
 * both panels restyle with the editor skin. Class names are hub-prefixed
 * where they are Hub-only; the generic state classes (.hub-empty,
 * .hub-error, .hub-loading) are the same in every view. Icons are Lucide
 * inline SVG only, never emoji. */

export const SHARED_CSS = `
  .hub { display: flex; flex-direction: column; height: 100%; overflow: hidden;
    background: var(--vscode-sideBar-background); color: var(--vscode-sideBar-foreground);
    font-family: var(--vscode-font-family); font-size: var(--vscode-font-size); }
  .hub-tabs { display: flex; flex-wrap: wrap; gap: 2px; padding: 6px 8px;
    border-bottom: 1px solid var(--vscode-sideBar-border); flex: none; }
  .hub-tab { display: inline-flex; align-items: center; gap: 5px; border: none; border-radius: 4px;
    background: transparent; color: var(--vscode-descriptionForeground);
    font-family: inherit; font-size: 12px; font-weight: 600; padding: 4px 8px; cursor: pointer; }
  .hub-tab:hover { background: var(--vscode-toolbar-hoverBackground); color: var(--vscode-sideBar-foreground); }
  .hub-tab.on { background: var(--vscode-toolbar-hoverBackground); color: var(--vscode-sideBar-foreground); }
  .hub-tab svg { width: 14px; height: 14px; }
  .hub-tab .hub-count { font-size: 11px; font-weight: 600; border-radius: 999px; padding: 0 5px;
    background: var(--vscode-badge-background); color: var(--vscode-badge-foreground); }
  .hub-body { flex: 1; overflow-y: auto; padding: 10px; }
  .hub-head { display: flex; align-items: center; gap: 8px; margin-bottom: 8px; }
  .hub-head h2 { font-size: 13px; margin: 0; flex: 1; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .hub-head svg { width: 16px; height: 16px; flex: none; }
  .hub-sub { font-size: 12px; line-height: 1.5; color: var(--vscode-descriptionForeground); margin: 0 0 10px; }
  .hub-card { border: 1px solid var(--vscode-sideBar-border); border-radius: 8px; padding: 10px; margin-bottom: 8px; }
  .hub-card h3 { font-size: 12px; margin: 0 0 4px; }
  .hub-card p { font-size: 12px; line-height: 1.5; color: var(--vscode-descriptionForeground); margin: 0 0 6px; }
  .hub-card p:last-child { margin-bottom: 0; }
  .hub-row { display: flex; align-items: center; gap: 8px; }
  .hub-row .grow { flex: 1; min-width: 0; }
  .hub-meta { font-size: 11px; color: var(--vscode-descriptionForeground); }
  .hub-actions { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 8px; }
  .hub-btn { border: 1px solid var(--vscode-button-border, transparent); border-radius: 4px;
    background: var(--vscode-button-background); color: var(--vscode-button-foreground);
    font-family: inherit; font-size: 12px; padding: 4px 10px; cursor: pointer; }
  .hub-btn:hover { background: var(--vscode-button-hoverBackground); }
  .hub-btn.secondary { background: var(--vscode-button-secondaryBackground); color: var(--vscode-button-secondaryForeground); }
  .hub-btn.secondary:hover { background: var(--vscode-button-secondaryHoverBackground); }
  .hub-btn.danger { background: transparent; color: var(--vscode-errorForeground); border-color: var(--vscode-inputValidation-errorBorder, transparent); }
  .hub-btn:disabled { opacity: 0.4; cursor: default; }
  .hub-btn svg { width: 13px; height: 13px; vertical-align: -2px; }
  .hub-input, .hub-select, .hub-textarea { width: 100%; padding: 5px 8px; margin-bottom: 6px;
    background: var(--vscode-input-background); color: var(--vscode-input-foreground);
    border: 1px solid var(--vscode-input-border, transparent); border-radius: 4px;
    font-family: inherit; font-size: var(--vscode-font-size); }
  .hub-input:focus, .hub-select:focus, .hub-textarea:focus { outline: 1px solid var(--vscode-focusBorder); }
  .hub-textarea { resize: vertical; min-height: 56px; }
  .hub-label { display: block; font-size: 11px; font-weight: 600; color: var(--vscode-descriptionForeground); margin: 8px 0 3px; }
  .hub-empty { padding: 20px 12px; text-align: center; color: var(--vscode-descriptionForeground); }
  .hub-empty h3 { font-size: 13px; color: var(--vscode-sideBar-foreground); margin: 0 0 6px; }
  .hub-empty p { font-size: 12px; line-height: 1.5; margin: 0 0 10px; }
  .hub-error { padding: 10px; border: 1px solid var(--vscode-inputValidation-errorBorder, transparent); border-radius: 6px;
    background: var(--vscode-inputValidation-errorBackground); color: var(--vscode-errorForeground);
    font-size: 12px; line-height: 1.5; margin-bottom: 8px; }
  .hub-note { padding: 8px 10px; border-left: 2px solid var(--vscode-charts-yellow); font-size: 12px; line-height: 1.5;
    color: var(--vscode-descriptionForeground); margin-bottom: 8px; }
  .hub-loading { padding: 20px 12px; text-align: center; color: var(--vscode-descriptionForeground); font-size: 12px; }
  .hub-pill { display: inline-block; font-size: 11px; font-weight: 600; border-radius: 999px; padding: 1px 7px;
    background: var(--vscode-badge-background); color: var(--vscode-badge-foreground); }
  .hub-pill.ok { background: var(--vscode-testing-iconPassed); color: var(--vscode-editor-background); }
  .hub-pill.warn { background: var(--vscode-charts-yellow); color: var(--vscode-editor-background); }
  .hub-table { width: 100%; border-collapse: collapse; font-size: 12px; }
  .hub-table th, .hub-table td { text-align: left; padding: 4px 6px; border-bottom: 1px solid var(--vscode-sideBar-border); vertical-align: top; }
  .hub-table th { color: var(--vscode-descriptionForeground); font-weight: 600; }
  .hub-kv { display: grid; grid-template-columns: auto 1fr; gap: 2px 10px; font-size: 12px; margin-bottom: 8px; }
  .hub-kv dt { color: var(--vscode-descriptionForeground); }
  .hub-kv dd { margin: 0; word-break: break-word; }
  .hub-pre { white-space: pre-wrap; word-break: break-word; font-size: 12px; line-height: 1.5;
    background: var(--vscode-input-background); border: 1px solid var(--vscode-sideBar-border);
    border-radius: 6px; padding: 8px; margin: 0 0 8px; max-height: 320px; overflow-y: auto; }
  .hub-thumb { max-width: 100%; border-radius: 6px; border: 1px solid var(--vscode-sideBar-border); }
  .hub-seg { display: inline-flex; border: 1px solid var(--vscode-sideBar-border); border-radius: 4px; overflow: hidden; }
  .hub-seg button { border: none; background: transparent; color: var(--vscode-sideBar-foreground);
    font-family: inherit; font-size: 11px; font-weight: 600; padding: 3px 8px; cursor: pointer; }
  .hub-seg button.on { background: var(--vscode-toolbar-hoverBackground); }
`;

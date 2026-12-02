import {createAppConsoleCommands, safeAppConsoleEcho, APP_CONSOLE_COMMANDS} from '../lib/app-console-commands.js';

const ENABLED_KEY = 'esia:app-console:enabled';
const MAX_HISTORY = 50;
const MAX_ENTRIES = 80;
const MAX_OUTPUT = 24000;
const MAX_TRANSCRIPT = 160000;
const HEIGHTS = {compact: '230px', standard: '340px', expanded: '540px'};

/** A deliberately small application command console. All commands use the app adapter. */
export function mountAppConsole(host, {adapter, storage} = {}) {
  const doc = host.ownerDocument, win = doc.defaultView;
  let commands = createAppConsoleCommands(adapter);
  const originalHostHidden = host.hidden;
  const originalBodyOpen = doc.body.getAttribute('data-app-console-open');
  const originalHeight = doc.documentElement.style.getPropertyValue('--app-console-height');
  let disposed = false, opened = false, busy = false, welcomed = false;
  let originatingElement = null, history = [], historyPosition = 0, draft = '';
  let candidates=[],activeSuggestion=-1;
  let completion = null, transcriptEpoch = 0, contextEpoch = 0, contextRead = 0, scope = null;
  let availableStorage = storage;
  if (storage === undefined) {
    try { availableStorage = win.localStorage; } catch { availableStorage = null; }
  }

  host.classList.add('app-console-host');
  host.setAttribute('data-app-console-host', '');
  host.hidden = true;
  host.innerHTML = `<section class="app-console" data-app-console id="esia-app-console-panel" role="region" aria-label="App console" hidden>
    <header class="app-console-header">
      <div class="app-console-heading"><strong>App console</strong><span data-app-console-context class="app-console-context">Current workspace</span></div>
      <div class="app-console-tools">
        <label class="app-console-size-label">Height <select data-app-console-size aria-label="App console height"><option value="compact">Compact</option><option value="standard" selected>Standard</option><option value="expanded">Expanded</option></select></label>
        <button type="button" data-app-console-help>Help</button>
        <button type="button" data-app-console-clear title="Clear output and command history (Ctrl+L)">Clear</button>
        <button type="button" data-app-console-close aria-label="Close app console" aria-keyshortcuts="Escape" title="Close app console (Esc)">Close</button>
      </div>
    </header>
    <div class="app-console-log" data-app-console-log role="log" aria-label="App console output" aria-live="polite" aria-relevant="additions" tabindex="0"></div>
    <section class="app-console-suggestion-menu" data-app-console-suggestion-menu aria-label="Command suggestions" hidden>
      <header><strong>Suggested commands</strong><span>Click to insert · ↓ then Enter</span></header>
      <div class="app-console-completions" data-app-console-completions id="esia-console-suggestions" role="listbox" aria-label="Command suggestions" hidden></div>
      <p data-app-console-no-suggestions role="status" hidden>No matching commands. Type help to see the command guide.</p>
    </section>
    <form class="app-console-form" data-app-console-form autocomplete="off">
      <label for="esia-app-console-input" class="app-console-prompt">esia&gt;</label>
      <input id="esia-app-console-input" data-app-console-input name="command" type="text" aria-label="App console command" aria-describedby="esia-app-console-hint" role="combobox" aria-autocomplete="list" aria-expanded="false" aria-controls="esia-console-suggestions" placeholder="Type a command or / for suggestions" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" maxlength="8000">
      <button type="submit" data-app-console-run>Run</button>
    </form>
    <footer class="app-console-footer"><span id="esia-app-console-hint">↓ suggestions · Tab completes · ↑ history · Esc closes</span><span data-app-console-status role="status">Ready</span></footer>
  </section>`;
  const panel = host.querySelector('[data-app-console]');
  const input = host.querySelector('[data-app-console-input]');
  const log = host.querySelector('[data-app-console-log]');
  const form = host.querySelector('[data-app-console-form]');
  const runButton = host.querySelector('[data-app-console-run]');
  const contextLabel = host.querySelector('[data-app-console-context]');
  const status = host.querySelector('[data-app-console-status]');
  const suggestions = host.querySelector('[data-app-console-completions]');
  const suggestionMenu=host.querySelector('[data-app-console-suggestion-menu]'),noSuggestions=host.querySelector('[data-app-console-no-suggestions]');
  const size = host.querySelector('[data-app-console-size]');

  function append(value, kind = 'output') {
    const text = String(value ?? '');
    if (!text) return;
    const node = doc.createElement('pre');
    node.className = `app-console-entry app-console-${kind}`;
    node.textContent = text.length > MAX_OUTPUT ? text.slice(0, MAX_OUTPUT) + '\n[Output shortened; use a more specific command.]' : text;
    log.append(node);
    while (log.children.length > MAX_ENTRIES || log.textContent.length > MAX_TRANSCRIPT) log.firstElementChild.remove();
    log.scrollTop = log.scrollHeight;
  }

  function resetCompletion() {
    completion = null;
    candidates=[];activeSuggestion=-1;input.setAttribute('aria-expanded','false');input.removeAttribute('aria-activedescendant');
    suggestions.textContent = '';
    suggestions.hidden = true;
    suggestionMenu.hidden=true;noSuggestions.hidden=true;
    input.removeAttribute('aria-description');
  }

  function showSuggestions(values) {
    candidates=values.slice(0,6);activeSuggestion=-1;suggestions.replaceChildren();
    for(const [index,command]of candidates.entries()){
      const row=doc.createElement('button');row.type='button';row.tabIndex=-1;row.id='esia-console-option-'+index;row.dataset.consoleSuggestion=String(index);row.setAttribute('role','option');row.setAttribute('aria-selected','false');
      const label=doc.createElement('strong');label.textContent=command;
      const description=doc.createElement('span');description.className='console-suggestion-description';description.textContent=APP_CONSOLE_COMMANDS.find(item=>command===item.command||command.startsWith(item.command+' '))?.description||'Open this work area';const insert=doc.createElement('span');insert.className='console-suggestion-insert';insert.textContent='Insert ↵';insert.setAttribute('aria-hidden','true');row.append(label,description,insert);suggestions.append(row);
    }
    suggestionMenu.hidden=false;noSuggestions.hidden=!!candidates.length;suggestions.hidden=!candidates.length;input.setAttribute('aria-expanded',String(!!candidates.length));input.removeAttribute('aria-activedescendant');
  }
  function suggest() {
    if(!opened||busy)return;
    const value=input.value.replace(/^\/\s?/,'');
    if(safeAppConsoleEcho(value.trim())!==value.trim()){resetCompletion();return;}
    const common=['context','projects','open files','open library','portfolio status','help'];
    if(!value.trim()){showSuggestions(common);return;}
    const completions=commands.complete(value),terms=value.trim().toLowerCase().split(/\s+/);
    const choices=[...new Set([...common,...commands.complete('open '),...APP_CONSOLE_COMMANDS.map(item=>item.command)])];
    const matching=choices.filter(command=>{const description=APP_CONSOLE_COMMANDS.find(item=>item.command===command)?.description||'';return terms.every(term=>(command+' '+description).toLowerCase().includes(term));});
    showSuggestions([...new Set([...completions,...matching])]);
  }
  function chooseSuggestion(index){const command=candidates[index];if(!command||busy)return;input.value=command;resetCompletion();draft=command;input.focus();input.setSelectionRange(command.length,command.length);}
  function syncLaunchers(){for(const launcher of doc.querySelectorAll('[data-app-console-launcher]')){launcher.setAttribute('aria-expanded',String(opened));launcher.setAttribute('aria-controls','esia-app-console-panel');}}

  function clear() {
    transcriptEpoch++;
    log.replaceChildren();
    history = [];
    historyPosition = 0;
    draft = '';
    resetCompletion();
    status.textContent = busy ? 'Command still running…' : 'Cleared';
  }

  function reserveSpace() {
    doc.documentElement.style.setProperty('--app-console-height', `min(${HEIGHTS[size.value] || HEIGHTS.standard}, 70dvh)`);
    if (opened) doc.body.setAttribute('data-app-console-open', 'true');
  }

  function restoreSpace() {
    if (originalBodyOpen === null) doc.body.removeAttribute('data-app-console-open');
    else doc.body.setAttribute('data-app-console-open', originalBodyOpen);
    if (originalHeight) doc.documentElement.style.setProperty('--app-console-height', originalHeight);
    else doc.documentElement.style.removeProperty('--app-console-height');
  }

  async function refreshContext() {
    syncLaunchers();
    const read = ++contextRead;
    const startingTranscriptEpoch = transcriptEpoch;
    try {
      const current = typeof adapter?.getContext === 'function' ? await adapter.getContext() : null;
      if (disposed || read !== contextRead) return {epoch: contextEpoch, available:false};
      const clearedDuringRead = startingTranscriptEpoch !== transcriptEpoch;
      const nextScope = typeof current === 'object' && current ? JSON.stringify([current.privacyKey, current.mode, current.accountId, current.projectId, current.engagementId, current.actorId]) : String(current ?? '');
      if (scope !== null && scope !== nextScope) {
        contextEpoch++;
        commands = createAppConsoleCommands(adapter);
        clear();
        input.value = '';
        status.textContent = busy ? 'Workspace changed · command still running…' : 'Workspace changed';
      }
      scope = nextScope;
      if (typeof current === 'string') contextLabel.textContent = current;
      else {
        const labels = current ? [current.mode ? `${current.mode[0].toUpperCase()}${current.mode.slice(1)}` : '', current.accountName || current.accountId, current.projectName || current.projectId, current.engagementName || current.engagementId] : [];
        contextLabel.textContent = labels.filter(Boolean).join(' / ') || 'Current workspace';
      }
      contextLabel.title = contextLabel.textContent;
      return {epoch: contextEpoch, available:true, clearedDuringRead};
    } catch {
      if (!disposed && read === contextRead) {
        contextEpoch++;
        commands = createAppConsoleCommands(adapter);
        clear();
        input.value = '';
        scope = null;
        contextLabel.textContent = 'Workspace context unavailable';
        contextLabel.removeAttribute('title');
        status.textContent = busy ? 'Workspace unavailable · command still running…' : 'Workspace unavailable';
      }
      return {epoch: contextEpoch, available:false};
    }
  }

  function open() {
    if (disposed) return;
    if (!opened) {
      originatingElement = doc.activeElement;
      opened = true;
      host.hidden = false;
      panel.hidden = false;
      reserveSpace();
      try { availableStorage?.setItem(ENABLED_KEY, 'true'); } catch { /* Private browsing can disable storage. */ }
      if (!welcomed) {
        append('Choose a suggested command below, or type your own.\nSuggestions fill the command line; Run executes it. Output and history stay in this tab.', 'welcome');
        welcomed = true;
      }
    }
    syncLaunchers();void refreshContext();
    suggest();input.focus();
  }

  function close() {
    if (disposed || !opened) return;
    opened = false;
    syncLaunchers();
    panel.hidden = true;
    host.hidden = true;
    resetCompletion();
    restoreSpace();
    const visible = element => {
      if (!element?.isConnected || element.closest('[hidden], [aria-hidden="true"]')) return false;
      for (let parent = element.parentElement; parent; parent = parent.parentElement) {
        if (parent.tagName !== 'DETAILS' || parent.open) continue;
        const summary = [...parent.children].find(child => child.tagName === 'SUMMARY');
        if (element !== summary && !summary?.contains(element)) return false;
      }
      return true;
    };
    let returnTarget = originatingElement;
    if (!visible(returnTarget)) {
      returnTarget = [...doc.querySelectorAll('[data-app-console-launcher]')].map(launcher => {
        const details = launcher.closest('details');
        return details ? [...details.children].find(child => child.tagName === 'SUMMARY') : launcher;
      }).find(visible);
    }
    if (typeof returnTarget?.focus === 'function') returnTarget.focus();
    originatingElement = null;
  }

  async function execute(line) {
    if (disposed || busy || !String(line).trim()) return;
    const command = String(line).trim();
    const echo = safeAppConsoleEcho(command);
    if (echo === command && !/(?:^|\s)--(?:instructions|json)(?:\s|=|$)/.test(command)) {
      if (history.at(-1) !== command) history.push(command);
      history = history.slice(-MAX_HISTORY);
    }
    historyPosition = history.length;
    draft = '';
    input.value = '';
    resetCompletion();
    append(`esia> ${echo}`, 'command');
    let epoch = transcriptEpoch;
    const originalContextEpoch = contextEpoch;
    busy = true;
    input.readOnly = true;
    runButton.disabled = true;
    panel.setAttribute('aria-busy', 'true');
    status.textContent = 'Running…';
    try {
      const result = await commands.execute(command);
      if (disposed || epoch !== transcriptEpoch || originalContextEpoch !== contextEpoch) return;
      if (result?.contextChanged) {
        const updated = await refreshContext();
        if (disposed || !updated.available || updated.clearedDuringRead || updated.epoch !== contextEpoch) return;
        epoch = transcriptEpoch;
      }
      if (result?.clear) clear();
      else if (epoch === transcriptEpoch) append(result?.output);
    } catch (error) {
      if (!disposed && epoch === transcriptEpoch && originalContextEpoch === contextEpoch) append(error?.message || 'This command could not be completed.', 'error');
    } finally {
      if (!disposed) {
        busy = false;
        input.readOnly = false;
        runButton.disabled = false;
        panel.setAttribute('aria-busy', 'false');
        status.textContent = 'Ready';
      }
    }
  }

  function onSubmit(event) {
    event.preventDefault();
    void execute(input.value);
  }

  function onInput() {
    resetCompletion();
    historyPosition = history.length;
    draft = input.value;
    suggest();
  }

  function onInputKey(event) {
    if (event.isComposing || busy || event.ctrlKey || event.metaKey || event.altKey) return;
    if(!suggestions.hidden&&candidates.length&&(event.key==='ArrowDown'||event.key==='ArrowUp'&&(activeSuggestion>=0||input.value.trim()))){
      event.preventDefault();activeSuggestion=(activeSuggestion+(event.key==='ArrowDown'?1:-1)+candidates.length)%candidates.length;for(const [index,row]of [...suggestions.children].entries())row.setAttribute('aria-selected',String(index===activeSuggestion));input.setAttribute('aria-activedescendant',suggestions.children[activeSuggestion].id);suggestions.children[activeSuggestion].scrollIntoView?.({block:'nearest'});return;
    }
    if(event.key==='Enter'&&activeSuggestion>=0&&!suggestions.hidden){event.preventDefault();chooseSuggestion(activeSuggestion);return;}
    if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
      event.preventDefault();
      resetCompletion();
      if (historyPosition === history.length) draft = input.value;
      historyPosition = Math.max(0, Math.min(history.length, historyPosition + (event.key === 'ArrowUp' ? -1 : 1)));
      input.value = historyPosition === history.length ? draft : history[historyPosition];
      input.setSelectionRange(input.value.length, input.value.length);
    } else if (event.key === 'Tab' && !event.shiftKey) {
      const candidates = completion?.candidates || commands.complete(input.value.replace(/^\/\s?/,''));
      if (!candidates.length) return;
      event.preventDefault();
      const index = completion ? (completion.index + 1) % candidates.length : 0;
      completion = {candidates, index};
      input.value = candidates[index];
      input.setSelectionRange(input.value.length, input.value.length);
      showSuggestions(candidates);
      suggestions.hidden = candidates.length < 2;
      suggestionMenu.hidden=candidates.length<2;
      if(candidates.length<2)input.setAttribute('aria-expanded','false');
      input.setAttribute('aria-description', `Completion ${index + 1} of ${candidates.length}: ${candidates[index]}`);
    }
  }

  function onGlobalKey(event) {
    if (disposed || event.isComposing || event.repeat) return;
    if ((event.ctrlKey || event.metaKey) && !event.altKey && !event.shiftKey && (event.code === 'Backquote' || event.key === '`')) {
      event.preventDefault();
      if (opened) close(); else open();
    } else if (opened && (panel.contains(event.target) || event.target === doc.body) && event.key === 'Escape') {
      event.preventDefault();
      close();
    } else if (opened && panel.contains(event.target) && (event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'l') {
      event.preventDefault();
      clear();
      input.focus();
    }
  }

  function onClick(event) {
    const suggested=event.target.closest('[data-console-suggestion]');if(suggested){chooseSuggestion(Number(suggested.dataset.consoleSuggestion));return;}
    if(event.target===input&&(!input.value.trim()||input.value.startsWith('/'))){suggest();return;}
    if (event.target.closest('[data-app-console-close]')) close();
    else if (event.target.closest('[data-app-console-clear]')) { clear(); suggest();input.focus(); }
    else if (event.target.closest('[data-app-console-help]')) { void execute('help'); input.focus(); }
  }

  form.addEventListener('submit', onSubmit);
  input.addEventListener('input', onInput);
  input.addEventListener('keydown', onInputKey);
  host.addEventListener('click', onClick);
  size.addEventListener('change', reserveSpace);
  doc.addEventListener('keydown', onGlobalKey);
  return {
    open, close, toggle() { if (opened) close(); else open(); }, refreshContext,
    dispose() {
      if (disposed) return;
      close();
      disposed = true;
      contextRead++;
      transcriptEpoch++;
      history = [];
      form.removeEventListener('submit', onSubmit);
      input.removeEventListener('input', onInput);
      input.removeEventListener('keydown', onInputKey);
      host.removeEventListener('click', onClick);
      size.removeEventListener('change', reserveSpace);
      doc.removeEventListener('keydown', onGlobalKey);
      host.replaceChildren();
      host.classList.remove('app-console-host');
      host.removeAttribute('data-app-console-host');
      host.hidden = originalHostHidden;
      restoreSpace();
    }
  };
}

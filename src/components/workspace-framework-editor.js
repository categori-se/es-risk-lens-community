const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g, character => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[character]));
const copyFiles = files => files.map(({path, content}) => ({path, content}));
const basename = path => path.split('/').pop();

function safePath(value) {
  if (typeof value !== 'string' || !value || value.length > 240 || /[\x00-\x1f\x7f\\:%?#]/.test(value) || value.startsWith('/') ||
      value.split('/').some(part => !part || ['.', '..', '.git', 'node_modules', '.observablehq'].includes(part))) {
    throw new Error('Use a relative file path, such as src/analysis.md, without traversal or installed dependencies.');
  }
  return value;
}

function sourceFiles(value) {
  if (!Array.isArray(value) || !value.length || value.length > 64) throw new Error('A Framework project needs between 1 and 64 source files.');
  const paths = new Set();
  const files = value.map(file => {
    const path = safePath(file?.path);
    if (paths.has(path.toLowerCase()) || typeof file.content !== 'string') throw new Error('Source files need unique paths and text content.');
    paths.add(path.toLowerCase());
    return {path, content: file.content};
  });
  for (const path of paths) {
    const parts = path.split('/');parts.pop();
    while (parts.length) {if (paths.has(parts.join('/'))) throw new Error('A file cannot also be a folder.');parts.pop();}
  }
  return files;
}

/** Framework source workbench. Persistence and authorization belong to its caller.
 * createCodeEditor(host, {modelKey,path,content,readOnly,onChange,onSave}) may
 * return {update({content,readOnly}),focus(),dispose()} synchronously or as a
 * promise. Each file gets a stable host, so switching tabs retains editor undo.
 * createPreview(host) returns {update(files,entryPath),stop(),dispose()}. It is
 * created only after Run Preview. Stopped hosts are detached to contain late
 * asynchronous output. Neither adapter receives application credentials here.
 */
export function mountWorkspaceFrameworkEditor(root, {files, readOnly = false, modelKey = 'framework', onChange, onSave, createCodeEditor, createPreview, showSaveButton = true} = {}) {
  if (!root?.ownerDocument) throw new Error('Choose a host for the Framework editor.');
  const doc = root.ownerDocument, view = doc.defaultView;
  let sources = sourceFiles(files), disposed = false, readonly = Boolean(readOnly);
  let activePath = sources.some(file => file.path === 'src/index.md') ? 'src/index.md' : sources[0].path;
  let openPaths = [activePath], entryPath = sources.find(file => file.path === 'src/index.md')?.path || sources.find(file => /\.md$/i.test(file.path))?.path || '';
  let preview = null, previewEpoch = 0, previewRequested = 0, previewBusy = false, previewTimer = null, ratio = 50, resizing = false;
  const buffers = new Map(), collapsed = new Set();
  const currentFiles = () => copyFiles(sources);
  const getFile = path => sources.find(file => file.path === path);
  const el = (tag, className, text) => {const node = doc.createElement(tag);if (className) node.className = className;if (text !== undefined) node.textContent = text;return node;};
  root.classList.add('workspace-framework-editor');
  root.innerHTML = `<div class="wfe-workbench"><aside class="wfe-explorer" aria-label="Framework source files"><header class="wfe-explorer-heading"><strong>Files</strong><button type="button" data-wfe-action="new" aria-label="New Source File" title="New Source File">+</button></header><form class="wfe-new-file" hidden><label>File Path<input name="path" placeholder="src/analysis.md" maxlength="240" autocomplete="off" required></label><div><button type="submit">Add File</button><button type="button" data-wfe-action="cancel-new">Cancel</button></div></form><div class="wfe-file-tree" role="tree" aria-label="Project files"></div></aside><section class="wfe-main" aria-label="Framework source and preview"><div class="wfe-tabs" role="tablist" aria-label="Open Source Files"></div><div class="wfe-toolbar"><span class="wfe-current-path"></span><div class="wfe-toolbar-actions"><button type="button" data-wfe-action="save" title="Save Source (Ctrl or Command S)"${showSaveButton ? '' : ' hidden'}>Save</button><label class="wfe-page-label">Page<select class="wfe-page-select" aria-label="Preview Page"></select></label><button type="button" data-wfe-action="preview">Run Preview</button><button type="button" data-wfe-action="stop" disabled>Stop</button></div></div><div class="wfe-panes"><section class="wfe-source-pane" aria-label="Source Editor"><div class="wfe-source-host"></div><footer class="wfe-source-status"></footer></section><div class="wfe-separator" role="separator" tabindex="0" aria-label="Resize Source and Preview" aria-valuemin="20" aria-valuemax="80" aria-valuenow="50"></div><section class="wfe-preview-pane" aria-label="Framework Preview"><header>Framework Preview<span class="wfe-preview-state">Stopped</span></header><div class="wfe-preview-output"><p class="wfe-empty">${typeof createPreview === 'function' ? 'Run Preview to render this Framework page.' : 'The Framework preview runtime is unavailable in this interface.'}</p></div></section></div><p class="wfe-status" role="status" aria-live="polite"></p></section></div>`;
  const tree = root.querySelector('.wfe-file-tree'), tabs = root.querySelector('.wfe-tabs'), sourceHost = root.querySelector('.wfe-source-host');
  const status = root.querySelector('.wfe-status'), position = root.querySelector('.wfe-source-status'), pageSelect = root.querySelector('.wfe-page-select');
  const previewOutput = root.querySelector('.wfe-preview-output'), previewState = root.querySelector('.wfe-preview-state'), panes = root.querySelector('.wfe-panes');
  const separator = root.querySelector('.wfe-separator'), newForm = root.querySelector('.wfe-new-file');
  const button = action => root.querySelector(`[data-wfe-action="${action}"]`);
  const announce = (message = '', error = false) => {if (disposed) return;status.textContent = message;status.setAttribute('role', error ? 'alert' : 'status');};
  const save = () => {if (!disposed && !readonly && typeof onSave === 'function') {try {Promise.resolve(onSave()).catch(error => announce(error.message, true));} catch (error) {announce(error.message, true);}}};

  function updateControls() {
    button('new').disabled = readonly || sources.length >= 64;
    button('save').disabled = readonly || typeof onSave !== 'function';
    button('preview').disabled = typeof createPreview !== 'function' || !entryPath;
    button('stop').disabled = !preview;
    pageSelect.disabled = !entryPath;
    root.querySelector('.wfe-current-path').textContent = activePath || 'Select a Source File';
    root.querySelector('.wfe-current-path').title = activePath;
    newForm.querySelectorAll('input,button').forEach(control => {control.disabled = readonly;});
  }

  function renderTree() {
    const directories = new Map([['', []]]);
    for (const file of [...sources].sort((a, b) => a.path.localeCompare(b.path))) {
      const parts = file.path.split('/');let parent = '';
      for (const part of parts.slice(0, -1)) {
        const path = parent ? `${parent}/${part}` : part;
        if (!directories.has(path)) {directories.set(path, []);directories.get(parent).push({path, name: part, folder: true});}
        parent = path;
      }
      directories.get(parent).push({path: file.path, name: parts.at(-1), folder: false});
    }
    const rows = parent => directories.get(parent).sort((a, b) => Number(b.folder) - Number(a.folder) || a.name.localeCompare(b.name)).map(row => {
      const depth = row.path.split('/').length - 1;
      if (row.folder) return `<div class="wfe-tree-folder" role="none"><button type="button" role="treeitem" aria-expanded="${!collapsed.has(row.path)}" data-wfe-folder="${escapeHtml(row.path)}" style="--wfe-depth:${depth}" title="${escapeHtml(row.path)}"><span class="wfe-tree-chevron" aria-hidden="true">${collapsed.has(row.path) ? '›' : '⌄'}</span><span>${escapeHtml(row.name)}</span></button><div role="group"${collapsed.has(row.path) ? ' hidden' : ''}>${rows(row.path)}</div></div>`;
      return `<button type="button" role="treeitem" aria-selected="${row.path === activePath}" data-wfe-file="${escapeHtml(row.path)}" style="--wfe-depth:${depth}" title="${escapeHtml(row.path)}"><span class="wfe-tree-file-icon" aria-hidden="true">${/\.md$/i.test(row.path) ? 'M' : /\.[cm]?[jt]sx?$/i.test(row.path) ? '{}' : '·'}</span><span>${escapeHtml(row.name)}</span></button>`;
    }).join('');
    tree.innerHTML = rows('');
  }

  function renderTabs() {
    tabs.replaceChildren();
    for (const path of openPaths) {
      const group = el('div', `wfe-tab${path === activePath ? ' is-active' : ''}`);
      const tab = el('button', 'wfe-tab-select', basename(path));tab.type = 'button';tab.dataset.wfeTab = path;
      tab.setAttribute('role', 'tab');tab.setAttribute('aria-selected', String(path === activePath));tab.tabIndex = path === activePath ? 0 : -1;tab.title = path;
      const close = el('button', 'wfe-tab-close', '×');close.type = 'button';close.dataset.wfeClose = path;close.setAttribute('aria-label', `Close ${path}`);close.title = `Close ${basename(path)}`;
      group.append(tab, close);tabs.append(group);
    }
  }

  function renderPages() {
    const pages = sources.filter(file => /\.md$/i.test(file.path));
    if (!pages.some(file => file.path === entryPath)) entryPath = pages[0]?.path || '';
    pageSelect.replaceChildren();
    if (!pages.length) {const option = el('option', '', 'No Markdown Pages');option.value = '';pageSelect.append(option);}
    for (const file of pages) {const option = el('option', '', file.path.replace(/^src\//, ''));option.value = file.path;pageSelect.append(option);}
    pageSelect.value = entryPath;
  }

  function sourceChanged(path, content, {recordHistory = true, selection} = {}) {
    if (disposed || readonly || typeof content !== 'string') return;
    const file = getFile(path), buffer = buffers.get(path);if (!file || file.content === content) return;
    file.content = content;
    if (buffer) {
      buffer.content = content;
      if (recordHistory) {
        buffer.history.splice(buffer.historyIndex + 1);buffer.history.push({content, selection: selection || [0, 0]});
        if (buffer.history.length > 100) buffer.history.shift();buffer.historyIndex = buffer.history.length - 1;
      }
      updateFallback(buffer);
    }
    try {onChange?.(currentFiles());announce('');} catch (error) {announce(error.message, true);}
    schedulePreview();
  }

  function updateFallback(buffer) {
    if (!buffer.textarea) return;
    if (buffer.textarea.value !== buffer.content) buffer.textarea.value = buffer.content;
    buffer.textarea.readOnly = readonly;
    buffer.lineNumbers.textContent = Array.from({length: buffer.content.split('\n').length}, (_, index) => index + 1).join('\n');
    if (buffer.path === activePath) updatePosition(buffer);
  }

  function updatePosition(buffer) {
    if (buffer?.textarea) {
      const before = buffer.content.slice(0, buffer.textarea.selectionStart), row = before.split('\n').length, column = before.length - before.lastIndexOf('\n');
      position.textContent = `Ln ${row}, Col ${column} · ${buffer.content.split('\n').length} Lines${readonly ? ' · Read Only' : ''}`;
    } else position.textContent = `${readonly ? 'Read Only · ' : ''}${sources.length} Source Files`;
  }

  function fallbackEditor(buffer) {
    const host = el('div', 'wfe-text-editor'), lineNumbers = el('pre', 'wfe-line-numbers'), textarea = el('textarea', 'wfe-source-input');
    lineNumbers.setAttribute('aria-hidden', 'true');textarea.dataset.wfeSource = buffer.path;textarea.setAttribute('aria-label', `Source for ${buffer.path}`);
    textarea.spellcheck = false;textarea.wrap = 'off';textarea.maxLength = 150000;textarea.value = buffer.content;
    buffer.textarea = textarea;buffer.lineNumbers = lineNumbers;
    textarea.addEventListener('input', () => sourceChanged(buffer.path, textarea.value, {selection: [textarea.selectionStart, textarea.selectionEnd]}));
    textarea.addEventListener('scroll', () => {lineNumbers.scrollTop = textarea.scrollTop;});
    for (const event of ['click', 'keyup', 'select']) textarea.addEventListener(event, () => updatePosition(buffer));
    textarea.addEventListener('keydown', event => {
      const command = event.ctrlKey || event.metaKey;
      if (command && ['z', 'y'].includes(event.key.toLowerCase()) && !readonly) {
        event.preventDefault();const direction = event.key.toLowerCase() === 'y' || event.shiftKey ? 1 : -1, index = buffer.historyIndex + direction;
        if (index < 0 || index >= buffer.history.length) return;
        buffer.historyIndex = index;const snapshot = buffer.history[index];sourceChanged(buffer.path, snapshot.content, {recordHistory: false});textarea.setSelectionRange(...snapshot.selection);updatePosition(buffer);
      } else if (event.key === 'Tab' && !command && !event.altKey && !readonly) {
        event.preventDefault();textarea.setRangeText('  ', textarea.selectionStart, textarea.selectionEnd, 'end');sourceChanged(buffer.path, textarea.value, {selection: [textarea.selectionStart, textarea.selectionEnd]});
      }
    });
    host.append(lineNumbers, textarea);buffer.host.append(host);updateFallback(buffer);
  }

  function ensureBuffer(path) {
    if (buffers.has(path)) return buffers.get(path);
    const content = getFile(path).content, buffer = {path, content, host: el('div', 'wfe-file-editor'), history: [{content, selection: [0, 0]}], historyIndex: 0, adapter: null};
    buffers.set(path, buffer);fallbackEditor(buffer);
    if (typeof createCodeEditor === 'function') {
      const adapterHost = el('div', 'wfe-code-editor');buffer.host.append(adapterHost);adapterHost.hidden = true;
      try {
        Promise.resolve(createCodeEditor(adapterHost, {modelKey: `${modelKey}:${path}`, path, content, readOnly: readonly, onChange: value => sourceChanged(path, value), onSave: save})).then(adapter => {
          if (disposed || buffers.get(path) !== buffer) {adapter?.dispose?.();return;}
          if (!adapter) {adapterHost.remove();return;}
          buffer.adapter = adapter;adapter.update?.({content: buffer.content, readOnly: readonly});adapterHost.hidden = false;buffer.host.querySelector('.wfe-text-editor').hidden = true;
          if (activePath === path) updatePosition(buffer);
        }).catch(error => {adapterHost.remove();announce(`Text editor available. ${error.message}`, true);});
      } catch (error) {adapterHost.remove();announce(`Text editor available. ${error.message}`, true);}
    }
    return buffer;
  }

  function activate(path, {focus = false} = {}) {
    if (disposed || !getFile(path)) return;
    const previousPath = activePath;
    activePath = path;if (!openPaths.includes(path)) openPaths.push(path);
    const parts = path.split('/');parts.pop();while (parts.length) {collapsed.delete(parts.join('/'));parts.pop();}
    const buffer = ensureBuffer(path);sourceHost.replaceChildren(buffer.host);
    renderTabs();renderTree();updateControls();updatePosition(buffer);
    if (previousPath !== path && /\.md$/i.test(path) && entryPath !== path) {entryPath = path;pageSelect.value = path;if (preview) schedulePreview();}
    if (focus) {if (buffer.adapter?.focus) buffer.adapter.focus();else buffer.textarea.focus();}
  }

  function closeTab(path) {
    const index = openPaths.indexOf(path);if (index < 0) return;openPaths.splice(index, 1);
    if (activePath === path) {
      activePath = openPaths[Math.min(index, openPaths.length - 1)] || '';
      if (activePath) activate(activePath);
      else {sourceHost.replaceChildren(el('p', 'wfe-empty', 'Select a file from the explorer.'));position.textContent = '';renderTabs();renderTree();updateControls();}
    } else renderTabs();
  }

  function schedulePreview() {
    if (!preview || disposed) return;
    view.clearTimeout(previewTimer);previewTimer = view.setTimeout(() => {previewTimer = null;void refreshPreview();}, 350);
  }

  async function refreshPreview() {
    if (!preview || preview.pending || disposed || !entryPath) return;
    previewRequested++;if (previewBusy) return;
    const epoch = previewEpoch, current = preview;previewBusy = true;
    try {
      while (!disposed && preview === current && epoch === previewEpoch) {
        const requested = previewRequested;previewState.textContent = 'Rendering…';
        const result=await current.update(currentFiles(), entryPath);
        if (disposed || preview !== current || epoch !== previewEpoch) return;
        previewState.textContent = 'Live';
        if(result?.warnings?.length)announce(result.warnings.join(' '));
        if (requested === previewRequested) break;
      }
    } catch (error) {
      if (!disposed && preview === current && epoch === previewEpoch) {previewState.textContent = 'Preview Error';announce(error.message, true);}
    } finally {if (epoch === previewEpoch) previewBusy = false;}
  }

  async function startPreview() {
    if (disposed || typeof createPreview !== 'function' || !entryPath) return;
    view.clearTimeout(previewTimer);previewTimer = null;
    if (preview) {if (!preview.pending) void refreshPreview();return;}
    const epoch = ++previewEpoch, host = el('div', 'wfe-preview-session');previewOutput.replaceChildren(host);previewState.textContent = 'Starting…';
    // A pending adapter is also stopped by replacing its host and epoch.
    const pending = {pending: true, update: async () => {}, stop() {}, dispose() {}};preview = pending;updateControls();
    try {
      const adapter = await createPreview(host);
      if (disposed || epoch !== previewEpoch || preview !== pending) {adapter?.stop?.();adapter?.dispose?.();return;}
      if (typeof adapter?.update !== 'function') throw new Error('The Framework preview runtime did not provide an update function.');
      preview = adapter;void refreshPreview();
    } catch (error) {
      if (!disposed && epoch === previewEpoch) {preview = null;previewState.textContent = 'Preview Error';announce(error.message, true);updateControls();}
    }
  }

  function stopPreview({closing = false} = {}) {
    view.clearTimeout(previewTimer);previewTimer = null;previewEpoch++;previewBusy = false;previewRequested = 0;
    const current = preview;preview = null;
    for (const method of ['stop', 'dispose']) {try {Promise.resolve(current?.[method]?.()).catch(() => {});} catch { /* Continue cleanup after a failed adapter stop. */ }}
    previewOutput.replaceChildren(el('p', 'wfe-empty', 'Preview stopped. Run Preview to render this Framework page.'));previewState.textContent = 'Stopped';
    if (!closing) updateControls();
  }

  function setRatio(value) {
    ratio = Math.min(80, Math.max(20, value));panes.style.setProperty('--wfe-source-share', `${ratio}%`);separator.setAttribute('aria-valuenow', String(Math.round(ratio)));
    separator.setAttribute('aria-valuetext', `Source ${Math.round(ratio)} percent, preview ${Math.round(100 - ratio)} percent`);
    separator.setAttribute('aria-orientation', view.innerWidth <= 760 ? 'horizontal' : 'vertical');
  }
  const pointerMove = event => {if (!resizing) return;const bounds = panes.getBoundingClientRect(), stacked = view.innerWidth <= 760, size = stacked ? bounds.height : bounds.width;if (size) setRatio(100 * ((stacked ? event.clientY - bounds.top : event.clientX - bounds.left) / size));};
  const pointerUp = () => {resizing = false;root.classList.remove('wfe-resizing');};
  const pointerDown = event => {if (event.button !== 0) return;resizing = true;root.classList.add('wfe-resizing');separator.setPointerCapture?.(event.pointerId);event.preventDefault();};
  const resize = () => setRatio(ratio);

  const click = event => {
    const target = event.target.closest('button');if (!target || !root.contains(target)) return;
    if (target.dataset.wfeFile) activate(target.dataset.wfeFile);
    else if (target.dataset.wfeTab) activate(target.dataset.wfeTab);
    else if (target.dataset.wfeClose) closeTab(target.dataset.wfeClose);
    else if (target.dataset.wfeFolder) {const path = target.dataset.wfeFolder;if (collapsed.has(path)) collapsed.delete(path);else collapsed.add(path);renderTree();tree.querySelector(`[data-wfe-folder="${view.CSS?.escape ? view.CSS.escape(path) : path.replace(/["\\]/g, '\\$&')}"]`)?.focus();}
    else if (target.dataset.wfeAction === 'new' && !readonly) {newForm.hidden = false;newForm.querySelector('input').focus();}
    else if (target.dataset.wfeAction === 'cancel-new') {newForm.hidden = true;announce('');button('new').focus();}
    else if (target.dataset.wfeAction === 'save') save();
    else if (target.dataset.wfeAction === 'preview') void startPreview();
    else if (target.dataset.wfeAction === 'stop') stopPreview();
  };
  const submit = event => {
    if (event.target !== newForm) return;event.preventDefault();if (readonly) return;
    try {
      const path = safePath(newForm.querySelector('input').value.trim());
      if (sources.length >= 64) throw new Error('A Framework project is limited to 64 source files.');
      const next = sourceFiles([...sources, {path, content: ''}]);sources = next;newForm.reset();newForm.hidden = true;
      renderPages();activate(path, {focus: true});onChange?.(currentFiles());schedulePreview();announce(`Added ${path}. Save to retain it.`);
    } catch (error) {announce(error.message, true);}
  };
  const change = event => {if (event.target === pageSelect) {entryPath = pageSelect.value;updateControls();if (preview) {view.clearTimeout(previewTimer);void refreshPreview();}}};
  const keydown = event => {
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') {event.preventDefault();event.stopPropagation();save();return;}
    if (event.target === separator && ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End'].includes(event.key)) {
      event.preventDefault();setRatio(event.key === 'Home' ? 20 : event.key === 'End' ? 80 : ratio + (['ArrowLeft', 'ArrowUp'].includes(event.key) ? -1 : 1) * (event.shiftKey ? 10 : 2));return;
    }
    if (event.target.matches('[role="tab"]') && ['ArrowLeft', 'ArrowRight', 'Home', 'End', 'Delete'].includes(event.key)) {
      event.preventDefault();const index = openPaths.indexOf(event.target.dataset.wfeTab);
      if (event.key === 'Delete') {closeTab(event.target.dataset.wfeTab);tabs.querySelector('[aria-selected="true"]')?.focus();return;}
      const next = event.key === 'Home' ? 0 : event.key === 'End' ? openPaths.length - 1 : (index + (event.key === 'ArrowLeft' ? -1 : 1) + openPaths.length) % openPaths.length;
      activate(openPaths[next]);tabs.querySelector('[aria-selected="true"]')?.focus();
    }
    if (event.target.matches('[role="treeitem"]') && ['ArrowDown', 'ArrowUp', 'Home', 'End', 'ArrowLeft', 'ArrowRight'].includes(event.key)) {
      const visible = [...tree.querySelectorAll('[role="treeitem"]')].filter(node => !node.closest('[hidden]')), index = visible.indexOf(event.target), folder = event.target.dataset.wfeFolder;
      event.preventDefault();
      if (folder && ['ArrowLeft', 'ArrowRight'].includes(event.key)) {if (event.key === 'ArrowLeft') collapsed.add(folder);else collapsed.delete(folder);renderTree();[...tree.querySelectorAll('[data-wfe-folder]')].find(node => node.dataset.wfeFolder === folder)?.focus();return;}
      const next = event.key === 'Home' ? 0 : event.key === 'End' ? visible.length - 1 : Math.min(visible.length - 1, Math.max(0, index + (event.key === 'ArrowUp' ? -1 : 1)));visible[next]?.focus();
    }
  };
  root.addEventListener('click', click);root.addEventListener('submit', submit);root.addEventListener('change', change);root.addEventListener('keydown', keydown);
  separator.addEventListener('pointerdown', pointerDown);separator.addEventListener('dblclick', () => setRatio(50));
  view.addEventListener('pointermove', pointerMove);view.addEventListener('pointerup', pointerUp);view.addEventListener('pointercancel', pointerUp);view.addEventListener('resize', resize);
  renderPages();activate(activePath);setRatio(ratio);

  return {
    update(next = {}) {
      if (disposed) return;
      const incoming = next.files === undefined ? sources : sourceFiles(next.files), changed = JSON.stringify(incoming) !== JSON.stringify(sources);
      sources = copyFiles(incoming);if (next.readOnly !== undefined) readonly = Boolean(next.readOnly);
      if (readonly) newForm.hidden = true;
      for (const [path, buffer] of buffers) {
        const source = getFile(path);
        if (!source) {buffer.adapter?.dispose?.();buffer.host.remove();buffers.delete(path);continue;}
        if (buffer.content !== source.content) {
          buffer.content = source.content;buffer.history = [{content: source.content, selection: [0, 0]}];buffer.historyIndex = 0;
          updateFallback(buffer);
        }
        if (buffer.textarea) buffer.textarea.readOnly = readonly;
        buffer.adapter?.update?.({content: source.content, readOnly: readonly});
      }
      openPaths = openPaths.filter(path => getFile(path));renderPages();
      if (!getFile(activePath)) activePath = openPaths[0] || sources[0].path;
      activate(activePath);updateControls();if (changed) schedulePreview();
    },
    dispose() {
      if (disposed) return;stopPreview({closing: true});disposed = true;
      for (const buffer of buffers.values()) {try {buffer.adapter?.dispose?.();} catch { /* Release other file editors too. */ }}buffers.clear();
      root.removeEventListener('click', click);root.removeEventListener('submit', submit);root.removeEventListener('change', change);root.removeEventListener('keydown', keydown);
      view.removeEventListener('pointermove', pointerMove);view.removeEventListener('pointerup', pointerUp);view.removeEventListener('pointercancel', pointerUp);view.removeEventListener('resize', resize);
      root.classList.remove('workspace-framework-editor', 'wfe-resizing');root.replaceChildren();
    }
  };
}

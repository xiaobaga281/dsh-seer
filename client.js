/** Client half: schedules predictions, renders ghost text and settings controls. */

window.__ModuleLoader__.load({
  id: 'dsh-seer',
  factory(require) {
    const React = require('react');
    const { Switch, Menu, IconChevronDownOutlineRegular } = require('@deepseek-ai/dsh-client-ui-primitives/client');
    const h = React.createElement;
    const NS = 'dsh-seer', ROUTE = '/dsh-seer/predict', STYLE_ID = 'dsh-seer-style';

    const zh = {
      'prediction.pressTabToAccept': '按 Tab 填入', 'prediction.cycleHint': '↑↓ 切换',
      'settings.title': '显示输入预测',
      'settings.description': '回复后预测下一条消息，按 Tab 填入',
      'settings.error': '未能保存设置，请稍后重试',
      'detail.predictionModel.title': '预测模型', 'detail.predictionModel.follow': '跟随当前会话',
      'detail.predictionModel.placeholder': 'provider:model（留空跟随会话）',
      'detail.styleSamples.title': '学习写作风格', 'detail.styleSamples.description': '从历史消息学习你的表达风格',
      'detail.multiCandidate.title': '多候选预测', 'detail.multiCandidate.description': '最多 3 条，按 ↑/↓ 切换',
      'detail.streaming.title': '流式预览', 'detail.streaming.description': '生成时实时显示',
    };
    const en = {
      'prediction.pressTabToAccept': 'Press Tab to insert', 'prediction.cycleHint': '↑↓ to switch',
      'settings.title': 'Show input predictions',
      'settings.description': 'Suggest your next message after a reply; press Tab to insert',
      'settings.error': 'Could not save the setting. Try again.',
      'detail.predictionModel.title': 'Prediction model', 'detail.predictionModel.follow': 'Follow current session',
      'detail.predictionModel.placeholder': 'provider:model (empty follows session)',
      'detail.styleSamples.title': 'Learn writing style', 'detail.styleSamples.description': 'Learn your tone and wording from earlier messages',
      'detail.multiCandidate.title': 'Multiple candidates', 'detail.multiCandidate.description': 'Up to 3 options, switch with ↑/↓',
      'detail.streaming.title': 'Streaming preview', 'detail.streaming.description': 'Show text as it is generated',
    };

    const CSS = '[data-composer-card]:has([data-dsh-seer="ghost"]) [data-composer-placeholder]{display:none!important}'
      + '[data-composer-card]:has([data-dsh-seer="ghost"]) > [data-composer-overlay]{position:relative;inset:auto;height:auto;min-height:36px;pointer-events:none}'
      + '[data-composer-card]:has([data-dsh-seer="ghost"]) > [data-composer-overlay] > :not([data-dsh-seer="ghost"]){pointer-events:auto}'
      + '[data-composer-card]:has([data-dsh-seer="ghost"]) [data-input-scroll]{position:absolute;top:8px;left:0;right:0;z-index:1;width:auto;height:auto;min-height:0;max-height:none;margin:0;pointer-events:auto}'
      + '[data-dsh-seer="model-trigger"]{display:flex;align-items:center;justify-content:space-between;gap:12px;width:100%;height:36px;padding:0 14px;border:0;border-radius:var(--dsw-radius-md,8px);background-color:var(--dsw-alias-bg-module-platform,rgba(127,127,127,.12));color:var(--dsw-alias-label-primary);font:inherit;cursor:pointer;text-align:left}'
      + '[data-dsh-seer="model-trigger"]>span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}'
      + '[data-dsh-seer="model-trigger"]>svg{flex:none}'
      + '[data-dsh-seer="model-trigger"]:hover:enabled{background-color:var(--dsw-alias-interactive-bg-hover)}'
      + '[data-dsh-seer="model-trigger"]:disabled{color:var(--dsw-alias-label-tertiary);cursor:default}'
      + '[data-dsh-seer="model-select"]{appearance:none;-webkit-appearance:none;height:36px;width:100%;min-width:0;padding:0 32px 0 14px;border:0;border-radius:var(--dsw-radius-md,8px);background-color:var(--dsw-alias-bg-module-platform,rgba(127,127,127,.12));background-image:url("data:image/svg+xml,%3Csvg xmlns=%27http://www.w3.org/2000/svg%27 width=%2712%27 height=%2712%27 viewBox=%270 0 12 12%27 fill=%27none%27%3E%3Cpath d=%27M2.5 4.5 6 8l3.5-3.5%27 stroke=%27%238a8f98%27 stroke-width=%271.3%27 stroke-linecap=%27round%27 stroke-linejoin=%27round%27/%3E%3C/svg%3E");background-repeat:no-repeat;background-position:right 12px center;color:var(--dsw-alias-label-primary);font:inherit;cursor:pointer;text-overflow:ellipsis}'
      + '[data-dsh-seer="model-select"] option,[data-dsh-seer="model-select"] optgroup{background-color:var(--dsw-alias-bg-module-platform,#1e1e1e);color:var(--dsw-alias-label-primary,#f2f2f2)}'
      + '[data-dsh-seer="model-select"]:hover:enabled,[data-dsh-seer="model-input"]:hover:enabled{background-color:var(--dsw-alias-interactive-bg-hover)}'
      + '[data-dsh-seer="model-select"]:disabled,[data-dsh-seer="model-input"]:disabled{color:var(--dsw-alias-label-tertiary);cursor:default}'
      + '[data-dsh-seer="model-input"]{height:36px;width:100%;min-width:0;padding:0 12px;border:0;border-radius:var(--dsw-radius-md,8px);background-color:var(--dsw-alias-bg-module-platform,rgba(127,127,127,.12));color:var(--dsw-alias-label-primary);font:inherit;box-sizing:border-box}'
      + '@keyframes dsh-seer-in{from{opacity:0;transform:translateY(2px)}}'
      + '@keyframes dsh-seer-swap{from{opacity:.2;transform:translateX(4px)}}'
      + '[data-dsh-seer="ghost"]{animation:dsh-seer-in .16s ease-out}'
      + '[data-dsh-seer="ghost"][data-phase="ready"]:not([data-previewed]) [data-dsh-seer="text"]{animation:dsh-seer-swap .14s ease-out}'
      + '@media(prefers-reduced-motion:reduce){[data-dsh-seer="ghost"],[data-dsh-seer="ghost"] [data-dsh-seer="text"]{animation:none}}';
    const hiddenStyle = { position: 'absolute', width: '1px', height: '1px', overflow: 'hidden', clipPath: 'inset(50%)', whiteSpace: 'nowrap' };
    const ghostStyle = {
      margin: '4px 12px 0 14px', minWidth: 0,
      color: 'var(--dsw-alias-label-caption, var(--dsw-alias-label-tertiary, #8a8f98))', pointerEvents: 'none', userSelect: 'none',
    };
    const ghostWrapStyle = { whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', wordBreak: 'break-word' };
    const hintStyle = { display: 'inline-block', marginLeft: '8px', fontSize: '11px', lineHeight: '16px', whiteSpace: 'nowrap', opacity: 0.75 };
    const rowStyle = { display: 'flex', alignItems: 'center', gap: '8px', padding: '16px 0', borderBottom: '0.5px solid var(--dsw-alias-border-l2)' };
    const labelStyle = { display: 'flex', flexDirection: 'column', flex: 1, gap: '4px', minWidth: 0, paddingRight: '48px' };
    const titleStyle = { color: 'var(--dsw-alias-label-primary)', fontSize: '14px', fontWeight: 400, lineHeight: '22px' };
    const descriptionStyle = { color: 'var(--dsw-alias-label-tertiary)', fontSize: '12px', fontWeight: 400, lineHeight: '18px' };
    const errorStyle = { color: 'var(--dsw-alias-state-error-primary)', fontSize: '12px', lineHeight: '18px' };

    const editor = () => document.querySelector('[data-composer-input]');
    const editorEmpty = () => { const target = editor(); return target !== null && (target.textContent ?? '').replace(/[\r\n\u200b]/g, '') === ''; };
    const modified = (event) => event.altKey || event.ctrlKey || event.metaKey || event.shiftKey;
    const readyFor = (current, sessionId) => Boolean(current) && current.sessionId === sessionId && !current.running && current.enabled && current.draftEmpty && !current.editing;

    async function readPredictionStream(response, onPreview) {
      const reader = response.body?.getReader?.();
      if (!reader) return response.json();
      const decoder = new TextDecoder();
      const parse = (line) => {
        if (!line.trim()) return undefined;
        let event;
        try { event = JSON.parse(line); } catch { return undefined; }
        if (event?.type === 'preview') { if (typeof event.text === 'string' && event.text !== '') onPreview?.(event.text); return undefined; }
        if (event?.type === 'done') return event;
        if (event?.type === 'error') throw new Error(typeof event.error?.message === 'string' ? event.error.message : 'prediction failed');
        return undefined;
      };
      let buffer = '';
      try {
        for (;;) {
          const { value, done } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          let newline;
          while ((newline = buffer.indexOf('\n')) >= 0) {
            const event = parse(buffer.slice(0, newline));
            buffer = buffer.slice(newline + 1);
            if (event !== undefined) return event;
          }
        }
        buffer += decoder.decode();
        if (buffer.trim() !== '') { const event = parse(buffer); if (event !== undefined) return event; }
      } finally { try { reader.releaseLock?.(); } catch {} }
      throw new Error('prediction stream ended unexpectedly');
    }

    async function requestPrediction(body, signal, onPreview) {
      const token = typeof window.__DSH_SEER_TOKEN__ === 'string' ? window.__DSH_SEER_TOKEN__ : '';
      if (token === '') throw new Error('prediction token is missing; refresh the page');
      const response = await fetch(ROUTE, {
        method: 'POST', headers: { 'content-type': 'application/json', 'x-dsh-seer-token': token },
        body: JSON.stringify(body), signal, credentials: 'same-origin',
      });
      if (!response.ok) {
        let message = `prediction request failed (HTTP ${response.status})`;
        try {
          const data = await response.json();
          if (typeof data?.error?.message === 'string' && data.error.message !== '') message = data.error.message;
        } catch {}
        throw new Error(message);
      }
      const contentType = response.headers?.get?.('content-type') ?? '';
      return contentType.includes('ndjson') ? readPredictionStream(response, onPreview) : response.json();
    }

    function createBox(initial) {
      let value = initial;
      const listeners = new Set();
      return {
        getSnapshot: () => value,
        subscribe: (listener) => { listeners.add(listener); return () => listeners.delete(listener); },
        set: (next) => {
          if (Object.is(next, value)) return;
          value = next;
          for (const listener of [...listeners]) listener();
        },
      };
    }

    function resolvePreference(config, field, fallback) {
      const synced = config !== null && typeof config === 'object' ? config[field] : undefined;
      if (synced !== null && typeof synced === 'object' && typeof synced.getSnapshot === 'function' && typeof synced.subscribe === 'function') {
        return {
          synced,
          ref: {
            getSnapshot: () => { const value = synced.getSnapshot(); return typeof value === typeof fallback ? value : fallback; },
            subscribe: (listener) => synced.subscribe(listener),
          },
        };
      }
      return { synced: null, ref: createBox(fallback) };
    }

    const suggestionsOf = (value) => {
      const list = Array.isArray(value?.suggestions) ? value.suggestions : typeof value?.suggestion === 'string' ? [value.suggestion] : [];
      return [...new Set(list.filter((item) => typeof item === 'string').map((item) => item.trim()).filter(Boolean))];
    };

    const IDLE = Object.freeze({ sessionId: null, phase: 'idle', text: '', items: [], index: 0, hidden: false, previewed: false });
    const readyState = (sessionId, items, hidden, previewed = false) => ({ sessionId, phase: 'ready', text: items[0], items: [...items], index: 0, hidden, previewed });

    function createPrediction() {
      const box = createBox(IDLE);
      let current = null, hidden = false;
      const cancel = () => { if (current !== null) { current.controller.abort(); current = null; } };
      const live = (sessionId, controller) => current?.controller === controller && current.sessionId === sessionId && !controller.signal.aborted;
      return {
        getSnapshot: box.getSnapshot, subscribe: box.subscribe, cancel,
        matches: (sessionId, controller) => current?.controller === controller && current.sessionId === sessionId,
        setHidden: (next) => {
          next = next === true;
          if (hidden === next) return;
          hidden = next;
          const state = box.getSnapshot();
          if (state.sessionId !== null && state.phase !== 'idle') box.set({ ...state, hidden });
        },
        clear: (sessionId) => {
          const state = box.getSnapshot();
          if (sessionId !== undefined && state.sessionId !== null && state.sessionId !== sessionId) return;
          cancel();
          if (state.phase !== 'idle' || state.sessionId !== null) box.set(IDLE);
        },
        begin: (sessionId, controller) => {
          cancel(); current = { controller, sessionId };
          box.set({ sessionId, phase: 'loading', text: '', items: [], index: 0, hidden, previewed: false });
        },
        preview: (sessionId, controller, text) => {
          if (!live(sessionId, controller) || text === '') return;
          const state = box.getSnapshot();
          if (state.phase === 'preview' && state.sessionId === sessionId && state.text === text && !state.hidden) return;
          box.set({ sessionId, phase: 'preview', text, items: [text], index: 0, hidden, previewed: true });
        },
        restore: (sessionId, items) => {
          if (current === null && box.getSnapshot().phase === 'idle' && Array.isArray(items) && items.length > 0) box.set(readyState(sessionId, items, hidden));
        },
        settle: (sessionId, controller, items) => {
          if (!live(sessionId, controller)) return;
          const previewed = box.getSnapshot().phase === 'preview';
          current = null;
          box.set(Array.isArray(items) && items.length > 0 ? readyState(sessionId, items, hidden, previewed) : IDLE);
        },
        fail: (sessionId, controller) => {
          if (current?.controller !== controller || current.sessionId !== sessionId || controller.signal.aborted) return;
          current = null; box.set(IDLE);
        },
        cycle: (delta) => {
          const state = box.getSnapshot();
          if (state.phase !== 'ready' || state.items.length < 2) return false;
          const index = (state.index + delta + state.items.length) % state.items.length;
          box.set({ ...state, index, text: state.items[index], previewed: false });
          return true;
        },
      };
    }

    function SeerGhost({ prediction, useEnabled, useMultiCandidate, t, sessionId }) {
      const state = React.useSyncExternalStore(prediction.subscribe, prediction.getSnapshot);
      const enabled = useEnabled((value) => value !== false), multi = useMultiCandidate((value) => value === true);
      if (!enabled || state.hidden || (state.phase !== 'ready' && state.phase !== 'preview') || state.sessionId !== sessionId || state.text === '') return null;
      const text = multi ? state.text : (state.items[0] ?? state.text);
      const hint = multi && state.items.length > 1
        ? `${state.index + 1}/${state.items.length} · ${t('prediction.cycleHint')} · ${t('prediction.pressTabToAccept')}`
        : t('prediction.pressTabToAccept');
      return h('div', { 'data-dsh-seer': 'ghost', 'data-phase': state.phase, ...(state.previewed ? { 'data-previewed': 'true' } : {}), 'aria-hidden': true, style: ghostStyle },
        h('div', { style: ghostWrapStyle },
          h('span', { key: state.index, 'data-dsh-seer': 'text' }, text),
          state.phase === 'preview' ? null : h('span', { 'data-dsh-seer': 'hint', style: hintStyle }, hint)));
    }

    function SeerDock(props) {
      const { session, input, inputActions, predict, prediction, useEnabled, useMultiCandidate, useStreaming, t, sessionId } = props;
      const enabled = useEnabled((value) => value !== false);
      const multi = useMultiCandidate((value) => value === true);
      const streaming = useStreaming((value) => value === true);
      const state = React.useSyncExternalStore(prediction.subscribe, prediction.getSnapshot);
      const [editing, setEditing] = React.useState(false);
      const running = session?.running === true;
      const draftEmpty = (typeof input?.draft === 'string' ? input.draft : '') === '';
      const previous = React.useRef({ sessionId, running }), timer = React.useRef(null), composing = React.useRef(false), latest = React.useRef({});
      latest.current = { sessionId, running, enabled, draftEmpty, multi, streaming, editing };

      const stop = React.useCallback(() => {
        if (timer.current !== null) { clearTimeout(timer.current); timer.current = null; }
        prediction.cancel();
      }, [prediction]);
      const dismiss = React.useCallback(() => { stop(); prediction.clear(sessionId); }, [stop, prediction, sessionId]);
      React.useEffect(() => () => { stop(); prediction.clear(sessionId); }, [stop, prediction, sessionId]);

      const ghostAllowed = enabled && !running && draftEmpty && !editing && editorEmpty();
      React.useEffect(() => { prediction.setHidden(!ghostAllowed); }, [prediction, ghostAllowed]);
      React.useEffect(() => { if (draftEmpty && !composing.current) setEditing(false); }, [draftEmpty]);

      React.useEffect(() => {
        const prior = previous.current;
        previous.current = { sessionId, running };
        const switched = prior.sessionId !== sessionId;
        if (switched) { composing.current = false; setEditing(false); }
        if (switched || running || !enabled) { stop(); prediction.clear(); return; }
        if (!draftEmpty) {
          if (timer.current !== null) { clearTimeout(timer.current); timer.current = null; }
          return;
        }
        if (!prior.running || !sessionId || composing.current) return;
        timer.current = setTimeout(() => {
          timer.current = null;
          if (!readyFor(latest.current, sessionId) || composing.current || !editorEmpty()) return;
          const controller = new AbortController();
          const active = () => !controller.signal.aborted && prediction.matches(sessionId, controller);
          prediction.begin(sessionId, controller);
          const deadline = setTimeout(() => {
            if (!prediction.matches(sessionId, controller)) return;
            prediction.fail(sessionId, controller); controller.abort();
          }, 35000);
          controller.signal.addEventListener('abort', () => clearTimeout(deadline), { once: true });
          const { multi: useMulti, streaming: useStream } = latest.current;
          const body = { sessionId, ...(useMulti ? { multiCandidate: true } : {}), ...(useStream ? { streaming: true } : {}) };
          let previewFrame = 0, pendingPreview = null;
          const queuePreview = (text) => {
            if (!active()) return;
            pendingPreview = text;
            if (typeof requestAnimationFrame !== 'function') {
              const next = pendingPreview; pendingPreview = null;
              prediction.preview(sessionId, controller, next);
              return;
            }
            if (previewFrame !== 0) return;
            previewFrame = requestAnimationFrame(() => {
              previewFrame = 0;
              const next = pendingPreview; pendingPreview = null;
              if (next !== null && active()) prediction.preview(sessionId, controller, next);
            });
          };
          Promise.resolve()
            .then(() => controller.signal.aborted ? null : predict(body, controller.signal, queuePreview))
            .then((value) => { if (active()) prediction.settle(sessionId, controller, suggestionsOf(value)); },
              () => { if (active()) prediction.fail(sessionId, controller); })
            .finally(() => clearTimeout(deadline));
        }, 250);
      }, [sessionId, running, enabled, draftEmpty, predict, prediction, stop]);

      React.useEffect(() => {
        if (!sessionId || !enabled) return undefined;
        const controller = new AbortController();
        const body = { sessionId, cachedOnly: true };
        if (latest.current.multi) body.multiCandidate = true;
        Promise.resolve()
          .then(() => controller.signal.aborted ? null : predict(body, controller.signal))
          .then((value) => {
            if (controller.signal.aborted || !latest.current.enabled || latest.current.sessionId !== sessionId || latest.current.running) return;
            const items = suggestionsOf(value);
            if (items.length > 0) prediction.restore(sessionId, items);
          }, () => {});
        return () => controller.abort();
      }, [sessionId, enabled, predict, prediction]);

      const shownText = multi ? state.text : (state.items[0] ?? state.text);
      const visible = enabled && !running && draftEmpty && !editing && editorEmpty() && !state.hidden
        && (state.phase === 'ready' || state.phase === 'preview') && state.sessionId === sessionId && shownText !== '';
      const canInsert = visible && state.phase === 'ready';
      const canCycle = canInsert && multi && state.items.length > 1;
      const liveText = React.useRef(shownText);
      liveText.current = shownText;

      React.useEffect(() => {
        const inEditor = (target) => { const root = editor(); return root !== null && (target === root || root.contains(target)); };
        const onEdit = (event) => {
          if (!inEditor(event.target)) return;
          if (event.type === 'compositionstart') composing.current = true;
          setEditing(true);
        };
        const onCompositionEnd = () => {
          composing.current = false;
          if (editorEmpty() && latest.current.draftEmpty) setEditing(false);
        };
        const onSubmit = (event) => {
          const card = document.querySelector('[data-composer-card]');
          if (card !== null && (card.contains(event.target) || event.target?.contains?.(card))) dismiss();
        };
        const onKeyDown = (event) => {
          if (!inEditor(document.activeElement) || event.defaultPrevented || composing.current || event.isComposing || event.keyCode === 229) return;
          if (event.key === 'Escape' || event.key === 'Enter') {
            if (event.key === 'Escape' && visible) { event.preventDefault(); event.stopPropagation(); }
            dismiss(); return;
          }
          if (!visible || !editorEmpty()) return;
          if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
            if (canCycle && !modified(event) && prediction.cycle(event.key === 'ArrowDown' ? 1 : -1)) {
              event.preventDefault(); event.stopPropagation();
            }
            return;
          }
          if (!canInsert || event.key !== 'Tab' || modified(event)) return;
          if (inputActions?.insertText?.(liveText.current, inputActions.captureInsertion?.())) {
            event.preventDefault(); event.stopPropagation(); dismiss(); editor()?.focus();
          }
        };
        const handlers = {
          beforeinput: onEdit, input: onEdit, paste: onEdit, drop: onEdit, compositionstart: onEdit,
          compositionend: onCompositionEnd, submit: onSubmit, keydown: onKeyDown,
        };
        for (const [type, handler] of Object.entries(handlers)) window.addEventListener(type, handler, true);
        return () => { for (const [type, handler] of Object.entries(handlers)) window.removeEventListener(type, handler, true); };
      }, [visible, canInsert, canCycle, inputActions, dismiss, prediction]);

      if (!canInsert) return null;
      const prefix = multi && state.items.length > 1 ? `${shownText} (${state.index + 1}/${state.items.length})` : shownText;
      return h('span', { role: 'status', 'aria-live': 'polite', style: hiddenStyle }, `${prefix} — ${t('prediction.pressTabToAccept')}`);
    }

    function useToggle(onChange) {
      const [busy, setBusy] = React.useState(false), [failed, setFailed] = React.useState(false);
      const change = React.useCallback((next) => {
        setFailed(false); setBusy(true);
        void (async () => {
          try { await onChange(next); } catch { setFailed(true); } finally { setBusy(false); }
        })();
      }, [onChange]);
      return { busy, failed, change };
    }

    function toggleRow({ field, row, title, description, checked, toggle, t }) {
      return h('div', { key: field, 'data-dsh-seer': row, 'data-field': field, style: rowStyle },
        h('div', { style: labelStyle },
          h('div', { style: titleStyle }, title), h('div', { style: descriptionStyle }, description),
          toggle.failed && h('div', { role: 'alert', style: errorStyle }, t('settings.error'))),
        h(Switch, { checked, disabled: toggle.busy, label: title, onChange: toggle.change }));
    }

    function SeerSettings({ useEnabled, setEnabled, t }) {
      const enabled = useEnabled((value) => value !== false);
      const toggle = useToggle(setEnabled);
      return toggleRow({ field: 'enabled', row: 'settings-row', title: t('settings.title'), description: t('settings.description'), checked: enabled, toggle, t });
    }

    const noopSubscribe = () => () => {};
    const EMPTY_CATALOG = Object.freeze({ status: 'idle', value: null, error: null });
    const emptyCatalogSnapshot = () => EMPTY_CATALOG;

    function SeerPluginSettings({ view, modelCatalog, usePredictionModel, setPredictionModel, useStyleSamples, setStyleSamples, useMultiCandidate, setMultiCandidate, useStreaming, setStreaming, t }) {
      const binding = React.useSyncExternalStore(modelCatalog?.subscribe ?? noopSubscribe, modelCatalog?.getSnapshot ?? emptyCatalogSnapshot);
      const catalogStore = binding?.store ?? null;
      const catalog = React.useSyncExternalStore(catalogStore?.subscribe ?? noopSubscribe, catalogStore?.getSnapshot ?? emptyCatalogSnapshot);
      const predictionModel = usePredictionModel((value) => typeof value === 'string' ? value : '');
      const styleSamples = useStyleSamples((value) => value !== false);
      const multi = useMultiCandidate((value) => value === true);
      const streaming = useStreaming((value) => value === true);
      const modelSave = useToggle(setPredictionModel);
      const toggles = [useToggle(setStyleSamples), useToggle(setMultiCandidate), useToggle(setStreaming)];
      const [draftModel, setDraftModel] = React.useState(predictionModel);
      const [modelMenuOpen, setModelMenuOpen] = React.useState(false);
      React.useEffect(() => { setDraftModel(predictionModel); }, [predictionModel]);
      React.useEffect(() => {
        if (binding !== null && catalog?.status === 'idle') void Promise.resolve(binding.load?.()).catch(() => {});
      }, [binding, catalog?.status]);
      if (view === 'summary') return null;
      const groups = Array.isArray(catalog?.value?.groups)
        ? catalog.value.groups.filter((group) => group !== null && typeof group === 'object' && typeof group.id === 'string' && Array.isArray(group.models))
        : [];
      const selectableGroups = groups.map((group) => ({
        id: group.id, name: group.name || group.id,
        models: group.models.filter((model) => model !== null && typeof model === 'object' && typeof model.id === 'string'),
      })).filter((group) => group.models.length > 0);
      const known = predictionModel === '' || selectableGroups.some((group) => group.models.some((model) => `${group.id}:${model.id}` === predictionModel));
      const commitModel = (raw) => {
        const next = typeof raw === 'string' ? raw.trim() : '';
        if (next !== predictionModel) modelSave.change(next);
      };
      let selectedLabel = t('detail.predictionModel.follow');
      if (predictionModel !== '') {
        selectedLabel = predictionModel;
        for (const group of selectableGroups) {
          const match = group.models.find((model) => `${group.id}:${model.id}` === predictionModel);
          if (match !== undefined) { selectedLabel = match.name || match.id; break; }
        }
      }
      let control;
      if (binding !== null && typeof Menu === 'function') {
        const items = [{ id: '', label: t('detail.predictionModel.follow') }];
        if (predictionModel !== '' && !known) items.push({ id: predictionModel, label: predictionModel });
        for (const group of selectableGroups) {
          items.push({ type: 'label', id: `group:${group.id}`, text: group.name });
          for (const model of group.models) items.push({ id: `${group.id}:${model.id}`, label: model.name || model.id });
        }
        const open = modelMenuOpen && !modelSave.busy;
        control = h(Menu, {
          open, onClose: () => setModelMenuOpen(false), items, selectedId: predictionModel,
          portal: true, autoFocus: true, align: 'end', minWidthFromAnchor: true,
          onSelect: (key) => {
            setModelMenuOpen(false);
            if (key !== predictionModel) modelSave.change(key);
          },
          anchor: h('button', {
            type: 'button', 'data-dsh-seer': 'model-trigger', 'aria-label': t('detail.predictionModel.title'),
            'aria-haspopup': 'menu', 'aria-expanded': open, disabled: modelSave.busy,
            onClick: () => setModelMenuOpen((value) => !value),
          }, h('span', null, selectedLabel), h(IconChevronDownOutlineRegular ?? 'span', { 'aria-hidden': true })),
        });
      } else if (binding !== null) {
        const options = [h('option', { key: '', value: '' }, t('detail.predictionModel.follow'))];
        if (predictionModel !== '' && !known) options.push(h('option', { key: predictionModel, value: predictionModel }, predictionModel));
        for (const group of selectableGroups) {
          options.push(h('optgroup', { key: group.id, label: group.name },
            group.models.map((model) => h('option', { key: `${group.id}:${model.id}`, value: `${group.id}:${model.id}` }, model.name || model.id))));
        }
        control = h('select', {
          'data-dsh-seer': 'model-select', 'aria-label': t('detail.predictionModel.title'), value: predictionModel, disabled: modelSave.busy,
          onChange: (event) => commitModel(event?.target?.value),
        }, options);
      } else {
        control = h('input', {
          'data-dsh-seer': 'model-input', type: 'text', 'aria-label': t('detail.predictionModel.title'), placeholder: t('detail.predictionModel.placeholder'),
          value: draftModel, disabled: modelSave.busy,
          onChange: (event) => setDraftModel(typeof event?.target?.value === 'string' ? event.target.value : ''),
          onBlur: () => commitModel(draftModel),
          onKeyDown: (event) => { if (event?.key === 'Enter') { event.preventDefault?.(); commitModel(draftModel); } },
        });
      }
      const modelRow = h('div', { 'data-dsh-seer': 'plugin-setting', 'data-field': 'predictionModel', style: rowStyle },
        h('div', { style: { ...labelStyle, paddingRight: '16px' } }, h('div', { style: titleStyle }, t('detail.predictionModel.title'))),
        h('div', { style: { display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: '4px', flex: '0 1 220px', minWidth: 0 } },
          control,
          modelSave.failed && h('div', { role: 'alert', style: errorStyle }, t('settings.error'))));
      const rows = [['styleSamples', styleSamples], ['multiCandidate', multi], ['streaming', streaming]];
      return h('div', { 'data-dsh-seer': 'plugin-settings', style: { display: 'flex', flexDirection: 'column' } },
        modelRow,
        rows.map(([field, checked], index) => toggleRow({
          field, row: 'plugin-setting', title: t(`detail.${field}.title`), description: t(`detail.${field}.description`), checked, toggle: toggles[index], t,
        })));
    }

    const inject = ['slots', 'locale', 'configForms'];

    function apply(ctx, config) {
      ctx.effect(() => ctx.locale.register(NS, { en, zh }), 'dsh-seer: dictionaries');
      const prediction = createPrediction();
      const defaults = { enabled: true, predictionModel: '', multiCandidate: false, streaming: false, styleSamples: true };
      const preferences = Object.fromEntries(Object.entries(defaults).map(([field, fallback]) => [field, resolvePreference(config, field, fallback)]));
      const hooks = Object.fromEntries(Object.entries(preferences).map(([field, preference]) => [field, preference.ref]));
      const form = ctx.configForms.get(NS);
      const setters = Object.fromEntries(Object.entries(preferences).map(([field, preference]) => [field, preference.synced !== null
        ? async (next) => { if (!await form.set(field, next)) throw new Error('setting was not accepted'); }
        : async (next) => { preference.ref.set(next); }]));
      const face = () => ({ predict: requestPrediction, prediction, hooks });
      const modelCatalog = createBox(null);
      if (typeof ctx.inject === 'function') ctx.inject(['modelDirectories'], (scope) => {
        const service = scope?.modelDirectories;
        if (!service?.catalogState) return;
        const binding = { store: service.catalogState, load: () => service.readCatalog() };
        modelCatalog.set(binding);
        scope.effect?.(() => () => { if (modelCatalog.getSnapshot() === binding) modelCatalog.set(null); }, 'dsh-seer: model catalog');
      });

      ctx.effect(() => {
        const style = document.createElement('style');
        style.id = STYLE_ID; style.textContent = CSS;
        (document.head ?? document.documentElement).appendChild(style);
        return () => style.remove();
      }, 'dsh-seer: style');

      const slot = (name, options, component) => ctx.slots.inject(name, () => ctx.slots.register({ name, locale: NS, ...options }, component));
      slot('conversation.input.overlay', { id: 'dsh-seer', order: 5, inject: face }, SeerGhost);
      slot('conversation.input.dock', { id: 'dsh-seer', order: 12, inject: face }, SeerDock);
      slot('plugins.bundle.config', {
        key: 'dsh-seer', inject: () => ({
          hooks, modelCatalog, setPredictionModel: setters.predictionModel, setStyleSamples: setters.styleSamples,
          setMultiCandidate: setters.multiCandidate, setStreaming: setters.streaming,
        }),
      }, SeerPluginSettings);
      slot('settings.general.group.interaction.item', { id: 'dsh-seer', order: 10, inject: () => ({ hooks, setEnabled: setters.enabled }) }, SeerSettings);
      ctx.effect(() => () => prediction.clear(), 'dsh-seer: cleanup');
    }

    return { inject, apply };
  },
});
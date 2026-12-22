/** Client half: schedules predictions, renders ghost text and settings controls. */

window.__ModuleLoader__.load({
  id: 'dsh-seer',
  factory(require) {
    const React = require('react');
    const { Switch } = require('@deepseek-ai/dsh-client-ui-primitives/client');
    const h = React.createElement;
    const NS = 'dsh-seer', ROUTE = '/dsh-seer/predict', STYLE_ID = 'dsh-seer-style';

    const zh = {
      'prediction.pressTabToAccept': '按 Tab 填入', 'prediction.cycleHint': '↑↓ 切换', 'prediction.generating': '正在生成…',
      'settings.title': '显示输入预测',
      'settings.description': '回复后预测下一条消息，按 Tab 填入',
      'settings.error': '未能保存设置，请稍后重试',
      'detail.styleSamples.title': '学习写作风格', 'detail.styleSamples.description': '从历史消息学习你的表达风格',
      'detail.multiCandidate.title': '多候选预测', 'detail.multiCandidate.description': '最多 3 条，按 ↑/↓ 切换',
      'detail.streaming.title': '流式预览', 'detail.streaming.description': '生成时实时显示',
    };
    const en = {
      'prediction.pressTabToAccept': 'Press Tab to insert', 'prediction.cycleHint': '↑↓ to switch', 'prediction.generating': 'Generating…',
      'settings.title': 'Show input predictions',
      'settings.description': 'Suggest your next message after a reply; press Tab to insert',
      'settings.error': 'Could not save the setting. Try again.',
      'detail.styleSamples.title': 'Learn writing style', 'detail.styleSamples.description': 'Learn your tone and wording from earlier messages',
      'detail.multiCandidate.title': 'Multiple candidates', 'detail.multiCandidate.description': 'Up to 3 options, switch with ↑/↓',
      'detail.streaming.title': 'Streaming preview', 'detail.streaming.description': 'Show text as it is generated',
    };

    const CSS = '[data-composer-card]:has([data-dsh-seer="ghost"]) [data-composer-placeholder]{display:none!important}'
      + '@keyframes dsh-seer-in{from{opacity:0;transform:translateY(2px)}}'
      + '@keyframes dsh-seer-swap{from{opacity:.2;transform:translateX(4px)}}'
      + '@keyframes dsh-seer-pulse{50%{opacity:.45}}'
      + '[data-dsh-seer="ghost"]{animation:dsh-seer-in .16s ease-out}'
      + '[data-dsh-seer="ghost"][data-phase="ready"]:not([data-previewed]) [data-dsh-seer="text"]{animation:dsh-seer-swap .14s ease-out}'
      + '[data-dsh-seer="ghost"][data-phase="preview"] [data-dsh-seer="hint"]{animation:dsh-seer-pulse 1.1s ease-in-out infinite}'
      + '@media(prefers-reduced-motion:reduce){[data-dsh-seer="ghost"],[data-dsh-seer="ghost"] [data-dsh-seer="text"],[data-dsh-seer="ghost"] [data-dsh-seer="hint"]{animation:none}}';
    const hiddenStyle = { position: 'absolute', width: '1px', height: '1px', overflow: 'hidden', clipPath: 'inset(50%)', whiteSpace: 'nowrap' };
    const ghostStyle = {
      position: 'absolute', top: '12px', left: '14px', right: '12px', zIndex: 1, display: 'flex', alignItems: 'center', gap: '8px', minWidth: 0,
      color: 'var(--dsw-alias-label-caption, var(--dsw-alias-label-tertiary, #8a8f98))', pointerEvents: 'none', userSelect: 'none',
    };
    const ghostTextStyle = { flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' };
    const hintStyle = { flexShrink: 0, fontSize: '11px', lineHeight: '16px', whiteSpace: 'nowrap', opacity: 0.75 };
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
            getSnapshot: () => { const value = synced.getSnapshot(); return typeof value === 'boolean' ? value : fallback; },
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
      const hint = state.phase === 'preview' ? t('prediction.generating')
        : multi && state.items.length > 1
          ? `${state.index + 1}/${state.items.length} · ${t('prediction.cycleHint')} · ${t('prediction.pressTabToAccept')}`
          : t('prediction.pressTabToAccept');
      return h('div', { 'data-dsh-seer': 'ghost', 'data-phase': state.phase, ...(state.previewed ? { 'data-previewed': 'true' } : {}), 'aria-hidden': true, style: ghostStyle },
        h('span', { key: state.index, 'data-dsh-seer': 'text', style: ghostTextStyle }, text),
        h('span', { 'data-dsh-seer': 'hint', style: hintStyle }, hint));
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

    function SeerPluginSettings({ view, useStyleSamples, setStyleSamples, useMultiCandidate, setMultiCandidate, useStreaming, setStreaming, t }) {
      const styleSamples = useStyleSamples((value) => value !== false);
      const multi = useMultiCandidate((value) => value === true);
      const streaming = useStreaming((value) => value === true);
      const toggles = [useToggle(setStyleSamples), useToggle(setMultiCandidate), useToggle(setStreaming)];
      if (view === 'summary') return null;
      const rows = [['styleSamples', styleSamples], ['multiCandidate', multi], ['streaming', streaming]];
      return h('div', { 'data-dsh-seer': 'plugin-settings', style: { display: 'flex', flexDirection: 'column' } },
        rows.map(([field, checked], index) => toggleRow({
          field, row: 'plugin-setting', title: t(`detail.${field}.title`), description: t(`detail.${field}.description`), checked, toggle: toggles[index], t,
        })));
    }

    const inject = ['slots', 'locale', 'configForms'];

    function apply(ctx, config) {
      ctx.effect(() => ctx.locale.register(NS, { en, zh }), 'dsh-seer: dictionaries');
      const prediction = createPrediction();
      const defaults = { enabled: true, multiCandidate: false, streaming: false, styleSamples: true };
      const preferences = Object.fromEntries(Object.entries(defaults).map(([field, fallback]) => [field, resolvePreference(config, field, fallback)]));
      const hooks = Object.fromEntries(Object.entries(preferences).map(([field, preference]) => [field, preference.ref]));
      const form = ctx.configForms.get(NS);
      const setters = Object.fromEntries(Object.entries(preferences).map(([field, preference]) => [field, preference.synced !== null
        ? async (next) => { if (!await form.set(field, next === true)) throw new Error('setting was not accepted'); }
        : async (next) => { preference.ref.set(next === true); }]));
      const face = () => ({ predict: requestPrediction, prediction, hooks });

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
        key: 'dsh-seer', inject: () => ({ hooks, setStyleSamples: setters.styleSamples, setMultiCandidate: setters.multiCandidate, setStreaming: setters.streaming }),
      }, SeerPluginSettings);
      slot('settings.general.group.interaction.item', { id: 'dsh-seer', order: 10, inject: () => ({ hooks, setEnabled: setters.enabled }) }, SeerSettings);
      ctx.effect(() => () => prediction.clear(), 'dsh-seer: cleanup');
    }

    return { inject, apply };
  },
});
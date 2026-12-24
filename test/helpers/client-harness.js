import { readFileSync } from 'node:fs';
import vm from 'node:vm';

// Minimal deterministic React + DOM + slot harness for the client bundle.
function createClock() {
  let now = 0;
  let nextId = 1;
  const tasks = new Map();
  const schedule = (callback, delay, interval = false) => {
    const id = nextId++;
    tasks.set(id, { callback, at: now + Number(delay || 0), interval, delay: Number(delay || 0) });
    return id;
  };
  return {
    setTimeout: (callback, delay) => schedule(callback, delay),
    setInterval: (callback, delay) => schedule(callback, delay, true),
    clearTimeout: (id) => tasks.delete(id),
    clearInterval: (id) => tasks.delete(id),
    advance(milliseconds) {
      const until = now + milliseconds;
      for (let count = 0; count < 1000; count++) {
        const next = [...tasks].filter(([, task]) => task.at <= until).sort((a, b) => a[1].at - b[1].at)[0];
        if (!next) { now = until; return; }
        const [id, task] = next;
        now = task.at;
        if (task.interval) task.at += Math.max(1, task.delay);
        else tasks.delete(id);
        task.callback();
      }
      throw new Error('Fake clock exceeded 1000 callbacks');
    },
  };
}

class EventTarget {
  listeners = new Map();
  addEventListener(type, callback, options) {
    const listeners = this.listeners.get(type) ?? [];
    listeners.push({ callback, capture: options === true || options?.capture === true });
    this.listeners.set(type, listeners);
  }
  removeEventListener(type, callback, options) {
    const capture = options === true || options?.capture === true;
    this.listeners.set(type, (this.listeners.get(type) ?? []).filter((item) => item.callback !== callback || item.capture !== capture));
  }
  emit(event, capture) {
    for (const listener of [...(this.listeners.get(event.type) ?? [])]) {
      if (listener.capture !== capture) continue;
      listener.callback(event);
      if (event.immediatePropagationStopped) break;
    }
  }
}

function createDOM() {
  const window = new EventTarget();
  const document = new EventTarget();
  class Element extends EventTarget {
    constructor(tagName) {
      super();
      this.tagName = tagName.toUpperCase();
      this.nodeType = 1;
      this.attributes = new Map();
      this.childNodes = [];
      this.parentElement = null;
      this.style = { minHeight: '', cssText: '', remove() {} };
    }
    get id() { return this.getAttribute('id') ?? ''; }
    set id(value) { this.setAttribute('id', value); }
    get children() { return this.childNodes.filter((child) => child.nodeType === 1); }
    get isConnected() { return this === document.documentElement || Boolean(this.parentElement?.isConnected); }
    get textContent() { return this.childNodes.map((child) => child.nodeType === 3 ? child.nodeValue : child.textContent).join(''); }
    set textContent(value) { this.childNodes = value ? [{ nodeType: 3, nodeValue: String(value), parentElement: this }] : []; }
    setAttribute(name, value) { this.attributes.set(name, String(value)); }
    getAttribute(name) { return this.attributes.get(name) ?? null; }
    hasAttribute(name) { return this.attributes.has(name); }
    appendChild(child) { child.remove?.(); child.parentElement = this; this.childNodes.push(child); return child; }
    append(...children) { for (const child of children) this.appendChild(child); }
    remove() {
      if (!this.parentElement) return;
      this.parentElement.childNodes = this.parentElement.childNodes.filter((child) => child !== this);
      this.parentElement = null;
    }
    contains(element) { return this === element || this.children.some((child) => child.contains(element)); }
    matches(selector) {
      const value = selector.trim();
      if (value.startsWith('#')) return this.id === value.slice(1);
      const attr = value.match(/^\[([^=\]]+)(?:=["']?([^"'\]]+)["']?)?\]$/);
      if (attr) return attr[2] === undefined ? this.hasAttribute(attr[1]) : this.getAttribute(attr[1]) === attr[2];
      return this.tagName.toLowerCase() === value.toLowerCase();
    }
    querySelector(selector) {
      for (const child of this.children) {
        if (child.matches(selector)) return child;
        const found = child.querySelector(selector);
        if (found) return found;
      }
      return null;
    }
    focus() { document.activeElement = this; }
  }
  document.createElement = (tag) => new Element(tag);
  document.documentElement = new Element('html');
  document.head = document.documentElement.appendChild(new Element('head'));
  document.body = document.documentElement.appendChild(new Element('body'));
  document.querySelector = (selector) => document.documentElement.querySelector(selector);
  document.getElementById = (id) => document.querySelector(`#${id}`);
  const card = document.body.appendChild(new Element('div'));
  card.setAttribute('data-composer-card', 'true');
  const editor = card.appendChild(new Element('div'));
  editor.setAttribute('data-composer-input', 'true');
  editor.setAttribute('contenteditable', 'true');
  const button = card.appendChild(new Element('button'));
  document.activeElement = editor;
  function dispatch(type, init = {}) {
    const event = {
      type, target: init.target ?? document.activeElement, key: '', keyCode: 0,
      altKey: false, ctrlKey: false, metaKey: false, shiftKey: false, isComposing: false,
      defaultPrevented: false, propagationStopped: false, immediatePropagationStopped: false,
      preventDefault() { this.defaultPrevented = true; },
      stopPropagation() { this.propagationStopped = true; },
      stopImmediatePropagation() { this.immediatePropagationStopped = true; this.propagationStopped = true; },
      ...init,
    };
    const ancestors = [];
    for (let node = event.target; node; node = node.parentElement) ancestors.push(node);
    const path = [window, document, ...ancestors.reverse()];
    event.composedPath = () => [...path].reverse();
    for (const node of path) { node.emit(event, true); if (event.propagationStopped) return event; }
    for (const node of path.reverse()) { node.emit(event, false); if (event.propagationStopped) return event; }
    return event;
  }
  return { window, document, card, editor, button, dispatch };
}

function createReact() {
  let current;
  const sameDeps = (a, b) => Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((value, index) => Object.is(value, b[index]));
  const hook = (initial) => {
    const index = current.index++;
    if (!(index in current.hooks)) current.hooks[index] = initial();
    return current.hooks[index];
  };
  const React = {
    createElement: (type, props, ...children) => ({ type, props: { ...props, children } }),
    useRef: (value) => hook(() => ({ current: value })),
    useMemo(factory, deps) {
      const state = hook(() => ({ initialized: false }));
      if (!state.initialized || !sameDeps(state.deps, deps)) {
        state.initialized = true; state.deps = deps; state.value = factory();
      }
      return state.value;
    },
    useCallback(callback, deps) { return React.useMemo(() => callback, deps); },
    useEffect(effect, deps) {
      const state = hook(() => ({ initialized: false }));
      if (!state.initialized || !sameDeps(state.deps, deps)) {
        state.initialized = true; state.deps = deps;
        current.effects.push(() => { state.cleanup?.(); state.cleanup = effect(); });
      }
    },
    useState(initial) {
      const runner = current;
      const state = hook(() => ({ value: typeof initial === 'function' ? initial() : initial }));
      state.set ??= (next) => {
        const value = typeof next === 'function' ? next(state.value) : next;
        if (!Object.is(value, state.value)) { state.value = value; runner.dirty = true; }
      };
      return [state.value, state.set];
    },
    useSyncExternalStore(subscribe, getSnapshot) {
      const runner = current;
      const state = hook(() => ({}));
      if (state.subscribe !== subscribe) {
        state.cleanup?.(); state.subscribe = subscribe;
        state.cleanup = subscribe(() => { runner.dirty = true; });
      }
      return getSnapshot();
    },
  };
  function mount(component, props) {
    const runner = {
      hooks: [], effects: [], dirty: true, mounted: true, props, output: null,
      render() {
        for (let count = 0; this.dirty && this.mounted; count++) {
          if (count > 50) throw new Error('React harness exceeded 50 renders');
          this.dirty = false; this.index = 0; current = this;
          this.output = component(this.props); current = undefined;
          for (const effect of this.effects.splice(0)) effect();
        }
      },
      update(next) { this.props = { ...this.props, ...next }; this.dirty = true; this.render(); },
      unmount() { if (!this.mounted) return; this.mounted = false; for (const state of this.hooks) state.cleanup?.(); },
    };
    return runner;
  }
  return { React, mount };
}

function findElement(tree, predicate) {
  if (!tree || typeof tree !== 'object') return null;
  if (Array.isArray(tree)) {
    for (const child of tree) { const found = findElement(child, predicate); if (found) return found; }
    return null;
  }
  if (typeof tree.type === 'function') return findElement(tree.type(tree.props), predicate);
  if (predicate(tree)) return tree;
  for (const child of tree.props?.children.flat(Infinity) ?? []) {
    const found = findElement(child, predicate); if (found) return found;
  }
  return null;
}

function injectFace(React, face) {
  const props = { ...face };
  if (face?.hooks) {
    for (const [name, store] of Object.entries(face.hooks)) {
      const hookName = `use${name[0].toUpperCase()}${name.slice(1)}`;
      props[hookName] = (selector = (value) => value) => React.useSyncExternalStore(store.subscribe, () => selector(store.getSnapshot()));
    }
    delete props.hooks;
  }
  return props;
}

export async function createClientHarness(options = {}) {
  const clock = createClock();
  const dom = createDOM();
  const { React, mount } = createReact();
  const requests = [];
  const cacheRequests = [];
  const inserted = [];
  const slots = new Map();
  let plugin;
  const makeField = (initial) => {
    let value = initial;
    const listeners = new Set();
    return {
      ref: {
        getSnapshot: () => value,
        subscribe: (listener) => { listeners.add(listener); return () => listeners.delete(listener); },
      },
      get: () => value,
      set: (next) => {
        if (value === next) return;
        value = next;
        for (const listener of [...listeners]) listener();
      },
    };
  };
  const fields = {
    enabled: makeField(options.enabled ?? true),
    predictionModel: makeField(options.predictionModel ?? ''),
    multiCandidate: makeField(options.multiCandidate ?? false),
    streaming: makeField(options.streaming ?? false),
    styleSamples: makeField(options.styleSamples ?? true),
  };
  const form = {
    set: async (field, value) => {
      if (!Object.hasOwn(fields, field)) return false;
      const accepted = options.formSet === undefined ? true : await options.formSet(field, value);
      if (!accepted) return false;
      fields[field].set(value);
      return true;
    },
  };
  const modelCatalogField = options.catalog === undefined ? null : makeField(options.catalog);
  const modelReads = [];
  const disposers = [];
  let disposed = false;
  const Switch = ({ checked, onChange, label, disabled }) => React.createElement('button', {
    type: 'button', role: 'switch', 'aria-checked': checked, 'aria-label': label, disabled,
    onClick: () => { if (!disabled) onChange(!checked); },
  });
  const Menu = ({ open, items = [], onSelect, anchor }) => React.createElement('div', { 'data-mock-menu': 'true', 'data-open': String(open) },
    anchor,
    open ? items.filter((item) => item.type === undefined).map((item) => React.createElement('button', {
      key: String(item.id), type: 'button', 'data-menu-item': item.id, disabled: item.disabled,
      onClick: () => { if (!item.disabled) onSelect(item.id); },
    }, item.label)) : null);
  const IconChevronDownOutlineRegular = () => React.createElement('svg');
  Object.assign(dom.window, clock, {
    document: dom.document,
    __DSH_SEER_TOKEN__: 'test-token',
    __ModuleLoader__: { load: ({ id, factory }) => {
      if (id !== 'dsh-seer') throw new Error(`Unexpected module id: ${id}`);
      plugin = factory((name) => {
        if (name === 'react') return React;
        if (name === '@deepseek-ai/dsh-client-ui-primitives/client') {
          return options.menu === false ? { Switch } : { Switch, Menu, IconChevronDownOutlineRegular };
        }
        throw new Error(`Unexpected module: ${name}`);
      });
    } },
  });
  const jsonResponse = (body, status = 200) => ({
    ok: status >= 200 && status < 300,
    status,
    headers: { get: (key) => key.toLowerCase() === 'content-type' ? 'application/json; charset=utf-8' : null },
    json: async () => body,
  });
  const createStreamResponse = () => {
    const encoder = new TextEncoder();
    const queue = [];
    let waiter = null;
    let closed = false;
    const notify = () => {
      if (waiter === null) return;
      const resolve = waiter;
      waiter = null;
      resolve();
    };
    const reader = {
      read: async () => {
        while (queue.length === 0) {
          if (closed) return { done: true, value: undefined };
          await new Promise((resolve) => { waiter = resolve; });
        }
        return { done: false, value: queue.shift() };
      },
      releaseLock: () => {},
    };
    return {
      response: {
        ok: true,
        status: 200,
        headers: { get: (key) => key.toLowerCase() === 'content-type' ? 'application/x-ndjson; charset=utf-8' : null },
        body: { getReader: () => reader },
      },
      push(event) {
        queue.push(encoder.encode(`${typeof event === 'string' ? event : JSON.stringify(event)}\n`));
        notify();
      },
      close() {
        closed = true;
        notify();
      },
    };
  };
  const fetch = (url, init) => {
    const request = JSON.parse(init.body);
    if (request.cachedOnly === true) {
      cacheRequests.push({ url, ...init, request });
      return Promise.resolve(jsonResponse(options.cached ?? { suggestion: null, reason: 'cache-miss' }));
    }
    return new Promise((resolve, reject) => {
      requests.push({
        url, ...init, request, reject,
        resolve: (body, status = 200) => resolve(jsonResponse(body, status)),
        stream: () => {
          const stream = createStreamResponse();
          resolve(stream.response);
          return stream;
        },
      });
    });
  };
  const context = vm.createContext({
    ...clock, window: dom.window, document: dom.document, fetch, AbortController, TextDecoder,
    console: { warn() {}, error() {} },
  });
  vm.runInContext(options.source ?? readFileSync(new URL('../../client.js', import.meta.url), 'utf8'), context, { filename: 'client.js' });
  await plugin.apply({
    effect: (fn) => {
      const disposer = fn();
      if (typeof disposer === 'function') disposers.push(disposer);
      return disposer;
    },
    inject: (services, activate) => {
      if (!Array.isArray(services) || !services.includes('modelDirectories') || modelCatalogField === null) return;
      activate({
        modelDirectories: {
          catalogState: modelCatalogField.ref,
          readCatalog: async () => {
            modelReads.push(true);
            if (options.catalogAfterRead !== undefined) modelCatalogField.set(options.catalogAfterRead);
            return modelCatalogField.get();
          },
        },
        effect: (fn) => {
          const disposer = fn();
          if (typeof disposer === 'function') disposers.push(disposer);
          return disposer;
        },
      });
    },
    locale: { register: () => () => {} },
    configForms: {
      get: (namespace) => {
        if (namespace !== 'dsh-seer') throw new Error(`Unexpected settings namespace: ${namespace}`);
        return form;
      },
    },
    slots: {
      inject: (_name, register) => register(),
      register: (slot, component) => { slots.set(slot.name, { slot, component }); return () => {}; },
    },
  }, {
    enabled: fields.enabled.ref,
    predictionModel: fields.predictionModel.ref,
    multiCandidate: fields.multiCandidate.ref,
    streaming: fields.streaming.ref,
    styleSamples: fields.styleSamples.ref,
  });
  const t = (key) => key;
  const inputActions = {
    captureInsertion: () => ({ kind: 'test-insertion' }),
    insertText(text, position) { inserted.push({ text, position }); return true; },
  };
  const ghostSlot = slots.get('conversation.input.overlay');
  const dockSlot = slots.get('conversation.input.dock');
  const settingsSlot = slots.get('settings.general.group.interaction.item');
  const detailSlot = slots.get('plugins.bundle.config');
  const baseProps = {
    sessionId: 'session-a', session: { running: false }, input: { draft: '' }, inputActions, t, ...options.props,
  };
  const dock = mount(dockSlot.component, { ...injectFace(React, dockSlot.slot.inject()), ...baseProps });
  const overlay = mount(ghostSlot.component, {
    ...injectFace(React, ghostSlot.slot.inject()), sessionId: baseProps.sessionId, t,
  });
  const settings = mount(settingsSlot.component, { ...injectFace(React, settingsSlot.slot.inject()), t });
  const detail = mount(detailSlot.component, { ...injectFace(React, detailSlot.slot.inject()), view: 'page', t });
  const findDetailRow = (field) => findElement(detail.output,
    (node) => node.props?.['data-dsh-seer'] === 'plugin-setting' && node.props?.['data-field'] === field);
  const findGhostHint = () => {
    const ghost = findElement(overlay.output, (node) => node.props?.['data-dsh-seer'] === 'ghost');
    return findElement(ghost, (node) => node.props?.['data-dsh-seer'] === 'hint')?.props?.children;
  };
  const flush = async () => {
    for (let i = 0; i < 30; i++) {
      await Promise.resolve();
      dock.render(); overlay.render(); settings.render(); detail.render();
    }
  };
  await flush();
  return {
    ...dom, requests, cacheRequests, inserted, detailSlot, modelReads,
    enabled: () => fields.enabled.get(),
    predictionModel: () => fields.predictionModel.get(),
    multiCandidate: () => fields.multiCandidate.get(),
    streaming: () => fields.streaming.get(),
    styleSamples: () => fields.styleSamples.get(),
    alertText: () => findElement(settings.output, (node) => node.props?.role === 'alert')?.props?.children?.[0],
    detailAlertText: (field) => findElement(findDetailRow(field), (node) => node.props?.role === 'alert')?.props?.children?.[0],
    detailChecked: (field) => findElement(findDetailRow(field), (node) => node.props?.role === 'switch')?.props?.['aria-checked'],
    detailControl: (field, kind) => findElement(findDetailRow(field), (node) => node.props?.['data-dsh-seer'] === kind),
    detailMenuItem: (field, itemId) => findElement(findDetailRow(field), (node) => node.props?.['data-menu-item'] === itemId),
    ghost: () => findElement(overlay.output, (node) => node.props?.['data-dsh-seer'] === 'ghost'),
    ghostText: () => {
      const ghost = findElement(overlay.output, (node) => node.props?.['data-dsh-seer'] === 'ghost');
      const text = findElement(ghost, (node) => node.props?.['data-dsh-seer'] === 'text');
      const value = text?.props?.children;
      return typeof value === 'string' ? value : Array.isArray(value) ? value.join('') : '';
    },
    ghostHint: () => {
      const value = findGhostHint();
      return typeof value === 'string' ? value : Array.isArray(value) ? value.join('') : '';
    },
    async update(props) {
      dock.update(props);
      if (Object.hasOwn(props, 'sessionId')) overlay.update({ sessionId: props.sessionId });
      await flush();
    },
    async advance(ms = 1000) { clock.advance(ms); await flush(); },
    async finishTurn() {
      dock.update({ session: { running: true } });
      await flush();
      dock.update({ session: { running: false } });
      await flush();
    },
    async resolve(index, body, status = 200) { requests[index].resolve(body, status); await flush(); },
    async toggle() {
      settings.render();
      const control = findElement(settings.output, (node) => node.props?.role === 'switch');
      if (control === undefined || control === null) throw new Error('settings switch not rendered');
      control.props.onClick();
      await flush();
    },
    async toggleDetail(field) {
      detail.render();
      const control = findElement(findDetailRow(field), (node) => node.props?.role === 'switch');
      if (control === undefined || control === null) throw new Error(`detail switch ${field} not rendered`);
      control.props.onClick();
      await flush();
    },
    async event(type, init) { const event = dom.dispatch(type, init); await flush(); return event; },
    async unmount() { dock.unmount(); await flush(); },
    flush,
    dispose() {
      if (disposed) return;
      disposed = true;
      dock.unmount(); overlay.unmount(); settings.unmount(); detail.unmount();
      for (const dispose of disposers) dispose();
    },
  };
}
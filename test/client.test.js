import test from 'node:test';
import assert from 'node:assert/strict';
import { createClientHarness } from './helpers/client-harness.js';

async function setup(t, options) {
  const client = await createClientHarness(options);
  t.after(() => client.dispose());
  return client;
}

async function ready(client, suggestion = '请继续实现并验证这些修改') {
  await client.finishTurn();
  await client.advance();
  assert.equal(client.requests.length, 1, 'completed turn should request one prediction');
  await client.resolve(0, { suggestion });
  assert.ok(client.ghost(), 'prediction should appear in the composer overlay');
}

test('idle mount only asks for a cached restore; each completed turn predicts once', async (t) => {
  const client = await setup(t);
  assert.equal(client.cacheRequests.length, 1);
  assert.deepEqual(client.cacheRequests[0].request, { sessionId: 'session-a', cachedOnly: true });
  await client.advance(5000);
  assert.equal(client.requests.length, 0, 'mounting an idle session must not call the model');
  await client.finishTurn();
  await client.update({ session: { running: false } });
  await client.advance(5000);
  await client.update({ session: { running: false } });
  await client.advance(5000);
  assert.equal(client.requests.length, 1);
  assert.equal(client.requests[0].url, '/dsh-seer/predict');
  assert.deepEqual(client.requests[0].request, { sessionId: 'session-a' });
  assert.equal(client.requests[0].headers['x-dsh-seer-token'], 'test-token');
  await client.finishTurn();
  await client.advance();
  assert.equal(client.requests.length, 2);
});

test('a cached Host suggestion restores on mount without a model call', async (t) => {
  const client = await setup(t, { cached: { suggestion: '缓存恢复的下一条消息', cached: true } });
  assert.equal(client.cacheRequests.length, 1);
  assert.equal(client.requests.length, 0);
  assert.ok(client.ghost());
  assert.equal(client.ghostText(), '缓存恢复的下一条消息');
});

test('an existing or whitespace draft suppresses prediction and clearing it does not revive one', async (t) => {
  for (const draft of ['我正在编辑下一条消息', '  ']) {
    const client = await setup(t, { props: { input: { draft } } });
    await client.finishTurn();
    await client.advance(5000);
    assert.equal(client.requests.length, 0);
    await client.update({ input: { draft: '' } });
    await client.advance(5000);
    assert.equal(client.requests.length, 0);
  }
});

test('typing during the settling delay or beforeinput cancels that turn', async (t) => {
  const late = await setup(t);
  await late.finishTurn();
  await late.advance(100);
  await late.update({ input: { draft: 'x' } });
  await late.update({ input: { draft: '' } });
  await late.advance(5000);
  assert.equal(late.requests.length, 0);

  const direct = await setup(t);
  await direct.finishTurn();
  await direct.event('beforeinput', { inputType: 'insertText', data: '新' });
  await direct.advance(5000);
  assert.equal(direct.requests.length, 0);
});

test('disabling during the delay cancels it and re-enabling waits for the next turn', async (t) => {
  const client = await setup(t);
  await client.finishTurn();
  await client.toggle();
  await client.advance(5000);
  assert.equal(client.requests.length, 0);
  await client.toggle();
  await client.advance(5000);
  assert.equal(client.requests.length, 0);
});

test('disabling aborts an in-flight request and ignores late output', async (t) => {
  const client = await setup(t);
  await client.finishTurn();
  await client.advance();
  await client.toggle();
  assert.equal(client.requests[0].signal.aborted, true);
  await client.resolve(0, { suggestion: '旧请求的迟到结果' });
  await client.toggle();
  assert.equal(client.ghost(), null);
});

test('Host-synced disabled preference and settings failures behave correctly', async (t) => {
  const disabled = await setup(t, { enabled: false });
  await disabled.finishTurn();
  await disabled.advance(5000);
  assert.equal(disabled.requests.length, 0);
  await disabled.toggle();
  assert.equal(disabled.enabled(), true);
  await disabled.finishTurn();
  await disabled.advance();
  assert.equal(disabled.requests.length, 1);

  for (const formSet of [async () => false, async () => { throw new Error('offline'); }]) {
    const failed = await setup(t, { formSet });
    await failed.toggle();
    assert.equal(failed.enabled(), true);
    assert.equal(failed.alertText(), 'settings.error');
  }
});

test('disabling a visible prediction removes the ghost and keeps it hidden after re-enabling', async (t) => {
  const client = await setup(t);
  await ready(client);
  await client.toggle();
  assert.equal(client.ghost(), null);
  await client.toggle();
  assert.equal(client.ghost(), null);
});

test('session changes abort requests and late results cannot replace the current session', async (t) => {
  const client = await setup(t);
  await client.finishTurn();
  await client.advance();
  await client.update({ sessionId: 'session-b', session: { running: false } });
  assert.equal(client.requests[0].signal.aborted, true);
  await client.finishTurn();
  await client.advance();
  assert.equal(client.requests.length, 2);
  await client.resolve(1, { suggestion: '当前会话的建议' });
  assert.equal(client.ghostText(), '当前会话的建议');
  await client.resolve(0, { suggestion: '旧会话的建议' });
  assert.equal(client.ghostText(), '当前会话的建议');
});

test('a new turn aborts the previous request and rejects its late result', async (t) => {
  const client = await setup(t);
  await client.finishTurn();
  await client.advance();
  await client.finishTurn();
  assert.equal(client.requests[0].signal.aborted, true);
  await client.advance();
  await client.resolve(1, { suggestion: '新一轮建议' });
  await client.resolve(0, { suggestion: '上一轮建议' });
  assert.equal(client.ghostText(), '新一轮建议');
});

test('unmount and request timeout both clear or abort without late ghosts', async (t) => {
  const unmounted = await setup(t);
  await unmounted.finishTurn();
  await unmounted.advance();
  await unmounted.unmount();
  assert.equal(unmounted.requests[0].signal.aborted, true);
  await unmounted.resolve(0, { suggestion: '卸载后的结果' });
  assert.equal(unmounted.ghost(), null);

  const timeout = await setup(t);
  await timeout.finishTurn();
  await timeout.advance();
  await timeout.advance(40000);
  assert.equal(timeout.requests[0].signal.aborted, true);
  await timeout.resolve(0, { suggestion: '超时后的结果' });
  assert.equal(timeout.ghost(), null);
  await timeout.finishTurn();
  await timeout.advance();
  await timeout.resolve(1, { suggestion: '下轮仍能继续' });
  assert.equal(timeout.ghostText(), '下轮仍能继续');
});

test('Tab accepts into an editable draft without sending; other keys and toolbar focus stay native', async (t) => {
  const client = await setup(t);
  await ready(client, '请补充一个使用示例');
  const accepted = await client.event('keydown', { key: 'Tab' });
  assert.equal(accepted.defaultPrevented, true);
  assert.equal(client.inserted.length, 1);
  assert.equal(client.inserted[0].text, '请补充一个使用示例');
  assert.equal(client.ghost(), null);
  const second = await client.event('keydown', { key: 'Tab' });
  assert.equal(second.defaultPrevented, false);
  assert.equal(client.inserted.length, 1);

  const blocked = await setup(t);
  await ready(blocked);
  blocked.button.focus();
  assert.equal((await blocked.event('keydown', { key: 'Tab' })).defaultPrevented, false);
  assert.equal(blocked.inserted.length, 0);

  const rejected = await setup(t, { props: { inputActions: { captureInsertion: () => null, insertText: () => false } } });
  await ready(rejected);
  assert.equal((await rejected.event('keydown', { key: 'Tab' })).defaultPrevented, false);
  assert.ok(rejected.ghost());
});

test('modified Tab, IME composition and a nonempty live editor are never swallowed', async (t) => {
  const client = await setup(t);
  await ready(client);
  for (const modifier of [{ shiftKey: true }, { ctrlKey: true }, { altKey: true }, { metaKey: true }, { isComposing: true }, { keyCode: 229 }]) {
    const event = await client.event('keydown', { key: 'Tab', ...modifier });
    assert.equal(event.defaultPrevented, false, JSON.stringify(modifier));
    assert.equal(client.inserted.length, 0, JSON.stringify(modifier));
  }
  client.editor.textContent = '已经输入';
  const event = await client.event('keydown', { key: 'Tab' });
  assert.equal(event.defaultPrevented, false);
  assert.equal(client.inserted.length, 0);
});

test('cached prediction stays hidden under an existing draft and appears after it is cleared', async (t) => {
  const client = await setup(t, {
    props: { input: { draft: '先写一点' } },
    cached: { suggestion: '缓存里恢复的建议', cached: true },
  });
  assert.equal(client.cacheRequests.length, 1);
  assert.equal(client.requests.length, 0);
  assert.equal(client.ghost(), null);
  await client.update({ input: { draft: '' } });
  assert.equal(client.ghostText(), '缓存里恢复的建议');
});

test('typing during generation hides the ghost without aborting and clearing the draft restores it', async (t) => {
  const client = await setup(t);
  await client.finishTurn();
  await client.advance();
  assert.equal(client.requests.length, 1);
  await client.update({ input: { draft: '先写点' } });
  assert.equal(client.requests[0].signal.aborted, false);
  assert.equal(client.ghost(), null);
  await client.resolve(0, { suggestion: '后台完成的预测' });
  assert.equal(client.ghost(), null);
  await client.update({ input: { draft: '' } });
  assert.equal(client.ghostText(), '后台完成的预测');
});

test('Escape and Enter dismiss the prediction', async (t) => {
  const esc = await setup(t);
  await ready(esc);
  const escape = await esc.event('keydown', { key: 'Escape' });
  assert.equal(escape.defaultPrevented, true);
  assert.equal(esc.ghost(), null);
  assert.equal(esc.inserted.length, 0);

  const enter = await setup(t);
  await ready(enter);
  const enterEvent = await enter.event('keydown', { key: 'Enter' });
  assert.equal(enterEvent.defaultPrevented, false);
  assert.equal(enter.ghost(), null);
});

test('editing and IME composition hide the ghost without aborting; clearing the draft restores it', async (t) => {
  for (const type of ['beforeinput', 'input', 'paste', 'drop', 'compositionstart']) {
    const client = await setup(t);
    await ready(client);
    assert.ok(client.ghost());
    await client.event(type);
    assert.equal(client.ghost(), null, `${type} hides the ghost`);
    if (type === 'compositionstart') {
      await client.event('compositionend');
      assert.equal(client.ghostText(), '请继续实现并验证这些修改', `${type} restores after composition ends`);
    } else {
      await client.update({ input: { draft: '正在输入' } });
      assert.equal(client.ghost(), null, `${type} stays hidden while the draft is non-empty`);
      await client.update({ input: { draft: '' } });
      assert.equal(client.ghostText(), '请继续实现并验证这些修改', `${type} restores after the draft is cleared`);
    }

    const inFlight = await setup(t);
    await inFlight.finishTurn();
    await inFlight.advance();
    assert.equal(inFlight.requests.length, 1);
    await inFlight.event(type);
    assert.equal(inFlight.requests[0].signal.aborted, false, `${type} keeps the in-flight prediction`);
    assert.equal(inFlight.ghost(), null, `${type} hides while editing`);
    await inFlight.resolve(0, { suggestion: '输入开始之后完成的结果' });
    assert.equal(inFlight.ghost(), null, `${type} keeps the result hidden while editing`);
    if (type === 'compositionstart') {
      await inFlight.event('compositionend');
      assert.equal(inFlight.ghostText(), '输入开始之后完成的结果', `${type} shows the result after composition ends`);
    } else {
      await inFlight.update({ input: { draft: '输入' } });
      await inFlight.update({ input: { draft: '' } });
      assert.equal(inFlight.ghostText(), '输入开始之后完成的结果', `${type} keeps the result for when the draft is cleared`);
    }
  }
});

test('the ghost wraps fully in the composer overlay without resizing the single-line composer', async (t) => {
  const client = await setup(t);
  await ready(client, '一个可接受的建议');
  const ghost = client.ghost();
  assert.equal(ghost.props['data-dsh-seer'], 'ghost');
  const wrap = ghost.props.children[0];
  assert.equal(wrap.props.style.display, undefined);
  assert.equal(wrap.props.style.whiteSpace, 'pre-wrap');
  assert.equal(wrap.props.style.overflowWrap, 'anywhere');
  assert.equal(wrap.props.style.WebkitLineClamp, undefined);
  const text = wrap.props.children[0];
  assert.equal(text.props['data-dsh-seer'], 'text');
  assert.deepEqual(text.props.children, ['一个可接受的建议']);
  assert.equal(ghost.props.style.margin, '4px 12px 0 14px');
  assert.equal(ghost.props['data-previewed'], undefined);
  const hint = wrap.props.children[1];
  assert.equal(hint.props['data-dsh-seer'], 'hint');
  assert.equal(hint.props.style.marginLeft, '8px');
  assert.equal(hint.props.style.display, 'inline-block');
  const style = client.document.getElementById('dsh-seer-style');
  assert.ok(style?.textContent.includes('[data-dsh-seer="ghost"]'));
  assert.ok(style.textContent.includes(':not([data-previewed])'));
  assert.ok(style.textContent.includes('[data-input-scroll]{position:absolute;top:8px;left:0;right:0;z-index:1;'));
  assert.equal(style.textContent.includes('width:0;height:0'), false);
  assert.ok(style.textContent.includes('[data-composer-overlay]{position:relative;inset:auto;height:auto;min-height:36px'));
  assert.ok(style.textContent.includes('[data-composer-overlay] > :not([data-dsh-seer="ghost"]){pointer-events:auto}'));
  assert.equal(style.textContent.includes('[data-composer-input]'), false);
  client.dispose();
  assert.equal(client.document.getElementById('dsh-seer-style'), null);
});

test('plugin detail page shows style samples on by default and the two optional switches off', async (t) => {
  const client = await setup(t);
  assert.equal(client.detailSlot.slot.name, 'plugins.bundle.config');
  assert.equal(client.detailSlot.slot.key, 'dsh-seer');
  assert.equal(client.detailSlot.slot.locale, 'dsh-seer');
  assert.equal(client.detailChecked('styleSamples'), true);
  assert.equal(client.detailChecked('multiCandidate'), false);
  assert.equal(client.detailChecked('streaming'), false);

  await client.toggleDetail('styleSamples');
  assert.equal(client.styleSamples(), false);
  assert.equal(client.detailChecked('styleSamples'), false);
  await client.toggleDetail('styleSamples');
  assert.equal(client.styleSamples(), true);
  assert.equal(client.detailChecked('styleSamples'), true);

  await client.finishTurn();
  await client.advance();
  assert.deepEqual(client.requests[0].request, { sessionId: 'session-a' });
  await client.resolve(0, { suggestion: '默认单候选' });

  await client.toggleDetail('multiCandidate');
  assert.equal(client.multiCandidate(), true);
  assert.equal(client.detailChecked('multiCandidate'), true);
  await client.finishTurn();
  await client.advance();
  assert.deepEqual(client.requests[1].request, { sessionId: 'session-a', multiCandidate: true });
  await client.resolve(1, { suggestion: '候选一', suggestions: ['候选一', '候选二'] });

  await client.toggleDetail('streaming');
  assert.equal(client.streaming(), true);
  assert.equal(client.detailChecked('streaming'), true);
  await client.finishTurn();
  await client.advance();
  assert.deepEqual(client.requests[2].request, { sessionId: 'session-a', multiCandidate: true, streaming: true });
});

test('plugin detail page lists catalog models and saves the chosen prediction model', async (t) => {
  const catalog = {
    status: 'ready', error: null,
    value: {
      groups: [
        { id: 'deepseek-account', name: 'DeepSeek Account', models: [{ id: 'deepseek-flash', name: 'DeepSeek Flash' }, { id: 'deepseek-chat', name: 'DeepSeek Chat' }] },
        { id: 'openai', name: 'OpenAI', models: [{ id: 'gpt-4o-mini', name: 'GPT-4o mini' }] },
      ],
    },
  };
  const client = await setup(t, { catalog });
  const trigger = client.detailControl('predictionModel', 'model-trigger');
  assert.ok(trigger);
  assert.equal(trigger.props['aria-label'], 'detail.predictionModel.title');
  assert.deepEqual(trigger.props.children[0].props.children, ['detail.predictionModel.follow']);
  assert.equal(trigger.props['aria-expanded'], false);
  trigger.props.onClick();
  await client.flush();
  assert.equal(client.detailControl('predictionModel', 'model-trigger').props['aria-expanded'], true);
  assert.ok(client.detailMenuItem('predictionModel', ''));
  assert.ok(client.detailMenuItem('predictionModel', 'deepseek-account:deepseek-flash'));
  assert.ok(client.detailMenuItem('predictionModel', 'deepseek-account:deepseek-chat'));
  const choose = client.detailMenuItem('predictionModel', 'openai:gpt-4o-mini');
  assert.ok(choose);
  choose.props.onClick();
  await client.flush();
  assert.equal(client.predictionModel(), 'openai:gpt-4o-mini');
  const updated = client.detailControl('predictionModel', 'model-trigger');
  assert.deepEqual(updated.props.children[0].props.children, ['GPT-4o mini']);
  assert.equal(updated.props['aria-expanded'], false);
  assert.equal(client.detailAlertText('predictionModel'), undefined);

  updated.props.onClick();
  await client.flush();
  client.detailMenuItem('predictionModel', '').props.onClick();
  await client.flush();
  assert.equal(client.predictionModel(), '');
  assert.deepEqual(client.detailControl('predictionModel', 'model-trigger').props.children[0].props.children, ['detail.predictionModel.follow']);

  const legacy = await setup(t, { catalog, predictionModel: 'legacy:old-model' });
  assert.deepEqual(legacy.detailControl('predictionModel', 'model-trigger').props.children[0].props.children, ['legacy:old-model']);
  legacy.detailControl('predictionModel', 'model-trigger').props.onClick();
  await legacy.flush();
  assert.ok(legacy.detailMenuItem('predictionModel', 'legacy:old-model'));
});

test('native select fallback stays readable when DSH Menu is unavailable', async (t) => {
  const catalog = {
    status: 'ready', error: null,
    value: {
      groups: [
        { id: 'deepseek-account', name: 'DeepSeek Account', models: [{ id: 'deepseek-flash', name: 'DeepSeek Flash' }, { id: 'deepseek-chat', name: 'DeepSeek Chat' }] },
        { id: 'openai', name: 'OpenAI', models: [{ id: 'gpt-4o-mini', name: 'GPT-4o mini' }] },
      ],
    },
  };
  const client = await setup(t, { catalog, menu: false });
  const select = client.detailControl('predictionModel', 'model-select');
  assert.ok(select);
  assert.equal(select.props.value, '');
  const options = select.props.children[0];
  assert.equal(options[0].props.value, '');
  assert.equal(options[1].type, 'optgroup');
  assert.equal(options[1].props.label, 'DeepSeek Account');
  assert.deepEqual(options[1].props.children[0].map((option) => option.props.value), ['deepseek-account:deepseek-flash', 'deepseek-account:deepseek-chat']);
  select.props.onChange({ target: { value: 'openai:gpt-4o-mini' } });
  await client.flush();
  assert.equal(client.predictionModel(), 'openai:gpt-4o-mini');
  assert.equal(client.detailControl('predictionModel', 'model-select').props.value, 'openai:gpt-4o-mini');
  const style = client.document.getElementById('dsh-seer-style');
  assert.ok(style.textContent.includes('[data-dsh-seer="model-select"] option,[data-dsh-seer="model-select"] optgroup'));
});

test('model catalog loads lazily and falls back to a manual provider:model input', async (t) => {
  const loaded = await setup(t, {
    catalog: { status: 'idle', value: null, error: null },
    catalogAfterRead: { status: 'ready', error: null, value: { groups: [{ id: 'p', name: 'Provider', models: [{ id: 'm', name: 'Model' }] }] } },
  });
  assert.equal(loaded.modelReads.length, 1);
  loaded.detailControl('predictionModel', 'model-trigger').props.onClick();
  await loaded.flush();
  assert.ok(loaded.detailMenuItem('predictionModel', 'p:m'));

  const manual = await setup(t);
  const input = manual.detailControl('predictionModel', 'model-input');
  assert.ok(input);
  assert.equal(input.props.value, '');
  input.props.onChange({ target: { value: ' custom:model ' } });
  await manual.flush();
  manual.detailControl('predictionModel', 'model-input').props.onBlur();
  await manual.flush();
  assert.equal(manual.predictionModel(), 'custom:model');
  assert.equal(manual.detailControl('predictionModel', 'model-input').props.value, 'custom:model');
});

test('failing to save the prediction model keeps the old value and shows an inline alert', async (t) => {
  const catalog = { status: 'ready', error: null, value: { groups: [{ id: 'p', name: 'Provider', models: [{ id: 'm', name: 'Model' }] }] } };
  const client = await setup(t, { catalog, formSet: async (field) => field !== 'predictionModel' });
  client.detailControl('predictionModel', 'model-trigger').props.onClick();
  await client.flush();
  client.detailMenuItem('predictionModel', 'p:m').props.onClick();
  await client.flush();
  assert.equal(client.predictionModel(), '');
  assert.deepEqual(client.detailControl('predictionModel', 'model-trigger').props.children[0].props.children, ['detail.predictionModel.follow']);
  assert.equal(client.detailAlertText('predictionModel'), 'settings.error');
});

test('detail switch failures keep the old value and show an inline alert', async (t) => {
  const client = await setup(t, { formSet: async (field) => field !== 'streaming' });
  await client.toggleDetail('multiCandidate');
  assert.equal(client.multiCandidate(), true);
  await client.toggleDetail('streaming');
  assert.equal(client.streaming(), false);
  assert.equal(client.detailAlertText('streaming'), 'settings.error');
  assert.equal(client.detailChecked('streaming'), false);
});

test('multiCandidate switches with Up/Down, wraps, and Tab inserts the selected one', async (t) => {
  const client = await setup(t, { multiCandidate: true });
  await client.finishTurn();
  await client.advance();
  assert.deepEqual(client.requests[0].request, { sessionId: 'session-a', multiCandidate: true });
  await client.resolve(0, { suggestion: '第一条', suggestions: ['第一条', '第二条', '第三条'] });
  assert.equal(client.ghostText(), '第一条');
  assert.equal(client.ghostHint(), '1/3 · prediction.cycleHint · prediction.pressTabToAccept');

  const down = await client.event('keydown', { key: 'ArrowDown' });
  assert.equal(down.defaultPrevented, true);
  assert.equal(client.ghostText(), '第二条');
  const downAgain = await client.event('keydown', { key: 'ArrowDown' });
  assert.equal(downAgain.defaultPrevented, true);
  assert.equal(client.ghostText(), '第三条');
  const wrapped = await client.event('keydown', { key: 'ArrowDown' });
  assert.equal(wrapped.defaultPrevented, true);
  assert.equal(client.ghostText(), '第一条');
  const up = await client.event('keydown', { key: 'ArrowUp' });
  assert.equal(up.defaultPrevented, true);
  assert.equal(client.ghostText(), '第三条');

  const modified = await client.event('keydown', { key: 'ArrowDown', shiftKey: true });
  assert.equal(modified.defaultPrevented, false);
  assert.equal(client.ghostText(), '第三条');
  const tab = await client.event('keydown', { key: 'Tab' });
  assert.equal(tab.defaultPrevented, true);
  assert.equal(client.inserted.at(-1).text, '第三条');
});

test('single candidate leaves arrows native; turning multiCandidate off shows the first candidate', async (t) => {
  const single = await setup(t);
  await ready(single, '唯一候选');
  assert.equal(single.ghostHint(), 'prediction.pressTabToAccept');
  assert.equal((await single.event('keydown', { key: 'ArrowDown' })).defaultPrevented, false);
  assert.equal(single.ghostText(), '唯一候选');

  const client = await setup(t, { multiCandidate: true });
  await client.finishTurn();
  await client.advance();
  await client.resolve(0, { suggestion: '第一条', suggestions: ['第一条', '第二条'] });
  await client.event('keydown', { key: 'ArrowDown' });
  assert.equal(client.ghostText(), '第二条');
  await client.toggleDetail('multiCandidate');
  assert.equal(client.multiCandidate(), false);
  assert.equal(client.ghostText(), '第一条');
  assert.equal((await client.event('keydown', { key: 'ArrowDown' })).defaultPrevented, false);
  const tab = await client.event('keydown', { key: 'Tab' });
  assert.equal(tab.defaultPrevented, true);
  assert.equal(client.inserted.at(-1).text, '第一条');
});

test('cached multi-candidate predictions restore as a switchable list', async (t) => {
  const client = await setup(t, {
    multiCandidate: true,
    cached: { suggestion: '缓存一', suggestions: ['缓存一', '缓存二'], cached: true },
  });
  assert.deepEqual(client.cacheRequests[0].request, { sessionId: 'session-a', cachedOnly: true, multiCandidate: true });
  assert.equal(client.ghostText(), '缓存一');
  await client.event('keydown', { key: 'ArrowDown' });
  assert.equal(client.ghostText(), '缓存二');
});

test('streaming preview paints partial text but only lets Tab insert after completion', async (t) => {
  const client = await setup(t, { streaming: true });
  await client.finishTurn();
  await client.advance();
  assert.deepEqual(client.requests[0].request, { sessionId: 'session-a', streaming: true });
  const stream = client.requests[0].stream();
  await client.flush();
  stream.push({ type: 'preview', text: '请补充' });
  await client.flush();
  assert.equal(client.ghostText(), '请补充');
  assert.equal(client.ghostHint(), '');
  assert.equal(client.ghost().props['data-phase'], 'preview');
  assert.equal(client.ghost().props['data-previewed'], 'true');
  const previewKey = client.ghost().props.children[0].props.children[0].props.key;
  stream.push({ type: 'preview', text: '请补充登录' });
  await client.flush();
  assert.equal(client.ghostText(), '请补充登录');
  assert.equal(client.ghost().props.children[0].props.children[0].props.key, previewKey);
  const earlyTab = await client.event('keydown', { key: 'Tab' });
  assert.equal(earlyTab.defaultPrevented, false);
  assert.equal(client.inserted.length, 0);

  stream.push({ type: 'done', suggestion: '请补充登录失败的提示。', suggestions: ['请补充登录失败的提示。'] });
  await client.flush();
  assert.equal(client.ghostText(), '请补充登录失败的提示。');
  assert.equal(client.ghostHint(), 'prediction.pressTabToAccept');
  assert.equal(client.ghost().props['data-phase'], 'ready');
  assert.equal(client.ghost().props['data-previewed'], 'true');
  assert.equal(client.ghost().props.children[0].props.children[0].props.key, previewKey);
  const tab = await client.event('keydown', { key: 'Tab' });
  assert.equal(tab.defaultPrevented, true);
  assert.equal(client.inserted.at(-1).text, '请补充登录失败的提示。');
});

test('streamed multi-candidate previews stay switchable, and stream errors clear the ghost', async (t) => {
  const client = await setup(t, { streaming: true, multiCandidate: true });
  await client.finishTurn();
  await client.advance();
  assert.deepEqual(client.requests[0].request, { sessionId: 'session-a', multiCandidate: true, streaming: true });
  const stream = client.requests[0].stream();
  await client.flush();
  stream.push({ type: 'preview', text: '候选一' });
  await client.flush();
  assert.equal(client.ghostText(), '候选一');
  stream.push({ type: 'done', suggestions: ['候选一', '候选二'] });
  await client.flush();
  assert.equal(client.ghostText(), '候选一');
  await client.event('keydown', { key: 'ArrowDown' });
  assert.equal(client.ghostText(), '候选二');

  await client.finishTurn();
  await client.advance();
  const failed = client.requests[1].stream();
  await client.flush();
  failed.push({ type: 'preview', text: '半截预览' });
  await client.flush();
  assert.equal(client.ghostText(), '半截预览');
  failed.push({ type: 'error', error: { code: 'prediction-failed', message: 'provider unavailable' } });
  failed.close();
  await client.flush();
  assert.equal(client.ghost(), null);
});

test('streaming mode still accepts a plain JSON fallback and clears on premature stream close', async (t) => {
  const fallback = await setup(t, { streaming: true });
  await fallback.finishTurn();
  await fallback.advance();
  await fallback.resolve(0, { suggestion: '配置未同步时的普通响应' });
  assert.equal(fallback.ghostText(), '配置未同步时的普通响应');

  const client = await setup(t, { streaming: true });
  await client.finishTurn();
  await client.advance();
  const stream = client.requests[0].stream();
  await client.flush();
  stream.push({ type: 'preview', text: '半截预览' });
  await client.flush();
  assert.equal(client.ghostText(), '半截预览');
  stream.close();
  await client.flush();
  assert.equal(client.ghost(), null);
});
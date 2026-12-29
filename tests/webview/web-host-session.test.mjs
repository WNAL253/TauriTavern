import { expect, onTestFinished, test } from '@rstest/core';
import { captureBrowserErrors, createFrontend } from '../helpers/frontend.mjs';
import { HOSTS } from '../helpers/host-identity.mjs';

async function openSession(options, configureWindow = () => {}) {
    const frontend = await createFrontend(options);
    onTestFinished(frontend.close);
    const { window, load, startHost } = frontend;
    configureWindow(window);
    const { errors, failed } = captureBrowserErrors(window);
    await startHost();
    const main = (await load('script.js'));
    const { eventSource, event_types } = (await load('scripts/events.js'));
    const ready = new Promise(resolve => eventSource.once(event_types.APP_READY, resolve));
    const extensionsLoaded = new Promise(resolve => eventSource.once(event_types.EXTENSION_SETTINGS_LOADED, resolve));
    const saved = new Promise(resolve => eventSource.once(event_types.SETTINGS_UPDATED, resolve));
    window.jQuery.holdReady(false);
    await Promise.race([Promise.all([ready, saved, extensionsLoaded]), failed]);
    expect(window.document.getElementById('extensions_details').classList.contains('warning')).toBe(false);
    expect(window.webHostFixtureActivated).toBe(true);
    return { ...frontend, main, errors, failed };
}

for (const identity of [HOSTS.windows, HOSTS.android]) {
    // Boots the application twice, so it gets twice the default budget.
    test(`Web Host preserves ${identity.kind} session edits and replayed replies across reload`, async () => {
        const first = await openSession({ identity });
        const { window, fixture, main, load } = first;
        const invoke = window.__TAURI__.core.invoke;
        (await load('scripts/extensions.js')).extension_settings.webHostSession = { enabled: true };
        expect(await main.saveSettings()).toBe(true);
        await invoke('update_tauritavern_settings', { dto: { dynamic_theme: { day_theme: 'Dark Lite' } } });
        await invoke('update_tauritavern_settings', { dto: { dynamic_theme: { night_theme: 'Dark Lite' } } });
        const { extension, mcp } = window.__TAURITAVERN__.api;
        await extension.store.setJson({ namespace: 'webHostSession', key: 'note', value: { kept: true } });
        await mcp.servers.create({ displayName: 'Session tools', endpoint: 'https://tools.invalid/mcp' });
        await window.fetch('/api/themes/save', {
            method: 'POST', headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ name: 'Session theme', blur_strength: 17 }),
        });
        main.chat_metadata.variables = { score: 7 };
        await main.saveMetadata();
        const transport = (await load('scripts/tauri/chat/transport.js'));
        await expect(transport.saveCharacterChatMetadata({
            avatarUrl: 'Review.png', fileName: 'review-chat', chatMetadata: { integrity: 'stale' },
        })).rejects.toSatisfy(error => error.code === 'integrity');
        const card = JSON.parse(JSON.parse(fixture.backend.handle({ method: 'POST', url: '/api/characters/get', headers: {}, body: '{}' }).body).json_data);
        card.data.extensions.tavern_helper = { scripts: [{ id: 'script', content: 'console.log(1)' }], variables: { rank: 2 } };
        window.jQuery('#character_json_data').val(JSON.stringify(card));
        await Promise.race([main.createOrEditCharacter(), first.failed]);
        await (await load('scripts/extensions.js')).writeExtensionField(0, 'merged', true);
        const quickReply = window.quickReplyApi.getSetByName('Review QR');
        quickReply.qrList[0].message = 'A saved quick reply';
        await quickReply.save();
        await Promise.race([window.jQuery('#api_button_openai').triggerHandler('click'), first.failed]);
        expect(main.online_status).not.toBe('no_connection');
        window.jQuery('#send_textarea').val('Continue the story');
        await Promise.race([main.sendTextareaMessage(), first.failed]);
        await main.waitForGenerationIdle();
        expect(main.chat.some(message => message.is_user && message.mes === 'Continue the story')).toBeTruthy();
        expect(main.chat.at(-1).mes).toBe('A replayed reply.');

        const saved = fixture.chatFiles.get('review-chat');
        const corrupted = '{truncated header\n' + saved.split('\n').slice(1).join('\n');
        fixture.chatFiles.set('review-chat', corrupted);
        const repair = { avatarUrl: 'Review.png', fileName: 'review-chat', payload: saved.split('\n').map(line => JSON.parse(line)) };
        await expect(transport.saveCharacterChatPayload(repair)).rejects.toThrow(/400.*integrity/);
        expect(fixture.chatFiles.get('review-chat')).toBe(corrupted);
        await transport.saveCharacterChatPayload({ ...repair, force: true });
        const worldInfo = (await load('scripts/world-info.js'));
        const lore = structuredClone(await worldInfo.loadWorldInfo('Review lore'));
        lore.entries[0].content = 'Review lore edited.';
        await Promise.race([worldInfo.saveWorldInfo('Review lore', lore, true), first.failed]);
        await Promise.race([first.host.exit(), first.failed]);
        expect(first.errors).toEqual([]);
        first.close();

        const second = await openSession({ identity, fixture });
        expect(second.main.chat.at(-1).mes).toBe('A replayed reply.');
        expect(second.main.chat_metadata.variables.score).toBe(7);
        const settings = JSON.parse(JSON.parse(fixture.backend.handle({ method: 'POST', url: '/api/settings/get', headers: {}, body: '{}' }).body).settings);
        expect(settings.extension_settings.webHostSession).toEqual({ enabled: true });
        const stored = await second.window.__TAURI__.core.invoke('get_tauritavern_settings');
        expect(stored.dynamic_theme.day_theme).toBe('Dark Lite');
        expect(stored.dynamic_theme.night_theme).toBe('Dark Lite');
        const api = second.window.__TAURITAVERN__.api;
        expect(await api.extension.store.getJson({ namespace: 'webHostSession', key: 'note' })).toEqual({ kept: true });
        expect((await api.mcp.servers.list()).servers.map(server => server.displayName)).toContain('Session tools');
        const response = JSON.parse(fixture.backend.handle({ method: 'POST', url: '/api/settings/get', headers: {}, body: '{}' }).body);
        expect(response.themes.find(theme => theme.name === 'Session theme').blur_strength).toBe(17);
        const reloadedCard = JSON.parse(fixture.backend.handle({ method: 'POST', url: '/api/characters/get', headers: {}, body: '{}' }).body);
        expect(reloadedCard.data.extensions.tavern_helper).toEqual({ scripts: [{ id: 'script', content: 'console.log(1)' }], variables: { rank: 2 } });
        expect(reloadedCard.data.extensions.merged).toBe(true);
        expect(second.window.quickReplyApi.getSetByName('Review QR').qrList[0].message).toBe('A saved quick reply');
        const reloadedLore = JSON.parse(fixture.backend.handle({ method: 'POST', url: '/api/worldinfo/get', headers: {}, body: '{"name":"Review lore"}' }).body);
        expect(reloadedLore.entries[0].content).toBe('Review lore edited.');
        expect(second.errors).toEqual([]);
    }, 30_000);
}

function emulateOlderIos(win) {
    win.frameElement.style.cssText = 'width:428px;height:875px';
    const supports = win.CSS.supports.bind(win.CSS);
    win.CSS.supports = (...args) => !['transition-behavior', 'field-sizing'].includes(args[0]) && supports(...args);
}

async function openLongIosChat() {
    const session = await openSession({ identity: HOSTS.ios }, emulateOlderIos);
    const { window, main, fixture, waitUntilComplete, failed } = session;
    const { document } = window;
    const chat = document.getElementById('chat');
    const records = fixture.chatFiles.get('review-chat').split('\n');
    for (let i = 0; i < 40; i++) {
        records.push(JSON.stringify({ name: 'Review', is_user: false, is_system: false, mes: ('A reply ' + i + '\n\n').repeat(8), extra: {} }));
    }
    fixture.chatFiles.set('review-chat', records.join('\n'));
    await Promise.race([main.reloadCurrentChat(), failed]);
    await waitUntilComplete();
    // iOS 15 lays out all mounted rows, without content-visibility placeholder heights.
    for (const row of chat.querySelectorAll('.mes')) row.style.contentVisibility = 'visible';
    const settle = async () => {
        for (let i = 0; i < 3; i++) await new Promise(resolve => window.requestAnimationFrame(resolve));
    };
    await settle();
    return { ...session, chat, settle, document };
}

test('entering delete mode keeps the reading position when iOS ignores preventScroll', async () => {
    const { window, document, chat, settle, waitUntilComplete, errors } = await openLongIosChat();
    chat.scrollTop = (chat.scrollHeight - chat.clientHeight) / 2;
    await settle();
    const before = chat.scrollTop;
    expect(before).toBeGreaterThan(chat.clientHeight);
    const focus = window.HTMLElement.prototype.focus;
    window.HTMLElement.prototype.focus = function () { focus.call(this); };
    document.getElementById('option_delete_mes').click();
    await waitUntilComplete();
    await settle();
    expect(Math.abs(chat.scrollTop - before)).toBeLessThan(2);
    const cancel = document.getElementById('dialogue_del_mes_cancel');
    expect(document.activeElement === cancel).toBe(true);
    const checkbox = chat.querySelector('.del_checkbox');
    expect(checkbox.offsetHeight).toBeGreaterThan(0);
    cancel.click();
    expect(checkbox.offsetHeight).toBe(0);
    expect(errors).toEqual([]);
});

test('older iOS keeps receiving while reading history, catches up on return and finalizes away from the end', async () => {
    const { window, main, load, chat, settle, failed, errors } = await openLongIosChat();
    const { eventSource, event_types } = await load('scripts/events.js');
    const { power_user } = await load('scripts/power-user.js');
    power_user.auto_scroll_chat_to_bottom = true;
    power_user.streaming_fps = 12;
    const latest = () => chat.querySelector('.mes:last-child .mes_text').textContent.trim();
    const scroll = top => {
        chat.scrollTop = top;
        chat.dispatchEvent(new window.Event('scroll'));
    };
    const chunks = [];
    const samples = [];
    const now = window.Date.now;
    let elapsed = 0;
    window.Date.now = () => now() + elapsed;
    eventSource.on(event_types.STREAM_TOKEN_RECEIVED, async text => {
        chunks.push(text);
        // Advance the preview clock deterministically, even for a synchronous replay.
        elapsed += 300;
        if (chunks.length === 1) {
            await settle();
            main.scrollChatToBottom({ waitForFrame: true, followStream: true });
            scroll(100);
            await settle();
            samples.push(chat.scrollTop, latest());
        } else {
            samples.push(main.chat.at(-1).mes.trim(), latest());
            scroll(chat.scrollHeight);
            samples.push(latest());
            scroll(100);
        }
    });
    await Promise.race([window.jQuery('#api_button_openai').triggerHandler('click'), failed]);
    window.jQuery('#send_textarea').val('Continue the story');
    await Promise.race([main.sendTextareaMessage(), failed]);
    await main.waitForGenerationIdle();
    await settle();
    expect(chunks.at(-1)).toBe('A replayed reply.');
    expect(samples).toEqual([100, '…', 'A replayed', '…', 'A replayed']);
    expect(main.chat.at(-1).mes).toBe('A replayed reply.');
    expect(latest()).toBe('A replayed reply.');
    expect(chat.scrollTop).toBe(100);
    expect(errors).toEqual([]);
}, 30_000);

test('older iOS keeps the streaming reply across API and user settings drawer switches', async () => {
    const { window, main, load, failed, errors } = await openSession({ identity: HOSTS.ios }, emulateOlderIos);
    const { eventSource, event_types } = await load('scripts/events.js');
    const { getCurrentStreamingRenderInterval } = await load('scripts/tauri/perf/streaming-render-policy.js');
    const { subscribeDrawerState } = await load('scripts/drawers.js');
    const { document } = window;
    const samples = [];
    const chunks = [];
    async function toggle(id) {
        const panel = document.getElementById(id);
        const changed = new Promise(resolve => {
            const unsubscribe = subscribeDrawerState(panel, () => {
                unsubscribe();
                resolve();
            });
        });
        panel.closest('.drawer').querySelector('.drawer-icon').click();
        await changed;
        return panel;
    }
    eventSource.on(event_types.STREAM_TOKEN_RECEIVED, async text => {
        chunks.push(text);
        const id = ['rm_api_block', 'user-settings-block'][chunks.length - 1];
        if (!id) return;
        const panel = await toggle(id);
        samples.push([id, panel.offsetHeight > 0, window.getComputedStyle(panel).clipPath, getCurrentStreamingRenderInterval(30)]);
    });
    await Promise.race([window.jQuery('#api_button_openai').triggerHandler('click'), failed]);
    window.jQuery('#send_textarea').val('Continue the story');
    await Promise.race([main.sendTextareaMessage(), failed]);
    await main.waitForGenerationIdle();
    expect(samples).toEqual([
        ['rm_api_block', true, 'none', 250],
        ['user-settings-block', true, 'none', 250],
    ]);
    await toggle('user-settings-block');
    expect(getCurrentStreamingRenderInterval(30)).toBe(1000 / 12);
    expect(getCurrentStreamingRenderInterval(5)).toBe(200);
    expect(chunks.at(-1)).toBe('A replayed reply.');
    expect(main.chat.at(-1).mes).toBe('A replayed reply.');
    expect(document.querySelector('#chat .mes:last-child .mes_text').textContent.trim()).toBe('A replayed reply.');
    expect(errors).toEqual([]);
}, 30_000);

test('older iOS automatic mode releases offscreen pages and keeps a recoverable source', async () => {
    const { window, load, close } = await createFrontend({ identity: HOSTS.ios });
    onTestFinished(close);
    emulateOlderIos(window);
    const { resolveEmbeddedRuntimeProfile } = await load('tauri/main/services/embedded-runtime/embedded-runtime-profiles.js');
    const { createManagedIframeSlot } = await load('tauri/main/adapters/embedded-runtime/managed-iframe-slot.js');
    for (const profile of ['auto', 'mobile-safe']) {
        const host = window.document.createElement('div');
        const iframe = window.document.createElement('iframe');
        iframe.srcdoc = '<p>Card</p>';
        host.append(iframe);
        window.document.body.append(host);
        const slot = createManagedIframeSlot({
            ...resolveEmbeddedRuntimeProfile(profile), host, id: 'card', kind: 'k', onSourceSettled() {},
        });
        slot.dehydrate('visibility');
        expect(iframe.isConnected).toBe(profile !== 'auto');
        slot.hydrate();
        expect(host.querySelector('iframe')?.srcdoc).toBe('<p>Card</p>');
        slot.dispose();
    }
});

test('iOS diagnostics keep only a count snapshot across a WebContent restart', async () => {
    const first = await createFrontend({ identity: HOSTS.ios });
    onTestFinished(first.close);
    const { document, __TT_DIAG_LOG__: log } = first.window;
    const chat = document.getElementById('chat');
    const message = document.createElement('div');
    message.className = 'mes';
    message.textContent = 'private chat body';
    const slot = document.createElement('div');
    slot.dataset.ttRuntimeSlotId = 'private slot';
    slot.append(document.createElement('iframe'));
    message.append(slot, document.createElement('iframe'));
    chat.replaceChildren(message);
    document.body.dataset.generating = 'true';
    log.trackChat(chat, () => [27, 451, 92, 1]);
    chat.dispatchEvent(new first.window.Event('touchmove'));
    document.dispatchEvent(new first.window.Event('visibilitychange'));
    log.push('WARN', 'large warning ' + 'x'.repeat(100000));
    expect(log.getAllText().length).toBeLessThan(5000);
    const panel = document.getElementById('tt-diag-panel');
    log.open();
    expect(panel.textContent).toContain('large warning');
    expect(panel.textContent).toContain('聊天内iframe=2，其中受管理=1');
    log.close();
    expect(panel.textContent).not.toContain('large warning');
    first.close();
    const second = await createFrontend({ identity: HOSTS.ios });
    onTestFinished(second.close);
    const next = second.window.__TT_DIAG_LOG__;
    expect(next.getAllText()).not.toContain('上次页面');
    second.window.console.warn('[WKWebView] WebContent process terminated.');
    expect(next.getAllText()).toContain('生成中=1');
    expect(next.getAllText()).toContain('近3秒触摸滑动=1，已收分块=27，正文长度=451，思考长度=92，已暂停预览=1');
    expect(next.getAllText()).toContain('已挂载消息=1');
    expect(next.getAllText()).toContain('聊天内iframe=2，其中受管理=1');
    expect(next.getAllText()).not.toContain('private slot');
    expect(next.getAllText()).not.toContain('private chat body');
    expect(next.getAllText()).not.toContain('large warning');
});

test('a long SSE replay preserves multibyte text and terminates after a retried read', async () => {
    const { load, close } = await createFrontend({ identity: HOSTS.ios });
    onTestFinished(close);
    const { serveGenerationStream } = await load('tauri/main/services/ai/generation-stream.js');
    const pieces = Array.from({ length: 256 }, (_, i) => i + ' 流式回复🌊'.repeat(80));
    let interrupted = false;
    let closes = 0;
    const result = await serveGenerationStream({
        start: async () => {}, quiet: true, errorChunk: () => ({}),
        lifecycle: { reportStreamChunk() {}, finish() {} },
        safeInvoke: async (command, { afterSeq }) => {
            if (command === 'close_generation_stream') { closes++; return; }
            if (afterSeq === 128 && !interrupted) {
                interrupted = true;
                throw new Error('temporary loss of transport');
            }
            if (afterSeq === pieces.length) return { status: 'done', events: [{ type: 'done', seq: afterSeq + 1 }] };
            return { status: 'running', events: [{ type: 'chunk', seq: afterSeq + 1, data: pieces[afterSeq] }] };
        },
    });
    const text = await result.text();
    expect(interrupted).toBe(true);
    expect(text === pieces.map(s => `data: ${s}\n\n`).join('') + 'data: [DONE]\n\n').toBe(true);
    expect(closes).toBe(1);
});

test('Web Host stream reads replay an unacknowledged cursor and cancellation releases a blocked read', async () => {
    const { window, fixture, close } = await createFrontend();
    onTestFinished(close);
    const handle = fixture.backend.handle.bind(fixture.backend);
    const cancelled = Promise.withResolvers();
    let producer;
    fixture.backend.handle = request => request.url === '/api/backends/chat-completions/generate'
        ? { status: 200, headers: { 'content-type': 'text/event-stream' }, body: new ReadableStream({
            start(controller) { producer = controller; },
            cancel() { cancelled.resolve(); },
        }) }
        : handle(request);
    const invoke = window.__TAURI__.core.invoke;
    await invoke('start_chat_completion_stream', { streamId: 'replay', dto: {} });
    const first = invoke('read_generation_stream', { streamId: 'replay', afterSeq: 0 });
    producer.enqueue(new TextEncoder().encode('data: {"choices":[]}\n\n'));
    const batch = await first;
    expect(batch.events[0].seq).toBe(1);
    expect(batch.events[0].data).toBe('{"choices":[]}');
    expect(await invoke('read_generation_stream', { streamId: 'replay', afterSeq: 0 })).toEqual(batch);
    const blocked = invoke('read_generation_stream', { streamId: 'replay', afterSeq: 1 });
    await invoke('close_generation_stream', { streamId: 'replay' });
    expect((await blocked).status).toBe('cancelled');
    await cancelled.promise;
});

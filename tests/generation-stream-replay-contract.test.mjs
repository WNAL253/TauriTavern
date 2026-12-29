import assert from 'node:assert/strict';
import test from 'node:test';

import { jsonResponse } from '../src/tauri/main/http-utils.js';
import { createRouteRegistry } from '../src/tauri/main/router.js';
import { consumeGenerationStream, serveGenerationStream } from '../src/tauri/main/services/ai/generation-stream.js';

test('a stalled SSE consumer bounds replay reads, then resumes in order through DONE', async () => {
    const batches = 128;
    let reads = 0;
    let closed = 0;
    const payload = '文'.repeat(2048);
    const response = await serveGenerationStream({
        start: async () => {}, quiet: true, errorChunk: () => ({}),
        lifecycle: { reportStreamChunk() {}, finish() {} },
        safeInvoke: async (command, { afterSeq }) => {
            if (command === 'close_generation_stream') { closed++; return; }
            assert.equal(afterSeq, reads++);
            if (afterSeq === batches) return { status: 'done', events: [{ type: 'done', seq: afterSeq + 1 }] };
            return { status: 'running', events: [{ type: 'chunk', seq: afterSeq + 1, data: afterSeq + payload }] };
        },
    });
    // Let all immediately available reads run without consuming the body.
    await new Promise(resolve => setImmediate(resolve));
    assert.ok(reads > 0 && reads < batches, `read ${reads} batches before consumption`);
    const expected = Array.from({ length: batches }, (_, i) => `data: ${i}${payload}\n\n`).join('');
    assert.equal(await response.text(), expected + 'data: [DONE]\n\n');
    assert.equal(closed, 1);
});

test('cancelling with pending SSE data releases the native stream and lifecycle once', async () => {
    let closed = 0;
    const finishes = [];
    const pending = Promise.withResolvers();
    const queued = Promise.withResolvers();
    const response = await serveGenerationStream({
        start: async () => {}, quiet: true, errorChunk: () => ({}),
        lifecycle: { reportStreamChunk() {}, finish(result) { finishes.push(result); } },
        safeInvoke: async (command, { afterSeq }) => {
            if (command === 'close_generation_stream') {
                closed++;
                pending.resolve({ status: 'cancelled', events: [] });
                return;
            }
            if (!afterSeq) return { status: 'running', events: [{ type: 'chunk', seq: 1, data: 'pending' }] };
            queued.resolve();
            return pending.promise;
        },
    });
    await queued.promise;
    await response.body.cancel();
    assert.equal(closed, 1);
    assert.equal(finishes.length, 1);
    assert.equal(finishes[0].success, false);
});

test('aborting a full SSE queue does not resume cursor reads or leak the upstream session', async () => {
    const abort = new AbortController();
    const finished = Promise.withResolvers();
    let reads = 0;
    let closes = 0;
    const response = await serveGenerationStream({
        start: async () => {}, quiet: true, signal: abort.signal, errorChunk: () => ({}),
        lifecycle: { reportStreamChunk() {}, finish: finished.resolve },
        safeInvoke: async (command, { afterSeq }) => {
            if (command === 'close_generation_stream') { closes++; return; }
            if (++reads > 1) throw new Error('unexpected read');
            return { status: 'running', events: [{ type: 'chunk', seq: afterSeq + 1, data: 'x'.repeat(32768) }] };
        },
    });
    await new Promise(resolve => setImmediate(resolve));
    abort.abort();
    const result = await finished.promise;
    assert.equal(result.success, false);
    assert.equal(result.notifyFailure, false);
    await response.body.cancel();
    assert.equal(reads, 1);
    assert.equal(closes, 1);
});

function installBrowserShims() {
    globalThis.window ??= {};
    globalThis.document ??= {};
    Object.defineProperty(globalThis.document, 'visibilityState', {
        configurable: true,
        value: 'visible',
    });
    globalThis.document.hasFocus = () => true;
    globalThis.localStorage ??= {
        getItem: () => null,
        setItem: () => {},
        removeItem: () => {},
    };
}

test('generation stream retries one failed cursor read', async () => {
    const cursors = [];
    const status = await consumeGenerationStream({
        streamId: 'stream-1',
        isClosed: () => false,
        onEvent: () => {},
        safeInvoke: async (_command, { afterSeq }) => {
            cursors.push(afterSeq);
            if (cursors.length === 1) {
                throw new Error('temporary invoke failure');
            }
            return { events: [], status: 'done' };
        },
    });

    assert.equal(status, 'done');
    assert.deepEqual(cursors, [0, 0]);

    let failedReads = 0;
    await assert.rejects(
        consumeGenerationStream({
            streamId: 'stream-2',
            isClosed: () => false,
            onEvent: () => {},
            safeInvoke: async () => {
                failedReads += 1;
                throw new Error('persistent invoke failure');
            },
        }),
        /persistent invoke failure/,
    );
    assert.equal(failedReads, 2);
});

test('generation stream advances afterSeq and closes the Rust session', async () => {
    installBrowserShims();
    const { registerAiRoutes } = await import('../src/tauri/main/routes/ai-routes.js');
    const { createGenerationSessions } = await import('../src/tauri/main/services/ai/generation-sessions.js');
    const router = createRouteRegistry();
    const calls = [];
    let closeSession;
    const closed = new Promise((resolve) => {
        closeSession = resolve;
    });

    const context = {
        safeInvoke: async (command, args) => {
            calls.push({ command, args });
            if (command === 'start_chat_completion_stream') {
                assert.equal('onEvent' in args, false);
                return null;
            }
            if (command === 'read_generation_stream') {
                if (args.afterSeq === 0) {
                    return {
                        events: [{ type: 'chunk', seq: 1, data: '{"choices":[]}' }],
                        status: 'running',
                    };
                }
                assert.equal(args.afterSeq, 1);
                return {
                    events: [{ type: 'done', seq: 2 }],
                    status: 'done',
                };
            }
            if (command === 'close_generation_stream') {
                closeSession();
                return null;
            }
            throw new Error(`Unexpected invoke: ${command}`);
        },
    };
    registerAiRoutes(router, context, { jsonResponse }, createGenerationSessions(context));

    const response = await router.handle({
        method: 'POST',
        path: '/api/backends/chat-completions/generate',
        body: { stream: true, type: 'quiet' },
        init: {},
    });

    assert.equal(response.status, 200);
    assert.equal(await response.text(), 'data: {"choices":[]}\n\ndata: [DONE]\n\n');
    await closed;

    const streamCalls = calls.filter(({ command }) => command.includes('_stream'));
    assert.deepEqual(streamCalls.map(({ command }) => command), [
        'start_chat_completion_stream',
        'read_generation_stream',
        'read_generation_stream',
        'close_generation_stream',
    ]);
    assert.equal(streamCalls[0].args.streamId, streamCalls[3].args.streamId);
});

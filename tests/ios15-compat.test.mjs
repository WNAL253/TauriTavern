import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const POLYFILL_PATH = path.join(REPO_ROOT, 'src/lib/polyfill.js');
const MACRO_BROWSER_PATH = path.join(REPO_ROOT, 'src/scripts/macros/engine/MacroBrowser.js');

function runIsolated(source) {
    const result = spawnSync(process.execPath, ['--input-type=module'], {
        cwd: REPO_ROOT,
        input: source,
        encoding: 'utf8',
    });
    assert.equal(result.status, 0, result.stderr || result.stdout || String(result.error));
}

test('iOS 15 polyfills install missing ES2022/ES2023 helpers and handle null-prototype objects', () => {
    const polyfillCode = fs.readFileSync(POLYFILL_PATH, 'utf8');
    runIsolated(`
        import assert from 'node:assert/strict';

        delete Object.hasOwn;
        delete Array.prototype.at;
        delete String.prototype.at;
        delete Array.prototype.findLast;
        delete Array.prototype.findLastIndex;
        delete Array.prototype.toSorted;
        delete Array.prototype.toReversed;
        delete Array.prototype.toSpliced;
        delete Array.prototype.with;
        Object.defineProperty(globalThis.crypto, 'randomUUID', { value: undefined, configurable: true, writable: true });

        (0, eval)(${JSON.stringify(polyfillCode)});

        const nullProto = Object.create(null);
        nullProto.key = 1;
        assert.equal(Object.hasOwn(nullProto, 'key'), true);
        assert.equal(Object.hasOwn(nullProto, 'missing'), false);

        assert.equal([10, 20, 30].at(-1), 30);
        assert.equal('abc'.at(-1), 'c');
        assert.equal([1, 2, 3, 2].findLast(x => x === 2), 2);
        assert.equal([1, 2, 3, 2].findLastIndex(x => x === 2), 3);

        const original = [3, 1, 2];
        assert.deepEqual(original.toSorted(), [1, 2, 3]);
        assert.deepEqual(original.toReversed(), [2, 1, 3]);
        assert.deepEqual(original.toSpliced(1, 1, 9), [3, 9, 2]);
        assert.deepEqual(original.with(-1, 8), [3, 1, 8]);
        assert.deepEqual(original, [3, 1, 2]);

        const uuid = globalThis.crypto.randomUUID();
        assert.match(uuid, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    `);
});

test('MacroBrowser alias formatting guards RegExp lookbehind with a Safari 15 fallback', () => {
    const source = fs.readFileSync(MACRO_BROWSER_PATH, 'utf8');
    assert.match(source, /try\s*\{\s*return macro\.displayOverride\.replace\(new RegExp\(`\(\?<=/);
    assert.match(source, /Fallback for engines without RegExp lookbehind/);
});

test('drawer-bar.js guards :modal and checkVisibility for iOS 15 WebKit', () => {
    const source = fs.readFileSync(path.join(REPO_ROOT, 'src/scripts/drawer-bar.js'), 'utf8');
    assert.match(source, /CSS\.supports\?\.\('selector\(:modal\)'\)/);
    assert.match(source, /typeof element\.checkVisibility === 'function'/);
});

test('script.js avoids top-level await to prevent Safari 15 cyclic module deadlock', () => {
    const scriptSource = fs.readFileSync(path.join(REPO_ROOT, 'src/script.js'), 'utf8');
    const lines = scriptSource.split(/\r?\n/);
    let depth = 0;
    for (let i = 0; i < lines.length; i++) {
        const line = lines[i];
        if (depth === 0 && /(?:^|\s)await\b/.test(line) && !/^\s*(\/\/|\*|async\b)/.test(line)) {
            assert.fail(`Unexpected top-level await in src/script.js:${i + 1}: ${line.trim()}`);
        }
        for (const ch of line) {
            if (ch === '{') depth++;
            else if (ch === '}') depth = Math.max(0, depth - 1);
        }
    }
    const initSource = fs.readFileSync(path.join(REPO_ROOT, 'src/init.js'), 'utf8');
    assert.match(initSource, /await waitForPageLoad\(\);/);
});

test('dynamic-styles.js guards window.CSSContainerRule before instanceof for iOS 15', () => {
    const content = fs.readFileSync(path.join(REPO_ROOT, 'src/scripts/dynamic-styles.js'), 'utf8');
    assert.match(content, /typeof window\.CSSContainerRule === 'function' && rule instanceof window\.CSSContainerRule/);
});

test('index.html has no temporary boot diagnostic overlay script', () => {
    const html = fs.readFileSync(path.join(REPO_ROOT, 'src/index.html'), 'utf8');
    assert.doesNotMatch(html, /tt-boot-diag-script/);
});

test('iOS 15 polyfills cover Response.json, AbortSignal.timeout/any, ES2024 helpers, and RegExp lookbehind', () => {
    const polyfillCode = fs.readFileSync(POLYFILL_PATH, 'utf8');
    runIsolated(`
        import assert from 'node:assert/strict';

        delete Response.json;
        delete AbortSignal.timeout;
        delete AbortSignal.any;
        delete AbortSignal.prototype.throwIfAborted;
        delete Promise.withResolvers;
        delete Object.groupBy;
        delete Map.groupBy;
        delete URL.canParse;
        delete URL.parse;
        delete RegExp.escape;
        delete String.prototype.isWellFormed;
        delete String.prototype.toWellFormed;

        (0, eval)(${JSON.stringify(polyfillCode)});

        // Response.json
        const resp = Response.json({ ok: true }, { status: 201 });
        assert.equal(resp.status, 201);
        assert.match(resp.headers.get('content-type'), /application\\/json/);
        assert.deepEqual(await resp.json(), { ok: true });

        // AbortSignal.timeout & AbortSignal.any & throwIfAborted
        const c1 = new AbortController();
        const c2 = new AbortController();
        const combined = AbortSignal.any([c1.signal, c2.signal]);
        assert.equal(combined.aborted, false);
        c2.abort(new Error('boom'));
        assert.equal(combined.aborted, true);
        assert.throws(() => combined.throwIfAborted(), /boom/);

        const timed = AbortSignal.timeout(15);
        await new Promise(r => setTimeout(r, 40));
        assert.equal(timed.aborted, true);
        assert.equal(timed.reason?.name, 'TimeoutError');

        // ES2024 helpers
        const { promise, resolve } = Promise.withResolvers();
        resolve(42);
        assert.equal(await promise, 42);
        assert.deepEqual({ ...Object.groupBy([1, 2, 3, 4], x => x % 2 ? 'odd' : 'even') }, { odd: [1, 3], even: [2, 4] });
        assert.equal(URL.canParse('https://example.com'), true);
        assert.equal(URL.canParse('not a url'), false);
        assert.equal(URL.parse('https://example.com/a')?.pathname, '/a');
        assert.equal(URL.parse('not a url'), null);
        assert.equal('abc'.isWellFormed(), true);
        assert.equal('\\uD800'.isWellFormed(), false);
        assert.equal('\\uD800'.toWellFormed(), '\\uFFFD');
        assert.equal(RegExp.escape('a+b(c)'), 'a\\\\+b\\\\(c\\\\)');

        // Simulate Safari 15.4 NativeRegExp that rejects lookbehind and /v flag
        const RealRegExp = globalThis.RegExp;
        class Safari15RegExp extends RealRegExp {
            constructor(pattern, flags) {
                const src = pattern instanceof RealRegExp ? pattern.source : String(pattern ?? '');
                const fl = flags !== undefined ? String(flags) : (pattern instanceof RealRegExp ? pattern.flags : '');
                if (fl.includes('v')) throw new SyntaxError('Invalid regular expression flags');
                if (/\\(\\?<[=!]/.test(src)) throw new SyntaxError('Invalid regular expression: invalid group specifier name');
                super(src, fl);
            }
        }
        const Patched = globalThis.__TT_CREATE_LOOKBEHIND_REGEXP__(Safari15RegExp);

        // Positive & negative lookbehind
        const rePos = new Patched('(?<=foo)bar', 'g');
        assert.equal(rePos instanceof Safari15RegExp, true);
        assert.deepEqual('bar foobar bazfoobar'.match(rePos), ['bar', 'bar']);
        assert.equal('bar foobar'.replace(rePos, 'X'), 'bar fooX');

        const reNeg = new Patched('(?<!^|\\\\n\\\\s*)>', 'g');
        assert.equal('> quote\\n  > quote2\\na>b'.replace(reNeg, '&gt;'), '> quote\\n  > quote2\\na&gt;b');

        // Mid-pattern lookbehind + capturing groups (showdown-underscore style)
        const reMid = new Patched('\\\\b(?<!_)_(?!_)(.*?)(?<!_)_(?!_)\\\\b', 'g');
        assert.equal('a _italic_ and __bold__ and _ok_'.replace(reMid, '<em>$1</em>'), 'a <em>italic</em> and __bold__ and <em>ok</em>');

        // Backreference remapping with preceding lookbehind
        const reBackref = new Patched('(?<=:)(\\\\w+)-\\\\1', 'g');
        assert.deepEqual('x:aa-aa y:ab-cd z:bb-bb'.match(reBackref), ['aa-aa', 'bb-bb']);

        // Zero-length lookbehind split (SlashCommandAutoCompleteNameResult style)
        const reSplit = new Patched('(?<==)');
        assert.deepEqual('a=b=c'.split(reSplit), ['a=', 'b=', 'c']);

        // Multiline lookbehind strict end-of-prefix anchor
        const reMulti = new Patched('(?<=^foo)bar', 'gm');
        assert.equal('foo\\nbar\\nfoobar'.replace(reMulti, 'X'), 'foo\\nbar\\nfooX');

        // Chinese cliché removal style (Ny-bagu-remover style)
        const reZh = new Patched('(?<![不没])空气仿佛凝固了', 'g');
        assert.equal('空气仿佛凝固了，但不空气仿佛凝固了'.replace(reZh, ''), '，但不空气仿佛凝固了');

        // Normal regex passes straight through without wrapping
        const reNormal = new Patched('hello', 'i');
        assert.equal(reNormal.test('HELLO'), true);

        // Legacy static RegExp.$1..$9 must be own forwarding accessors (required by Apple JSC / Showdown)
        assert.equal(Object.prototype.hasOwnProperty.call(Patched, '$1'), true);
        assert.equal(Object.prototype.hasOwnProperty.call(Patched, '$2'), true);
        /¨(K|G)(\\d+)\\1/.test('¨G12G');
        assert.equal(Patched.$1, 'G');
        assert.equal(Patched.$2, '12');
    `);
});

test('iOS native Rust sources avoid static class references to iOS 18+/26+ Objective-C classes', () => {
    const files = [
        'src-tauri/crates/tauritavern/src/platform/ios_drawer_bar.rs',
        'src-tauri/crates/tauritavern/src/platform/ios_window_layout.rs',
        'src-tauri/crates/tauritavern/src/platform/generation_background.rs',
    ];
    const forbidden = [
        /UIGlassEffect::/,
        /UICornerConfiguration::/,
        /UIViewLayoutRegion::/,
        /BGContinuedProcessingTask::/,
        /BGContinuedProcessingTaskRequest::/,
        /downcast::<BGContinuedProcessingTask>/,
        /class!\(NSSymbolBreatheEffect\)/,
    ];
    for (const rel of files) {
        const content = fs.readFileSync(path.join(REPO_ROOT, rel), 'utf8');
        for (const pattern of forbidden) {
            assert.doesNotMatch(content, pattern, `${rel} matched forbidden ${pattern}`);
        }
    }
});

test('ios_window_layout.rs bypasses UIKeyboardLayoutGuide and KeyboardScrollView on iOS 15', () => {
    const content = fs.readFileSync(
        path.join(REPO_ROOT, 'src-tauri/crates/tauritavern/src/platform/ios_window_layout.rs'),
        'utf8',
    );
    assert.match(content, /if available!\(ios = 16\.0\)/);
    assert.match(content, /UIKeyboardWillChangeFrameNotification/);
    assert.match(content, /host\.addSubview\(webview\)/);
});

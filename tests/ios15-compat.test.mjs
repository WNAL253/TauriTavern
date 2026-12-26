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
    const result = spawnSync(process.execPath, ['--input-type=module', '--eval', source], {
        cwd: REPO_ROOT,
        encoding: 'utf8',
    });
    assert.equal(result.status, 0, result.stderr || result.stdout);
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

test('index.html installs valid inline boot diagnostics overlay above preloader', () => {
    const html = fs.readFileSync(path.join(REPO_ROOT, 'src/index.html'), 'utf8');
    const match = html.match(/<script id="tt-boot-diag-script">([\s\S]*?)<\/script>/);
    assert.ok(match, 'tt-boot-diag-script inline script should exist');
    // Verify the inline script parses cleanly as classic JS (non-module).
    new Function(match[1]);
    assert.match(match[1], /window\.__TT_BOOT_LOG__\s*=/);
    assert.match(match[1], /z-index:2147483647/);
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

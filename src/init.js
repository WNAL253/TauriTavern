// Application bootstrap.

window.__TAURI_RUNNING__ = true;

// In some WebKit builds, `location.href` may omit the trailing slash for origin-only
// URLs (e.g. `tauri://localhost`). jQuery UI Tabs uses `anchor.href` vs
// `location.href` (sans hash) to decide whether a tab is local; the mismatch can
// cause it to treat hash tabs as remote and AJAX-load the current document into a
// tab panel. Normalize the URL early to match `document.baseURI`.
if (
    globalThis.location?.protocol === 'tauri:'
    && globalThis.document?.baseURI
    && globalThis.document.baseURI.endsWith('/')
    && globalThis.location.href === globalThis.document.baseURI.slice(0, -1)
) {
    globalThis.history.replaceState(null, '', globalThis.document.baseURI);
}

const PERF_ENABLED = (() => {
    try {
        if (globalThis.localStorage?.getItem('tt:perf') === '1') {
            return true;
        }
    } catch {
        // Ignore storage access failures.
    }

    try {
        const search = String(globalThis.location?.search || '');
        if (!search) {
            return false;
        }
        const params = new URLSearchParams(search);
        return params.get('ttPerf') === '1' || params.get('tt_perf') === '1';
    } catch {
        return false;
    }
})();

globalThis.__TAURITAVERN_PERF_ENABLED__ = PERF_ENABLED;

function safePerfMark(name, detail) {
    try {
        performance?.mark?.(name, detail ? { detail } : undefined);
    } catch {
        // Ignore unsupported mark calls.
    }
}

function safePerfMeasure(name, startMark, endMark) {
    try {
        performance?.measure?.(name, startMark, endMark);
    } catch {
        // Ignore unsupported measure calls.
    }
}

function bootLog(message) {
    try {
        globalThis.__TT_BOOT_LOG__?.log?.(message);
    } catch {
        // Ignore diagnostic logging failures.
    }
}

function bootError(label, error) {
    try {
        globalThis.__TT_BOOT_LOG__?.error?.(label, error);
    } catch {
        // Ignore diagnostic logging failures.
    }
}

/**
 * Dynamic import with retry — works around Android WebView transiently failing
 * to serve modules via the asset protocol while first-launch I/O is in progress.
 */
async function importWithRetry(specifier, retries = 8, delay = 500) {
    const buildSpecifier = (attempt) => {
        if (attempt === 0) {
            return specifier;
        }

        const separator = specifier.includes('?') ? '&' : '?';
        return `${specifier}${separator}tt_retry=${attempt}&t=${Date.now()}`;
    };

    for (let i = 0; i <= retries; i++) {
        try {
            return await import(buildSpecifier(i));
        } catch (error) {
            bootError(`import('${specifier}') attempt ${i + 1}`, error);
            if (i === retries || error instanceof SyntaxError) throw error;
            console.warn(`TauriTavern: import('${specifier}') attempt ${i + 1} failed, retrying in ${delay}ms…`, error);
            await new Promise(r => setTimeout(r, delay));
        }
    }
}

function waitForPageLoad(timeoutMs = 5000) {
    return new Promise((resolve) => {
        if (document.readyState === 'complete') {
            resolve('already-complete');
            return;
        }
        let settled = false;
        const finish = (reason) => {
            if (settled) return;
            settled = true;
            clearTimeout(timer);
            window.removeEventListener('load', onLoad);
            resolve(reason);
        };
        const onLoad = () => finish('load-event');
        const timer = setTimeout(() => finish(`timeout-${timeoutMs}ms(readyState=${document.readyState})`), timeoutMs);
        window.addEventListener('load', onLoad, { once: true });
    });
}

function showFallbackStartupError(error) {
    try {
        const id = 'tt-startup-fallback-error';
        if (document.getElementById(id)) {
            return;
        }
        const preloader = document.getElementById('preloader');
        if (preloader) {
            preloader.style.display = 'none';
        }
        const box = document.createElement('div');
        box.id = id;
        box.style.cssText = 'position:fixed;inset:0;z-index:2147483647;background:#171717;color:#f5f5f5;padding:24px 16px;overflow:auto;font:14px/1.5 -apple-system,system-ui,sans-serif;-webkit-user-select:text;user-select:text;';
        const message = error instanceof Error ? `${error.name}: ${error.message}\n\n${error.stack || ''}` : String(error);
        const heading = document.createElement('h2');
        heading.textContent = 'TauriTavern Startup Error';
        heading.style.cssText = 'margin:0 0 12px;font-size:18px;color:#ff7b72;';
        const pre = document.createElement('pre');
        pre.textContent = message;
        pre.style.cssText = 'white-space:pre-wrap;word-break:break-word;background:#242425;padding:12px;border-radius:8px;font:12px/1.4 ui-monospace,Menlo,monospace;';
        box.append(heading, pre);
        (document.body || document.documentElement).appendChild(box);
    } catch {
        // Ignore fallback rendering errors.
    }
}

async function initializeApplication() {
    bootLog(`init.js: start (readyState=${document.readyState})`);
    if (PERF_ENABLED) {
        safePerfMark('tt:init:start');
    }

    try {
        await window.__TAURITAVERN_DEV_SW_READY__;
        bootLog('init.js: dev_sw_ready ok; importing ./lib.js');

        // lib.js statically imports ./dist/lib.core.bundle.js, so this guarantees
        // core library exports are ready before loading the app. Heavy optional
        // libs are loaded on demand from ./dist/lib.optional.bundle.js.
        if (PERF_ENABLED) {
            safePerfMark('tt:init:import:lib:start');
        }
        await importWithRetry('./lib.js');
        bootLog('init.js: ./lib.js loaded; importing ./tauri-main.js');
        if (PERF_ENABLED) {
            safePerfMark('tt:init:import:lib:end');
            safePerfMeasure('tt:init:import:lib', 'tt:init:import:lib:start', 'tt:init:import:lib:end');
        }

        if (PERF_ENABLED) {
            safePerfMark('tt:init:import:tauri-main:start');
        }
        await importWithRetry('./tauri-main.js');
        bootLog(`init.js: ./tauri-main.js loaded; waitForPageLoad (readyState=${document.readyState})`);
        if (PERF_ENABLED) {
            safePerfMark('tt:init:import:tauri-main:end');
            safePerfMeasure('tt:init:import:tauri-main', 'tt:init:import:tauri-main:start', 'tt:init:import:tauri-main:end');
        }

        if (PERF_ENABLED) {
            safePerfMark('tt:init:import:app:start');
        }
        const loadReason = await waitForPageLoad();
        bootLog(`init.js: waitForPageLoad -> ${loadReason}; importing ./script.js`);
        await importWithRetry('./script.js');
        bootLog('init.js: ./script.js module evaluated');
        if (PERF_ENABLED) {
            safePerfMark('tt:init:import:app:end');
            safePerfMeasure('tt:init:import:app', 'tt:init:import:app:start', 'tt:init:import:app:end');
        }
    } catch (error) {
        bootError('init.js: initializeApplication', error);
        // Loading the dialog must not delay or replace the startup error.
        void importWithRetry('./scripts/tauri/startup/startup-status-overlay.js')
            .then(({ showStartupFailure }) => showStartupFailure(error))
            .catch(() => showFallbackStartupError(error));
        throw error;
    } finally {
        if (PERF_ENABLED) {
            safePerfMark('tt:init:end');
            safePerfMeasure('tt:init:total', 'tt:init:start', 'tt:init:end');
        }
    }
}

initializeApplication();

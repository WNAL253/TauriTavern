// Collapsible on-demand diagnostic log drawer for iOS 15 debugging.
// Never auto-opens on errors (stays as a tiny corner pill with an error counter)
// and filters out noisy empty-src IMG resource errors.
(function installIosDebugLog() {
    if (globalThis.__TT_DIAG_LOG_INSTALLED__) return;
    globalThis.__TT_DIAG_LOG_INSTALLED__ = true;

    const BUILD_TAG = 'ios15-wi-v3';
    const MAX_ENTRIES = 400;
    const t0 = Date.now();
    const entries = [];
    let errorCount = 0;
    let warnCount = 0;
    let isOpen = false;
    let pillEl = null;
    let panelEl = null;
    let listEl = null;
    let statusEl = null;

    function fmtArg(arg) {
        if (arg === undefined) return 'undefined';
        if (arg === null) return 'null';
        if (arg instanceof Error) {
            const stack = arg.stack ? '\n' + String(arg.stack) : '';
            return `${arg.name || 'Error'}: ${arg.message || ''}${stack}`;
        }
        if (typeof arg === 'string') return arg;
        if (typeof arg === 'number' || typeof arg === 'boolean') return String(arg);
        try {
            const seen = new WeakSet();
            return JSON.stringify(arg, function (_, value) {
                if (value instanceof Error) {
                    return { name: value.name, message: value.message, stack: value.stack };
                }
                if (typeof value === 'object' && value !== null) {
                    if (seen.has(value)) return '[Circular]';
                    seen.add(value);
                }
                return value;
            });
        } catch {
            try {
                return String(arg);
            } catch {
                return '[Unserializable]';
            }
        }
    }

    function updateBadge() {
        if (!pillEl) return;
        const label = errorCount > 0 ? `LOG (${errorCount})` : (warnCount > 0 ? `LOG !${warnCount}` : 'LOG');
        pillEl.textContent = label;
        pillEl.style.background = errorCount > 0
            ? 'rgba(185, 28, 28, 0.92)'
            : (warnCount > 0 ? 'rgba(180, 83, 9, 0.88)' : 'rgba(24, 24, 27, 0.82)');
        pillEl.style.borderColor = errorCount > 0
            ? 'rgba(252, 165, 165, 0.85)'
            : 'rgba(255, 255, 255, 0.28)';
    }

    function renderEntry(entry) {
        if (!listEl) return;
        const row = document.createElement('div');
        row.style.whiteSpace = 'pre-wrap';
        row.style.wordBreak = 'break-word';
        row.style.padding = '4px 0';
        row.style.borderBottom = '1px solid rgba(255,255,255,0.08)';
        row.style.color = entry.level === 'ERR'
            ? '#fca5a5'
            : (entry.level === 'WARN' ? '#fcd34d' : '#d4d4d8');
        row.textContent = entry.line;
        listEl.appendChild(row);
        if (isOpen) {
            listEl.scrollTop = listEl.scrollHeight;
        }
    }

    function pushLog(level, message) {
        const dt = Date.now() - t0;
        const line = `[+${dt}ms][${level}] ${message}`;
        const entry = { level, line };
        entries.push(entry);
        if (entries.length > MAX_ENTRIES) {
            entries.shift();
            if (listEl && listEl.firstChild) {
                listEl.removeChild(listEl.firstChild);
            }
        }
        if (level === 'ERR') errorCount++;
        else if (level === 'WARN') warnCount++;
        renderEntry(entry);
        updateBadge();
    }

    function getAllText() {
        return entries.map(e => e.line).join('\n');
    }

    function copyText(text) {
        const done = (ok) => {
            if (statusEl) {
                statusEl.textContent = ok ? `已复制 ${entries.length} 条日志` : '复制失败，请长按下方日志全选';
                setTimeout(() => {
                    if (statusEl) statusEl.textContent = '';
                }, 2500);
            }
        };
        try {
            if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
                navigator.clipboard.writeText(text).then(() => done(true), () => fallbackCopy(text, done));
                return;
            }
        } catch {
            // fall through
        }
        fallbackCopy(text, done);
    }

    function fallbackCopy(text, done) {
        try {
            const ta = document.createElement('textarea');
            ta.value = text;
            ta.setAttribute('readonly', '');
            ta.style.position = 'fixed';
            ta.style.top = '-9999px';
            ta.style.left = '-9999px';
            document.body.appendChild(ta);
            ta.focus();
            ta.select();
            ta.setSelectionRange(0, text.length);
            const ok = document.execCommand('copy');
            document.body.removeChild(ta);
            done(!!ok);
        } catch {
            done(false);
        }
    }

    function setOpen(nextOpen) {
        isOpen = !!nextOpen;
        if (panelEl) {
            panelEl.style.display = isOpen ? 'flex' : 'none';
            if (isOpen && listEl) {
                const drawer = document.querySelector('#WorldInfo.openDrawer');
                const list = drawer?.querySelector('#world_popup_entries_list');
                if (list) {
                    const rows = Array.from(list.querySelectorAll(':scope > .world_entry'));
                    const shown = rows.filter(row => row.querySelector('.inline-drawer-header')?.offsetHeight > 0);
                    const range = drawer.querySelector('.paginationjs-nav')?.textContent.trim() || '?';
                    pushLog('INFO', `[WI] 范围 ${range}，条目 ${rows.length}，有高度的标题 ${shown.length}，休眠 ${list.querySelectorAll('.world_entry.dormant').length}，面板高度 ${drawer.clientHeight}/${drawer.scrollHeight}`);
                }
                listEl.scrollTop = listEl.scrollHeight;
            }
        }
    }

    function mountUi() {
        if (pillEl || !document.body) return;

        pillEl = document.createElement('button');
        pillEl.id = 'tt-diag-pill';
        pillEl.type = 'button';
        pillEl.style.cssText = [
            'position:fixed',
            'right:10px',
            'bottom:calc(env(safe-area-inset-bottom, 0px) + 64px)',
            'z-index:2147483646',
            'padding:6px 10px',
            'border-radius:999px',
            'border:1px solid rgba(255,255,255,0.28)',
            'background:rgba(24,24,27,0.82)',
            'color:#fff',
            'font:600 12px/1 -apple-system,BlinkMacSystemFont,monospace',
            'box-shadow:0 2px 10px rgba(0,0,0,0.45)',
            'opacity:0.9',
            '-webkit-tap-highlight-color:transparent',
            'touch-action:manipulation',
        ].join(';');
        pillEl.addEventListener('click', () => setOpen(!isOpen));

        panelEl = document.createElement('div');
        panelEl.id = 'tt-diag-panel';
        panelEl.style.cssText = [
            'position:fixed',
            'left:8px',
            'right:8px',
            'top:calc(env(safe-area-inset-top, 0px) + 8px)',
            'bottom:calc(env(safe-area-inset-bottom, 0px) + 108px)',
            'z-index:2147483647',
            'display:none',
            'flex-direction:column',
            'background:rgba(12,12,14,0.96)',
            'border:1px solid rgba(255,255,255,0.22)',
            'border-radius:12px',
            'overflow:hidden',
            'box-shadow:0 10px 30px rgba(0,0,0,0.7)',
            'font-family:ui-monospace,SFMono-Regular,Menlo,monospace',
        ].join(';');

        const bar = document.createElement('div');
        bar.style.cssText = [
            'display:flex',
            'align-items:center',
            'gap:8px',
            'padding:8px 10px',
            'background:rgba(39,39,42,0.95)',
            'border-bottom:1px solid rgba(255,255,255,0.12)',
            'flex-shrink:0',
        ].join(';');

        const title = document.createElement('span');
        title.textContent = `诊断日志 (${BUILD_TAG})`;
        title.style.cssText = 'color:#f4f4f5;font-size:12px;font-weight:700;margin-right:auto;';

        statusEl = document.createElement('span');
        statusEl.style.cssText = 'color:#86efac;font-size:11px;';

        const mkBtn = (text, bg, onClick) => {
            const b = document.createElement('button');
            b.type = 'button';
            b.textContent = text;
            b.style.cssText = [
                'padding:5px 9px',
                'border-radius:6px',
                'border:none',
                `background:${bg}`,
                'color:#fff',
                'font-size:12px',
                'font-weight:600',
            ].join(';');
            b.addEventListener('click', onClick);
            return b;
        };

        const copyBtn = mkBtn('复制全部', '#2563eb', () => copyText(getAllText()));
        const clearBtn = mkBtn('清空', '#52525b', () => {
            entries.length = 0;
            errorCount = 0;
            warnCount = 0;
            if (listEl) listEl.innerHTML = '';
            updateBadge();
        });
        const closeBtn = mkBtn('收起', '#3f3f46', () => setOpen(false));

        bar.appendChild(title);
        bar.appendChild(statusEl);
        bar.appendChild(copyBtn);
        bar.appendChild(clearBtn);
        bar.appendChild(closeBtn);

        listEl = document.createElement('div');
        listEl.style.cssText = [
            'flex:1',
            'overflow-y:auto',
            '-webkit-overflow-scrolling:touch',
            'padding:8px 10px',
            'font-size:11px',
            'line-height:1.45',
            '-webkit-user-select:text',
            'user-select:text',
        ].join(';');

        for (const entry of entries) {
            renderEntry(entry);
        }

        panelEl.appendChild(bar);
        panelEl.appendChild(listEl);
        document.body.appendChild(pillEl);
        document.body.appendChild(panelEl);
        updateBadge();
    }

    // Run a non-destructive startup probe of RegExp & Showdown-critical behavior.
    function runStartupProbe() {
        const NativeRE = globalThis.__TT_NATIVE_REGEXP__;
        let probe = '';
        try {
            const matched = /¨(K|G)(\d+)\1/.test('¨K12K');
            const d1 = RegExp.$1;
            const d2 = RegExp.$2;
            const n1 = NativeRE ? NativeRE.$1 : 'N/A';
            const n2 = NativeRE ? NativeRE.$2 : 'N/A';
            const inPatched = '$1' in RegExp;
            const inNative = NativeRE ? ('$1' in NativeRE) : 'N/A';
            const desc = Object.getOwnPropertyDescriptor(RegExp, '$1');
            probe = `matched=${matched} RegExp.$1=${JSON.stringify(d1)} RegExp.$2=${JSON.stringify(d2)} Native.$1=${JSON.stringify(n1)} Native.$2=${JSON.stringify(n2)} inPatched=${inPatched} inNative=${inNative} hasGetter=${!!(desc && desc.get)}`;
        } catch (err) {
            probe = `PROBE_ERR: ${fmtArg(err)}`;
        }
        pushLog('INFO', `BUILD=${BUILD_TAG} UA=${navigator.userAgent}`);
        pushLog('INFO', `RegExp.name=${RegExp.name} sameAsNative=${RegExp === NativeRE} | ${probe}`);
    }

    // Intercept console.error and console.warn
    const origError = console.error.bind(console);
    const origWarn = console.warn.bind(console);
    console.error = function (...args) {
        try {
            pushLog('ERR', args.map(fmtArg).join(' '));
        } catch { /* ignore */ }
        return origError(...args);
    };
    console.warn = function (...args) {
        try {
            pushLog('WARN', args.map(fmtArg).join(' '));
        } catch { /* ignore */ }
        return origWarn(...args);
    };

    window.addEventListener('error', (event) => {
        // Ignore noisy empty-src <img> resource load errors.
        if (event && event.target && event.target !== window && !event.message) {
            return;
        }
        const loc = event.filename ? ` @ ${event.filename}:${event.lineno}:${event.colno}` : '';
        const detail = event.error ? fmtArg(event.error) : `${event.message || 'Unknown error'}${loc}`;
        pushLog('ERR', `window.onerror: ${detail}`);
    });

    window.addEventListener('unhandledrejection', (event) => {
        pushLog('ERR', `unhandledrejection: ${fmtArg(event ? event.reason : undefined)}`);
    });

    globalThis.__TT_DIAG_LOG__ = {
        push: pushLog,
        getAllText,
        open: () => setOpen(true),
        close: () => setOpen(false),
    };

    runStartupProbe();

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', mountUi, { once: true });
    } else {
        mountUi();
    }
})();

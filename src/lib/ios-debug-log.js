// Collapsible on-demand diagnostic log drawer for iOS 15 debugging.
// Never auto-opens on errors (stays as a tiny corner pill with an error counter)
// and filters out noisy empty-src IMG resource errors.
(function installIosDebugLog() {
    if (globalThis.__TT_DIAG_LOG_INSTALLED__) return;
    globalThis.__TT_DIAG_LOG_INSTALLED__ = true;

    const BUILD_TAG = 'ios15-stream-v6';
    const MAX_ENTRIES = 160;
    const MAX_CHARS = 2048;
    const t0 = Date.now();
    const entries = [];
    let errorCount = 0;
    let warnCount = 0;
    let isOpen = false;
    let pillEl = null;
    let panelEl = null;
    let listEl = null;
    let statusEl = null;

    function limit(text) {
        if (text.length <= MAX_CHARS) return text;
        // A substring can retain its entire backing string. Copy only the bounded prefix.
        return text.slice(0, MAX_CHARS).split('').join('') + '…';
    }

    function fmtArg(arg) {
        if (arg === undefined) return 'undefined';
        if (arg === null) return 'null';
        if (arg instanceof Error) {
            const stack = arg.stack ? '\n' + String(arg.stack) : '';
            return `${arg.name || 'Error'}: ${arg.message || ''}${stack}`;
        }
        if (typeof arg === 'string') return limit(arg);
        if (typeof arg === 'number' || typeof arg === 'boolean') return String(arg);
        try {
            // Never traverse full chat objects, typed arrays or extension object graphs.
            if (Array.isArray(arg)) return `Array(${arg.length})`;
            if (ArrayBuffer.isView(arg)) return `Buffer(${arg.byteLength} bytes)`;
            if (typeof arg !== 'object') return String(arg);
            const fields = [];
            for (const key in arg) {
                if (!Object.prototype.hasOwnProperty.call(arg, key)) continue;
                const value = Object.getOwnPropertyDescriptor(arg, key)?.value;
                const preview = value && typeof value === 'object' ? '[Object]' : limit(String(value));
                fields.push(limit(key) + '=' + preview);
                if (fields.length === 8) break;
            }
            return limit('{' + fields.join(', ') + '}');
        } catch {
            return '[Unserializable]';
        }
    }

    function fmtArgs(args) {
        let text = '';
        for (const arg of args) {
            text += (text ? ' ' : '') + fmtArg(arg);
            if (text.length >= MAX_CHARS) break;
        }
        return limit(text);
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
    }

    function pushLog(level, message) {
        const dt = Date.now() - t0;
        const line = `[+${dt}ms][${level}] ${limit(String(message))}`;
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
        if (isOpen && listEl) {
            renderEntry(entry);
            listEl.scrollTop = listEl.scrollHeight;
        }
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
        if (isOpen === !!nextOpen) return;
        isOpen = !!nextOpen;
        if (panelEl) {
            panelEl.style.display = isOpen ? 'flex' : 'none';
            listEl.replaceChildren();
            if (isOpen) {
                entries.forEach(renderEntry);
                const chat = document.getElementById('chat');
                if (chat && trackingChat) pushLog('INFO', `[当前页面] ${formatChatCounts(chatCounts(chat))}`);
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

    // WebContent termination cannot run page cleanup. Keep one small sample,
    // never message text, URLs, character names, request bodies or console output.
    const sampleKey = 'tt:ios15:chat-sample';
    let previousSample;
    try {
        previousSample = sessionStorage.getItem(sampleKey);
        sessionStorage.removeItem(sampleKey);
    } catch { /* Storage can be disabled. */ }

    function chatCounts(chat) {
        const lot = document.getElementById('tt-embedded-runtime-iframe-parking-lot');
        const frames = chat.getElementsByTagName('iframe');
        let managed = 0;
        for (const frame of frames) {
            if (frame.closest('[data-tt-runtime-slot-id]')) managed++;
        }
        return [
            chat.getElementsByClassName('mes').length, document.getElementsByTagName('iframe').length,
            lot?.getElementsByTagName('iframe').length ?? 0, frames.length, managed,
        ];
    }

    function formatChatCounts([messages, frames, parked, inChat, managed]) {
        return `已挂载消息=${messages}，iframe总数=${frames}，隐藏暂存=${parked}，聊天内iframe=${inChat}，其中受管理=${managed}`;
    }

    let trackingChat = false;
    function trackChat(chat, readStreamStats = () => null) {
        if (trackingChat) return;
        trackingChat = true;
        let lastScroll = -Infinity;
        let lastTouchMove = -Infinity;
        let lastSample = 0;
        const sample = () => {
            const now = Date.now();
            lastSample = now;
            const state = [
                now, Number(document.hidden), Number(document.body.dataset.generating === 'true'),
                Number(now - lastScroll < 3000), ...chatCounts(chat), Number(now - lastTouchMove < 3000),
                ...(readStreamStats() ?? [0, 0, 0, 0]),
            ];
            try {
                sessionStorage.setItem(sampleKey, state.join(','));
            } catch { /* Diagnostics must not interrupt chat when storage is full. */ }
        };
        chat.addEventListener('scroll', () => { lastScroll = Date.now(); }, { passive: true });
        chat.addEventListener('touchmove', () => { lastTouchMove = Date.now(); }, { passive: true });
        new MutationObserver(sample).observe(document.body, { attributes: true, attributeFilter: ['data-generating'] });
        document.addEventListener('visibilitychange', sample);
        setInterval(() => {
            if (!document.hidden && (document.body.dataset.generating === 'true' || Date.now() - lastSample >= 3000)) sample();
        }, 1000);
        sample();
    }

    function reportPreviousSample() {
        if (!/^\d{13}(,[01]){3}(,\d{1,8}){5},[01](,\d{1,9}){3},[01]$/.test(previousSample)) return;
        const [at, hidden, generating, scrolling, ...counts] = previousSample.split(',');
        const [touch, chunks, textLength, reasoningLength, deferred] = counts.slice(5);
        previousSample = null;
        pushLog('INFO', `[上次页面] 采样距今 ${Date.now() - Number(at)}ms，后台=${hidden}，生成中=${generating}，近3秒滚动=${scrolling}，${formatChatCounts(counts)}`);
        pushLog('INFO', `[上次流式] 近3秒触摸滑动=${touch}，已收分块=${chunks}，正文长度=${textLength}，思考长度=${reasoningLength}，已暂停预览=${deferred}`);
    }

    // Intercept console.error and console.warn
    const origError = console.error.bind(console);
    const origWarn = console.warn.bind(console);
    console.error = function (...args) {
        try {
            pushLog('ERR', fmtArgs(args));
        } catch { /* ignore */ }
        return origError(...args);
    };
    console.warn = function (...args) {
        try {
            pushLog('WARN', fmtArgs(args));
            if (typeof args[0] === 'string' && args[0].startsWith('[WKWebView] WebContent process terminated.')) {
                reportPreviousSample();
            }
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
        trackChat,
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

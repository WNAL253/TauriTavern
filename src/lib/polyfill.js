// Polyfills for old Safari versions (iOS 15+)
if (!Object.hasOwn) {
    Object.defineProperty(Object, 'hasOwn', {
        value: function (obj, prop) {
            if (obj === null || obj === undefined) {
                throw new TypeError('Cannot convert undefined or null to object');
            }
            return Object.prototype.hasOwnProperty.call(Object(obj), prop);
        },
        writable: true,
        configurable: true,
    });
}

if (!Array.prototype.at) {
    Object.defineProperty(Array.prototype, 'at', {
        value: function (index) {
            const len = this.length;
            const n = Math.trunc(Number(index)) || 0;
            const k = n < 0 ? len + n : n;
            return k < 0 || k >= len ? undefined : this[k];
        },
        writable: true,
        configurable: true,
    });
}

if (!String.prototype.at) {
    Object.defineProperty(String.prototype, 'at', {
        value: function (index) {
            const str = String(this);
            const len = str.length;
            const n = Math.trunc(Number(index)) || 0;
            const k = n < 0 ? len + n : n;
            return k < 0 || k >= len ? undefined : str.charAt(k);
        },
        writable: true,
        configurable: true,
    });
}

if (!Array.prototype.findLast) {
    Object.defineProperty(Array.prototype, 'findLast', {
        value: function (callback, thisArg) {
            for (let i = this.length - 1; i >= 0; i--) {
                if (callback.call(thisArg, this[i], i, this)) return this[i];
            }
            return undefined;
        },
        writable: true,
        configurable: true,
    });
}

if (!Array.prototype.findLastIndex) {
    Object.defineProperty(Array.prototype, 'findLastIndex', {
        value: function (callback, thisArg) {
            for (let i = this.length - 1; i >= 0; i--) {
                if (callback.call(thisArg, this[i], i, this)) return i;
            }
            return -1;
        },
        writable: true,
        configurable: true,
    });
}

if (!Array.prototype.toSorted) {
    Object.defineProperty(Array.prototype, 'toSorted', {
        value: function (compareFunction) {
            return this.slice().sort(compareFunction);
        },
        writable: true,
        configurable: true,
    });
}

if (!Array.prototype.toReversed) {
    Object.defineProperty(Array.prototype, 'toReversed', {
        value: function () {
            return this.slice().reverse();
        },
        writable: true,
        configurable: true,
    });
}

if (!Array.prototype.toSpliced) {
    Object.defineProperty(Array.prototype, 'toSpliced', {
        value: function (start, deleteCount, ...items) {
            const copy = this.slice();
            if (arguments.length === 0) return copy;
            if (arguments.length === 1) {
                copy.splice(start);
                return copy;
            }
            copy.splice(start, deleteCount, ...items);
            return copy;
        },
        writable: true,
        configurable: true,
    });
}

if (!Array.prototype.with) {
    Object.defineProperty(Array.prototype, 'with', {
        value: function (index, value) {
            const len = this.length;
            const n = Math.trunc(Number(index)) || 0;
            const actualIndex = n < 0 ? len + n : n;
            if (actualIndex < 0 || actualIndex >= len) {
                throw new RangeError(`Invalid index : ${index}`);
            }
            const copy = this.slice();
            copy[actualIndex] = value;
            return copy;
        },
        writable: true,
        configurable: true,
    });
}

if (typeof globalThis.crypto !== 'undefined' && typeof globalThis.crypto.randomUUID !== 'function') {
    Object.defineProperty(globalThis.crypto, 'randomUUID', {
        value: function () {
            const bytes = new Uint8Array(16);
            globalThis.crypto.getRandomValues(bytes);
            bytes[6] = (bytes[6] & 0x0f) | 0x40;
            bytes[8] = (bytes[8] & 0x3f) | 0x80;
            const hex = Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('');
            return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
        },
        writable: true,
        configurable: true,
    });
}

// Safari 15.6+ Response.json (used by third-party extensions such as vertex-streaming-anti-truncation)
if (typeof globalThis.Response === 'function' && typeof globalThis.Response.json !== 'function') {
    Object.defineProperty(globalThis.Response, 'json', {
        value: function (data, init = {}) {
            const headers = new Headers(init?.headers);
            if (!headers.has('content-type')) {
                headers.set('content-type', 'application/json');
            }
            const body = JSON.stringify(data);
            if (body === undefined) {
                throw new TypeError('Response.json: data is not JSON-serializable');
            }
            return new Response(body, { ...init, headers });
        },
        writable: true,
        configurable: true,
    });
}

// Safari 15.4+ AbortSignal.prototype.throwIfAborted, Safari 16.4+ AbortSignal.timeout, Safari 17.4+ AbortSignal.any
if (typeof globalThis.AbortSignal === 'function') {
    const createAbortDomError = (message, name) => {
        if (typeof DOMException === 'function') {
            return new DOMException(message, name);
        }
        const err = new Error(message);
        err.name = name;
        return err;
    };

    if (typeof globalThis.AbortSignal.prototype.throwIfAborted !== 'function') {
        Object.defineProperty(globalThis.AbortSignal.prototype, 'throwIfAborted', {
            value: function () {
                if (this.aborted) {
                    throw this.reason !== undefined
                        ? this.reason
                        : createAbortDomError('The operation was aborted.', 'AbortError');
                }
            },
            writable: true,
            configurable: true,
        });
    }

    if (typeof globalThis.AbortSignal.timeout !== 'function' && typeof globalThis.AbortController === 'function') {
        Object.defineProperty(globalThis.AbortSignal, 'timeout', {
            value: function (milliseconds) {
                const ms = Number(milliseconds);
                if (!Number.isFinite(ms) || ms < 0) {
                    throw new TypeError('AbortSignal.timeout: timeout must be a non-negative finite number');
                }
                const controller = new AbortController();
                const timer = setTimeout(() => {
                    controller.abort(createAbortDomError('The operation timed out.', 'TimeoutError'));
                }, ms);
                if (typeof timer?.unref === 'function') {
                    timer.unref();
                }
                return controller.signal;
            },
            writable: true,
            configurable: true,
        });
    }

    if (typeof globalThis.AbortSignal.any !== 'function' && typeof globalThis.AbortController === 'function') {
        Object.defineProperty(globalThis.AbortSignal, 'any', {
            value: function (signals) {
                const list = Array.from(signals || []);
                const controller = new AbortController();
                for (const sig of list) {
                    if (sig && sig.aborted) {
                        controller.abort(
                            sig.reason !== undefined
                                ? sig.reason
                                : createAbortDomError('The operation was aborted.', 'AbortError'),
                        );
                        return controller.signal;
                    }
                }
                const cleanups = [];
                const cleanupAll = () => {
                    for (const fn of cleanups) {
                        try { fn(); } catch { /* ignore */ }
                    }
                    cleanups.length = 0;
                };
                for (const sig of list) {
                    if (!sig || typeof sig.addEventListener !== 'function') continue;
                    const onAbort = () => {
                        cleanupAll();
                        controller.abort(
                            sig.reason !== undefined
                                ? sig.reason
                                : createAbortDomError('The operation was aborted.', 'AbortError'),
                        );
                    };
                    sig.addEventListener('abort', onAbort, { once: true });
                    cleanups.push(() => sig.removeEventListener('abort', onAbort));
                }
                return controller.signal;
            },
            writable: true,
            configurable: true,
        });
    }
}

// ES2024 Promise.withResolvers (Safari 17.4+)
if (typeof Promise.withResolvers !== 'function') {
    Object.defineProperty(Promise, 'withResolvers', {
        value: function () {
            let resolve, reject;
            const promise = new this((res, rej) => {
                resolve = res;
                reject = rej;
            });
            return { promise, resolve, reject };
        },
        writable: true,
        configurable: true,
    });
}

// ES2024 Object.groupBy / Map.groupBy (Safari 17.4+)
if (typeof Object.groupBy !== 'function') {
    Object.defineProperty(Object, 'groupBy', {
        value: function (items, callbackFn) {
            const result = Object.create(null);
            let index = 0;
            for (const item of items) {
                const key = callbackFn(item, index++);
                if (!Object.prototype.hasOwnProperty.call(result, key)) {
                    result[key] = [];
                }
                result[key].push(item);
            }
            return result;
        },
        writable: true,
        configurable: true,
    });
}

if (typeof Map.groupBy !== 'function') {
    Object.defineProperty(Map, 'groupBy', {
        value: function (items, callbackFn) {
            const result = new Map();
            let index = 0;
            for (const item of items) {
                const key = callbackFn(item, index++);
                let list = result.get(key);
                if (!list) {
                    list = [];
                    result.set(key, list);
                }
                list.push(item);
            }
            return result;
        },
        writable: true,
        configurable: true,
    });
}

// URL.canParse (Safari 17.0+) / URL.parse (Safari 18.0+)
if (typeof globalThis.URL === 'function') {
    if (typeof globalThis.URL.canParse !== 'function') {
        Object.defineProperty(globalThis.URL, 'canParse', {
            value: function (url, base) {
                try {
                    new URL(url, base);
                    return true;
                } catch {
                    return false;
                }
            },
            writable: true,
            configurable: true,
        });
    }
    if (typeof globalThis.URL.parse !== 'function') {
        Object.defineProperty(globalThis.URL, 'parse', {
            value: function (url, base) {
                try {
                    return new URL(url, base);
                } catch {
                    return null;
                }
            },
            writable: true,
            configurable: true,
        });
    }
}

// String.prototype.isWellFormed / toWellFormed (Safari 16.4+)
if (typeof String.prototype.isWellFormed !== 'function') {
    Object.defineProperty(String.prototype, 'isWellFormed', {
        value: function () {
            const str = String(this);
            for (let i = 0; i < str.length; i++) {
                const code = str.charCodeAt(i);
                if (code >= 0xd800 && code <= 0xdbff) {
                    const next = str.charCodeAt(i + 1);
                    if (next >= 0xdc00 && next <= 0xdfff) {
                        i++;
                    } else {
                        return false;
                    }
                } else if (code >= 0xdc00 && code <= 0xdfff) {
                    return false;
                }
            }
            return true;
        },
        writable: true,
        configurable: true,
    });
}

if (typeof String.prototype.toWellFormed !== 'function') {
    Object.defineProperty(String.prototype, 'toWellFormed', {
        value: function () {
            const str = String(this);
            let out = '';
            for (let i = 0; i < str.length; i++) {
                const code = str.charCodeAt(i);
                if (code >= 0xd800 && code <= 0xdbff) {
                    const next = str.charCodeAt(i + 1);
                    if (next >= 0xdc00 && next <= 0xdfff) {
                        out += str[i] + str[i + 1];
                        i++;
                    } else {
                        out += '\uFFFD';
                    }
                } else if (code >= 0xdc00 && code <= 0xdfff) {
                    out += '\uFFFD';
                } else {
                    out += str[i];
                }
            }
            return out;
        },
        writable: true,
        configurable: true,
    });
}

// RegExp.escape (Safari 18.2+)
if (typeof RegExp.escape !== 'function') {
    Object.defineProperty(RegExp, 'escape', {
        value: function (input) {
            if (typeof input !== 'string') {
                throw new TypeError('RegExp.escape: argument must be a string');
            }
            return input.replace(/[\\^$.*+?()[\]{}|/\-]/g, '\\$&');
        },
        writable: true,
        configurable: true,
    });
}

// Element.prototype.checkVisibility (Safari 17.4+)
if (typeof globalThis.Element === 'function' && typeof globalThis.Element.prototype.checkVisibility !== 'function') {
    Object.defineProperty(globalThis.Element.prototype, 'checkVisibility', {
        value: function (options = {}) {
            if (!this.isConnected) return false;
            const style = globalThis.getComputedStyle?.(this);
            if (!style || style.display === 'none') return false;
            if (options?.checkVisibilityCSS && (style.visibility === 'hidden' || style.visibility === 'collapse')) {
                return false;
            }
            if (options?.checkOpacity && parseFloat(style.opacity) === 0) {
                return false;
            }
            return this.getClientRects().length > 0;
        },
        writable: true,
        configurable: true,
    });
}

// Safari < 16.4 RegExp lookbehind (?<=...) / (?<!...) runtime polyfill.
// Enables third-party extensions (such as Ny-bagu-remover) that construct dynamic
// lookbehind RegExps via `new RegExp(pattern, flags)` on iOS 15 WebKit.
(function installRegExpLookbehindPolyfill() {
    const NativeRegExp = globalThis.RegExp;

    function supportsNativeLookbehind(Ctor) {
        try {
            new Ctor('(?<=a)(?<!b)');
            return true;
        } catch {
            return false;
        }
    }

    function normalizeFlags(flags) {
        if (flags === undefined) return '';
        const str = String(flags);
        const order = 'dgimsuvy';
        let out = '';
        for (const ch of order) {
            if (str.includes(ch)) out += ch;
        }
        return out;
    }

    /**
     * Parses a regex pattern, replaces every (?<=X) / (?<!X) outside character classes
     * with an empty capturing group `()`, remaps numeric backreferences, and returns
     * metadata describing each lookbehind assertion.
     */
    function rewriteLookbehindPattern(pattern) {
        const lookbehinds = [];
        const syntheticGroups = new Set();
        const origToNewGroup = [];
        let origGroupCount = 0;
        let newGroupCount = 0;

        // First pass: rewrite lookbehinds into synthetic `()` and build group-number map.
        const tokens = [];
        let inCharClass = false;
        let i = 0;

        while (i < pattern.length) {
            const ch = pattern[i];
            if (ch === '\\') {
                if (i + 1 >= pattern.length) {
                    tokens.push({ type: 'raw', text: ch });
                    i += 1;
                    continue;
                }
                const next = pattern[i + 1];
                if (!inCharClass && next >= '1' && next <= '9') {
                    let j = i + 1;
                    while (j < pattern.length && pattern[j] >= '0' && pattern[j] <= '9') j++;
                    tokens.push({ type: 'backref', digits: pattern.slice(i + 1, j) });
                    i = j;
                    continue;
                }
                tokens.push({ type: 'raw', text: pattern.slice(i, i + 2) });
                i += 2;
                continue;
            }
            if (inCharClass) {
                if (ch === ']') inCharClass = false;
                tokens.push({ type: 'raw', text: ch });
                i += 1;
                continue;
            }
            if (ch === '[') {
                inCharClass = true;
                tokens.push({ type: 'raw', text: ch });
                i += 1;
                continue;
            }
            if (ch === '(') {
                if (pattern.startsWith('(?<=', i) || pattern.startsWith('(?<!', i)) {
                    const negated = pattern[i + 3] === '!';
                    let depth = 1;
                    let j = i + 4;
                    let innerClass = false;
                    while (j < pattern.length && depth > 0) {
                        const c = pattern[j];
                        if (c === '\\') {
                            j += 2;
                            continue;
                        }
                        if (innerClass) {
                            if (c === ']') innerClass = false;
                            j += 1;
                            continue;
                        }
                        if (c === '[') {
                            innerClass = true;
                            j += 1;
                            continue;
                        }
                        if (c === '(') depth += 1;
                        else if (c === ')') depth -= 1;
                        j += 1;
                    }
                    if (depth !== 0) {
                        throw new SyntaxError('Invalid regular expression: Unterminated lookbehind group');
                    }
                    const innerSource = pattern.slice(i + 4, j - 1);
                    newGroupCount += 1;
                    syntheticGroups.add(newGroupCount);
                    lookbehinds.push({
                        syntheticGroupIndex: newGroupCount,
                        negated,
                        innerSource,
                    });
                    tokens.push({ type: 'raw', text: '()' });
                    i = j;
                    continue;
                }
                // Check whether this `(` starts a capturing group:
                // Non-capturing: `(?:`, `(?=`, `(?!`; Capturing: `(?<name>` or plain `(`
                const isNonCapturing = pattern.startsWith('(?:', i)
                    || pattern.startsWith('(?=', i)
                    || pattern.startsWith('(?!', i);
                if (!isNonCapturing) {
                    origGroupCount += 1;
                    newGroupCount += 1;
                    origToNewGroup[origGroupCount] = newGroupCount;
                }
                tokens.push({ type: 'raw', text: ch });
                i += 1;
                continue;
            }
            tokens.push({ type: 'raw', text: ch });
            i += 1;
        }

        if (lookbehinds.length === 0) {
            return null;
        }

        // Second pass: emit rewritten source with remapped numeric backreferences.
        let strippedSource = '';
        for (const tok of tokens) {
            if (tok.type === 'raw') {
                strippedSource += tok.text;
            } else {
                const num = Number(tok.digits);
                if (num >= 1 && num <= origGroupCount && origToNewGroup[num]) {
                    strippedSource += '\\' + origToNewGroup[num];
                } else {
                    strippedSource += '\\' + tok.digits;
                }
            }
        }

        return {
            strippedSource,
            lookbehinds,
            syntheticGroups,
        };
    }

    function createLookbehindRegExpConstructor(BaseRegExp) {
        function compileInnerLookbehind(innerSource, lbFlags) {
            // `(?![\s\S])` anchors strictly to the end of `prefix` even when `/m` is active.
            const wrapped = '(?:' + innerSource + ')(?![\\s\\S])';
            try {
                return new BaseRegExp(wrapped, lbFlags);
            } catch (err) {
                if (err && err.name === 'SyntaxError' && (innerSource.includes('(?<=') || innerSource.includes('(?<!'))) {
                    return new PatchedRegExp(wrapped, lbFlags);
                }
                throw err;
            }
        }

        class LookbehindRegExp extends BaseRegExp {
            constructor(originalSource, originalFlags, compiled) {
                const normFlags = normalizeFlags(originalFlags);
                const innerFlags = normalizeFlags(normFlags + 'gd');
                super(compiled.strippedSource, innerFlags);

                const lbFlags = normFlags.replace(/[gyd]/g, '');
                this._origSource = originalSource;
                this._origFlags = normFlags;
                this._origGlobal = normFlags.includes('g');
                this._origSticky = normFlags.includes('y');
                this._origHasIndices = normFlags.includes('d');
                this._origIgnoreCase = normFlags.includes('i');
                this._origMultiline = normFlags.includes('m');
                this._origDotAll = normFlags.includes('s');
                this._origUnicode = normFlags.includes('u');
                this._syntheticGroups = compiled.syntheticGroups;
                this._inner = new BaseRegExp(compiled.strippedSource, innerFlags);
                this._lookbehinds = compiled.lookbehinds.map(lb => ({
                    syntheticGroupIndex: lb.syntheticGroupIndex,
                    negated: lb.negated,
                    lbRegex: compileInnerLookbehind(lb.innerSource, lbFlags),
                }));
            }

            static get [Symbol.species]() {
                return PatchedRegExp;
            }

            get source() { return this._origSource; }
            get flags() { return this._origFlags; }
            get global() { return this._origGlobal; }
            get sticky() { return this._origSticky; }
            get hasIndices() { return this._origHasIndices; }
            get ignoreCase() { return this._origIgnoreCase; }
            get multiline() { return this._origMultiline; }
            get dotAll() { return this._origDotAll; }
            get unicode() { return this._origUnicode; }

            toString() {
                return `/${this._origSource}/${this._origFlags}`;
            }

            exec(input) {
                const str = String(input);
                const isStateful = this._origGlobal || this._origSticky;
                let searchPos = isStateful ? (Number(this.lastIndex) || 0) : 0;
                if (searchPos < 0) searchPos = 0;
                if (searchPos > str.length) {
                    if (isStateful) this.lastIndex = 0;
                    return null;
                }

                while (searchPos <= str.length) {
                    this._inner.lastIndex = searchPos;
                    const raw = this._inner.exec(str);
                    if (!raw) {
                        if (isStateful) this.lastIndex = 0;
                        return null;
                    }
                    if (this._origSticky && raw.index !== searchPos) {
                        this.lastIndex = 0;
                        return null;
                    }

                    let passed = true;
                    for (const lb of this._lookbehinds) {
                        const span = raw.indices ? raw.indices[lb.syntheticGroupIndex] : undefined;
                        if (!span) {
                            // Assertion was in an untaken alternation branch.
                            continue;
                        }
                        const prefix = str.slice(0, span[0]);
                        const matched = lb.lbRegex.test(prefix);
                        if (lb.negated ? matched : !matched) {
                            passed = false;
                            break;
                        }
                    }

                    if (passed) {
                        if (isStateful) {
                            this.lastIndex = raw.index + raw[0].length;
                        }
                        const out = [raw[0]];
                        const outIndices = this._origHasIndices ? [raw.indices[0]] : null;
                        for (let idx = 1; idx < raw.length; idx++) {
                            if (this._syntheticGroups.has(idx)) continue;
                            out.push(raw[idx]);
                            if (outIndices && raw.indices) {
                                outIndices.push(raw.indices[idx]);
                            }
                        }
                        out.index = raw.index;
                        out.input = raw.input;
                        out.groups = raw.groups;
                        if (outIndices) {
                            outIndices.groups = raw.indices?.groups;
                            out.indices = outIndices;
                        }
                        return out;
                    }

                    if (this._origSticky) {
                        this.lastIndex = 0;
                        return null;
                    }
                    searchPos = raw.index + 1;
                }

                if (isStateful) this.lastIndex = 0;
                return null;
            }
        }

        function PatchedRegExp(pattern, flags) {
            const isRegExpObj = pattern instanceof BaseRegExp || pattern instanceof LookbehindRegExp;
            if (!new.target && isRegExpObj && flags === undefined) {
                return pattern;
            }

            const source = isRegExpObj
                ? pattern.source
                : (pattern === undefined ? '' : String(pattern));
            const resolvedFlags = flags !== undefined
                ? String(flags)
                : (isRegExpObj ? pattern.flags : '');

            try {
                return new BaseRegExp(source, resolvedFlags);
            } catch (err) {
                if (!err || err.name !== 'SyntaxError') {
                    throw err;
                }
                // Fallback for Safari 17 `/v` (unicodeSets) flag on Safari 15.
                let fallbackFlags = resolvedFlags;
                if (fallbackFlags.includes('v')) {
                    fallbackFlags = fallbackFlags.replace(/v/g, 'u');
                    try {
                        return new BaseRegExp(source, fallbackFlags);
                    } catch {
                        // Continue to lookbehind check.
                    }
                }
                const compiled = rewriteLookbehindPattern(source);
                if (!compiled) {
                    throw err;
                }
                return new LookbehindRegExp(source, fallbackFlags, compiled);
            }
        }

        PatchedRegExp.prototype = BaseRegExp.prototype;
        Object.setPrototypeOf(PatchedRegExp, BaseRegExp);
        Object.defineProperty(PatchedRegExp, Symbol.species, {
            get() { return PatchedRegExp; },
            configurable: true,
        });

        // JavaScriptCore (Safari / iOS WebKit) requires the native RegExp constructor
        // as `this` for legacy static properties ($1-$9, input, lastMatch, etc.).
        // Forward them as own accessors so libraries like Showdown work identically.
        const legacyStaticProps = [
            '$1', '$2', '$3', '$4', '$5', '$6', '$7', '$8', '$9',
            'input', '$_', 'lastMatch', '$&', 'lastParen', '$+',
            'leftContext', '$`', 'rightContext', '$\'', 'multiline', '$*',
        ];
        for (const prop of legacyStaticProps) {
            if (prop in BaseRegExp) {
                Object.defineProperty(PatchedRegExp, prop, {
                    get() { return BaseRegExp[prop]; },
                    set(value) { BaseRegExp[prop] = value; },
                    configurable: true,
                });
            }
        }
        if (typeof BaseRegExp.escape === 'function') {
            Object.defineProperty(PatchedRegExp, 'escape', {
                value: BaseRegExp.escape,
                writable: true,
                configurable: true,
            });
        }

        return PatchedRegExp;
    }

    // Expose factory and native RegExp for unit testing and diagnostics.
    Object.defineProperty(globalThis, '__TT_NATIVE_REGEXP__', {
        value: NativeRegExp,
        configurable: true,
        writable: true,
    });
    Object.defineProperty(globalThis, '__TT_CREATE_LOOKBEHIND_REGEXP__', {
        value: createLookbehindRegExpConstructor,
        configurable: true,
        writable: true,
    });

    if (!supportsNativeLookbehind(NativeRegExp)) {
        globalThis.RegExp = createLookbehindRegExpConstructor(NativeRegExp);
    }
})();

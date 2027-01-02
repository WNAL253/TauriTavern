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

    function advanceStringIndex(str, index, unicode) {
        if (!unicode || index + 1 >= str.length) return index + 1;
        const first = str.charCodeAt(index);
        if (first < 0xd800 || first > 0xdbff) return index + 1;
        const second = str.charCodeAt(index + 1);
        if (second < 0xdc00 || second > 0xdfff) return index + 1;
        return index + 2;
    }

    function scanInnerCaptures(innerSource) {
        let count = 0;
        const namedGroupNames = [];
        let inClass = false;
        let k = 0;
        while (k < innerSource.length) {
            const ch = innerSource[k];
            if (ch === '\\') {
                k += 2;
                continue;
            }
            if (inClass) {
                if (ch === ']') inClass = false;
                k += 1;
                continue;
            }
            if (ch === '[') {
                inClass = true;
                k += 1;
                continue;
            }
            if (ch === '(') {
                if (innerSource.startsWith('(?:', k)
                    || innerSource.startsWith('(?=', k)
                    || innerSource.startsWith('(?!', k)
                    || innerSource.startsWith('(?<=', k)
                    || innerSource.startsWith('(?<!', k)) {
                    k += 1;
                    continue;
                }
                count += 1;
                if (innerSource[k + 1] === '?' && innerSource[k + 2] === '<') {
                    const gt = innerSource.indexOf('>', k + 3);
                    if (gt !== -1) {
                        namedGroupNames.push(innerSource.slice(k + 3, gt));
                    }
                }
            }
            k += 1;
        }
        return { innerCaptureCount: count, namedGroupNames };
    }

    function splitTopLevelAlternations(pattern) {
        const branches = [];
        let depth = 0;
        let inClass = false;
        let start = 0;
        for (let k = 0; k < pattern.length; k++) {
            const ch = pattern[k];
            if (ch === '\\') {
                k += 1;
                continue;
            }
            if (inClass) {
                if (ch === ']') inClass = false;
                continue;
            }
            if (ch === '[') {
                inClass = true;
                continue;
            }
            if (ch === '(') depth += 1;
            else if (ch === ')' && depth > 0) depth -= 1;
            else if (ch === '|' && depth === 0) {
                branches.push(pattern.slice(start, k));
                start = k + 1;
            }
        }
        branches.push(pattern.slice(start));
        return branches;
    }

    function remapBranchBackrefs(branchSource, groupStart, totalOrigGroups) {
        if (groupStart === 0) return branchSource;
        let out = '';
        let inClass = false;
        let k = 0;
        while (k < branchSource.length) {
            const ch = branchSource[k];
            if (ch === '\\') {
                if (k + 1 >= branchSource.length) {
                    out += ch;
                    k += 1;
                    continue;
                }
                const next = branchSource[k + 1];
                if (!inClass && next >= '1' && next <= '9') {
                    let j = k + 1;
                    while (j < branchSource.length && branchSource[j] >= '0' && branchSource[j] <= '9') j++;
                    const digits = branchSource.slice(k + 1, j);
                    const num = Number(digits);
                    if (num >= 1 && num <= totalOrigGroups) {
                        if (num > groupStart) {
                            out += '\\' + (num - groupStart);
                        } else {
                            out += '(?:)';
                        }
                    } else {
                        out += '\\' + digits;
                    }
                    k = j;
                    continue;
                }
                out += branchSource.slice(k, k + 2);
                k += 2;
                continue;
            }
            if (inClass) {
                if (ch === ']') inClass = false;
                out += ch;
                k += 1;
                continue;
            }
            if (ch === '[') {
                inClass = true;
                out += ch;
                k += 1;
                continue;
            }
            out += ch;
            k += 1;
        }
        return out;
    }

    /**
     * Parses a regex pattern, replaces every (?<=X) / (?<!X) outside character classes
     * with an empty capturing group `()`, remaps numeric backreferences, tracks inner
     * lookbehind captures & named groups, and prepares top-level alternation metadata.
     */
    function rewriteLookbehindPattern(pattern) {
        const lookbehinds = [];
        const syntheticGroups = new Set();
        const origToNewGroup = [];
        const groupMap = [];
        const allNamedGroupNames = [];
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
                    const lbIdx = lookbehinds.length;
                    const innerInfo = scanInnerCaptures(innerSource);
                    for (let n = 0; n < innerInfo.namedGroupNames.length; n++) {
                        allNamedGroupNames.push(innerInfo.namedGroupNames[n]);
                    }
                    lookbehinds.push({
                        syntheticGroupIndex: newGroupCount,
                        negated,
                        innerSource,
                        innerCaptureCount: innerInfo.innerCaptureCount,
                        namedGroupNames: innerInfo.namedGroupNames,
                    });
                    for (let cIdx = 1; cIdx <= innerInfo.innerCaptureCount; cIdx++) {
                        origGroupCount += 1;
                        groupMap[origGroupCount] = negated
                            ? { source: 'none' }
                            : { source: 'lb', lbIdx, innerCaptureIdx: cIdx };
                    }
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
                    groupMap[origGroupCount] = { source: 'outer', newIdx: newGroupCount };
                    if (pattern[i + 1] === '?' && pattern[i + 2] === '<') {
                        const gt = pattern.indexOf('>', i + 3);
                        if (gt !== -1) {
                            allNamedGroupNames.push(pattern.slice(i + 3, gt));
                        }
                    }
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

        const rawBranches = splitTopLevelAlternations(pattern);
        let branchMeta = null;
        if (rawBranches.length > 1) {
            branchMeta = [];
            let offset = 0;
            for (let b = 0; b < rawBranches.length; b++) {
                const bSrc = rawBranches[b];
                const info = scanInnerCaptures(bSrc);
                branchMeta.push({
                    source: remapBranchBackrefs(bSrc, offset, origGroupCount),
                    groupStart: offset,
                    groupCount: info.innerCaptureCount,
                });
                offset += info.innerCaptureCount;
            }
        }

        return {
            strippedSource,
            lookbehinds,
            syntheticGroups,
            groupMap,
            totalOrigGroups: origGroupCount,
            allNamedGroupNames,
            branchMeta,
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
                super(compiled.strippedSource, normFlags);

                const lbFlags = normFlags.replace(/[gy]/g, '');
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
                this._groupMap = compiled.groupMap;
                this._totalOrigGroups = compiled.totalOrigGroups;
                this._allNamedGroupNames = compiled.allNamedGroupNames;
                this._branchMeta = compiled.branchMeta;
                this._compiledBranches = null;
                this._inner = new BaseRegExp(compiled.strippedSource, innerFlags);
                this._lookbehinds = compiled.lookbehinds.map(lb => ({
                    syntheticGroupIndex: lb.syntheticGroupIndex,
                    negated: lb.negated,
                    namedGroupNames: lb.namedGroupNames,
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

            test(input) {
                return this.exec(input) !== null;
            }

            _tryBranchesAt(str, pos) {
                if (!this._branchMeta) return null;
                if (!this._compiledBranches) {
                    const branchStickyFlags = normalizeFlags(this._origFlags.replace(/g/g, '') + 'y');
                    this._compiledBranches = this._branchMeta.map(b => ({
                        regex: new PatchedRegExp('(?:' + b.source + ')', branchStickyFlags),
                        groupStart: b.groupStart,
                        groupCount: b.groupCount,
                    }));
                }
                for (let b = 0; b < this._compiledBranches.length; b++) {
                    const branch = this._compiledBranches[b];
                    branch.regex.lastIndex = pos;
                    const m = branch.regex.exec(str);
                    if (m) {
                        const out = new Array(1 + this._totalOrigGroups);
                        out[0] = m[0];
                        for (let j = 1; j <= branch.groupCount; j++) {
                            out[branch.groupStart + j] = m[j];
                        }
                        out.index = m.index;
                        out.input = str;
                        if (this._allNamedGroupNames.length > 0) {
                            const groups = Object.create(null);
                            for (let n = 0; n < this._allNamedGroupNames.length; n++) {
                                groups[this._allNamedGroupNames[n]] = undefined;
                            }
                            if (m.groups) {
                                const keys = Object.keys(m.groups);
                                for (let n = 0; n < keys.length; n++) {
                                    groups[keys[n]] = m.groups[keys[n]];
                                }
                            }
                            out.groups = groups;
                        } else {
                            out.groups = undefined;
                        }
                        if (this._origHasIndices && m.indices) {
                            const outIndices = new Array(1 + this._totalOrigGroups);
                            outIndices[0] = m.indices[0];
                            for (let j = 1; j <= branch.groupCount; j++) {
                                outIndices[branch.groupStart + j] = m.indices[j];
                            }
                            if (this._allNamedGroupNames.length > 0) {
                                const idxGroups = Object.create(null);
                                for (let n = 0; n < this._allNamedGroupNames.length; n++) {
                                    idxGroups[this._allNamedGroupNames[n]] = undefined;
                                }
                                if (m.indices.groups) {
                                    const keys = Object.keys(m.indices.groups);
                                    for (let n = 0; n < keys.length; n++) {
                                        idxGroups[keys[n]] = m.indices.groups[keys[n]];
                                    }
                                }
                                outIndices.groups = idxGroups;
                            } else {
                                outIndices.groups = undefined;
                            }
                            out.indices = outIndices;
                        }
                        return out;
                    }
                }
                return null;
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
                    const lbMatches = new Array(this._lookbehinds.length);
                    for (let lbIdx = 0; lbIdx < this._lookbehinds.length; lbIdx++) {
                        const lb = this._lookbehinds[lbIdx];
                        const span = raw.indices ? raw.indices[lb.syntheticGroupIndex] : undefined;
                        if (!span) {
                            lbMatches[lbIdx] = null;
                            continue;
                        }
                        const prefix = str.slice(0, span[0]);
                        const lbMatch = lb.lbRegex.exec(prefix);
                        lbMatches[lbIdx] = lbMatch;
                        const matched = Boolean(lbMatch);
                        if (lb.negated ? matched : !matched) {
                            passed = false;
                            break;
                        }
                    }

                    if (passed) {
                        if (isStateful) {
                            this.lastIndex = raw.index + raw[0].length;
                        }
                        const out = new Array(1 + this._totalOrigGroups);
                        out[0] = raw[0];
                        const outIndices = this._origHasIndices ? new Array(1 + this._totalOrigGroups) : null;
                        if (outIndices && raw.indices) outIndices[0] = raw.indices[0];

                        for (let origIdx = 1; origIdx <= this._totalOrigGroups; origIdx++) {
                            const entry = this._groupMap[origIdx];
                            if (!entry || entry.source === 'none') {
                                out[origIdx] = undefined;
                                if (outIndices) outIndices[origIdx] = undefined;
                            } else if (entry.source === 'outer') {
                                out[origIdx] = raw[entry.newIdx];
                                if (outIndices && raw.indices) outIndices[origIdx] = raw.indices[entry.newIdx];
                            } else if (entry.source === 'lb') {
                                const lm = lbMatches[entry.lbIdx];
                                out[origIdx] = lm ? lm[entry.innerCaptureIdx] : undefined;
                                if (outIndices) {
                                    outIndices[origIdx] = (lm && lm.indices) ? lm.indices[entry.innerCaptureIdx] : undefined;
                                }
                            }
                        }

                        out.index = raw.index;
                        out.input = raw.input;
                        if (this._allNamedGroupNames.length > 0) {
                            const groups = Object.create(null);
                            for (let n = 0; n < this._allNamedGroupNames.length; n++) {
                                groups[this._allNamedGroupNames[n]] = undefined;
                            }
                            if (raw.groups) {
                                const keys = Object.keys(raw.groups);
                                for (let n = 0; n < keys.length; n++) {
                                    if (raw.groups[keys[n]] !== undefined) {
                                        groups[keys[n]] = raw.groups[keys[n]];
                                    }
                                }
                            }
                            for (let lbIdx = 0; lbIdx < this._lookbehinds.length; lbIdx++) {
                                const lb = this._lookbehinds[lbIdx];
                                const lm = lbMatches[lbIdx];
                                if (!lb.negated && lm && lm.groups) {
                                    const keys = Object.keys(lm.groups);
                                    for (let n = 0; n < keys.length; n++) {
                                        if (lm.groups[keys[n]] !== undefined) {
                                            groups[keys[n]] = lm.groups[keys[n]];
                                        }
                                    }
                                }
                            }
                            out.groups = groups;
                        } else {
                            out.groups = raw.groups;
                        }

                        if (outIndices) {
                            if (this._allNamedGroupNames.length > 0) {
                                const idxGroups = Object.create(null);
                                for (let n = 0; n < this._allNamedGroupNames.length; n++) {
                                    idxGroups[this._allNamedGroupNames[n]] = undefined;
                                }
                                if (raw.indices && raw.indices.groups) {
                                    const keys = Object.keys(raw.indices.groups);
                                    for (let n = 0; n < keys.length; n++) {
                                        if (raw.indices.groups[keys[n]] !== undefined) {
                                            idxGroups[keys[n]] = raw.indices.groups[keys[n]];
                                        }
                                    }
                                }
                                for (let lbIdx = 0; lbIdx < this._lookbehinds.length; lbIdx++) {
                                    const lb = this._lookbehinds[lbIdx];
                                    const lm = lbMatches[lbIdx];
                                    if (!lb.negated && lm && lm.indices && lm.indices.groups) {
                                        const keys = Object.keys(lm.indices.groups);
                                        for (let n = 0; n < keys.length; n++) {
                                            if (lm.indices.groups[keys[n]] !== undefined) {
                                                idxGroups[keys[n]] = lm.indices.groups[keys[n]];
                                            }
                                        }
                                    }
                                }
                                outIndices.groups = idxGroups;
                            } else {
                                outIndices.groups = raw.indices ? raw.indices.groups : undefined;
                            }
                            out.indices = outIndices;
                        }
                        return out;
                    }

                    if (this._branchMeta) {
                        const branchHit = this._tryBranchesAt(str, raw.index);
                        if (branchHit) {
                            if (isStateful) {
                                this.lastIndex = branchHit.index + branchHit[0].length;
                            }
                            return branchHit;
                        }
                    }

                    if (this._origSticky) {
                        this.lastIndex = 0;
                        return null;
                    }
                    searchPos = advanceStringIndex(str, raw.index, this._origUnicode);
                }

                if (isStateful) this.lastIndex = 0;
                return null;
            }
        }

        function PatchedRegExp(pattern, flags) {
            const isRegExpObj = pattern instanceof BaseRegExp
                || pattern instanceof LookbehindRegExp
                || Object.prototype.toString.call(pattern) === '[object RegExp]';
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

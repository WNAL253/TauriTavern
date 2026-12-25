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

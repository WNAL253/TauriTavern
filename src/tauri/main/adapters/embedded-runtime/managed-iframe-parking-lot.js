// @ts-check

/**
 * A tiny global parking lot that keeps iframe elements attached for reuse by
 * moving them into a hidden DOM container instead of destroying them.
 * Browsing-context preservation across DOM moves is platform-dependent.
 *
 * The parking lot:
 * - Reuses iframe elements when scrolling back.
 * - Enforces a hard cap (mobile) by evicting oldest parked iframes.
 * - Uses TTL to avoid leaking parked instances after DOM rebuilds.
 */

const LOT_ID = 'tt-embedded-runtime-iframe-parking-lot';

/** @type {HTMLDivElement | null} */
let lot = null;

/** @type {Map<string, { iframe: HTMLIFrameElement; expiresAt: number; timer: number | undefined }>} */
const parkedById = new Map();

function nowMs() {
    return globalThis.performance?.now?.() ?? Date.now();
}

function requireLot() {
    if (lot && lot.isConnected) {
        return lot;
    }

    const existing = document.getElementById(LOT_ID);
    if (existing instanceof HTMLDivElement) {
        lot = existing;
        return existing;
    }

    const el = document.createElement('div');
    el.id = LOT_ID;
    el.setAttribute('aria-hidden', 'true');
    el.inert = true;
    el.style.position = 'fixed';
    el.style.left = '0';
    el.style.top = '0';
    el.style.width = '0';
    el.style.height = '0';
    el.style.overflow = 'hidden';
    el.style.pointerEvents = 'none';
    el.style.opacity = '0';
    el.style.zIndex = '-1';
    document.body.append(el);
    lot = el;
    return el;
}

/**
 * Parks an iframe instance under a stable runtime id.
 *
 * @param {object} options
 * @param {string} options.id
 * @param {HTMLIFrameElement} options.iframe
 * @param {number} options.maxIframes
 * @param {number} options.ttlMs
 */
export function parkManagedIframe({ id, iframe, maxIframes, ttlMs }) {
    if (!(iframe instanceof HTMLIFrameElement)) {
        throw new Error(`parkManagedIframe(${id}): iframe must be an HTMLIFrameElement`);
    }

    const existing = parkedById.get(id);
    if (existing?.iframe === iframe) {
        window.clearTimeout(existing.timer);
        parkedById.delete(id);
    } else if (existing) {
        dropParkedManagedIframe(id);
    }

    requireLot().append(iframe);
    // Expire even when scrolling stops. Map insertion order is the eviction order.
    const expiresAt = ttlMs > 0 ? nowMs() + ttlMs : Infinity;
    const timer = ttlMs > 0 ? window.setTimeout(() => dropParkedManagedIframe(id), ttlMs) : undefined;
    parkedById.set(id, { iframe, expiresAt, timer });
    if (maxIframes > 0) {
        for (const oldest of parkedById.keys()) {
            if (parkedById.size <= maxIframes) break;
            dropParkedManagedIframe(oldest);
        }
    }
}

/**
 * Takes a parked iframe for the given id (removes it from the parking lot).
 * @param {string} id
 * @returns {HTMLIFrameElement | null}
 */
export function takeParkedManagedIframe(id) {
    const entry = parkedById.get(id);
    if (!entry) {
        return null;
    }
    // Background WebViews can suspend timers until after the next interaction.
    if (nowMs() >= entry.expiresAt) {
        dropParkedManagedIframe(id);
        return null;
    }
    window.clearTimeout(entry.timer);
    parkedById.delete(id);
    return entry.iframe;
}

/** @param {string} id @param {HTMLIFrameElement} iframe */
export function isManagedIframeParked(id, iframe) {
    return parkedById.get(id)?.iframe === iframe && Boolean(lot?.contains(iframe));
}

/**
 * Drops a parked iframe (hard-evict).
 * @param {string} id
 */
export function dropParkedManagedIframe(id) {
    const entry = parkedById.get(id);
    if (!entry) {
        return;
    }
    window.clearTimeout(entry.timer);
    // An upstream renderer may already have moved the element out of the lot.
    if (lot?.contains(entry.iframe)) entry.iframe.remove();
    parkedById.delete(id);
}

/**
 * Returns the current number of parked iframes.
 * @returns {number}
 */
export function getParkedManagedIframeCount() {
    return parkedById.size;
}

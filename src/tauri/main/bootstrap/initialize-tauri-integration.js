// @ts-check

import { invoke } from '../../../tauri-bridge.js';
import { installBackendErrorBridge } from './backend-error-bridge.js';

export async function initializeTauriIntegration(
    context,
    interceptors,
    downloadBridge,
    perfEnabled,
    perfReadyPromise,
    safePerfMark,
) {
    if (perfEnabled && perfReadyPromise) {
        try {
            await perfReadyPromise;
        } catch {
            // Ignore perf HUD load failures.
        }
    }

    if (perfEnabled) {
        safePerfMark('tt:tauri:init:start');
    }

    globalThis.__TT_BOOT_LOG__?.log?.('tauri-init: installBackendErrorBridge start');
    await installBackendErrorBridge();
    globalThis.__TT_BOOT_LOG__?.log?.('tauri-init: installBackendErrorBridge done; wait_for_backend_ready start');
    if (perfEnabled) {
        safePerfMark('tt:tauri:init:error-bridge-ready');
    }

    await invoke('wait_for_backend_ready');
    globalThis.__TT_BOOT_LOG__?.log?.('tauri-init: wait_for_backend_ready done');
    if (perfEnabled) {
        safePerfMark('tt:tauri:init:backend-ready');
    }

    // Re-apply runtime patches in case third-party code recreated fetch/jQuery or download bindings after bootstrap.
    interceptors.patchFetch();
    interceptors.patchJQueryAjax();
    downloadBridge.patchWindow();
}

//! Tauri host shell composition root.
//!
//! Keep this module at the framework edge: plugin registration, setup sequencing,
//! invoke handler wiring, and shutdown hooks. Application services are still built
//! in `app::composition`; frontend-visible behavior is still owned by presentation
//! commands and web resource adapters.

mod environment;
mod observability;
mod plugins;
mod resources;
mod runtime_paths;
mod setup;
mod shutdown;
mod thread_pool;
mod window;

use std::sync::Arc;
#[cfg(target_os = "ios")]
use std::sync::atomic::{AtomicBool, Ordering};

use tauri::Manager;
use tt_adapter_storage_core::commit_stage::PageGeneration;

use crate::infrastructure::agent_extension_tools::AgentExtensionTools;
use crate::presentation::commands::agent_live_projection::AgentRunLiveProjectionResource;
use crate::presentation::commands::byte_reader_commands::ByteResource;
use crate::presentation::commands::chat_swipe_commands::SwipeSourceResource;
use crate::presentation::commands::helpers::close_page_resources;
use crate::presentation::commands::registry::invoke_handler;
use crate::presentation::web_resources::tauri_resource_adapter::read_host_resource_paths_as_empty_assets;

pub(crate) use environment::host_environment;
pub(crate) use setup::apply_startup_profile;
pub(crate) use shutdown::exit_for_safe_mode;
#[cfg(target_os = "windows")]
pub(crate) use shutdown::request_frontend_shutdown;

// The old page cannot log its own process termination. Report it once in the replacement page.
#[cfg(target_os = "ios")]
static MAIN_CONTENT_TERMINATED: AtomicBool = AtomicBool::new(false);

pub(crate) fn run() {
    thread_pool::configure();

    let mut context = tauri::generate_context!();
    read_host_resource_paths_as_empty_assets(&mut context);

    // Builder order is part of the host contract: install native capabilities,
    // run setup to publish managed state and create the window, then expose the
    // fixed command registry.
    let builder = plugins::install(tauri::Builder::default());
    #[cfg(target_os = "ios")]
    let builder = builder.on_web_content_process_terminate(|webview| {
        tracing::warn!(
            label = webview.label(),
            "WKWebView content process terminated"
        );
        if webview.label() == "main" {
            MAIN_CONTENT_TERMINATED.store(true, Ordering::Relaxed);
        }
        // Installing a hook replaces tauri-runtime-wry's default recovery. Preserve its reload.
        if let Err(error) = webview.reload() {
            tracing::error!("Failed to reload WKWebView after process termination: {error}");
        }
    });
    builder
        .setup(setup::setup)
        .invoke_handler(invoke_handler())
        .on_page_load(|webview, payload| {
            #[cfg(target_os = "ios")]
            if payload.event() == tauri::webview::PageLoadEvent::Finished
                && webview.label() == "main"
                && MAIN_CONTENT_TERMINATED.swap(false, Ordering::Relaxed)
            {
                if let Err(error) = webview.eval(
                    "console.warn('[WKWebView] WebContent process terminated. 网页进程已终止，应用已重新加载页面。')",
                ) {
                    tracing::warn!("Failed to report WKWebView recovery: {error}");
                }
            }
            if payload.event() == tauri::webview::PageLoadEvent::Started {
                if webview.label() == "main" {
                    webview.state::<Arc<PageGeneration>>().advance();
                    webview
                        .state::<Arc<AgentExtensionTools>>()
                        .clear_page(webview.label());
                }
                close_page_resources::<ByteResource>(webview);
                close_page_resources::<SwipeSourceResource>(webview);
                close_page_resources::<AgentRunLiveProjectionResource>(webview);
            }
        })
        .build(context)
        .expect("error while building tauri application")
        .run(shutdown::handle_run_event);
}

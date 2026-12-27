import { expect, onTestFinished, test } from '@rstest/core';
import { createFrontend, createPaginationWaiter } from '../helpers/frontend.mjs';
import { HOSTS } from '../helpers/host-identity.mjs';

test.each([35, 36])('iOS keeps all %i lorebook entries reachable across expansion and paging', async count => {
    const { window, load, startHost, close } = await createFrontend({ identity: HOSTS.ios });
    onTestFinished(close);
    const doc = window.document;
    window.frameElement.style.cssText = 'width:428px;height:875px';
    if (count === 36) {
        // Original report: no size containment. The 35-entry case uses unmodified browser capabilities.
        const style = doc.createElement('style');
        style.textContent = '#world_popup_entries_list > .world_entry { content-visibility: visible !important; contain-intrinsic-block-size: none !important; }';
        doc.head.append(style);
        const supports = window.CSS.supports.bind(window.CSS);
        window.CSS.supports = (...args) => !/content-visibility|contain-intrinsic/.test(args[0]) && supports(...args);
    }
    await startHost();
    await load('script.js');
    const wi = await load('scripts/world-info.js');
    const drawers = await load('scripts/drawers.js');
    const { accountStorage } = await load('scripts/util/AccountStorage.js');
    accountStorage.init({ WI_PerPage: '10', __migrated: '1' });
    const panel = doc.getElementById('WorldInfo');
    drawers.setTopLevelDrawerOpen(panel, true);
    doc.getElementById('world_info_sort_order').value = '13';
    const ids = Array.from({ length: count }, (_, uid) => uid);
    const entries = ids.map(uid => ({
        ...structuredClone(wi.newWorldInfoEntryTemplate), uid, displayIndex: uid, comment: 'Entry ' + uid,
    }));
    wi.worldInfoCache.set('Book', { entries: { ...entries } });
    const wait = createPaginationWaiter(window);
    await wait(() => wi.showWorldEditor('Book'));

    for (let start = 0; start < ids.length; start += 10) {
        panel.scrollTop = 0;
        const rows = [...doc.querySelectorAll('#world_popup_entries_list > .world_entry')];
        expect(rows.map(row => Number(row.getAttribute('uid')))).toEqual(ids.slice(start, start + 10));
        const last = rows.at(-1).querySelector('.inline-drawer-header');
        // Stale offscreen state must not hide a header on iOS.
        rows.at(-1).classList.add('dormant');
        const first = rows[0].querySelector('.inline-drawer');
        for (const open of [false, true, false]) {
            if (drawers.isInlineDrawerOpen(first) !== open) {
                const finished = new Promise(resolve => first.addEventListener('inline-drawer-motion-complete', resolve, { once: true }));
                drawers.toggleInlineDrawer(first, count === 35 ? 160 : 0);
                await finished;
            }
            // Wait until offscreen entries have had their intersection callbacks.
            await new Promise(resolve => {
                const observer = new window.IntersectionObserver(() => {
                    observer.disconnect();
                    window.requestAnimationFrame(resolve);
                }, { root: panel });
                observer.observe(last);
            });
            expect(rows.every(row => row.querySelector('.inline-drawer-header').offsetHeight > 0)).toBe(true);
            expect(window.getComputedStyle(last.closest('.world_entry')).contentVisibility).not.toBe('hidden');
            expect(panel.scrollHeight).toBeGreaterThan(panel.clientHeight);
            panel.scrollTop = panel.scrollHeight;
            expect(last.getBoundingClientRect().bottom).toBeLessThanOrEqual(panel.getBoundingClientRect().bottom + 1);
            expect(last.getBoundingClientRect().top).toBeGreaterThan(panel.getBoundingClientRect().top);
            panel.scrollTop = 0;
        }
        if (start + 10 < ids.length) await wait(() => doc.querySelector('#world_info_pagination .paginationjs-next a').click());
    }
    await wait(() => doc.querySelector('#world_info_pagination .paginationjs-first a').click());
    expect(doc.querySelectorAll('#world_popup_entries_list > .world_entry')).toHaveLength(10);
}, 30_000);

test('editing a reattached lorebook does not overwrite changes made while detached', async () => {
    const { window, load, startHost, close } = await createFrontend();
    onTestFinished(close);
    await startHost();
    await load('script.js');
    const worldInfo = (await load('scripts/world-info.js'));
    const $ = window.jQuery;

    const waitForPagination = createPaginationWaiter(window);

    let saved;
    window.fetch = async (url, init) => {
        if (url !== '/api/worldinfo/edit') throw new Error(`Unexpected request: ${url}`);
        saved = JSON.parse(init.body).data;
        return new window.Response('{}');
    };
    const data = { entries: { 0: { ...structuredClone(worldInfo.newWorldInfoEntryTemplate), uid: 0, content: 'original' } } };
    worldInfo.worldInfoCache.set('Book', data);
    await waitForPagination(() => worldInfo.showWorldEditor('Book'));

    const list = window.document.getElementById('world_popup_entries_list');
    const parent = list.parentNode;
    list.remove();
    const updated = structuredClone(data);
    updated.entries[0].content = 'external update';
    await worldInfo.saveWorldInfo('Book', updated, true);
    await waitForPagination(() => worldInfo.showWorldEditor('Book'));
    parent.appendChild(list);

    const order = window.document.querySelector('#world_popup_entries_list input[name="order"]');
    order.value = '101';
    await $(order).triggerHandler('input');
    await worldInfo.flushWorldInfoSaves();
    expect(saved.entries[0].content).toBe('external update');
    expect(saved.entries[0].order).toBe(101);
});

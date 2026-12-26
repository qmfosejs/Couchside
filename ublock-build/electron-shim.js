/* Couchside addition to uBlock Origin (GPLv3), not part of upstream.
   Electron offers only part of the browser extension API. This file runs before
   uBlock Origin's own background code and supplies the missing pieces: no-op
   stand-ins for toolbar/menu/privacy features, and navigation events rebuilt
   from webRequest so uBlock Origin knows which page each frame belongs to. */
(() => {
    // The native `chrome` object ignores additions, so work on a plain copy.
    const native = globalThis.chrome;
    const chrome = {};
    for (const key of Object.keys(native)) {
        const api = native[key];
        // tabs gets a few additions, so copy it too, keeping its native methods.
        chrome[key] = key !== 'tabs' ? api : Object.fromEntries(Object.keys(api).map(k => [k, typeof api[k] === 'function' ? api[k].bind(api) : api[k]]));
    }
    for (const name of ['chrome', 'browser']) {
        Object.defineProperty(globalThis, name, { value: chrome, configurable: true, writable: true });
    }

    const makeEvent = () => {
        const set = new Set();
        return {
            addListener: fn => { set.add(fn); },
            removeListener: fn => { set.delete(fn); },
            hasListener: fn => set.has(fn),
            hasListeners: () => set.size !== 0,
            emit: (...a) => { for (const fn of set) { try { fn(...a); } catch (e) { console.error(e); } } },
        };
    };
    const noop = value => (...args) => {
        const cb = args[args.length - 1];
        if (typeof cb === 'function') { Promise.resolve().then(() => cb(value)); return; }
        return Promise.resolve(value);
    };
    const fill = (name, members) => {
        let target = chrome[name];
        if (!target) target = chrome[name] = {};
        for (const [k, v] of Object.entries(members)) {
            if (target[k] === undefined) { try { target[k] = v; } catch { } }
        }
        return target;
    };

    fill('browserAction', { setBadgeBackgroundColor: noop(), setBadgeTextColor: noop(), setBadgeText: noop(), setIcon: noop(), setTitle: noop(), onClicked: makeEvent() });
    fill('contextMenus', { create: noop(), update: noop(), remove: noop(), removeAll: noop(), onClicked: makeEvent() });
    fill('commands', { getAll: noop([]), onCommand: makeEvent() });
    fill('windows', { WINDOW_ID_NONE: -1, get: noop(null), create: noop(null), update: noop(null), onFocusChanged: makeEvent() });
    const setting = () => ({ get: noop({}), set: noop(), clear: noop() });
    fill('privacy', {
        network: { networkPredictionEnabled: setting(), webRTCIPHandlingPolicy: setting() },
        websites: { hyperlinkAuditingEnabled: setting() },
    });
    // Working alarms: uBlock Origin updates its filter lists by them
    if (!native.alarms) {
        const set = new Map(), onAlarm = makeEvent(), done = (args, value) => { const cb = args[args.length - 1]; if (typeof cb === 'function') { Promise.resolve().then(() => cb(value)); return; } return Promise.resolve(value); };
        const stop = name => { const a = set.get(name); if (a) clearTimeout(a.timer); return set.delete(name); };
        const start = (name, info) => {
            stop(name); const period = info.periodInMinutes, wait = info.when !== undefined ? info.when - Date.now() : (info.delayInMinutes ?? period ?? 0) * 60000, a = { alarm: { name, scheduledTime: Date.now() + Math.max(0, wait), periodInMinutes: period } };
            // timers cannot be longer than about 24 days
            a.timer = setTimeout(() => { set.delete(name); if (period) start(name, { periodInMinutes: period }); onAlarm.emit(a.alarm); }, Math.min(2 ** 31 - 1, Math.max(0, wait))); set.set(name, a);
        };
        chrome.alarms = { onAlarm, create: (...args) => { const named = typeof args[0] === 'string'; start(named ? args[0] : '', (named ? args[1] : args[0]) || {}); return done(args); }, clear: (...args) => done(args, stop(typeof args[0] === 'string' ? args[0] : '')), clearAll: (...args) => { for (const n of [...set.keys()]) stop(n); return done(args, true); }, get: (...args) => done(args, set.get(typeof args[0] === 'string' ? args[0] : '')?.alarm), getAll: (...args) => done(args, [...set.values()].map(a => a.alarm)) };
    }
    fill('tabs', {
        TAB_ID_NONE: -1, get: noop(null), query: noop([]), create: noop(null), update: noop(null), reload: noop(), remove: noop(), move: noop(),
        executeScript: noop([]), insertCSS: noop(), removeCSS: noop(), sendMessage: noop(),
        onCreated: makeEvent(), onUpdated: makeEvent(), onRemoved: makeEvent(), onActivated: makeEvent(),
    });

    if (!chrome.webNavigation) {
        const frames = new Map(); // tabId -> Map(frameId -> {url,parentFrameId})
        const nav = {
            onCreatedNavigationTarget: makeEvent(), onBeforeNavigate: makeEvent(), onCommitted: makeEvent(),
            onDOMContentLoaded: makeEvent(), onCompleted: makeEvent(),
            getFrame: ({ tabId, frameId }, cb) => cb(frames.get(tabId)?.get(frameId) ?? null),
            getAllFrames: ({ tabId }, cb) => cb([...(frames.get(tabId)?.values() ?? [])]),
        };
        fill('webNavigation', nav);
        const filter = { urls: ['<all_urls>'], types: ['main_frame', 'sub_frame'] };
        const pick = d => ({ tabId: d.tabId, frameId: d.frameId, parentFrameId: d.parentFrameId, url: d.url, timeStamp: d.timeStamp });
        chrome.webRequest.onBeforeRequest.addListener(d => { nav.onBeforeNavigate.emit(pick(d)); }, filter);
        chrome.webRequest.onResponseStarted.addListener(d => {
            const info = pick(d);
            if (d.frameId === 0 || !frames.has(d.tabId)) frames.set(d.tabId, new Map());
            frames.get(d.tabId).set(d.frameId, info);
            nav.onCommitted.emit({ ...info, transitionType: 'link', transitionQualifiers: [] });
        }, filter);
    }
})();

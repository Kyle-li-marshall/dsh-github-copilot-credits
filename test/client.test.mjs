import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

const CLIENT_SOURCE = fs.readFileSync(new URL("../client.js", import.meta.url), "utf8");

function deferred() {
  let resolve;
  let reject;
  const promise = new Promise((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function usageOf(used) {
  return {
    used,
    total: 10000,
    remaining: 10000 - used,
    percentUsed: used / 100,
    percentRemaining: 100 - used / 100,
    unlimited: false,
    hasQuota: true,
    resetAt: "2027-01-01T00:00:00.000Z",
    fetchedAt: "2026-12-21T06:11:21.000Z",
    plan: "business"
  };
}

function usageResponse(usage) {
  return {
    ok: true,
    status: 200,
    async json() {
      return { ok: true, value: usage };
    }
  };
}

function collectText(node, parts = []) {
  if (node === null || node === undefined || typeof node === "boolean") return parts;
  if (typeof node === "string" || typeof node === "number") {
    parts.push(String(node));
  } else if (Array.isArray(node)) {
    for (const child of node) collectText(child, parts);
  } else if (typeof node === "object" && node.children !== undefined) {
    collectText(node.children, parts);
  }
  return parts;
}

function findWithUsage(node) {
  if (node === null || typeof node !== "object") return null;
  if (!Array.isArray(node) && node.props?.usage !== undefined) return node;
  const children = Array.isArray(node) ? node : [node.children];
  for (const child of children) {
    const found = findWithUsage(child);
    if (found !== null) return found;
  }
  return null;
}

function createReactRuntime() {
  let current = null;

  const React = {
    Fragment: Symbol("Fragment"),
    createElement(type, props, ...children) {
      return { type, props: props ?? {}, children: children.flat(Infinity) };
    },
    useSyncExternalStore(subscribe, getSnapshot) {
      const instance = current;
      const index = instance.index++;
      let hook = instance.hooks[index];
      if (hook === undefined) {
        hook = {};
        instance.hooks[index] = hook;
        instance.freshStores.push(hook);
      }
      hook.subscribe = subscribe;
      hook.getSnapshot = getSnapshot;
      hook.snapshot = getSnapshot();
      return hook.snapshot;
    },
    useEffect(effect, deps) {
      const instance = current;
      const index = instance.index++;
      const hook = instance.hooks[index];
      const changed =
        hook === undefined ||
        deps === undefined ||
        hook.deps.length !== deps.length ||
        deps.some((value, i) => !Object.is(value, hook.deps[i]));
      if (changed) {
        instance.hooks[index] = { deps };
        instance.pendingEffects.push(effect);
      }
    }
  };

  function mount(component, props = {}) {
    const instance = {
      hooks: [],
      index: 0,
      pendingEffects: [],
      freshStores: [],
      cleanups: [],
      tree: null,
      unmounted: false
    };

    function rerender() {
      if (instance.unmounted) return;
      current = instance;
      instance.index = 0;
      instance.pendingEffects = [];
      instance.freshStores = [];
      try {
        instance.tree = component(props);
      } finally {
        current = null;
      }
      for (const hook of instance.freshStores) {
        hook.unsubscribe = hook.subscribe(() => {
          if (instance.unmounted) return;
          if (Object.is(hook.getSnapshot(), hook.snapshot)) return;
          rerender();
        });
      }
      for (const effect of instance.pendingEffects) {
        const cleanup = effect();
        if (typeof cleanup === "function") instance.cleanups.push(cleanup);
      }
    }

    rerender();
    return {
      get tree() {
        return instance.tree;
      },
      unmount() {
        instance.unmounted = true;
        for (const cleanup of instance.cleanups) cleanup();
        for (const hook of instance.hooks) hook.unsubscribe?.();
      }
    };
  }

  return { React, mount };
}

function createHarness(fetchImpl) {
  let entry;
  let now = Date.UTC(2026, 11, 21, 6, 11, 21);
  class FakeDate extends Date {
    constructor(...args) {
      super(...(args.length === 0 ? [now] : args));
    }
    static now() {
      return now;
    }
  }

  const intervals = new Set();
  const documentListeners = new Map();
  const windowListeners = new Map();

  function listen(target, map, type, listener) {
    if (!map.has(type)) map.set(type, new Set());
    map.get(type).add(listener);
  }
  function unlisten(map, type, listener) {
    map.get(type)?.delete(listener);
  }
  function dispatch(map, type) {
    for (const listener of [...(map.get(type) ?? [])]) listener({ type });
  }

  const documentObj = {
    visibilityState: "visible",
    head: { appendChild() {} },
    createElement() {
      return { dataset: {}, style: {}, textContent: "", remove() {} };
    },
    addEventListener(type, listener) {
      listen(documentObj, documentListeners, type, listener);
    },
    removeEventListener(type, listener) {
      unlisten(documentListeners, type, listener);
    }
  };

  const windowObj = {
    addEventListener(type, listener) {
      listen(windowObj, windowListeners, type, listener);
    },
    removeEventListener(type, listener) {
      unlisten(windowListeners, type, listener);
    }
  };

  const sandbox = {
    window: windowObj,
    document: documentObj,
    Date: FakeDate,
    setInterval(callback, delay) {
      const handle = { callback, delay };
      intervals.add(handle);
      return handle;
    },
    clearInterval(handle) {
      intervals.delete(handle);
    },
    fetch: (...args) => fetchImpl(...args)
  };

  sandbox.__ModuleLoader__ = {
    load(moduleEntry) {
      entry = moduleEntry;
    }
  };
  windowObj.__ModuleLoader__ = sandbox.__ModuleLoader__;

  vm.runInNewContext(CLIENT_SOURCE, sandbox, { filename: "client.js" });
  const runtime = createReactRuntime();
  const moduleExports = entry.factory((name) => {
    if (name === "react") return runtime.React;
    throw new Error(`unexpected client require: ${name}`);
  });

  const components = new Map();
  const disposers = [];
  const ctx = {
    locale: {
      register() {
        return () => {};
      },
      subscribe() {
        return () => {};
      },
      getSnapshot() {
        return { active: "en", revision: 1 };
      }
    },
    effect(fn) {
      const cleanup = fn();
      if (typeof cleanup === "function") disposers.push(cleanup);
    },
    slots: {
      inject(name, callback) {
        callback();
      },
      register(meta, component) {
        components.set(`${meta.name}:${meta.id}`, component);
        return () => {};
      }
    }
  };

  moduleExports.apply(ctx);

  return {
    window: windowObj,
    document: documentObj,
    mount: runtime.mount,
    sidebar: components.get("sidebar.footer.action:github-copilot-credits"),
    settings: components.get("settings.section:github-copilot-credits"),
    advance(milliseconds) {
      now += milliseconds;
    },
    tick() {
      for (const interval of [...intervals]) interval.callback();
    },
    setVisibility(value) {
      documentObj.visibilityState = value;
    },
    dispatchDocument(type) {
      dispatch(documentListeners, type);
    },
    dispatchWindow(type) {
      dispatch(windowListeners, type);
    },
    intervalCount() {
      return intervals.size;
    },
    documentListenerCount() {
      return [...documentListeners.values()].reduce((total, set) => total + set.size, 0);
    },
    windowListenerCount() {
      return [...windowListeners.values()].reduce((total, set) => total + set.size, 0);
    },
    dispose() {
      for (const cleanup of disposers.reverse()) cleanup();
    }
  };
}

function flush() {
  return new Promise((resolve) => setImmediate(resolve));
}

test("sidebar and Settings share one usage state, so a Settings refresh updates both", async (t) => {
  const requests = [];
  const harness = createHarness(() => {
    const pending = deferred();
    requests.push(pending);
    return pending.promise;
  });
  t.after(() => harness.dispose());

  const sidebarView = harness.mount(harness.sidebar);
  assert.equal(requests.length, 1);
  requests[0].resolve(usageResponse(usageOf(7066)));
  await flush();
  await flush();
  assert.match(collectText(sidebarView.tree).join(" "), /7,066 \/ 10,000 AI credits/);

  const settingsView = harness.mount(harness.settings);
  assert.equal(requests.length, 2, "opening Settings triggers a fresh request");
  requests[1].resolve(usageResponse(usageOf(8230)));
  await flush();
  await flush();

  assert.match(
    collectText(sidebarView.tree).join(" "),
    /8,230 \/ 10,000 AI credits/,
    "the already-mounted sidebar follows the Settings refresh"
  );
  const usageCard = findWithUsage(settingsView.tree);
  assert.ok(usageCard, "Settings renders the shared usage snapshot");
  assert.equal(usageCard.props.usage.used, 8230);
  assert.equal(requests.length, 2, "the shared store does not fire duplicate requests");
});

test("visible windows poll every 60 seconds and hidden windows refresh when shown again", async (t) => {
  const requests = [];
  const harness = createHarness(() => {
    const pending = deferred();
    requests.push(pending);
    return pending.promise;
  });
  t.after(() => harness.dispose());

  const sidebarView = harness.mount(harness.sidebar);
  requests[0].resolve(usageResponse(usageOf(7066)));
  await flush();
  await flush();

  harness.advance(59_000);
  harness.tick();
  assert.equal(requests.length, 1, "does not poll again inside the 60s window");

  harness.advance(1_000);
  harness.tick();
  assert.equal(requests.length, 2, "polls once the visible window's data is stale");
  requests[1].resolve(usageResponse(usageOf(8230)));
  await flush();
  await flush();
  assert.match(collectText(sidebarView.tree).join(" "), /8,230 \/ 10,000 AI credits/);

  harness.setVisibility("hidden");
  harness.advance(120_000);
  harness.tick();
  assert.equal(requests.length, 2, "does not poll while hidden");

  harness.setVisibility("visible");
  harness.dispatchDocument("visibilitychange");
  assert.equal(requests.length, 3, "catches up as soon as the window is visible again");
  requests[2].resolve(usageResponse(usageOf(9000)));
  await flush();
  await flush();
  assert.match(collectText(sidebarView.tree).join(" "), /9,000 \/ 10,000 AI credits/);

  harness.advance(60_000);
  harness.dispatchWindow("focus");
  assert.equal(requests.length, 4, "refreshes a stale snapshot when the window regains focus");
  requests[3].resolve(usageResponse(usageOf(9100)));
  await flush();
  await flush();
  assert.match(collectText(sidebarView.tree).join(" "), /9,100 \/ 10,000 AI credits/);
});

test("an unchanged background check does not republish the usage snapshot", async (t) => {
  const requests = [];
  const harness = createHarness(() => {
    const pending = deferred();
    requests.push(pending);
    return pending.promise;
  });
  t.after(() => harness.dispose());

  const settingsView = harness.mount(harness.settings);
  requests[0].resolve(usageResponse(usageOf(7066)));
  await flush();
  await flush();

  const firstCard = findWithUsage(settingsView.tree);
  assert.ok(firstCard);
  const firstUsage = firstCard.props.usage;
  assert.equal(firstUsage.fetchedAt, "2026-12-21T06:11:21.000Z");

  harness.advance(60_000);
  harness.tick();
  assert.equal(requests.length, 2, "still checks GitHub silently after 60 seconds");
  requests[1].resolve(usageResponse({
    ...usageOf(7066),
    fetchedAt: "2026-12-21T06:12:21.000Z"
  }));
  await flush();
  await flush();

  assert.equal(
    findWithUsage(settingsView.tree).props.usage,
    firstUsage,
    "an unchanged check must keep the previous snapshot and its synced time"
  );
  assert.equal(findWithUsage(settingsView.tree).props.status, "ready");

  harness.advance(60_000);
  harness.tick();
  assert.equal(requests.length, 3);
  requests[2].resolve(usageResponse({
    ...usageOf(8230),
    fetchedAt: "2026-12-21T06:13:21.000Z"
  }));
  await flush();
  await flush();

  const changedCard = findWithUsage(settingsView.tree);
  assert.notEqual(changedCard.props.usage, firstUsage);
  assert.equal(changedCard.props.usage.used, 8230);
  assert.equal(changedCard.props.usage.fetchedAt, "2026-12-21T06:13:21.000Z");
});

test("a manual refresh with unchanged data still finishes and keeps the displayed snapshot", async (t) => {
  const requests = [];
  const harness = createHarness(() => {
    const pending = deferred();
    requests.push(pending);
    return pending.promise;
  });
  t.after(() => harness.dispose());

  const settingsView = harness.mount(harness.settings);
  requests[0].resolve(usageResponse(usageOf(7066)));
  await flush();
  await flush();

  const card = findWithUsage(settingsView.tree);
  const firstUsage = card.props.usage;
  card.props.onRefresh();
  assert.equal(
    findWithUsage(settingsView.tree).props.status,
    "loading",
    "manual refresh shows its loading state"
  );
  assert.equal(requests.length, 2);

  requests[1].resolve(usageResponse({
    ...usageOf(7066),
    fetchedAt: "2026-12-21T06:12:21.000Z"
  }));
  await flush();
  await flush();

  const finishedCard = findWithUsage(settingsView.tree);
  assert.equal(finishedCard.props.status, "ready", "the usage card leaves its loading state");
  assert.equal(finishedCard.props.usage, firstUsage);
});

test("a failed background refresh keeps the last successful usage on screen", async (t) => {
  const requests = [];
  const harness = createHarness(() => {
    const pending = deferred();
    requests.push(pending);
    return pending.promise;
  });
  t.after(() => harness.dispose());

  const sidebarView = harness.mount(harness.sidebar);
  requests[0].resolve(usageResponse(usageOf(7066)));
  await flush();
  await flush();

  harness.advance(60_000);
  harness.tick();
  assert.equal(requests.length, 2);
  requests[1].reject(new Error("offline"));
  await flush();
  await flush();
  assert.match(collectText(sidebarView.tree).join(" "), /7,066 \/ 10,000 AI credits/);

  harness.advance(60_000);
  harness.tick();
  assert.equal(requests.length, 3, "polling retries after a failure");
  requests[2].resolve(usageResponse(usageOf(8230)));
  await flush();
  await flush();
  assert.match(collectText(sidebarView.tree).join(" "), /8,230 \/ 10,000 AI credits/);
});

test("disposing the plugin clears its timer and window listeners", (t) => {
  const harness = createHarness(() => new Promise(() => {}));
  t.after(() => harness.dispose());
  assert.equal(harness.intervalCount(), 1);
  assert.equal(harness.windowListenerCount(), 2);
  harness.dispose();
  assert.equal(harness.intervalCount(), 0);
  assert.equal(harness.windowListenerCount(), 0);
});

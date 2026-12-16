import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

const CLIENT = fileURLToPath(new URL("../client.js", import.meta.url));

// 记录 client.js 创建的定时器：测试结束时必须全部清掉，且全部 unref，进程不会被挂住。
function trackedTimers() {
	const live = new Set();
	const wrap = (create, clear) => ({
		create: (fn, ms, ...args) => {
			const handle = create(() => { live.delete(handle); fn(...args); }, ms);
			if (handle && typeof handle.unref === "function") handle.unref();
			live.add(handle);
			return handle;
		},
		clear: (handle) => { live.delete(handle); clear(handle); },
	});
	const timeout = wrap(setTimeout, clearTimeout);
	const interval = {
		create: (fn, ms, ...args) => {
			const handle = setInterval(() => fn(...args), ms);
			handle.unref();
			live.add(handle);
			return handle;
		},
		clear: (handle) => { live.delete(handle); clearInterval(handle); },
	};
	return {
		live,
		api: {
			setTimeout: timeout.create,
			clearTimeout: timeout.clear,
			setInterval: interval.create,
			clearInterval: interval.clear,
		},
		dispose() {
			for (const handle of live) { clearTimeout(handle); clearInterval(handle); }
			live.clear();
		},
	};
}

function loadClient() {
	const timers = trackedTimers();
	const registered = [];
	const reactMock = {
		createElement: (type, props, ...children) => ({ type, props, children }),
		Fragment: "Fragment",
		Component: class Component { constructor(props) { this.props = props; } },
		useState: (init) => [typeof init === "function" ? init() : init, () => {}],
		useEffect: () => {},
		useCallback: (fn) => fn,
		useRef: (value) => ({ current: value === undefined ? null : value }),
		useMemo: (fn) => fn(),
	};
	const reactDomMock = { createPortal: (node) => node };
	const modules = { react: reactMock, "react-dom": reactDomMock };
	const element = () => ({
		setAttribute() {}, getAttribute() { return null }, hasAttribute() { return false },
		append() {}, appendChild() {}, remove() {}, querySelector() { return null },
		addEventListener() {}, removeEventListener() {}, textContent: "",
	});
	const documentMock = {
		body: element(),
		head: element(),
		documentElement: element(),
		createElement: element,
		querySelector: () => null,
		querySelectorAll: () => [],
		addEventListener() {},
		removeEventListener() {},
	};
	const storage = new Map();
	const windowMock = {
		__ModuleLoader__: {
			load(def) {
				registered.push({ id: def.id, exports: def.factory((id) => {
					if (!(id in modules)) throw new Error("unexpected require: " + id);
					return modules[id];
				}) });
			},
		},
		location: { origin: "http://127.0.0.1:1", port: "1", hostname: "127.0.0.1", href: "http://127.0.0.1:1/" },
		localStorage: {
			getItem: (k) => (storage.has(k) ? storage.get(k) : null),
			setItem: (k, v) => storage.set(k, String(v)),
			removeItem: (k) => storage.delete(k),
		},
		innerWidth: 1280,
		innerHeight: 800,
		addEventListener() {},
		removeEventListener() {},
		alert() {},
		confirm: () => false,
		...timers.api,
	};
	const context = vm.createContext({
		window: windowMock,
		document: documentMock,
		navigator: { userAgent: "node-test" },
		location: windowMock.location,
		fetch: async () => { throw new Error("network disabled in test"); },
		AbortController,
		URL,
		console,
		MutationObserver: class { observe() {} disconnect() {} },
		...timers.api,
	});
	vm.runInContext(readFileSync(CLIENT, "utf8"), context, { filename: CLIENT });
	return { registered, timers };
}

test("client.js registers dsh-purge-lite and exports name/inject/apply", () => {
	const { registered, timers } = loadClient();
	try {
		assert.equal(registered.length, 1);
		const [{ id, exports: mod }] = registered;
		assert.equal(id, "dsh-purge-lite");
		assert.equal(mod.name, "dsh-purge-lite");
		assert.deepEqual([...mod.inject], ["slots", "locale"]);
		assert.equal(typeof mod.apply, "function");
		assert.equal(timers.live.size, 0, "loading must not start timers");
	} finally {
		timers.dispose();
	}
});

test("apply() wires locale and slots, and its effects leave no live timers", () => {
	const { registered, timers } = loadClient();
	try {
		const mod = registered[0].exports;
		const cleanups = [];
		const slots = [];
		let dictionaries = null;
		const ctx = {
			effect(fn) { const off = fn(); if (typeof off === "function") cleanups.push(off); },
			locale: {
				register(ns, dict) { dictionaries = { ns, dict }; return () => {}; },
				bind: () => (key) => key,
			},
			slots: {
				inject(name, fn) { slots.push(name); fn(); },
				register: (desc) => desc,
			},
			inject(_deps, cb) {
				cb({
					sessions: { list: { getSnapshot: () => ({ byId: {} }) } },
					slots: ctx.slots,
					locale: ctx.locale,
					effect: ctx.effect,
				});
			},
		};
		mod.apply(ctx);
		assert.equal(dictionaries.ns, "settings.dsh-purge-lite");
		assert.ok(dictionaries.dict.zh && dictionaries.dict.en);
		assert.ok(!("dock.toggle" in dictionaries.dict.zh), "removed dock.toggle key is gone");
		assert.deepEqual(Object.keys(dictionaries.dict.zh).sort(), Object.keys(dictionaries.dict.en).sort());
		assert.ok(slots.includes("shell.overlay"));
		assert.ok(slots.includes("conversation.input.right"));
		for (const off of cleanups) off();
		assert.equal(timers.live.size, 0, "effect cleanups must clear every interval");
	} finally {
		timers.dispose();
	}
});

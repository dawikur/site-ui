import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";

class Element {
	constructor({ href = "", dataset = {} } = {}) {
		this.href = href;
		this.dataset = { ...dataset };
		this.attributes = {};
		this.classNames = new Set();
		this.classList = {
			toggle: (name, enabled) => enabled ? this.classNames.add(name) : this.classNames.delete(name),
			contains: (name) => this.classNames.has(name),
		};
		this.listeners = {};
		this.style = new Map();
		this.style.setProperty = this.style.set.bind(this.style);
		this.hidden = false;
		this.tabIndex = 0;
		this.children = [];
	}

	setAttribute(name, value) { this.attributes[name] = String(value); }
	getAttribute(name) { return this.attributes[name]; }
		addEventListener(name, listener) { this.listeners[name] = listener; }
		append(child) { this.children.push(child); }
		querySelector(selector) { return selector === ".ui-copy-feedback" ? this.children.find((child) => child.className === "ui-copy-feedback") : undefined; }
}

function runAsset(name, setup) {
	const root = new Element();
	root.scrollHeight = 2400;
	const buttons = ["auto", "light", "dark"].map((mode) => new Element({ dataset: { themeMode: mode } }));
	const links = [new Element({ href: "https://example.test/next/", dataset: { stateTransfer: "" } })];
	const siteBack = new Element({ dataset: { siteBack: "" } });
	const siteBackSeparator = new Element({ dataset: { siteBackSeparator: "" } });
	const windowListeners = {};
	const mediaListeners = [];
	const location = new URL("https://example.test/page/?theme=dark&future=kept");
	const document = {
		readyState: "complete",
		documentElement: root,
		querySelector(selector) {
			if (selector === ".ui-scroll-top") return setup.scrollButton;
			if (selector === ".ui-floating-link") return setup.floatingLink;
			if (selector === "footer.ui-footer .ui-footer-message") return setup.footerMessage;
			return null;
		},
		createRange() { return setup.footerRange; },
		createElement() { return new Element(); },
		querySelectorAll(selector) {
			if (selector === ".ui-theme-option[data-theme-mode]") return buttons;
			if (selector === "a[data-state-transfer]") return links;
			if (selector === "[data-site-back], [data-site-back-separator]") return [siteBack, siteBackSeparator];
			return [];
		},
	};
	const context = {
		document,
		URL,
		URLSearchParams,
		CustomEvent: class { constructor(type, options) { this.type = type; this.detail = options.detail; } },
		navigator: setup.navigator || {},
		window: {
			innerHeight: 800,
			scrollY: 0,
			location,
			history: { replaceState(_state, _title, url) { location.href = new URL(url).href; } },
			matchMedia(query) {
				return {
					get matches() { return query.includes("color-scheme") ? setup.prefersDark : setup.reducedMotion; },
					addEventListener(_event, listener) { mediaListeners.push(listener); },
				};
			},
			setTimeout() {},
			addEventListener(event, listener) { windowListeners[event] = listener; },
			dispatchEvent() {},
			scrollTo(options) { setup.scrollTo = options; },
		},
	};
	vm.createContext(context);
	vm.runInContext(readFileSync(new URL(`../${name}`, import.meta.url), "utf8"), context);
	return { buttons, context, links, mediaListeners, root, siteBack, siteBackSeparator, windowListeners };
}

test("theme keeps unknown parameters while synchronising controls and transfer links", () => {
	const setup = { prefersDark: false, reducedMotion: false };
	const { buttons, context, links, root } = runAsset("theme.js", setup);

	assert.equal(root.dataset.themeMode, "dark");
	assert.equal(root.dataset.theme, "dark");
	assert.equal(root.dataset.uiMotionReady, "true");
	assert.equal(buttons[2].getAttribute("aria-pressed"), "true");
	assert.equal(links[0].href, "https://example.test/next/?theme=dark&future=kept");

	context.window.SiteUi.theme.applyTheme("auto");
	assert.equal(root.dataset.theme, "light");
	assert.equal(context.window.location.search, "?future=kept");
	assert.equal(links[0].href, "https://example.test/next/?future=kept");
});

test("site back links are hidden only outside the assembled website", () => {
	const setup = { prefersDark: false, reducedMotion: false };
	const { context, siteBack, siteBackSeparator } = runAsset("theme.js", setup);
	assert.equal(siteBack.hidden, false);
	assert.equal(siteBackSeparator.hidden, false);
	context.window.location.protocol = "file:";
	context.window.SiteUi.url.updateSiteBackLinks();
	assert.equal(siteBack.hidden, true);
	assert.equal(siteBackSeparator.hidden, true);
});

test("theme controls update the URL and auto mode follows system changes", () => {
	const setup = { prefersDark: false, reducedMotion: false };
	const { buttons, context, mediaListeners, root } = runAsset("theme.js", setup);

	buttons[1].listeners.click();
	assert.equal(root.dataset.themeMode, "light");
	assert.equal(root.dataset.theme, "light");
	assert.equal(context.window.location.search, "?theme=light&future=kept");

	context.window.SiteUi.theme.applyTheme("auto");
	setup.prefersDark = true;
	mediaListeners[0]();
	assert.equal(root.dataset.themeMode, "auto");
	assert.equal(root.dataset.theme, "dark");
	assert.equal(context.window.location.search, "?future=kept");
});

test("owned parameters are updated together without dropping unknown parameters", () => {
	const setup = { prefersDark: false, reducedMotion: false };
	const { context, links } = runAsset("theme.js", setup);

	context.window.SiteUi.url.setOwnedParameters([
		{ name: "theme", value: "auto", defaultValue: "auto" },
		{ name: "contrast", value: "hard", defaultValue: "normal" },
	]);

	assert.equal(context.window.location.search, "?future=kept&contrast=hard");
	assert.equal(links[0].href, "https://example.test/next/?future=kept&contrast=hard");
});

test("copy feedback is shown only after a successful clipboard write", async () => {
	const writes = [];
	const setup = {
		prefersDark: false,
		reducedMotion: false,
		navigator: { clipboard: { writeText: async (text) => { writes.push(text); } } },
	};
	const { context } = runAsset("theme.js", setup);
	const target = new Element();

	assert.equal(await context.window.SiteUi.copy.withFeedback(target, "#00bedc"), true);
	assert.deepEqual(writes, ["#00bedc"]);
	assert.equal(target.querySelector(".ui-copy-feedback").textContent, "Copied");
	assert.equal(target.querySelector(".ui-copy-feedback").getAttribute("role"), "status");
	assert.equal(target.querySelector(".ui-copy-feedback").getAttribute("aria-live"), "polite");
});

test("scroll-top appears only for scrollable pages and honours reduced motion", () => {
	const scrollButton = new Element();
	const setup = { prefersDark: false, reducedMotion: true, scrollButton };
	const { context, root, windowListeners } = runAsset("scroll-top.js", setup);

	assert.equal(scrollButton.hidden, false);
	assert.equal(scrollButton.tabIndex, -1);
	context.window.scrollY = 500;
	windowListeners.scroll();
	assert.equal(scrollButton.classList.contains("is-visible"), true);
	assert.equal(scrollButton.tabIndex, 0);
	scrollButton.listeners.click();
	assert.equal(setup.scrollTo.top, 0);
	assert.equal(setup.scrollTo.behavior, "auto");
});

test("scroll-top responds to resize and remains inaccessible when hidden", () => {
	const scrollButton = new Element();
	const setup = { prefersDark: false, reducedMotion: false, scrollButton };
	const { context, root, windowListeners } = runAsset("scroll-top.js", setup);

	context.window.scrollY = 500;
	windowListeners.scroll();
	assert.equal(scrollButton.classList.contains("is-visible"), true);
	root.scrollHeight = 800;
	windowListeners.resize();
	assert.equal(scrollButton.hidden, true);
	assert.equal(scrollButton.classList.contains("is-visible"), false);
	assert.equal(scrollButton.tabIndex, -1);
	assert.equal(scrollButton.getAttribute("aria-hidden"), "true");

	root.scrollHeight = 2400;
	context.window.scrollY = 0;
	windowListeners.resize();
	assert.equal(scrollButton.hidden, false);
	assert.equal(scrollButton.tabIndex, -1);
});

test("floating controls rise to the footer text when there is room on both sides", () => {
	const scrollButton = new Element();
	const floatingLink = new Element();
	scrollButton.getBoundingClientRect = () => ({ left: 930, right: 972 });
	floatingLink.getBoundingClientRect = () => ({ left: 16, right: 140 });
	const text = { left: 300, right: 680, bottom: 900 };
	const footerRange = { selectNodeContents() {}, getBoundingClientRect: () => text };
	const footerMessage = new Element();
	footerMessage.append(new Element());
	const { root, windowListeners } = runAsset("scroll-top.js", {
		scrollButton, floatingLink, footerMessage, footerRange,
	});

	assert.equal(root.style.get("--ui-floating-footer-inset"), "0px");
	text.bottom = 740;
	windowListeners.scroll();
	assert.equal(root.style.get("--ui-floating-footer-inset"), "60px");
	text.left = 110;
	windowListeners.resize();
	assert.equal(root.style.get("--ui-floating-footer-inset"), "0px");
});

test("component contract keeps geometry and component motion centralised", () => {
	const css = readFileSync(new URL("../components.css", import.meta.url), "utf8");
	const foundation = readFileSync(new URL("../foundation.css", import.meta.url), "utf8");
	for (const primitive of [".ui-control-dock", ".ui-segmented", ".ui-segmented-option", ".ui-tag", ".ui-action", ".ui-back-link", ".ui-pill", ".ui-toggle", ".ui-card", ".ui-code", ".ui-tooltip", ".ui-swatch", ".ui-palette-card", ".ui-scroll-top"]) assert.ok(css.includes(primitive));
	assert.match(css, /\.ui-segmented \{[^}]*border-radius: 10px/);
	assert.match(css, /\.ui-segmented-option \{[^}]*min-width: 58px[^}]*border-radius: 7px[^}]*padding: 7px 11px[^}]*font-size: 13px/);
	assert.match(css, /\.ui-scroll-top \{[^}]*width: 42px[^}]*height: 42px[^}]*border-radius: 7px[^}]*font-size: 19px/);
	assert.match(css, /\.ui-floating-link,\s*\.ui-scroll-top \{[^}]*border:[^}]*color:[^}]*background:/);
	assert.match(css, /\.ui-floating-link \{[^}]*min-height: 42px[^}]*border-radius: 7px/);
	assert.match(css, /\.ui-card--landing \{[^}]*border-radius: 32px/);
	assert.match(css, /\.ui-card--compact \{[^}]*padding: 12px/);
	assert.match(css, /\.ui-card--flush \{[^}]*padding: 0/);
	assert.match(css, /\.ui-palette-card--compact \{[^}]*padding: 10px/);
	assert.match(css, /\.ui-toggle \{[^}]*border-radius: 7px/);
	assert.match(css, /\.ui-action--landing \{[^}]*padding: 9px 14px[^}]*font-size: \.94rem[^}]*font-weight: 400/);
	assert.match(css, /\.ui-control-dock \{[^}]*position: fixed[^}]*top: var\(--space-2\)[^}]*z-index: 20/);
	assert.match(css, /\.ui-control-dock--grid-at-mobile \{[^}]*grid-template-columns: repeat\(2, minmax\(0, 1fr\)\)/);
	assert.doesNotMatch(css, /prefers-reduced-motion/);
	assert.match(foundation, /@media \(prefers-reduced-motion: reduce\)/);
	assert.match(foundation, /--ui-motion-duration: 260ms/);
	assert.match(foundation, /--ui-interaction-duration: 140ms/);
	assert.match(foundation, /transition-duration: 0\.01ms !important/);
	assert.match(foundation, /\.ui-visually-hidden \{[^}]*position: absolute[^}]*width: 1px[^}]*height: 1px/);
});

test("catalogue loads every shared asset and documents public component classes", () => {
	const catalogue = readFileSync(new URL("../index.html", import.meta.url), "utf8");
	const agents = readFileSync(new URL("../AGENTS.md", import.meta.url), "utf8");
	for (const asset of ["foundation.css", "components.css", "theme.js", "scroll-top.js"]) assert.match(catalogue, new RegExp(`(?:href|src)="${asset}"`));
	assert.match(catalogue, /Successful feedback is announced politely/);
	assert.match(catalogue, /Ko-fi and Up align with this text at the end of the page/);
	assert.match(catalogue, /The link shares Up’s colours, height and interaction states/);
	for (const component of [
		"ui-control-dock", "ui-control-dock--grid-at-mobile", "ui-visually-hidden", "ui-segmented", "ui-segmented--two", "ui-segmented--vertical", "ui-segmented--vertical-at-wide", "ui-segmented--contrast", "ui-segmented-option",
		"ui-tag", "ui-tag--fill-at-mobile", "ui-pill", "ui-pill--color", "ui-pill--stacked-at-mobile", "ui-color-dot", "ui-toggle",
		"ui-action", "ui-action--landing", "ui-action--pending", "ui-back-link", "ui-card", "ui-card--landing", "ui-card--compact", "ui-card--flush", "ui-code", "ui-tooltip",
		"ui-feature-list", "ui-footer", "ui-footer--compact", "ui-footer-nav", "ui-footer-icon", "ui-footer-support", "ui-footer-message",
		"ui-swatch", "ui-palette-card", "ui-palette-card--compact", "ui-palette-sample", "ui-swatch-color", "ui-swatch-label", "ui-swatch-name", "ui-copy-feedback", "ui-floating-link", "ui-floating-link-prefix", "ui-scroll-top",
	]) assert.match(catalogue, new RegExp(`class="[^"]*\\b${component}\\b`));
	assert.match(agents, /index\.html/);
	assert.match(agents, /completeness test/);
});

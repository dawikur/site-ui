(() => {
	const button = document.querySelector(".ui-scroll-top");
	if (button == null) return;

	const root = document.documentElement;
	const footerMessage = document.querySelector("footer.ui-footer .ui-footer-message");
	const floatingLink = document.querySelector(".ui-floating-link");
	const controls = [button, floatingLink].filter(Boolean);
	const footerText = Array.from(footerMessage?.children ?? [], (line) => {
		const range = document.createRange();
		range.selectNodeContents(line);
		return range;
	});

	const alignWithFooter = (canScroll) => {
		if (!footerText.length) return;

		const lines = footerText.map((range) => range.getBoundingClientRect());
		const bottom = Math.max(...lines.map((line) => line.bottom));
		const inset = canScroll ? Math.max(0, window.innerHeight - bottom) : 0;
		// Keep the corner positions when the controls would cover the footer text.
		const fits = inset > 0 && controls.every((control) => {
			const { left, right } = control.getBoundingClientRect();
			return lines.every((line) => right <= line.left || left >= line.right);
		});
		root.style.setProperty("--ui-floating-footer-inset", fits ? `${inset}px` : "0px");
	};

	const update = () => {
		const canScroll = root.scrollHeight > window.innerHeight + 1;
		const visible = canScroll && window.scrollY >= window.innerHeight / 2;
		button.hidden = !canScroll;
		button.classList.toggle("is-visible", visible);
		button.tabIndex = visible ? 0 : -1;
		button.setAttribute("aria-hidden", String(!visible));
		alignWithFooter(canScroll);
	};

	button.addEventListener("click", () => {
		const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
		window.scrollTo({ top: 0, behavior: reducedMotion ? "auto" : "smooth" });
	});
	window.addEventListener("scroll", update, { passive: true });
	window.addEventListener("resize", update);
	update();
})();

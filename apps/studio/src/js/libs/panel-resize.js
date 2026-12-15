/**
 * Pure vertical split-height math for Studio's right sidebar panel dock.
 */

export const DEFAULT_MIN_PANEL_HEIGHT = 84;

/**
 * Given the starting heights of two adjacent panels and a vertical pointer delta,
 * returns clamped `{ topHeight, bottomHeight }` whose sum is preserved.
 *
 * @param {number} topHeight
 * @param {number} bottomHeight
 * @param {number} deltaY
 * @param {number} [minTop=DEFAULT_MIN_PANEL_HEIGHT]
 * @param {number} [minBottom=DEFAULT_MIN_PANEL_HEIGHT]
 * @returns {{ topHeight: number, bottomHeight: number }}
 */
export function compute_split_heights(
	topHeight,
	bottomHeight,
	deltaY,
	minTop = DEFAULT_MIN_PANEL_HEIGHT,
	minBottom = DEFAULT_MIN_PANEL_HEIGHT
) {
	const top = Math.max(0, Number(topHeight) || 0);
	const bottom = Math.max(0, Number(bottomHeight) || 0);
	const total = top + bottom;
	const dy = Number(deltaY) || 0;

	const effMinTop = Math.min(minTop, total / 2);
	const effMinBottom = Math.min(minBottom, total / 2);

	const minDelta = effMinTop - top;
	const maxDelta = bottom - effMinBottom;
	const clampedDelta = Math.max(minDelta, Math.min(maxDelta, dy));

	const nextTop = Math.round(top + clampedDelta);
	const nextBottom = Math.max(0, Math.round(total - nextTop));
	return { topHeight: nextTop, bottomHeight: nextBottom };
}

/**
 * Determine whether a pointer position during a Layers-panel header drag
 * targets docking into the left full-height column or back into the stacked dock.
 *
 * @param {'stacked'|'left'} currentMode
 * @param {number} pointerX
 * @param {{ left: number, right: number }} sidebarRect
 * @param {{ left: number, right: number }|null} mainColRect
 * @returns {'left'|'stacked'|null}
 */
export function resolve_layers_dock_drop(currentMode, pointerX, sidebarRect, mainColRect) {
	if (!sidebarRect || typeof pointerX !== 'number' || !Number.isFinite(pointerX)) {
		return null;
	}
	if (currentMode === 'stacked') {
		return pointerX <= sidebarRect.left + 48 ? 'left' : null;
	}
	if (currentMode === 'left') {
		const targetLeft = (mainColRect && typeof mainColRect.left === 'number')
			? mainColRect.left
			: sidebarRect.left + 240;
		return pointerX >= targetLeft - 24 ? 'stacked' : null;
	}
	return null;
}

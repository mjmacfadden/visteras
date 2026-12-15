const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

test('compute_split_heights preserves total height and clamps to min panel heights', async () => {
	const { compute_split_heights } = await import('../src/js/libs/panel-resize.js');

	// Normal drag down by 40px
	assert.deepEqual(compute_split_heights(240, 260, 40, 84, 84), {
		topHeight: 280,
		bottomHeight: 220,
	});

	// Normal drag up by 60px
	assert.deepEqual(compute_split_heights(240, 260, -60, 84, 84), {
		topHeight: 180,
		bottomHeight: 320,
	});

	// Clamp bottom panel at minBottom (84px)
	assert.deepEqual(compute_split_heights(240, 260, 500, 84, 84), {
		topHeight: 416,
		bottomHeight: 84,
	});

	// Clamp top panel at minTop (84px)
	assert.deepEqual(compute_split_heights(240, 260, -500, 84, 84), {
		topHeight: 84,
		bottomHeight: 416,
	});

	// When total < minTop + minBottom, split evenly without going negative
	assert.deepEqual(compute_split_heights(60, 60, 100, 84, 84), {
		topHeight: 60,
		bottomHeight: 60,
	});
});

test('layout.css gives each right-sidebar panel independent scrolling and resizable splitters', () => {
	const css = fs.readFileSync(path.join(__dirname, '../src/css/layout.css'), 'utf8');
	assert.match(css, /\.sidebar_right\{[\s\S]*?overflow:\s*hidden;/);
	assert.match(css, /\.sidebar_right\s*>\s*\.block\s*>\s*\.content,[\s\S]*?overflow-y:\s*auto;/);
	assert.match(css, /\.sidebar_right\s+\.panel_splitter\{[\s\S]*?cursor:\s*row-resize;/);
	assert.match(css, /\.sidebar_right\s*>\s*\.block\.panel_collapsed,[\s\S]*?flex:\s*0 0 auto\s*!important;/);
	assert.match(css, /\.sidebar_right\.layers_docked_left\{[\s\S]*?flex-direction:\s*row;/);
	assert.match(css, /\.sidebar_right_layers_col\{[\s\S]*?height:\s*100%;/);
});

test('resolve_layers_dock_drop detects left-column dock and return-to-stack targets', async () => {
	const { resolve_layers_dock_drop } = await import('../src/js/libs/panel-resize.js');
	const stackedSidebar = { left: 1000, right: 1250 };

	// Dragging stacked Layers header near or past left edge -> docks left
	assert.equal(resolve_layers_dock_drop('stacked', 960, stackedSidebar, null), 'left');
	assert.equal(resolve_layers_dock_drop('stacked', 1030, stackedSidebar, null), 'left');
	assert.equal(resolve_layers_dock_drop('stacked', 1120, stackedSidebar, null), null);

	// Dragging left-docked Layers header back over main column -> docks stacked
	const dualSidebar = { left: 760, right: 1250 };
	const mainCol = { left: 1000, right: 1250 };
	assert.equal(resolve_layers_dock_drop('left', 1020, dualSidebar, mainCol), 'stacked');
	assert.equal(resolve_layers_dock_drop('left', 980, dualSidebar, mainCol), 'stacked');
	assert.equal(resolve_layers_dock_drop('left', 850, dualSidebar, mainCol), null);
});

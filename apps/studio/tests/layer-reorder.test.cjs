const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function loadLayerTree() {
	const src = fs.readFileSync(path.join(__dirname, '../src/js/libs/layer-tree.js'), 'utf8')
		.replace(/^import .*;$/gm, '')
		.replace(/^export default \{[\s\S]*?\};$/m, '')
		.replace(/\bexport /g, '');
	const ctx = { config: { layers: [] } };
	vm.createContext(ctx);
	vm.runInContext(
		src + '\nthis.lib = { get_tree_rows, get_children, get_children_desc, compute_reparent_updates, is_group };',
		ctx
	);
	return ctx.lib;
}

function applyUpdates(layers, updates) {
	const byId = new Map(layers.map((l) => [l.id, l]));
	for (const { id, updates: patch } of updates) {
		Object.assign(byId.get(id), patch);
	}
}

/** Leaf paint order top-to-bottom as rendered by Base_layers.get_sorted_layers() */
function canvasLeafOrderTopFirst(layers) {
	return layers
		.slice()
		.sort((a, b) => ((b.order || 0) - (a.order || 0)) || ((b.id || 0) - (a.id || 0)))
		.filter((l) => l.type !== 'group')
		.map((l) => l.name);
}

/** Leaf order top-to-bottom as shown in GUI_layers.render_layers() */
function panelLeafOrderTopFirst(lib, layers) {
	return Array.from(lib.get_tree_rows(layers))
		.map((r) => r.layer)
		.filter((l) => l.type !== 'group')
		.map((l) => l.name);
}

test('repeated drag-and-drop reorders never collide and keep panel and canvas in sync', () => {
	const lib = loadLayerTree();
	const layers = [
		{ id: 1, name: 'Background', type: 'image', parent_id: 0, order: 1 },
		{ id: 2, name: 'Shape', type: 'image', parent_id: 0, order: 2 },
		{ id: 3, name: 'Frame', type: 'image', parent_id: 0, order: 3 },
		{ id: 4, name: 'Title', type: 'text', parent_id: 0, order: 4 },
	];

	// Drag Background above Shape
	applyUpdates(layers, lib.compute_reparent_updates(layers, [1], 0, 2, true));
	assert.deepEqual(panelLeafOrderTopFirst(lib, layers), ['Title', 'Frame', 'Background', 'Shape']);
	assert.deepEqual(canvasLeafOrderTopFirst(layers), ['Title', 'Frame', 'Background', 'Shape']);

	// Drag Title below Background (used to collide at order 2.0 with ±0.5 arithmetic!)
	applyUpdates(layers, lib.compute_reparent_updates(layers, [4], 0, 1, false));
	assert.deepEqual(panelLeafOrderTopFirst(lib, layers), ['Frame', 'Background', 'Title', 'Shape']);
	assert.deepEqual(canvasLeafOrderTopFirst(layers), ['Frame', 'Background', 'Title', 'Shape']);

	// Drag Shape above Background (used to collide at order 3.0!)
	applyUpdates(layers, lib.compute_reparent_updates(layers, [2], 0, 1, true));
	assert.deepEqual(panelLeafOrderTopFirst(lib, layers), ['Frame', 'Shape', 'Background', 'Title']);
	assert.deepEqual(canvasLeafOrderTopFirst(layers), ['Frame', 'Shape', 'Background', 'Title']);

	// All orders remain unique contiguous integers 1..N
	const orders = layers.map((l) => l.order).sort((a, b) => a - b);
	assert.deepEqual(orders, [1, 2, 3, 4]);
});

test('dragging a layer above, below, and into a group matches canvas paint order', () => {
	const lib = loadLayerTree();
	// Mirrors workshop.psd structure: Background, Shape 2, Frame, GBS(Child 1, Child 2), Name
	const layers = [
		{ id: 1, name: 'Background', type: 'image', parent_id: 0, order: 1 },
		{ id: 2, name: 'Shape 2', type: 'image', parent_id: 0, order: 2 },
		{ id: 3, name: 'Frame', type: 'image', parent_id: 0, order: 3 },
		{ id: 5, name: 'Child 1', type: 'image', parent_id: 4, order: 4 },
		{ id: 6, name: 'Child 2', type: 'image', parent_id: 4, order: 5 },
		{ id: 4, name: 'GBS', type: 'group', parent_id: 0, opened: true, order: 6 },
		{ id: 7, name: 'Name', type: 'text', parent_id: 0, order: 7 },
	];

	// Drag Shape 2 above GBS group -> must paint above ALL children of GBS too
	applyUpdates(layers, lib.compute_reparent_updates(layers, [2], 0, 4, true));
	assert.deepEqual(panelLeafOrderTopFirst(lib, layers), ['Name', 'Shape 2', 'Child 2', 'Child 1', 'Frame', 'Background']);
	assert.deepEqual(canvasLeafOrderTopFirst(layers), ['Name', 'Shape 2', 'Child 2', 'Child 1', 'Frame', 'Background']);

	// Drag Name below GBS group -> must paint below ALL children of GBS
	applyUpdates(layers, lib.compute_reparent_updates(layers, [7], 0, 4, false));
	assert.deepEqual(panelLeafOrderTopFirst(lib, layers), ['Shape 2', 'Child 2', 'Child 1', 'Name', 'Frame', 'Background']);
	assert.deepEqual(canvasLeafOrderTopFirst(layers), ['Shape 2', 'Child 2', 'Child 1', 'Name', 'Frame', 'Background']);

	// Drop Frame INTO GBS group -> sits at top of GBS children
	applyUpdates(layers, lib.compute_reparent_updates(layers, [3], 4, 4, false));
	assert.equal(layers.find((l) => l.id === 3).parent_id, 4);
	assert.deepEqual(panelLeafOrderTopFirst(lib, layers), ['Shape 2', 'Frame', 'Child 2', 'Child 1', 'Name', 'Background']);
	assert.deepEqual(canvasLeafOrderTopFirst(layers), ['Shape 2', 'Frame', 'Child 2', 'Child 1', 'Name', 'Background']);

	// Drag GBS group below Background -> moves entire subtree contiguously to bottom
	applyUpdates(layers, lib.compute_reparent_updates(layers, [4], 0, 1, false));
	assert.deepEqual(panelLeafOrderTopFirst(lib, layers), ['Shape 2', 'Name', 'Background', 'Frame', 'Child 2', 'Child 1']);
	assert.deepEqual(canvasLeafOrderTopFirst(layers), ['Shape 2', 'Name', 'Background', 'Frame', 'Child 2', 'Child 1']);
});

test('multi-select drag preserves relative order in both panel and canvas', () => {
	const lib = loadLayerTree();
	const layers = [
		{ id: 1, name: 'A', type: 'image', parent_id: 0, order: 1 },
		{ id: 2, name: 'B', type: 'image', parent_id: 0, order: 2 },
		{ id: 3, name: 'C', type: 'image', parent_id: 0, order: 3 },
		{ id: 4, name: 'D', type: 'image', parent_id: 0, order: 4 },
	];

	// Drag A and C above D
	applyUpdates(layers, lib.compute_reparent_updates(layers, [3, 1], 0, 4, true));
	assert.deepEqual(panelLeafOrderTopFirst(lib, layers), ['C', 'A', 'D', 'B']);
	assert.deepEqual(canvasLeafOrderTopFirst(layers), ['C', 'A', 'D', 'B']);
});

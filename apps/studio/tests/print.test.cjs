const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function loadPrintModule(overrides = {}) {
	const src = fs.readFileSync(path.join(__dirname, '../src/js/modules/file/print.js'), 'utf8')
		.replace(/^import .*;$/gm, '')
		.replace(/^export default .*;$/gm, '')
		.replace(/\bexport /g, '');
	const ctx = {
		app: overrides.app || {},
		config: overrides.config || { WIDTH: 1200, HEIGHT: 1500, resolution: 300 },
		Tools_settings_class: overrides.Tools_settings_class || class { get_setting() { return 72; } },
		window: overrides.window || { addEventListener() {}, print() {} },
		document: overrides.document,
	};
	vm.createContext(ctx);
	vm.runInContext(src + '\nthis.mod = { File_print_class, compute_print_dimensions, PRINT_ROOT_ID };', ctx);
	return ctx.mod;
}

test('compute_print_dimensions calculates true physical inches from pixels and DPI', () => {
	const { compute_print_dimensions } = loadPrintModule();

	const workshop = compute_print_dimensions(1200, 1500, 300);
	assert.equal(workshop.widthIn, 4);
	assert.equal(workshop.heightIn, 5);
	assert.equal(workshop.dpi, 300);
	assert.equal(workshop.pageMarginIn, 0.5);

	const letter = compute_print_dimensions(2550, 3300, 300);
	assert.equal(letter.widthIn, 8.5);
	assert.equal(letter.heightIn, 11);
	assert.equal(letter.pageMarginIn, 0);

	const fallback = compute_print_dimensions(720, 360, null);
	assert.equal(fallback.dpi, 72);
	assert.equal(fallback.widthIn, 10);
	assert.equal(fallback.heightIn, 5);
});

test('prepare_print_surface composites only canvas layers at true physical size and cleans up', () => {
	const elements = new Map();
	const bodyChildren = [];
	const makeEl = (tag) => {
		const el = {
			tagName: tag.toUpperCase(),
			id: '',
			className: '',
			width: 0,
			height: 0,
			style: {},
			children: [],
			parentNode: null,
			appendChild(child) {
				child.parentNode = this;
				this.children.push(child);
				if (child.id) elements.set(child.id, child);
				return child;
			},
			removeChild(child) {
				const idx = this.children.indexOf(child);
				if (idx !== -1) this.children.splice(idx, 1);
				if (child.id) elements.delete(child.id);
				child.parentNode = null;
			},
			getContext(type) {
				if (type !== '2d') return null;
				return {
					__mockCtx: true,
					save() {},
					beginPath() {},
					rect(x, y, w, h) { this.__clipRect = [x, y, w, h]; },
					clip() { this.__clipped = true; },
					restore() {},
				};
			},
		};
		return el;
	};

	const body = makeEl('body');
	body.children = bodyChildren;
	const doc = {
		body,
		createElement: makeEl,
		getElementById: (id) => elements.get(id) || null,
	};

	let compositedArgs = null;
	let printed = false;
	const listeners = {};
	const { File_print_class, PRINT_ROOT_ID } = loadPrintModule({
		app: {
			Documents: { get_active_document: () => ({ resolution: 300 }) },
			Layers: {
				convert_layers_to_canvas: (ctx, layerId, isPreview) => {
					compositedArgs = { ctx, layerId, isPreview };
				},
			},
		},
		config: { WIDTH: 1200, HEIGHT: 1500, resolution: 300 },
		document: doc,
		window: {
			addEventListener: (ev, fn) => { listeners[ev] = fn; },
			print: () => { printed = true; },
		},
	});

	const printer = new File_print_class();
	printer.print();

	assert.equal(printed, true);
	assert.ok(compositedArgs && compositedArgs.ctx.__mockCtx);
	assert.equal(compositedArgs.layerId, null);
	assert.equal(compositedArgs.isPreview, false);

	const root = doc.getElementById(PRINT_ROOT_ID);
	assert.ok(root, 'print root should be mounted');
	const canvas = root.children[0];
	assert.equal(canvas.className, 'studio_print_canvas');
	assert.equal(canvas.width, 1200);
	assert.equal(canvas.height, 1500);
	assert.equal(canvas.style.width, '4in');
	assert.equal(canvas.style.height, '5in');

	// afterprint cleans up the temporary print root
	assert.equal(typeof listeners.afterprint, 'function');
	listeners.afterprint();
	assert.equal(doc.getElementById(PRINT_ROOT_ID), null);
});

test('print.css hides all UI chrome and strips borders from the printed canvas', () => {
	const css = fs.readFileSync(path.join(__dirname, '../src/css/print.css'), 'utf8');
	assert.match(css, /body\s*>\s*\*:not\(#studio_print_root\)\s*\{\s*display:\s*none\s*!important;/);
	assert.doesNotMatch(css, /min-height:\s*99vh/);
	assert.match(css, /\.studio_print_canvas[\s\S]*?border:\s*0\s*!important;/);
	assert.match(css, /\.studio_print_canvas[\s\S]*?box-shadow:\s*none\s*!important;/);
});

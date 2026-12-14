const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { readPsd, writePsd } = require('../node_modules/ag-psd');

function loadExtractResolution() {
	const src = fs.readFileSync(path.join(__dirname, '../src/js/libs/psd.js'), 'utf8');
	const match = src.match(/export function extract_psd_resolution\([\s\S]*?\n\}/);
	assert.ok(match, 'extract_psd_resolution should exist in psd.js');
	const ctx = {};
	vm.createContext(ctx);
	vm.runInContext(match[0].replace(/^export /, '') + '\nthis.extract_psd_resolution = extract_psd_resolution;', ctx);
	return ctx.extract_psd_resolution;
}

test('extract_psd_resolution reads PPI, converts PPCM, and handles missing metadata', () => {
	const extract_psd_resolution = loadExtractResolution();

	assert.equal(extract_psd_resolution({
		imageResources: { resolutionInfo: { horizontalResolution: 300, horizontalResolutionUnit: 'PPI' } },
	}), 300);

	assert.equal(extract_psd_resolution({
		imageResources: { resolutionInfo: { horizontalResolution: 118.110236, horizontalResolutionUnit: 'PPCM' } },
	}), 300);

	assert.equal(extract_psd_resolution({
		imageResources: { resolutionInfo: { horizontalResolution: 0, verticalResolution: 150, verticalResolutionUnit: 'PPI' } },
	}), 150);

	assert.equal(extract_psd_resolution({ imageResources: {} }), null);
	assert.equal(extract_psd_resolution({}), null);
	assert.equal(extract_psd_resolution(null), null);
});

test('ag-psd binary round-trip preserves 300 PPI resolutionInfo', () => {
	const extract_psd_resolution = loadExtractResolution();
	const buf = writePsd({
		width: 4,
		height: 4,
		channels: 4,
		bitsPerChannel: 8,
		colorMode: 3,
		imageResources: {
			resolutionInfo: {
				horizontalResolution: 300,
				horizontalResolutionUnit: 'PPI',
				widthUnit: 'Inches',
				verticalResolution: 300,
				verticalResolutionUnit: 'PPI',
				heightUnit: 'Inches',
			},
		},
	});
	const parsed = readPsd(buf, { skipLayerImageData: true, skipCompositeImageData: true, skipThumbnail: true });
	assert.equal(extract_psd_resolution(parsed), 300);
});

test('create_document_from_psd_data preserves 300 DPI in pristine and new-tab flows', async () => {
	const app = {};
	const config = { WIDTH: 800, HEIGHT: 600, layers: [], resolution: 72 };
	const savedSettings = {};
	const context = vm.createContext({ app, config, console, window: {} });
	const baseDocsSrc = fs.readFileSync(path.join(__dirname, '../src/js/core/base-documents.js'), 'utf8')
		.replace(/^import .*;$/gm, '').replace(/^export default .*;$/gm, '');
	vm.runInContext(baseDocsSrc, context);

	const docs = vm.runInContext('Object.create(Base_documents_class.prototype)', context);
	docs.documents = [];
	docs.auto_title_count = 1;
	docs.Tools_settings = {
		get_setting: (k) => savedSettings[k] ?? 72,
		save_setting: (k, v) => { savedSettings[k] = v; },
	};
	docs.render_tabs = () => {};
	docs.save_current_state = () => {};
	docs.restore_state = async (doc) => {
		if (doc.resolution) {
			config.resolution = doc.resolution;
			docs.Tools_settings.save_setting('resolution', doc.resolution);
		}
	};

	// 1. Pristine tab reuse
	const initial = { id: 'doc-1', resolution: 72, layers: [] };
	docs.documents.push(initial);
	docs.active_id = initial.id;
	docs.is_active_document_empty = () => true;

	const reused = await docs.create_document_from_psd_data({
		title: 'workshop',
		width: 1200,
		height: 1500,
		resolution: 300,
		layers: [{ id: 1, order: 1, name: 'Background', type: 'image' }],
	});
	assert.equal(reused.resolution, 300);
	assert.equal(config.resolution, 300);
	assert.equal(savedSettings.resolution, 300);

	// 2. Non-pristine tab -> opens new tab with its own DPI
	docs.is_active_document_empty = () => false;
	const created = await docs.create_document_from_psd_data({
		title: 'poster',
		width: 2400,
		height: 3000,
		resolution: 600,
		layers: [{ id: 1, order: 1, name: 'Background', type: 'image' }],
	});
	assert.equal(created.resolution, 600);
	assert.equal(config.resolution, 600);
	assert.equal(savedSettings.resolution, 600);

	// 3. PSD without resolution metadata defaults to 72 (does not inherit 600)
	const noDpi = await docs.create_document_from_psd_data({
		title: 'web',
		width: 800,
		height: 600,
		resolution: null,
		layers: [{ id: 1, order: 1, name: 'Background', type: 'image' }],
	});
	assert.equal(noDpi.resolution, 72);
	assert.equal(config.resolution, 72);
});

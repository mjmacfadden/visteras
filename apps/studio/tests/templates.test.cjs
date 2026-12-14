const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { readPsd } = require('../node_modules/ag-psd');

const studioDir = path.resolve(__dirname, '..');

test('File menu removes legacy Open variants and exposes Open from Template', () => {
	const menuSrc = fs.readFileSync(path.join(studioDir, 'src/js/config-menu.js'), 'utf8');

	assert.doesNotMatch(menuSrc, /name:\s*'Open Directory'/);
	assert.doesNotMatch(menuSrc, /name:\s*'Open from Webcam'/);
	assert.doesNotMatch(menuSrc, /name:\s*'Open URL'/);
	assert.doesNotMatch(menuSrc, /name:\s*'Open Data URL'/);

	assert.match(menuSrc, /name:\s*'Open from Template'[\s\S]*?target:\s*'file\/open\.open_template'/);
});

test('Bundled Studio templates exist on disk and workshop.psd is 300 DPI', async () => {
	const { STUDIO_TEMPLATES } = await import('../src/js/libs/templates.js');
	assert.ok(Array.isArray(STUDIO_TEMPLATES) && STUDIO_TEMPLATES.length > 0);

	for (const tpl of STUDIO_TEMPLATES) {
		assert.ok(fs.existsSync(path.join(studioDir, tpl.file)), `Missing template file: ${tpl.file}`);
		assert.ok(fs.existsSync(path.join(studioDir, tpl.thumbnail)), `Missing template thumbnail: ${tpl.thumbnail}`);
	}

	const workshop = STUDIO_TEMPLATES.find(t => t.id === 'workshop');
	assert.ok(workshop, 'workshop template should be registered');
	const buf = fs.readFileSync(path.join(studioDir, workshop.file));
	const psd = readPsd(buf, { skipLayerImageData: true, skipCompositeImageData: true, skipThumbnail: true });
	assert.equal(psd.width, 900);
	assert.equal(psd.height, 1200);
	assert.equal(psd.imageResources?.resolutionInfo?.horizontalResolution, 300);
});

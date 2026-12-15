const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

test('Properties panel uses custom font_picker with per-option fontFamily instead of native select', () => {
	const src = fs.readFileSync(path.join(__dirname, '../src/js/core/gui/gui-properties.js'), 'utf8');

	// Must not use a native <select> for #prop_text_font (macOS/Chrome ignore option font-family)
	assert.doesNotMatch(src, /<select[^>]*id="prop_text_font"/);

	// Uses custom .font_picker button + .font_picker_menu listbox with per-option fontFamily
	assert.match(src, /class="font_picker properties_font_picker"/);
	assert.match(src, /id="prop_text_font"/);
	assert.match(src, /fontMenu\.className = 'font_picker_menu'/);
	assert.match(src, /option\.className = 'font_picker_option'/);
	assert.match(src, /option\.style\.fontFamily = `"\$\{value\}", sans-serif`/);
	assert.match(src, /this\._load_preview_font\(value\)/);
});

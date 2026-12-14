const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createCanvas } = require('@napi-rs/canvas');

test('set_jpeg_dpi embeds 300 DPI into JFIF APP0 header (existing and missing APP0)', async () => {
	const { set_jpeg_dpi, embed_blob_dpi } = await import('../src/js/libs/image-dpi.js');

	// Real JPEG from canvas
	const c = createCanvas(8, 8);
	const ctx = c.getContext('2d');
	ctx.fillStyle = '#2f6fae';
	ctx.fillRect(0, 0, 8, 8);
	const rawJpeg = new Uint8Array(c.toBuffer('image/jpeg'));

	const patched = set_jpeg_dpi(rawJpeg, 300);
	assert.equal(patched[0], 0xff);
	assert.equal(patched[1], 0xd8);
	assert.equal(patched[2], 0xff);
	assert.equal(patched[3], 0xe0);
	assert.equal(String.fromCharCode(patched[6], patched[7], patched[8], patched[9]), 'JFIF');
	assert.equal(patched[13], 1); // units = PPI
	assert.equal((patched[14] << 8) | patched[15], 300);
	assert.equal((patched[16] << 8) | patched[17], 300);

	// Synthetic JPEG without JFIF APP0 (SOI followed directly by APP1)
	const noJfif = new Uint8Array([0xff, 0xd8, 0xff, 0xe1, 0x00, 0x04, 0x00, 0x00, 0xff, 0xd9]);
	const inserted = set_jpeg_dpi(noJfif, 600);
	assert.equal(inserted.length, noJfif.length + 18);
	assert.equal(inserted[13], 1);
	assert.equal((inserted[14] << 8) | inserted[15], 600);
	assert.equal((inserted[16] << 8) | inserted[17], 600);

	// Blob helper round-trip
	const blob = new Blob([rawJpeg], { type: 'image/jpeg' });
	const outBlob = await embed_blob_dpi(blob, 300);
	const outBytes = new Uint8Array(await outBlob.arrayBuffer());
	assert.equal((outBytes[14] << 8) | outBytes[15], 300);
});

test('set_png_dpi embeds and replaces 300 DPI pHYs chunk in PNG', async () => {
	const { set_png_dpi, embed_blob_dpi } = await import('../src/js/libs/image-dpi.js');

	const c = createCanvas(8, 8);
	const rawPng = new Uint8Array(c.toBuffer('image/png'));

	const findPhys = (bytes) => {
		let offset = 8;
		while (offset + 12 <= bytes.length) {
			const len = ((bytes[offset] << 24) >>> 0) | (bytes[offset + 1] << 16) | (bytes[offset + 2] << 8) | bytes[offset + 3];
			const type = String.fromCharCode(bytes[offset + 4], bytes[offset + 5], bytes[offset + 6], bytes[offset + 7]);
			if (type === 'pHYs') {
				const ppmX = ((bytes[offset + 8] << 24) >>> 0) | (bytes[offset + 9] << 16) | (bytes[offset + 10] << 8) | bytes[offset + 11];
				const ppmY = ((bytes[offset + 12] << 24) >>> 0) | (bytes[offset + 13] << 16) | (bytes[offset + 14] << 8) | bytes[offset + 15];
				const unit = bytes[offset + 16];
				return { len, ppmX, ppmY, unit };
			}
			offset += 12 + len;
		}
		return null;
	};

	const with300 = set_png_dpi(rawPng, 300);
	const phys300 = findPhys(with300);
	assert.deepEqual(phys300, { len: 9, ppmX: 11811, ppmY: 11811, unit: 1 });

	// Replacing an existing pHYs chunk should not duplicate it
	const with150 = set_png_dpi(with300, 150);
	const phys150 = findPhys(with150);
	assert.deepEqual(phys150, { len: 9, ppmX: 5906, ppmY: 5906, unit: 1 });
	assert.equal(with150.length, with300.length);

	const outBlob = await embed_blob_dpi(new Blob([rawPng], { type: 'image/png' }), 300);
	const outPhys = findPhys(new Uint8Array(await outBlob.arrayBuffer()));
	assert.equal(outPhys.ppmX, 11811);
});

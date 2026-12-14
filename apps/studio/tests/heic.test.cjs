const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function makeFtypBox(majorBrand, compatibleBrands = []) {
	const totalLen = 16 + compatibleBrands.length * 4;
	const buf = new Uint8Array(totalLen);
	buf[0] = (totalLen >>> 24) & 0xff;
	buf[1] = (totalLen >>> 16) & 0xff;
	buf[2] = (totalLen >>> 8) & 0xff;
	buf[3] = totalLen & 0xff;
	const writeFourCC = (str, offset) => {
		for (let i = 0; i < 4; i++) buf[offset + i] = str.charCodeAt(i);
	};
	writeFourCC('ftyp', 4);
	writeFourCC(majorBrand, 8);
	compatibleBrands.forEach((brand, idx) => writeFourCC(brand, 16 + idx * 4));
	return buf;
}

async function loadHeicModule() {
	return await import('../src/js/libs/heic.js');
}

test('HEIC hint detection matches HEIC/HEIF/HIF extensions and MIME types', async () => {
	const { is_heic_file_hint } = await loadHeicModule();

	assert.equal(is_heic_file_hint({ name: 'IMG_1234.HEIC', type: '' }), true);
	assert.equal(is_heic_file_hint({ name: 'photo.heif', type: '' }), true);
	assert.equal(is_heic_file_hint({ name: 'camera.HIF', type: '' }), true);
	assert.equal(is_heic_file_hint({ name: 'upload', type: 'image/heic' }), true);
	assert.equal(is_heic_file_hint({ name: 'upload', type: 'image/heif' }), true);
	assert.equal(is_heic_file_hint({ name: 'burst', type: 'image/heic-sequence' }), true);

	assert.equal(is_heic_file_hint({ name: 'photo.jpg', type: 'image/jpeg' }), false);
	assert.equal(is_heic_file_hint({ name: 'photo.avif', type: 'image/avif' }), false);
	assert.equal(is_heic_file_hint({ name: 'doc.vsd', type: '' }), false);
	assert.equal(is_heic_file_hint(null), false);
});

test('HEIC signature detection recognizes ISO BMFF HEIC/HEIF containers without false positives', async () => {
	const { has_heic_signature, is_heic_blob } = await loadHeicModule();

	// Standard iPhone HEIC
	assert.equal(has_heic_signature(makeFtypBox('heic', ['mif1', 'heic'])), true);
	assert.equal(has_heic_signature(makeFtypBox('heix', ['mif1', 'heix'])), true);
	assert.equal(has_heic_signature(makeFtypBox('mif1', ['mif1', 'heic'])), true);
	assert.equal(has_heic_signature(makeFtypBox('mif1', ['mif1'])), true);

	// AVIF must NOT be misidentified as HEIC even when mif1 is listed as compatible brand
	assert.equal(has_heic_signature(makeFtypBox('avif', ['mif1', 'miaf', 'avif'])), false);
	assert.equal(has_heic_signature(makeFtypBox('mif1', ['mif1', 'avif'])), false);

	// MP4 / PNG / JPEG / short buffers must return false
	assert.equal(has_heic_signature(makeFtypBox('isom', ['isom', 'iso2', 'mp41'])), false);
	assert.equal(has_heic_signature(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0])), false);
	assert.equal(has_heic_signature(new Uint8Array([0xff, 0xd8, 0xff, 0xe0])), false);

	// Sniffing a Blob without extension or MIME type
	const heicBlob = new Blob([makeFtypBox('heic', ['mif1', 'heic'])], { type: 'application/octet-stream' });
	const pngBlob = new Blob([new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0, 0, 0, 0, 0, 0, 0, 0])], { type: 'image/png' });
	assert.equal(await is_heic_blob(heicBlob), true);
	assert.equal(await is_heic_blob(pngBlob), false);
});

test('decode_heic_to_data_url prefers native decode when available and falls back to decoder', async () => {
	const { decode_heic_to_data_url } = await loadHeicModule();
	const fakeBlob = new Blob([makeFtypBox('heic')], { type: 'image/heic' });

	// Native fast-path succeeds -> decoder is not invoked
	let decoderCalled = false;
	const nativeResult = await decode_heic_to_data_url(fakeBlob, {
		nativeDecode: async () => 'data:image/png;base64,NATIVE',
		decoder: async () => {
			decoderCalled = true;
			return new Blob(['fallback'], { type: 'image/png' });
		},
	});
	assert.equal(nativeResult, 'data:image/png;base64,NATIVE');
	assert.equal(decoderCalled, false);

	// Native fast-path returns null -> decoder runs and output is converted to data URL
	const fallbackResult = await decode_heic_to_data_url(fakeBlob, {
		nativeDecode: async () => null,
		decoder: async (blob) => {
			assert.equal(blob, fakeBlob);
			return new Blob(['decoded-png'], { type: 'image/png' });
		},
		toDataUrl: async (blob) => 'data:image/png;base64,' + Buffer.from(await blob.arrayBuffer()).toString('base64'),
	});
	assert.equal(fallbackResult, 'data:image/png;base64,' + Buffer.from('decoded-png').toString('base64'));
});

test('File_open_class routes HEIC files through HEIC decoder for open and place', async () => {
	const openSrc = fs.readFileSync(path.join(__dirname, '../src/js/modules/file/open.js'), 'utf8');
	assert.match(openSrc, /\.heic,\.heif,\.hif,image\/heic,image\/heif/);

	const decodedCalls = [];
	const createdDocs = [];
	const app = {
		Documents: {
			create_document_from_image: async (payload) => { createdDocs.push(payload); },
		},
	};
	const context = vm.createContext({
		app,
		config: { WIDTH: 100, HEIGHT: 100, layers: [] },
		Blob,
		console,
		window: {},
		alertify: { success() {}, error() {} },
		is_heic_file_hint: (f) => /\.(heic|heif|hif)$/i.test(String(f?.name || '')) || /^image\/(heic|heif)/i.test(String(f?.type || '')),
		is_heic_blob: async (f) => /\.(heic|heif|hif)$/i.test(String(f?.name || '')) || /^image\/(heic|heif)/i.test(String(f?.type || '')),
		decode_heic_to_data_url: async (f) => {
			decodedCalls.push(f.name);
			return 'data:image/png;base64,HEIC_DECODED';
		},
	});
	vm.runInContext(
		openSrc.replace(/^import .*;$/gm, '').replace(/^export default .*;$/gm, ''),
		context
	);
	const open = vm.runInContext('Object.create(File_open_class.prototype)', context);
	open.Base_layers = { auto_increment: 1 };
	open.extract_exif = () => ({ general: [], exif: [] });
	open.read_file_async = async () => {
		throw new Error('Raw FileReader.readAsDataURL should not be used for HEIC files');
	};

	const heicFile = { name: 'IMG_4042.HEIC', type: '' };
	await open.open_handler({ target: { files: [heicFile] } });

	assert.deepEqual(decodedCalls, ['IMG_4042.HEIC']);
	assert.equal(createdDocs.length, 1);
	assert.equal(createdDocs[0].name, 'IMG_4042.HEIC');
	assert.equal(createdDocs[0].data, 'data:image/png;base64,HEIC_DECODED');
});

/**
 * Embed physical resolution (DPI/PPI) metadata into exported JPEG and PNG binaries.
 * HTML5 canvas.toBlob() always omits/defaults resolution to 72 DPI, so patching
 * the JFIF APP0 header (JPEG) and pHYs chunk (PNG) preserves print dimensions
 * in Preview, Photoshop, and print workflows.
 */

const CRC32_TABLE = (() => {
	const table = new Uint32Array(256);
	for (let n = 0; n < 256; n++) {
		let c = n;
		for (let k = 0; k < 8; k++) {
			c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
		}
		table[n] = c >>> 0;
	}
	return table;
})();

function crc32(bytes) {
	let c = 0xffffffff;
	for (let i = 0; i < bytes.length; i++) {
		c = CRC32_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
	}
	return (c ^ 0xffffffff) >>> 0;
}

function write_u32_be(arr, offset, value) {
	arr[offset] = (value >>> 24) & 0xff;
	arr[offset + 1] = (value >>> 16) & 0xff;
	arr[offset + 2] = (value >>> 8) & 0xff;
	arr[offset + 3] = value & 0xff;
}

function read_u32_be(arr, offset) {
	return (
		((arr[offset] << 24) >>> 0) |
		(arr[offset + 1] << 16) |
		(arr[offset + 2] << 8) |
		arr[offset + 3]
	);
}

/**
 * Patch or insert the JFIF APP0 density fields in a JPEG byte array.
 * @param {Uint8Array} bytes
 * @param {number} dpi
 * @returns {Uint8Array}
 */
export function set_jpeg_dpi(bytes, dpi) {
	const rounded = Math.max(1, Math.min(65535, Math.round(Number(dpi) || 0)));
	if (!(bytes instanceof Uint8Array) || bytes.length < 4) return bytes;
	if (bytes[0] !== 0xff || bytes[1] !== 0xd8) return bytes;

	const dpiHi = (rounded >>> 8) & 0xff;
	const dpiLo = rounded & 0xff;

	// Existing JFIF APP0 segment immediately after SOI (FF E0 <len> "JFIF\0")
	if (
		bytes.length >= 18 &&
		bytes[2] === 0xff && bytes[3] === 0xe0 &&
		bytes[6] === 0x4a && bytes[7] === 0x46 && bytes[8] === 0x49 && bytes[9] === 0x46 && bytes[10] === 0x00
	) {
		const out = bytes.slice();
		out[13] = 1; // units: pixels per inch
		out[14] = dpiHi;
		out[15] = dpiLo;
		out[16] = dpiHi;
		out[17] = dpiLo;
		return out;
	}

	// Insert a fresh 18-byte JFIF APP0 segment right after SOI
	const jfif = new Uint8Array([
		0xff, 0xe0, 0x00, 0x10,
		0x4a, 0x46, 0x49, 0x46, 0x00, // "JFIF\0"
		0x01, 0x01,                   // version 1.1
		0x01,                         // units: pixels per inch
		dpiHi, dpiLo,                 // Xdensity
		dpiHi, dpiLo,                 // Ydensity
		0x00, 0x00,                   // no thumbnail
	]);
	const out = new Uint8Array(bytes.length + jfif.length);
	out.set(bytes.subarray(0, 2), 0);
	out.set(jfif, 2);
	out.set(bytes.subarray(2), 2 + jfif.length);
	return out;
}

/**
 * Patch or insert the PNG `pHYs` chunk (pixels per meter) in a PNG byte array.
 * @param {Uint8Array} bytes
 * @param {number} dpi
 * @returns {Uint8Array}
 */
export function set_png_dpi(bytes, dpi) {
	const rawDpi = Number(dpi);
	if (!(rawDpi > 0) || !Number.isFinite(rawDpi)) return bytes;
	if (!(bytes instanceof Uint8Array) || bytes.length < 33) return bytes;
	// PNG signature: 89 50 4E 47 0D 0A 1A 0A
	if (bytes[0] !== 0x89 || bytes[1] !== 0x50 || bytes[2] !== 0x4e || bytes[3] !== 0x47) {
		return bytes;
	}

	const ppm = Math.max(1, Math.round(rawDpi / 0.0254));
	const chunk = new Uint8Array(21);
	write_u32_be(chunk, 0, 9); // data length
	// type: "pHYs"
	chunk[4] = 0x70;
	chunk[5] = 0x48;
	chunk[6] = 0x59;
	chunk[7] = 0x73;
	write_u32_be(chunk, 8, ppm);
	write_u32_be(chunk, 12, ppm);
	chunk[16] = 1; // unit: meters
	write_u32_be(chunk, 17, crc32(chunk.subarray(4, 17)));

	// Walk chunks to replace existing pHYs or insert right after IHDR
	let offset = 8;
	let insertAt = -1;
	while (offset + 12 <= bytes.length) {
		const len = read_u32_be(bytes, offset);
		const type = String.fromCharCode(bytes[offset + 4], bytes[offset + 5], bytes[offset + 6], bytes[offset + 7]);
		const chunkTotal = 12 + len;
		if (offset + chunkTotal > bytes.length) break;

		if (type === 'pHYs') {
			const out = new Uint8Array(bytes.length - chunkTotal + chunk.length);
			out.set(bytes.subarray(0, offset), 0);
			out.set(chunk, offset);
			out.set(bytes.subarray(offset + chunkTotal), offset + chunk.length);
			return out;
		}
		if (type === 'IHDR') {
			insertAt = offset + chunkTotal;
		}
		if (type === 'IDAT' || type === 'IEND') {
			break;
		}
		offset += chunkTotal;
	}

	if (insertAt < 0) return bytes;
	const out = new Uint8Array(bytes.length + chunk.length);
	out.set(bytes.subarray(0, insertAt), 0);
	out.set(chunk, insertAt);
	out.set(bytes.subarray(insertAt), insertAt + chunk.length);
	return out;
}

/**
 * Return a new Blob with DPI metadata embedded (for JPEG and PNG blobs).
 * @param {Blob} blob
 * @param {number} dpi
 * @returns {Promise<Blob>}
 */
export async function embed_blob_dpi(blob, dpi) {
	const rawDpi = Number(dpi);
	if (!blob || !(rawDpi > 0) || !Number.isFinite(rawDpi)) return blob;
	const type = String(blob.type || '').toLowerCase();
	if (type !== 'image/jpeg' && type !== 'image/jpg' && type !== 'image/png') {
		return blob;
	}
	const buf = await blob.arrayBuffer();
	const bytes = new Uint8Array(buf);
	const patched = (type === 'image/png')
		? set_png_dpi(bytes, rawDpi)
		: set_jpeg_dpi(bytes, rawDpi);
	return new Blob([patched], { type: blob.type });
}

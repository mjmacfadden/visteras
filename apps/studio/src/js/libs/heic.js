/**
 * Client-side HEIC/HEIF detection and decoding for Visteras Studio.
 *
 * Keeps all pixel data in the browser:
 *  1. Fast path: if the browser natively decodes HEIC (e.g. Safari), rasterize to
 *     a portable PNG data URL so saved .vsd documents remain cross-browser.
 *  2. Fallback: lazy-load `heic-to/csp` (libheif) in a separate webpack chunk
 *     and decode to PNG on Chrome, Firefox, Edge, etc.
 */

export const HEIC_EXT = /\.(heic|heif|hif)$/i;
export const HEIC_MIME = /^image\/(heic|heif)(-sequence)?$/i;

const EXPLICIT_HEIC_BRANDS = new Set([
	'heic', 'heix', 'hevc', 'hevx',
	'heim', 'heis', 'hevm', 'hevs',
]);
const GENERIC_HEIF_BRANDS = new Set(['mif1', 'msf1']);
const AVIF_BRANDS = new Set(['avif', 'avis']);

/**
 * Synchronous check based on File/Blob MIME type or filename extension.
 * @param {{ name?: string, type?: string } | null | undefined} file
 * @returns {boolean}
 */
export function is_heic_file_hint(file) {
	if (!file) return false;
	const type = String(file.type || '').trim();
	const name = String(file.name || '').trim();
	return HEIC_MIME.test(type) || HEIC_EXT.test(name);
}

function read_fourcc(bytes, offset) {
	return String.fromCharCode(
		bytes[offset],
		bytes[offset + 1],
		bytes[offset + 2],
		bytes[offset + 3]
	);
}

/**
 * Inspect ISO BMFF `ftyp` header bytes to detect HEIC/HEIF containers
 * without misidentifying AVIF or MP4 files.
 * @param {Uint8Array | ArrayBuffer} input
 * @returns {boolean}
 */
export function has_heic_signature(input) {
	if (!input) return false;
	const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
	if (bytes.length < 12) return false;

	if (read_fourcc(bytes, 4) !== 'ftyp') return false;

	const boxSize = (
		((bytes[0] << 24) >>> 0) |
		(bytes[1] << 16) |
		(bytes[2] << 8) |
		bytes[3]
	);
	const majorBrand = read_fourcc(bytes, 8);
	if (AVIF_BRANDS.has(majorBrand)) return false;
	if (EXPLICIT_HEIC_BRANDS.has(majorBrand)) return true;

	const end = Math.min(bytes.length, boxSize >= 16 ? boxSize : bytes.length);
	let hasAvif = false;
	for (let offset = 16; offset + 4 <= end; offset += 4) {
		const brand = read_fourcc(bytes, offset);
		if (EXPLICIT_HEIC_BRANDS.has(brand)) return true;
		if (AVIF_BRANDS.has(brand)) hasAvif = true;
	}

	return GENERIC_HEIF_BRANDS.has(majorBrand) && !hasAvif;
}

/**
 * Async check that combines MIME/extension hints with magic-byte sniffing.
 * @param {Blob | File | null | undefined} blob
 * @returns {Promise<boolean>}
 */
export async function is_heic_blob(blob) {
	if (!blob) return false;
	if (is_heic_file_hint(blob)) return true;
	if (typeof blob.slice !== 'function') return false;
	try {
		const head = blob.slice(0, 64);
		const buf = typeof head.arrayBuffer === 'function'
			? await head.arrayBuffer()
			: await new Promise((resolve, reject) => {
				const reader = new FileReader();
				reader.onload = () => resolve(reader.result);
				reader.onerror = () => reject(reader.error || new Error('Failed to read file header.'));
				reader.readAsArrayBuffer(head);
			});
		return has_heic_signature(buf);
	} catch (err) {
		return false;
	}
}

function blob_to_data_url(blob) {
	return new Promise((resolve, reject) => {
		const reader = new FileReader();
		reader.onload = () => resolve(reader.result);
		reader.onerror = () => reject(reader.error || new Error('Failed to encode decoded HEIC image.'));
		reader.readAsDataURL(blob);
	});
}

/**
 * Attempt native browser HEIC decode (e.g. Safari) and rasterize to a PNG data URL.
 * Returns null if the browser cannot natively decode the blob.
 * @param {Blob} blob
 * @returns {Promise<string | null>}
 */
export async function try_native_decode_to_png(blob) {
	if (
		typeof document === 'undefined' ||
		typeof Image === 'undefined' ||
		typeof URL === 'undefined' ||
		typeof URL.createObjectURL !== 'function'
	) {
		return null;
	}

	const objectUrl = URL.createObjectURL(blob);
	try {
		const img = await new Promise((resolve, reject) => {
			const el = new Image();
			el.onload = () => resolve(el);
			el.onerror = () => reject(new Error('Native HEIC decode unsupported'));
			el.src = objectUrl;
		});
		const width = img.naturalWidth || img.width;
		const height = img.naturalHeight || img.height;
		if (!width || !height) return null;

		const canvas = document.createElement('canvas');
		canvas.width = width;
		canvas.height = height;
		const ctx = canvas.getContext('2d');
		if (!ctx) return null;
		ctx.drawImage(img, 0, 0);
		return canvas.toDataURL('image/png');
	} catch (err) {
		return null;
	} finally {
		if (typeof URL.revokeObjectURL === 'function') {
			URL.revokeObjectURL(objectUrl);
		}
	}
}

async function default_heic_decoder(blob) {
	const mod = await import(/* webpackChunkName: "heic" */ 'heic-to/csp');
	const heicTo = mod.heicTo || (mod.default && mod.default.heicTo) || mod.default;
	if (typeof heicTo !== 'function') {
		throw new Error('HEIC decoder failed to initialize.');
	}
	return await heicTo({ blob, type: 'image/png' });
}

/**
 * Decode a HEIC/HEIF Blob/File into a PNG data URL.
 *
 * @param {Blob} blob
 * @param {object} [options]
 * @param {boolean} [options.skipNative=false]
 * @param {(blob: Blob) => Promise<string | null>} [options.nativeDecode]
 * @param {(blob: Blob) => Promise<Blob>} [options.decoder]
 * @param {(blob: Blob) => Promise<string>} [options.toDataUrl]
 * @returns {Promise<string>}
 */
export async function decode_heic_to_data_url(blob, options = {}) {
	if (!blob) {
		throw new Error('No HEIC image data provided.');
	}

	if (!options.skipNative) {
		const nativeDecode = options.nativeDecode || try_native_decode_to_png;
		const nativeDataUrl = await nativeDecode(blob);
		if (nativeDataUrl) {
			return nativeDataUrl;
		}
	}

	const decoder = options.decoder || default_heic_decoder;
	const pngBlob = await decoder(blob);
	if (!pngBlob) {
		throw new Error('HEIC decoder returned empty image data.');
	}
	const toDataUrl = options.toDataUrl || blob_to_data_url;
	return await toDataUrl(pngBlob);
}

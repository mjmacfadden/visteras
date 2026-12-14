import app from './../../app.js';
import config from './../../config.js';
import Tools_settings_class from './../tools/settings.js';

export const PRINT_ROOT_ID = 'studio_print_root';
export const PRINT_STYLE_ID = 'studio_print_page_style';

/**
 * Compute true physical print dimensions in inches from pixel size and DPI/PPI.
 * @param {number} widthPx
 * @param {number} heightPx
 * @param {number} resolutionDpi
 * @returns {{ widthPx: number, heightPx: number, dpi: number, widthIn: number, heightIn: number, pageMarginIn: number }}
 */
export function compute_print_dimensions(widthPx, heightPx, resolutionDpi) {
	const w = Math.max(1, Math.round(Number(widthPx) || 0));
	const h = Math.max(1, Math.round(Number(heightPx) || 0));
	const rawDpi = Number(resolutionDpi);
	const dpi = (rawDpi > 0 && Number.isFinite(rawDpi)) ? rawDpi : 72;
	const widthIn = w / dpi;
	const heightIn = h / dpi;
	// Keep standard 0.5in page margins when the canvas fits comfortably inside
	// a Letter/A4 printable area so browsers don't auto-shrink to hardware margins.
	// Use 0in margins for full-bleed / full-page presets (e.g. 8.5x11 Letter, A4).
	const pageMarginIn = (widthIn <= 7.5 && heightIn <= 10) ? 0.5 : 0;
	return {
		widthPx: w,
		heightPx: h,
		dpi,
		widthIn,
		heightIn,
		pageMarginIn,
	};
}

let printListenersBound = false;

/**
 * Manages File -> Print (and native Cmd/Ctrl+P via beforeprint/afterprint).
 * Composites only the document's layers at full resolution with no UI chrome
 * or canvas border, sized to exact physical inches from the document's DPI.
 */
class File_print_class {

	constructor() {
		this.Tools_settings = new Tools_settings_class();
		this._bind_print_events();
	}

	_bind_print_events() {
		if (printListenersBound || typeof window === 'undefined' || typeof window.addEventListener !== 'function') {
			return;
		}
		printListenersBound = true;
		window.addEventListener('beforeprint', () => {
			this.prepare_print_surface();
		});
		window.addEventListener('afterprint', () => {
			this.cleanup_print_surface();
		});
	}

	get_document_resolution() {
		const activeDoc = app.Documents && typeof app.Documents.get_active_document === 'function'
			? app.Documents.get_active_document()
			: null;
		const docRes = activeDoc && Number(activeDoc.resolution);
		if (docRes > 0 && Number.isFinite(docRes)) return docRes;

		const cfgRes = Number(config.resolution);
		if (cfgRes > 0 && Number.isFinite(cfgRes)) return cfgRes;

		const settingRes = this.Tools_settings && typeof this.Tools_settings.get_setting === 'function'
			? Number(this.Tools_settings.get_setting('resolution'))
			: 0;
		if (settingRes > 0 && Number.isFinite(settingRes)) return settingRes;

		return 72;
	}

	/**
	 * Render a clean, borderless composite of the document's layers into a
	 * dedicated print-only container sized to true physical inches.
	 */
	prepare_print_surface() {
		if (typeof document === 'undefined' || !document.body) return null;

		const dims = compute_print_dimensions(
			config.WIDTH,
			config.HEIGHT,
			this.get_document_resolution()
		);

		this.cleanup_print_surface();

		if (document.head) {
			const style = document.createElement('style');
			style.id = PRINT_STYLE_ID;
			style.textContent = `@media print { @page { margin: ${dims.pageMarginIn}in; } }`;
			document.head.appendChild(style);
		}

		const root = document.createElement('div');
		root.id = PRINT_ROOT_ID;

		const canvas = document.createElement('canvas');
		canvas.className = 'studio_print_canvas';
		canvas.width = dims.widthPx;
		canvas.height = dims.heightPx;
		canvas.style.width = dims.widthIn + 'in';
		canvas.style.height = dims.heightIn + 'in';

		const ctx = canvas.getContext('2d');
		if (ctx && app.Layers && typeof app.Layers.convert_layers_to_canvas === 'function') {
			ctx.save();
			ctx.beginPath();
			ctx.rect(0, 0, dims.widthPx, dims.heightPx);
			ctx.clip();
			app.Layers.convert_layers_to_canvas(ctx, null, false);
			ctx.restore();
		}

		root.appendChild(canvas);
		document.body.appendChild(root);
		return { root, canvas, dims };
	}

	cleanup_print_surface() {
		if (typeof document === 'undefined') return;
		const existing = document.getElementById(PRINT_ROOT_ID);
		if (existing && existing.parentNode) {
			existing.parentNode.removeChild(existing);
		}
		const style = document.getElementById(PRINT_STYLE_ID);
		if (style && style.parentNode) {
			style.parentNode.removeChild(style);
		}
	}

	print() {
		this.prepare_print_surface();
		window.print();
	}

}

export default File_print_class;

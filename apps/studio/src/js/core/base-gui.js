/*
 * miniPaint - https://github.com/viliusle/miniPaint
 * author: Vilius L.
 */

import app from './../app.js';
import config from './../config.js';
import Base_layers_class from './base-layers.js';
import GUI_tools_class from './gui/gui-tools.js';
import GUI_preview_class from './gui/gui-preview.js';
import GUI_colors_class from './gui/gui-colors.js';
import GUI_swatches_class from './gui/gui-swatches.js';
import GUI_layers_class from './gui/gui-layers.js';
import GUI_vectors_class from './gui/gui-vectors.js';
import GUI_information_class from './gui/gui-information.js';
import GUI_details_class from './gui/gui-details.js';
import GUI_adjustments_class from './gui/gui-adjustments.js';
import GUI_properties_class from './gui/gui-properties.js';
import GUI_timeline_class from './gui/gui-timeline.js';
import GUI_menu_class from './gui/gui-menu.js';
import Tools_translate_class from './../modules/tools/translate.js';
import Tools_settings_class from './../modules/tools/settings.js';
import Helper_class from './../libs/helpers.js';
import zoomView from './../libs/zoomView.js';
import { compute_split_heights, DEFAULT_MIN_PANEL_HEIGHT, resolve_layers_dock_drop } from './../libs/panel-resize.js';
import alertify from './../../../node_modules/alertifyjs/build/alertify.min.js';

var instance = null;

/**
 * Main GUI class
 */
class Base_gui_class {

	constructor() {
		//singleton
		if (instance) {
			return instance;
		}
		instance = this;

		this.Helper = new Helper_class();
		this.Base_layers = new Base_layers_class();

		//last used menu id
		this.last_menu = '';

		//grid dimensions config
		this.grid_size = [50, 50];

		//if grid is visible
		this.grid = false;

		this.canvas_offset = {x: 0, y: 0};

		//common image dimensions
		this.common_dimensions = [
			[32, 32, 'pixel art 32 bit'],
			[64, 64, 'pixel art 64 bit'],
			[640, 480, '480p'],
			[800, 600, 'SVGA'],
			[1024, 768, 'XGA'],
			[1280, 720, 'hdtv, 720p'],
			[1600, 1200, 'UXGA'],
			[1920, 1080, 'Full HD, 1080p'],
			[3840, 2160, '4K UHD'],
			//[7680,4320, '8K UHD'],
		];

		this.GUI_tools = new GUI_tools_class(this);
		this.GUI_preview = new GUI_preview_class(this);
		this.GUI_colors = new GUI_colors_class(this);
		this.GUI_swatches = new GUI_swatches_class(this);
		this.GUI_layers = new GUI_layers_class(this);
		this.GUI_vectors = new GUI_vectors_class(this);
		this.GUI_information = new GUI_information_class(this);
		this.GUI_details = new GUI_details_class(this);
		this.GUI_adjustments = new GUI_adjustments_class(this);
		this.GUI_properties = new GUI_properties_class(this);
		this.GUI_timeline = new GUI_timeline_class();
		this.GUI_menu = new GUI_menu_class();
		this.Tools_translate = new Tools_translate_class();
		this.Tools_settings = new Tools_settings_class();
		this.modules = {};
	}

	init() {
		this.load_modules();
		this.load_default_values();
		this.render_main_gui();
		this.init_service_worker();
	}

	load_modules() {
		var _this = this;
		var modules_context = require.context("./../modules/", true, /\.js$/);
		modules_context.keys().forEach(function (key) {
			if (key.indexOf('Base' + '/') < 0) {
				var moduleKey = key.replace('./', '').replace('.js', '');
				var classObj = modules_context(key);
				try {
					if (typeof classObj.default === 'function') {
						_this.modules[moduleKey] = new classObj.default();
					} else if (classObj.default) {
						_this.modules[moduleKey] = classObj.default;
					}
				} catch (err) {
					console.error('[Base_gui] Error initializing module ' + moduleKey + ':', err);
				}
			}
		});
	}

	load_default_values() {
		//transparency - default to showing checkerboard
		var transparency_cookie = this.Helper.getCookie('transparency_grid');
		if (transparency_cookie === null) {
			var legacy_cookie = this.Helper.getCookie('transparency');
			if (legacy_cookie === '0' || legacy_cookie === 0) {
				this.Helper.setCookie('transparency', 1);
				this.Helper.setCookie('transparency_grid', 1);
			}
			config.TRANSPARENCY = true;
		} else if (transparency_cookie && transparency_cookie !== '0') {
			config.TRANSPARENCY = true;
		} else {
			config.TRANSPARENCY = false;
		}
		
		//transparency_type
		var transparency_type = this.Helper.getCookie('transparency_type');
		if (transparency_type === null) {
			//default
			config.TRANSPARENCY_TYPE = 'squares';
		}
		if (transparency_type) {
			config.TRANSPARENCY_TYPE = transparency_type;
		}

		//snap
		var snap_cookie = this.Helper.getCookie('snap');
		if (snap_cookie === null) {
			//default
			config.SNAP = true;
		}
		else{
			config.SNAP = Boolean(snap_cookie);
		}

		//guides
		var guides_cookie = this.Helper.getCookie('guides');
		if (guides_cookie === null) {
			//default
			config.guides_enabled = true;
		}
		else{
			config.guides_enabled = Boolean(guides_cookie);
		}

		// panel visibility defaults
		const panelDefaults = {
			preview: 0,
			details: 0,
			colors: 1,
			adjustments: 1,
			layers: 1
		};

		const panelSelectors = {
			preview: '.sidebar_right .preview.block',
			details: '.sidebar_right .details.block',
			colors: '.sidebar_right .colors.block',
			adjustments: '.sidebar_right .adjustments.block',
			layers: '.sidebar_right .layers.block'
		};

		for (const [panel, defaultState] of Object.entries(panelDefaults)) {
			let saved = this.Helper.getCookie('panel_visible_' + panel);
			if (panel === 'preview' && saved == null) {
				saved = this.Helper.getCookie('preview_panel');
			}
			const isVisible = saved != null ? parseInt(saved, 10) === 1 : defaultState === 1;
			const el = document.querySelector(panelSelectors[panel]);
			if (el) {
				if (isVisible) {
					el.classList.remove('hidden');
				} else {
					el.classList.add('hidden');
				}
			}
		}
	}

	render_main_gui() {
		this.autodetect_dimensions();

		this.change_theme();
		this.prepare_canvas();
		this.GUI_tools.render_main_tools();
		this.GUI_preview.render_main_preview();
		this.GUI_colors.render_main_colors();
		this.GUI_swatches.render_main_swatches();
		this.GUI_layers.render_main_layers();
		this.GUI_vectors.render_main_vectors();
		this.GUI_information.render_main_information();
		this.GUI_details.render_main_details();
		this.GUI_adjustments.render_main_adjustments();
		this.GUI_properties.render_main_properties();
		this.GUI_timeline.init_dom();
		this.GUI_menu.render_main();
		this.init_panel_tabs();
		this.load_saved_changes();
		this.init_sidebar_panel_resizers();

		this.set_events();
		this.load_translations();
	}

	init_service_worker() {
		if (!('serviceWorker' in navigator))
			return;
		var is_local = location.hostname === 'localhost' || location.hostname === '127.0.0.1';
		if (location.protocol !== 'https:' && !is_local)
			return;
		if (is_local && !new URLSearchParams(location.search).has('serviceWorker'))
			return;
		navigator.serviceWorker.register('./service-worker.js', { updateViaCache: 'none' }).catch(function (error) {
			console.warn('Service worker registration failed:', error);
		});
	}

	set_events() {
		var _this = this;

		//menu events
		this.GUI_menu.on('select_target', (target, object) => {
			var parts = target.split('.');
			var module = parts[0];
			var function_name = parts[1];
			var param = object.parameter ??= null;

			//call module
			if (this.modules[module] == undefined) {
				alertify.error('Modules class not found: ' + module);
				return;
			}
			if (this.modules[module][function_name] == undefined) {
				alertify.error('Module function not found. ' + module + '.' + function_name);
				return;
			}
			this.modules[module][function_name](param);
		});

		//registerToggleAbility
		var targets = document.querySelectorAll('.toggle');
		for (var i = 0; i < targets.length; i++) {
			if (targets[i].dataset.target == undefined)
				continue;
			targets[i].addEventListener('click', function (event) {
				// Tab buttons inside panel headers switch panes; don't collapse.
				if (event.target && event.target.closest && event.target.closest('.panel_tab_btn')) {
					return;
				}
				this.classList.toggle('toggled');
				var target = document.getElementById(this.dataset.target);
				if (!target) return;
				target.classList.toggle('hidden');
				//save
				if (target.classList.contains('hidden') == false)
					_this.Helper.setCookie(this.dataset.target, 1);
				else
					_this.Helper.setCookie(this.dataset.target, 0);
				_this.sync_sidebar_panel_layout();
			});
		}

		document.getElementById('left_mobile_menu_button').addEventListener('click', function (event) {
			document.querySelector('.sidebar_left').classList.toggle('active');
		});
		document.getElementById('mobile_menu_button').addEventListener('click', function (event) {
			document.querySelector('.sidebar_right').classList.toggle('active');
		});
		window.addEventListener('resize', function (event) {
			//resize
			_this.prepare_canvas();
			config.need_render = true;
		}, false);
		this.check_canvas_offset();

		//confirmation on exit — only when a document is dirty
		var exit_confirm = this.Tools_settings.get_setting('exit_confirm');
		window.addEventListener('beforeunload', function (e) {
			if (!exit_confirm) return undefined;
			var dirty = false;
			if (app.Documents && typeof app.Documents.has_any_dirty === 'function') {
				dirty = app.Documents.has_any_dirty();
			} else if (app.Documents && app.Documents.documents) {
				dirty = app.Documents.documents.some(function (d) { return d && d.is_dirty; });
			}
			if (dirty) {
				e.preventDefault();
				e.returnValue = '';
			}
			return undefined;
		});

		document.getElementById('canvas_minipaint').addEventListener('contextmenu', function (e) {
			e.preventDefault();
		}, false);
	}

	init_panel_tabs() {
		// Event delegation on stable block containers so tab clicks survive
		// jquery.translate.js $this.html(...) recreating .trn descendants.
		const colorsBlock = document.querySelector('.sidebar_right .colors.block');
		if (colorsBlock && !colorsBlock.dataset.panelTabsDelegated) {
			colorsBlock.dataset.panelTabsDelegated = '1';
			colorsBlock.addEventListener('click', (e) => {
				const btn = e.target && e.target.closest
					? e.target.closest('#tab_btn_color, #tab_btn_swatches')
					: null;
				if (!btn || !colorsBlock.contains(btn)) return;
				e.preventDefault();
				e.stopPropagation();
				if (btn.id === 'tab_btn_swatches') {
					this.activate_colors_tab('swatches');
				} else {
					this.activate_colors_tab('color');
				}
			});
		}

		if (document.getElementById('tab_btn_color') && document.getElementById('tab_btn_swatches')) {
			let savedTab = 'color';
			try { savedTab = localStorage.getItem('vantage_active_color_tab') || 'color'; } catch (e) {}
			if (savedTab === 'swatches') {
				this.activate_colors_tab('swatches');
			}
		}

		this.init_adjustments_panel_tabs();
		this.init_layers_panel_tabs();
	}

	init_layers_panel_tabs() {
		const layersBlock = document.querySelector('.sidebar_right .layers.block');
		if (layersBlock && !layersBlock.dataset.panelTabsDelegated) {
			layersBlock.dataset.panelTabsDelegated = '1';
			layersBlock.addEventListener('click', (e) => {
				const btn = e.target && e.target.closest
					? e.target.closest('#tab_btn_layers, #tab_btn_vectors')
					: null;
				if (!btn || !layersBlock.contains(btn)) return;
				e.preventDefault();
				e.stopPropagation();
				if (btn.id === 'tab_btn_vectors') {
					this.activate_layers_tab('vectors');
				} else {
					this.activate_layers_tab('layers');
				}
			});
		}

		if (document.getElementById('tab_btn_layers') && document.getElementById('tab_btn_vectors')) {
			let savedTab = 'layers';
			try { savedTab = localStorage.getItem('vantage_active_layers_tab') || 'layers'; } catch (e) {}
			if (savedTab === 'vectors') {
				this.activate_layers_tab('vectors');
			}
		}
	}

	/**
	 * Switch between Layers / Vectors tabs in the shared sidebar block.
	 * @param {'layers'|'vectors'} tab
	 */
	activate_layers_tab(tab) {
		const tabLayers = document.getElementById('tab_btn_layers');
		const tabVectors = document.getElementById('tab_btn_vectors');
		const paneLayers = document.getElementById('layers_base');
		const paneVectors = document.getElementById('vectors_base');
		const wrapper = document.getElementById('toggle_layers_wrapper');
		const collapseHeader = document.querySelector('.layers.block h2.toggle');

		if (!tabLayers || !tabVectors || !paneLayers || !paneVectors) return;

		if (wrapper && wrapper.classList.contains('hidden')) {
			wrapper.classList.remove('hidden');
			if (collapseHeader) collapseHeader.classList.remove('toggled');
			this.Helper.setCookie('toggle_layers_wrapper', 1);
		}

		const block = document.querySelector('.sidebar_right .layers.block');
		if (block && block.classList.contains('hidden')) {
			block.classList.remove('hidden');
			this.Helper.setCookie('panel_visible_layers', 1);
		}

		if (tab === 'vectors') {
			tabLayers.classList.remove('active');
			tabVectors.classList.add('active');
			paneLayers.classList.add('hidden');
			paneVectors.classList.remove('hidden');
			if (this.GUI_vectors) {
				this.GUI_vectors.render_vectors();
			}
			try { localStorage.setItem('vantage_active_layers_tab', 'vectors'); } catch (e) {}
		} else {
			tabVectors.classList.remove('active');
			tabLayers.classList.add('active');
			paneVectors.classList.add('hidden');
			paneLayers.classList.remove('hidden');
			try { localStorage.setItem('vantage_active_layers_tab', 'layers'); } catch (e) {}
		}
	}

	/**
	 * Switch between Color / Swatches tabs in the shared sidebar block.
	 * @param {'color'|'swatches'} tab
	 */
	activate_colors_tab(tab) {
		const tabColor = document.getElementById('tab_btn_color');
		const tabSwatches = document.getElementById('tab_btn_swatches');
		const paneColor = document.getElementById('toggle_colors');
		const paneSwatches = document.getElementById('toggle_swatches');
		const wrapper = document.getElementById('toggle_colors_wrapper');
		const collapseHeader = document.querySelector('.colors.block h2.toggle');

		if (!tabColor || !tabSwatches || !paneColor || !paneSwatches) return;

		if (wrapper && wrapper.classList.contains('hidden')) {
			wrapper.classList.remove('hidden');
			if (collapseHeader) collapseHeader.classList.remove('toggled');
			this.Helper.setCookie('toggle_colors_wrapper', 1);
		}

		const block = document.querySelector('.sidebar_right .colors.block');
		if (block && block.classList.contains('hidden')) {
			block.classList.remove('hidden');
			this.Helper.setCookie('panel_visible_colors', 1);
		}

		if (tab === 'swatches') {
			tabColor.classList.remove('active');
			tabSwatches.classList.add('active');
			paneColor.classList.add('hidden');
			paneSwatches.classList.remove('hidden');
			try { localStorage.setItem('vantage_active_color_tab', 'swatches'); } catch (e) {}
		} else {
			tabSwatches.classList.remove('active');
			tabColor.classList.add('active');
			paneSwatches.classList.add('hidden');
			paneColor.classList.remove('hidden');
			try { localStorage.setItem('vantage_active_color_tab', 'color'); } catch (e) {}
		}
	}

	init_adjustments_panel_tabs() {
		const adjBlock = document.getElementById('adjustments_base')
			|| document.querySelector('.sidebar_right .adjustments.block');
		if (!adjBlock) return;

		if (!adjBlock.dataset.panelTabsDelegated) {
			adjBlock.dataset.panelTabsDelegated = '1';
			adjBlock.addEventListener('click', (e) => {
				const btn = e.target && e.target.closest
					? e.target.closest('#tab_btn_adjustments, #tab_btn_properties')
					: null;
				if (!btn || !adjBlock.contains(btn)) return;
				e.preventDefault();
				e.stopPropagation();
				// fromUser: keep Adjustments sticky vs programmatic Properties focus
				if (btn.id === 'tab_btn_properties') {
					this.activate_adjustments_tab('properties', { fromUser: true });
				} else {
					this.activate_adjustments_tab('adjustments', { fromUser: true });
				}
			});
		}

		if (!document.getElementById('tab_btn_adjustments')
			|| !document.getElementById('tab_btn_properties')) {
			return;
		}

		let savedTab = 'adjustments';
		try { savedTab = localStorage.getItem('vantage_active_adj_tab') || 'adjustments'; } catch (e) {}
		if (savedTab === 'properties') {
			this.activate_adjustments_tab('properties');
		}
	}

	/**
	 * Switch between Adjustments / Properties tabs in the shared sidebar block.
	 * @param {'adjustments'|'properties'} tab
	 * @param {{fromUser?: boolean}} [options]
	 *   fromUser: true when the user clicked a tab. Selecting/creating an
	 *   adjustment still focuses Properties via show_for_layer (programmatic).
	 *   A user click on Adjustments sets a sticky preference so an immediate
	 *   _sync_properties_panel / show_for_layer for the *same* layer does not
	 *   yank the tab back to Properties.
	 */
	activate_adjustments_tab(tab, options = {}) {
		const fromUser = !!(options && options.fromUser);
		if (fromUser) {
			this._adj_tab_user_sticky = (tab === 'adjustments');
		} else if (tab === 'properties') {
			// Programmatic Properties focus (select/create adjustment, Window menu)
			this._adj_tab_user_sticky = false;
		}

		const tabAdj = document.getElementById('tab_btn_adjustments');
		const tabProps = document.getElementById('tab_btn_properties');
		const paneAdj = document.getElementById('toggle_adjustments');
		const paneProps = document.getElementById('toggle_properties');
		const wrapper = document.getElementById('toggle_adjustments_wrapper');
		const collapseHeader = document.querySelector('.adjustments.block h2.toggle');

		if (!tabAdj || !tabProps || !paneAdj || !paneProps) return;

		if (wrapper && wrapper.classList.contains('hidden')) {
			wrapper.classList.remove('hidden');
			if (collapseHeader) collapseHeader.classList.remove('toggled');
			this.Helper.setCookie('toggle_adjustments_wrapper', 1);
		}

		// Ensure the Adjustments block itself is visible
		const block = document.querySelector('.sidebar_right .adjustments.block');
		if (block && block.classList.contains('hidden')) {
			block.classList.remove('hidden');
			this.Helper.setCookie('panel_visible_adjustments', 1);
		}

		if (tab === 'properties') {
			tabAdj.classList.remove('active');
			tabProps.classList.add('active');
			paneAdj.classList.add('hidden');
			paneProps.classList.remove('hidden');
			try { localStorage.setItem('vantage_active_adj_tab', 'properties'); } catch (e) {}
			// Force rebuild so Type controls appear when opening with text selected
			if (this.GUI_properties) {
				this.GUI_properties.bound_layer_id = null;
				if (typeof this.GUI_properties.render_properties === 'function') {
					this.GUI_properties.render_properties(true);
				}
			}
		} else {
			tabProps.classList.remove('active');
			tabAdj.classList.add('active');
			paneProps.classList.add('hidden');
			paneAdj.classList.remove('hidden');
			try { localStorage.setItem('vantage_active_adj_tab', 'adjustments'); } catch (e) {}
		}
	}

	check_canvas_offset() {
		//calc canvas position offset
		var bodyRect = document.body.getBoundingClientRect();
		var canvas_dom = document.getElementById('canvas_minipaint');
		if (!canvas_dom) return;
		var canvas_el = canvas_dom.getBoundingClientRect();
		this.canvas_offset.x = canvas_el.left + (canvas_dom.clientLeft || 0) - bodyRect.left;
		this.canvas_offset.y = canvas_el.top + (canvas_dom.clientTop || 0) - bodyRect.top;
	}

	prepare_canvas() {
		var canvas = document.getElementById('canvas_minipaint');
		var ctx = canvas.getContext("2d");

		var wrapper = document.getElementById('main_wrapper');
		var page_w = wrapper.clientWidth;
		var page_h = wrapper.clientHeight;

		var w = Math.min(Math.ceil(config.WIDTH * config.ZOOM), page_w);
		var h = Math.min(Math.ceil(config.HEIGHT * config.ZOOM), page_h);

		canvas.width = w;
		canvas.height = h;

		config.visible_width = w;
		config.visible_height = h;

		if(config.ZOOM >= 1) {
			ctx.imageSmoothingEnabled = false;
		}
		else{
			ctx.imageSmoothingEnabled = true;
		}

		this.render_canvas_background('canvas_minipaint');

		//change wrapper dimensions
		document.getElementById('canvas_wrapper').style.width = w + 'px';
		document.getElementById('canvas_wrapper').style.height = h + 'px';

		//size the transform-controls overlay so handles can draw past the
		//document edge. The canvas has a 1px border, so the overlay origin is
		//offset to keep its drawing aligned with the main canvas content.
		var margin = config.TRANSFORM_MARGIN;
		var overlay = document.getElementById('canvas_overlay');
		if (overlay != null) {
			overlay.width = w + margin * 2;
			overlay.height = h + margin * 2;
			overlay.style.width = (w + margin * 2) + 'px';
			overlay.style.height = (h + margin * 2) + 'px';
			overlay.style.left = (1 - margin) + 'px';
			overlay.style.top = (1 - margin) + 'px';
		}

		var canvas_guides = document.getElementById('canvas_guides');
		if (canvas_guides != null) {
			canvas_guides.width = page_w;
			canvas_guides.height = page_h;
		}

		// Notify renderer of document dimensions (for WebGL offscreen canvas)
		if (this.Base_layers && this.Base_layers.active_renderer) {
			this.Base_layers.active_renderer.on_document_resize(config.WIDTH, config.HEIGHT);
		}

		this.check_canvas_offset();
	}

	load_saved_changes() {
		var targets = document.querySelectorAll('.toggle');
		for (var i = 0; i < targets.length; i++) {
			if (targets[i].dataset.target == undefined)
				continue;

			var target = document.getElementById(targets[i].dataset.target);
			if (!target) continue;
			var saved = this.Helper.getCookie(targets[i].dataset.target);
			var should_hide = (saved === 0);
			if (should_hide) {
				targets[i].classList.add('toggled');
				target.classList.add('hidden');
			} else {
				targets[i].classList.remove('toggled');
				target.classList.remove('hidden');
			}
		}
		this.sync_sidebar_panel_layout();
	}

	/**
	 * Keep `.panel_collapsed` classes and draggable `.panel_splitter` handles
	 * in sync with visible/collapsed blocks inside `.sidebar_right`.
	 */
	sync_sidebar_panel_layout() {
		const sidebar = document.querySelector('.sidebar_right');
		if (!sidebar) return;

		const stack = sidebar.querySelector('.sidebar_right_main_col') || sidebar;
		const allBlocks = Array.from(sidebar.querySelectorAll('.block'));
		for (const block of allBlocks) {
			const toggle = block.querySelector(':scope > .toggle[data-target]');
			const body = toggle ? document.getElementById(toggle.dataset.target) : null;
			const isCollapsed = !!(body && body.classList.contains('hidden'));
			block.classList.toggle('panel_collapsed', isCollapsed);
		}

		const children = Array.from(stack.children);
		for (let i = 0; i < children.length; i++) {
			const el = children[i];
			if (!el.classList.contains('panel_splitter')) continue;
			const above = this._find_adjacent_resizable_block(el, -1);
			const below = this._find_adjacent_resizable_block(el, 1);
			el.classList.toggle('hidden', !(above && below));
		}
	}

	_find_adjacent_resizable_block(splitter, dir) {
		let cur = dir < 0 ? splitter.previousElementSibling : splitter.nextElementSibling;
		while (cur) {
			if (cur.classList.contains('block') && !cur.classList.contains('hidden') && !cur.classList.contains('panel_collapsed')) {
				return cur;
			}
			cur = dir < 0 ? cur.previousElementSibling : cur.nextElementSibling;
		}
		return null;
	}

	/**
	 * Insert Photoshop-style draggable horizontal splitters between right-sidebar
	 * panel blocks so each panel can be resized and scrolled independently.
	 */
	init_sidebar_panel_resizers() {
		const sidebar = document.querySelector('.sidebar_right');
		if (!sidebar || sidebar.dataset.resizersInitialized === '1') return;
		sidebar.dataset.resizersInitialized = '1';

		const blocks = Array.from(sidebar.children).filter((el) => el.classList.contains('block'));
		for (let i = 1; i < blocks.length; i++) {
			const splitter = document.createElement('div');
			splitter.className = 'panel_splitter';
			splitter.setAttribute('role', 'separator');
			splitter.setAttribute('aria-orientation', 'horizontal');
			splitter.title = 'Drag to resize panel (double-click to reset)';
			sidebar.insertBefore(splitter, blocks[i]);

			splitter.addEventListener('dblclick', () => {
				const stack = splitter.parentElement || sidebar;
				const allBlocks = Array.from(stack.children).filter((el) => el.classList.contains('block'));
				for (const b of allBlocks) {
					b.style.flex = '';
					b.style.height = '';
				}
			});

			splitter.addEventListener('pointerdown', (e) => {
				if (e.button !== 0) return;
				const topBlock = this._find_adjacent_resizable_block(splitter, -1);
				const bottomBlock = this._find_adjacent_resizable_block(splitter, 1);
				if (!topBlock || !bottomBlock) return;

				e.preventDefault();
				const startY = e.clientY;
				const startTopH = topBlock.getBoundingClientRect().height;
				const startBottomH = bottomBlock.getBoundingClientRect().height;

				// Freeze all currently expanded blocks in this column to their live heights
				// so only the two adjacent panels move during the drag.
				const stack = splitter.parentElement || sidebar;
				const expanded = Array.from(stack.children).filter(
					(el) => el.classList.contains('block') && !el.classList.contains('hidden') && !el.classList.contains('panel_collapsed')
				);
				const lastExpanded = expanded[expanded.length - 1];
				for (const b of expanded) {
					if (b !== topBlock && b !== bottomBlock) {
						const h = Math.round(b.getBoundingClientRect().height);
						b.style.flex = (b === lastExpanded) ? `1 1 ${h}px` : `0 0 ${h}px`;
					}
				}

				splitter.classList.add('dragging');
				document.body.classList.add('resizing_panels');
				if (typeof splitter.setPointerCapture === 'function') {
					try { splitter.setPointerCapture(e.pointerId); } catch (_) { /* ignore */ }
				}

				const onMove = (ev) => {
					const minTop = parseInt(getComputedStyle(topBlock).minHeight, 10) || DEFAULT_MIN_PANEL_HEIGHT;
					const minBottom = parseInt(getComputedStyle(bottomBlock).minHeight, 10) || DEFAULT_MIN_PANEL_HEIGHT;
					const next = compute_split_heights(startTopH, startBottomH, ev.clientY - startY, minTop, minBottom);
					topBlock.style.flex = `0 0 ${next.topHeight}px`;
					bottomBlock.style.flex = (bottomBlock === lastExpanded)
						? `1 1 ${next.bottomHeight}px`
						: `0 0 ${next.bottomHeight}px`;
				};

				const onUp = (ev) => {
					splitter.classList.remove('dragging');
					document.body.classList.remove('resizing_panels');
					window.removeEventListener('pointermove', onMove);
					window.removeEventListener('pointerup', onUp);
					window.removeEventListener('pointercancel', onUp);
					if (typeof splitter.releasePointerCapture === 'function') {
						try { splitter.releasePointerCapture(ev.pointerId); } catch (_) { /* ignore */ }
					}
				};

				window.addEventListener('pointermove', onMove);
				window.addEventListener('pointerup', onUp);
				window.addEventListener('pointercancel', onUp);
			});
		}

		// Keep splitters synced if Window menu shows/hides panels dynamically.
		if (typeof MutationObserver === 'function') {
			let syncing = false;
			const observer = new MutationObserver(() => {
				if (syncing) return;
				syncing = true;
				try {
					this.sync_sidebar_panel_layout();
				} finally {
					syncing = false;
				}
			});
			for (const b of blocks) {
				observer.observe(b, { attributes: true, attributeFilter: ['class'] });
			}
		}

		this.init_layers_panel_dock_drag();

		// Restore saved Layers dock mode ('left' full-height column vs 'stacked').
		if (this.Helper.getCookie('layers_panel_dock') === 'left') {
			this.set_layers_dock_mode('left', { silent: true });
		}

		this.sync_sidebar_panel_layout();
	}

	/**
	 * Dock the Layers panel either as its own full-height column to the left of
	 * the other right-sidebar panels ('left'), or stacked inside the main column ('stacked').
	 */
	set_layers_dock_mode(mode, options = {}) {
		const sidebar = document.querySelector('.sidebar_right');
		if (!sidebar) return;
		const layersBlock = sidebar.querySelector('.block.layers');
		if (!layersBlock) return;

		const wantLeft = mode === 'left';
		const isLeft = sidebar.classList.contains('layers_docked_left');
		if (wantLeft === isLeft) return;

		if (wantLeft) {
			const layersCol = document.createElement('div');
			layersCol.className = 'sidebar_right_layers_col';
			const mainCol = document.createElement('div');
			mainCol.className = 'sidebar_right_main_col';

			const children = Array.from(sidebar.children);
			for (const child of children) {
				if (child === layersBlock) {
					layersCol.appendChild(child);
				} else {
					mainCol.appendChild(child);
				}
			}

			// Ensure Layers is expanded when docked as a full-height column.
			const wrapper = document.getElementById('toggle_layers_wrapper');
			if (wrapper && wrapper.classList.contains('hidden')) {
				wrapper.classList.remove('hidden');
				const hdr = layersBlock.querySelector(':scope > .toggle');
				if (hdr) hdr.classList.remove('toggled');
				this.Helper.setCookie('toggle_layers_wrapper', 1);
			}
			layersBlock.style.flex = '';
			layersBlock.style.height = '';

			sidebar.appendChild(layersCol);
			sidebar.appendChild(mainCol);
			sidebar.classList.add('layers_docked_left');
		} else {
			const layersCol = sidebar.querySelector('.sidebar_right_layers_col');
			const mainCol = sidebar.querySelector('.sidebar_right_main_col');
			if (mainCol) {
				while (mainCol.firstChild) {
					sidebar.appendChild(mainCol.firstChild);
				}
				mainCol.remove();
			}
			if (layersCol) {
				while (layersCol.firstChild) {
					sidebar.appendChild(layersCol.firstChild);
				}
				layersCol.remove();
			}
			layersBlock.style.flex = '';
			layersBlock.style.height = '';
			sidebar.classList.remove('layers_docked_left');
		}

		const header = layersBlock.querySelector(':scope > .panel_tabs_header');
		if (header) {
			header.title = wantLeft
				? 'Drag right to dock Layers back into the main column'
				: 'Drag left to dock Layers as a full-height column';
		}

		if (!options.silent) {
			this.Helper.setCookie('layers_panel_dock', wantLeft ? 'left' : 'stacked');
		}
		this.sync_sidebar_panel_layout();
		if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
			window.dispatchEvent(new Event('resize'));
		}
	}

	/**
	 * Enable dragging the Layers panel header left to dock it as a full-height
	 * column (and dragging right to dock it back into the main column).
	 */
	init_layers_panel_dock_drag() {
		const sidebar = document.querySelector('.sidebar_right');
		if (!sidebar) return;
		const layersBlock = sidebar.querySelector('.block.layers');
		const header = layersBlock && layersBlock.querySelector(':scope > .panel_tabs_header');
		if (!header || header.dataset.dockDragInitialized === '1') return;
		header.dataset.dockDragInitialized = '1';
		header.title = 'Drag left to dock Layers as a full-height column';

		let suppressNextClick = false;
		header.addEventListener('click', (e) => {
			if (suppressNextClick) {
				suppressNextClick = false;
				e.preventDefault();
				e.stopImmediatePropagation();
			}
		}, true);

		header.addEventListener('pointerdown', (e) => {
			if (e.button !== 0) return;
			const startX = e.clientX;
			const startY = e.clientY;
			let dragging = false;
			let ghost = null;
			let pendingTarget = null;

			const clearIndicators = () => {
				sidebar.classList.remove('dock_drop_left');
				const mainCol = sidebar.querySelector('.sidebar_right_main_col');
				if (mainCol) mainCol.classList.remove('dock_drop_stack');
			};

			const onMove = (ev) => {
				const dist = Math.hypot(ev.clientX - startX, ev.clientY - startY);
				if (!dragging) {
					if (dist < 8) return;
					dragging = true;
					suppressNextClick = true;
					ghost = document.createElement('div');
					ghost.className = 'panel_dock_ghost';
					ghost.textContent = 'Layers';
					document.body.appendChild(ghost);
				}

				if (ghost) {
					ghost.style.left = (ev.clientX + 12) + 'px';
					ghost.style.top = (ev.clientY - 12) + 'px';
				}

				const currentMode = sidebar.classList.contains('layers_docked_left') ? 'left' : 'stacked';
				const mainCol = sidebar.querySelector('.sidebar_right_main_col');
				const sidebarRect = sidebar.getBoundingClientRect();
				const mainColRect = mainCol ? mainCol.getBoundingClientRect() : null;
				pendingTarget = resolve_layers_dock_drop(currentMode, ev.clientX, sidebarRect, mainColRect);

				clearIndicators();
				if (pendingTarget === 'left') {
					sidebar.classList.add('dock_drop_left');
				} else if (pendingTarget === 'stacked' && mainCol) {
					mainCol.classList.add('dock_drop_stack');
				}
			};

			const onUp = () => {
				window.removeEventListener('pointermove', onMove);
				window.removeEventListener('pointerup', onUp);
				window.removeEventListener('pointercancel', onUp);
				clearIndicators();
				if (ghost && ghost.parentNode) ghost.parentNode.removeChild(ghost);
				ghost = null;

				if (dragging) {
					if (pendingTarget === 'left' || pendingTarget === 'stacked') {
						this.set_layers_dock_mode(pendingTarget);
					}
					// Clear click suppression after the current click turn completes.
					setTimeout(() => { suppressNextClick = false; }, 0);
				}
			};

			window.addEventListener('pointermove', onMove);
			window.addEventListener('pointerup', onUp);
			window.addEventListener('pointercancel', onUp);
		});
	}

	load_translations() {
		var lang = this.Helper.getCookie('language');
		
		//load from params
		var params = this.Helper.get_url_parameters();
		if(params.lang != undefined){
			lang = params.lang.replace(/([^a-z]+)/gi, '');
		}
		
		if (lang != null && lang != config.LANG) {
			config.LANG = lang.replace(/([^a-z]+)/gi, '');
			this.Tools_translate.translate(config.LANG);
		}
	}

	autodetect_dimensions() {
		var wrapper = document.getElementById('main_wrapper');
		var page_w = wrapper.clientWidth;
		var page_h = wrapper.clientHeight;
		// The initial document uses workspace pixels at 100%, not a preset.
		// Presets remain explicit choices in the New Document dialog.
		config.WIDTH = Math.max(1, Math.floor(page_w - 64));
		config.HEIGHT = Math.max(1, Math.floor(page_h - 64));
		config.ZOOM = 1;
	}

	render_canvas_background(canvas_id, gap) {
		if (gap == undefined)
			gap = 10;

		var target = document.getElementById(canvas_id + '_background');

		if (config.TRANSPARENCY == false) {
			target.className = 'transparent-grid white';
			return false;
		}
		else{
			target.className = 'transparent-grid ' + config.TRANSPARENCY_TYPE;
		}
		target.style.backgroundSize = (gap * 2) + 'px auto';
	}

	draw_grid(ctx) {
		if (this.grid == false)
			return;

		var gap_x = this.grid_size[0];
		var gap_y = this.grid_size[1];

		var width = config.WIDTH;
		var height = config.HEIGHT;

		//size
		if (gap_x != undefined && gap_y != undefined)
			this.grid_size = [gap_x, gap_y];
		else {
			gap_x = this.grid_size[0];
			gap_y = this.grid_size[1];
		}
		gap_x = parseInt(gap_x);
		gap_y = parseInt(gap_y);
		ctx.lineWidth = 1;
		ctx.beginPath();
		if (gap_x < 2)
			gap_x = 2;
		if (gap_y < 2)
			gap_y = 2;
		for (var i = gap_x; i < width; i = i + gap_x) {
			if (gap_x == 0)
				break;
			if (i % (gap_x * 5) == 0) {
				//main lines
				ctx.strokeStyle = '#222222';
			}
			else {
				//small lines
				ctx.strokeStyle = '#bbbbbb';
			}
			ctx.beginPath();
			ctx.moveTo(0.5 + i, 0);
			ctx.lineTo(0.5 + i, height);
			ctx.stroke();
		}
		for (var i = gap_y; i < height; i = i + gap_y) {
			if (gap_y == 0)
				break;
			if (i % (gap_y * 5) == 0) {
				//main lines
				ctx.strokeStyle = '#222222';
			}
			else {
				//small lines
				ctx.strokeStyle = '#bbbbbb';
			}
			ctx.beginPath();
			ctx.moveTo(0, 0.5 + i);
			ctx.lineTo(width, 0.5 + i);
			ctx.stroke();
		}
	}

	draw_guides(active_drag_guide = null) {
		var canvas_guides = document.getElementById('canvas_guides');
		if (canvas_guides == null) {
			return;
		}
		var main_wrapper = document.getElementById('main_wrapper');
		if (main_wrapper == null) {
			return;
		}

		var w = main_wrapper.clientWidth;
		var h = main_wrapper.clientHeight;
		if (canvas_guides.width !== w || canvas_guides.height !== h) {
			canvas_guides.width = w;
			canvas_guides.height = h;
		}

		var ctx = canvas_guides.getContext('2d');
		ctx.clearRect(0, 0, w, h);

		if (config.guides_enabled == false && active_drag_guide == null) {
			return;
		}

		var canvas_minipaint = document.getElementById('canvas_minipaint');
		if (!canvas_minipaint) return;
		var canvas_rect = canvas_minipaint.getBoundingClientRect();
		var main_rect = main_wrapper.getBoundingClientRect();
		var offset_x = canvas_rect.left + (canvas_minipaint.clientLeft || 0) - main_rect.left;
		var offset_y = canvas_rect.top + (canvas_minipaint.clientTop || 0) - main_rect.top;

		var thick_guides = this.Tools_settings.get_setting('thick_guides');
		var lineWidth = thick_guides ? 3 : 1;

		var guides_to_draw = [];
		if (config.guides_enabled != false && Array.isArray(config.guides)) {
			for (var i = 0; i < config.guides.length; i++) {
				var guide = config.guides[i];
				if (!guide) continue;
				if (active_drag_guide && active_drag_guide.index === i) continue;
				if (guide.x === 0 && guide.y === null) continue;
				if (guide.y === 0 && guide.x === null) continue;
				guides_to_draw.push({ guide: guide, active: false });
			}
		}

		if (active_drag_guide) {
			guides_to_draw.push({ guide: active_drag_guide, active: true });
		}

		for (var item of guides_to_draw) {
			var guide = item.guide;
			var isActive = item.active;

			ctx.lineWidth = lineWidth;
			ctx.strokeStyle = '#4dffff';

			if (guide.y === null && guide.x !== null) {
				// Vertical guide
				var screen_pt = zoomView.toScreen({ x: guide.x, y: 0 });
				var sx = Math.round(offset_x + screen_pt.x) + (lineWidth % 2 === 1 ? 0.5 : 0);

				ctx.beginPath();
				ctx.moveTo(sx, 0);
				ctx.lineTo(sx, h);
				ctx.stroke();

				// Position badge for active dragged guide
				if (isActive) {
					var units = this.Tools_settings.get_setting('default_units');
					var resolution = this.Tools_settings.get_setting('resolution');
					var userVal = this.Helper.get_user_unit(guide.x, units, resolution);
					var text = (units === 'inches' ? this.Helper.number_format(userVal, 2) : Math.round(userVal)) + (units === 'pixels' ? 'px' : ' ' + units);
					this.draw_guide_badge(ctx, sx + 5, 30, text);
				}
			} else if (guide.x === null && guide.y !== null) {
				// Horizontal guide
				var screen_pt = zoomView.toScreen({ x: 0, y: guide.y });
				var sy = Math.round(offset_y + screen_pt.y) + (lineWidth % 2 === 1 ? 0.5 : 0);

				ctx.beginPath();
				ctx.moveTo(0, sy);
				ctx.lineTo(w, sy);
				ctx.stroke();

				// Position badge for active dragged guide
				if (isActive) {
					var units = this.Tools_settings.get_setting('default_units');
					var resolution = this.Tools_settings.get_setting('resolution');
					var userVal = this.Helper.get_user_unit(guide.y, units, resolution);
					var text = (units === 'inches' ? this.Helper.number_format(userVal, 2) : Math.round(userVal)) + (units === 'pixels' ? 'px' : ' ' + units);
					this.draw_guide_badge(ctx, 30, sy - 8, text);
				}
			}
		}
	}

	draw_guide_badge(ctx, x, y, text) {
		ctx.font = '11px sans-serif';
		var metrics = ctx.measureText(text);
		var padding = 4;
		var bw = metrics.width + padding * 2;
		var bh = 18;

		ctx.fillStyle = 'rgba(0, 0, 0, 0.8)';
		ctx.fillRect(x, y - bh + padding, bw, bh);
		ctx.strokeStyle = '#4dffff';
		ctx.lineWidth = 1;
		ctx.strokeRect(x, y - bh + padding, bw, bh);

		ctx.fillStyle = '#ffffff';
		ctx.fillText(text, x + padding, y - bh + padding + 12);
	}
	
	/**
	 * change draw area size
	 * 
	 * @param {int} width
	 * @param {int} height
	 */
	set_size(width, height) {
		config.WIDTH = parseInt(width);
		config.HEIGHT = parseInt(height);
		this.prepare_canvas();
	}
	
	/**
	 * 
	 * @returns {object} keys: width, height
	 */
	get_visible_area_size() {
		var wrapper = document.getElementById('main_wrapper');
		var page_w = wrapper.clientWidth;
		var page_h = wrapper.clientHeight;
		
		//find visible size in pixels, but make sure its correct even if image smaller then screen
		var w = Math.min(Math.ceil(config.WIDTH * config.ZOOM), Math.ceil(page_w / config.ZOOM));
		var h = Math.min(Math.ceil(config.HEIGHT * config.ZOOM), Math.ceil(page_h / config.ZOOM));
		
		return {
			width: w,
			height: h,
		};
	}

	/**
	 * change theme or set automatically from cookie if possible
	 * 
	 * @param {string} theme_name
	 */
	change_theme(theme_name = null){
		if(theme_name == null){
			//auto detect
			var theme_cookie = this.Helper.getCookie('theme');
			if (theme_cookie) {
				theme_name = theme_cookie;
			}
			else {
				theme_name = this.Tools_settings.get_setting('theme');
			}
		}

		for(var i in config.themes){
			document.querySelector('body').classList.remove('theme-' + config.themes[i]);
		}
		document.querySelector('body').classList.add('theme-' + theme_name);
	}

	get_language() {
		return config.LANG;
	}

	get_color() {
		return config.COLOR;
	}

	get_alpha() {
		return config.ALPHA;
	}

	get_zoom() {
		return config.ZOOM;
	}

	get_transparency_support() {
		return config.TRANSPARENCY;
	}

	get_active_tool() {
		return config.TOOL;
	}

}

export default Base_gui_class;

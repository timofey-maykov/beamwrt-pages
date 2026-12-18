'use strict';
const factories={"vantage.backdrop": function(){
const baseclass=load("baseclass");
'use strict';
'require baseclass';

/* The network path's backdrop: one canvas behind the nodes and wires, in
   the style the viewer picked under Customize. The two styles are the
   login page's (luci-theme-vantage login.js), here driven by the live
   uplink rate:
     grid    packets on the tile's dot grid: downloads enter from the
             gateway's side and run right, uploads come back, now and then
             a packet steps a row up or down; how many and how fast
             follows the rate
     stars   a starfield streaming out of this device's node, faster with
             more traffic
     none    the dot grid alone
   It draws over the path's height only (not under the numbers below),
   20 frames a second while the traffic is light and up to 30 as it
   grows (it is the frames, not the drawing, that cost), and stops
   while another window has the focus (as the login page does), the
   tab is hidden, or the tile is scrolled out of view or folded. With
   reduced motion it draws one still frame. No libraries; the pure
   parts are exported for tests. */

var STYLES = [ 'grid', 'stars', 'none' ];
/* app.css .vt-hero::before: tiles of 18 units, a dot at 1. The scene
   counts in the stylesheet's units (opts.unit says how many pixels one
   takes: the dashboard's layout.unit): the measurements are divided by
   it and the canvas draws that much larger, so the lattice stays on the
   stylesheet's dots at any text size */
var GRID = 18, DOT = 1;

function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }

/* bit/s -> 0 (10 kbit/s or less) .. 1 (1 Gbit/s or more), one fifth per
   decade */
function level(bps) {
	return bps > 1e4 ? clamp(Math.log(bps / 1e4) / Math.LN10 / 5, 0, 1) : 0;
}

/* the share of packets going right (downloads), kept between a sixth and
   nine tenths so either direction stays visible; 0.7 before any rate */
function downShare(down, up) {
	var d = +down || 0, u = +up || 0;
	return d + u > 0 ? clamp(d / (d + u), 0.16, 0.9) : 0.7;
}

/* packets in a w x h area at a level: a couple when idle, about one per
   14,000 px² at the top (six to 36) */
function packetCount(w, h, lvl) {
	var top = clamp(Math.round(w * h / 14000), 6, 36);
	return Math.round(2 + (top - 2) * clamp(lvl, 0, 1));
}

/* px per second along the grid */
function packetSpeed(lvl) { return 45 + 175 * clamp(lvl, 0, 1); }

/* depth per second of the starfield */
function starSpeed(lvl) { return 0.03 + 0.32 * clamp(lvl, 0, 1); }

/* ms between frames: 50 (20 a second) up to 100 kbit/s, where a packet
   moves a few px a frame, down to 33 (30 a second) from 10 Mbit/s */
function frameMs(lvl) { return Math.round(50 - 17 * clamp((lvl - .2) / .4, 0, 1)); }

/* ---------------------------------------------------------------- grid */

function packets(env) {
	var SHADES = 5, ALPHA = [ .6, .36, .2, .1, .04 ];
	var DIRS = [ [ 1, 0 ], [ 0, 1 ], [ -1, 0 ], [ 0, -1 ] ];
	var list = [];

	/* lattice lines inside the band: x = DOT + GRID * i */
	function line(v) { return DOT + GRID * v; }
	function firstIn(lo) { return Math.ceil((lo - DOT) / GRID); }
	function lastIn(hi) { return Math.floor((hi - DOT) / GRID); }

	function spawn(p, anywhere) {
		var b = env.box, r0 = firstIn(b.t + 4), r1 = lastIn(b.b - 4), c0 = firstIn(0), c1 = lastIn(env.w);
		if (r1 < r0) r1 = r0;
		var main = Math.random() < env.share ? 0 : 2;
		var row = r0 + Math.floor(Math.random() * (r1 - r0 + 1));
		var col = anywhere ? c0 + Math.floor(Math.random() * (c1 - c0 + 1)) : main === 0 ? c0 - 2 : c1 + 2;
		p.main = main; p.d = main; p.x = line(col); p.y = line(row); p.pts = [ [ p.x, p.y ] ];
		p.v = env.speed * (0.7 + Math.random() * 0.6);
		p.len = clamp(p.v * 0.45, 28, 120);
		p.next = GRID; p.retire = false;
		return p;
	}

	/* drops the corners behind the end of the trail; returns its tail */
	function trim(p) {
		var left = p.len, hx = p.x, hy = p.y;
		for (var k = p.pts.length - 1; k >= 0; k--) {
			var q = p.pts[k], seg = Math.abs(hx - q[0]) + Math.abs(hy - q[1]);
			if (seg >= left) {
				if (k > 0) p.pts.splice(0, k);
				return [ hx + (q[0] - hx) * left / (seg || 1), hy + (q[1] - hy) * left / (seg || 1) ];
			}
			left -= seg; hx = q[0]; hy = q[1];
		}
		return [ hx, hy ];
	}

	/* at a crossing: off the main line now and then, back onto it soon;
	   never out of the band */
	function turn(p) {
		var b = env.box;
		if (p.d === 0 || p.d === 2) {
			if (Math.random() < 0.16) {
				var d = Math.random() < 0.5 ? 1 : 3, ny = p.y + DIRS[d][1] * GRID;
				if (ny < b.t + 4 || ny > b.b - 4) d = 4 - d;
				p.pts.push([ p.x, p.y ]); p.d = d;
			}
		}
		else {
			var ny2 = p.y + DIRS[p.d][1] * GRID;
			if (Math.random() < 0.55 || ny2 < b.t + 4 || ny2 > b.b - 4) { p.pts.push([ p.x, p.y ]); p.d = p.main; }
		}
	}

	return {
		/* the count follows the level: new packets enter at an edge,
		   extra ones finish their run; a finishing one is called back
		   before a new one is made, so the list never outgrows the
		   largest count, also while nothing moves */
		resize: function(initial) {
			var n = env.count, live = 0, i;
			list.forEach(function(p) { if (!p.retire) live++; });
			if (initial) { list.length = 0; live = 0; }
			for (i = 0; i < list.length && live > n; i++) if (!list[i].retire) { list[i].retire = true; live--; }
			for (i = 0; i < list.length && live < n; i++) if (list[i].retire) { list[i].retire = false; live++; }
			while (live < n) { list.push(spawn({}, !!initial)); live++; }
		},
		step: function(dt) {
			var b = env.box, m = 3 * GRID;
			for (var i = 0; i < list.length; i++) {
				var p = list[i], go = p.v * dt;
				while (go > 0) {
					var s = Math.min(go, p.next);
					p.x += DIRS[p.d][0] * s; p.y += DIRS[p.d][1] * s; p.next -= s; go -= s;
					if (p.next <= 0) { p.next = GRID; turn(p); }
				}
				var tail = trim(p);
				if ((p.x < -m || p.x > env.w + m) && (tail[0] < -m || tail[0] > env.w + m)) {
					if (p.retire) { list.splice(i, 1); i--; }
					else spawn(p, false);
				}
				/* a band that shrank under a packet */
				else if (p.y < b.t - GRID || p.y > b.b + GRID) spawn(p, false);
			}
		},
		draw: function(ctx) {
			var shade = [], heads = new Path2D(), glow = new Path2D();
			for (var k = 0; k < SHADES; k++) shade.push(new Path2D());
			for (var i = 0; i < list.length; i++) {
				var p = list[i], hx = p.x, hy = p.y, run = 0, piece = p.len / SHADES;
				for (var j = p.pts.length - 1, n = 0; j >= 0 && n < SHADES; j--) {
					var q = p.pts[j], seg = Math.abs(hx - q[0]) + Math.abs(hy - q[1]), at = 0;
					while (at < seg && n < SHADES) {
						var take = Math.min(seg - at, piece * (n + 1) - run), t0 = at / (seg || 1), t1 = (at + take) / (seg || 1);
						shade[n].moveTo(hx + (q[0] - hx) * t0, hy + (q[1] - hy) * t0);
						shade[n].lineTo(hx + (q[0] - hx) * t1, hy + (q[1] - hy) * t1);
						at += take; run += take;
						if (run >= piece * (n + 1) - .01) n++;
					}
					hx = q[0]; hy = q[1];
				}
				heads.rect(p.x - 1.25, p.y - 1.25, 2.5, 2.5);
				glow.rect(p.x - 3.5, p.y - 3.5, 7, 7);
			}
			ctx.strokeStyle = ctx.fillStyle = env.colour;
			ctx.lineWidth = 1.25;
			for (var s = 0; s < SHADES; s++) { ctx.globalAlpha = ALPHA[s]; ctx.stroke(shade[s]); }
			ctx.globalAlpha = .12; ctx.fill(glow);
			ctx.globalAlpha = .8; ctx.fill(heads);
			ctx.globalAlpha = 1;
		},
		size: function() { return list.length; },
		/* for tests */
		items: function() { return list; }
	};
}

/* --------------------------------------------------------------- stars */

function starfield(env) {
	var TRAIL = .1, WIDTH = [ .8, 1, 1.3 ], ALPHA = [ .2, .32, .45 ];
	/* it starts fast and settles to the rate's speed, as on the login page */
	var list = [], speed = 0.45, f = 1;

	function place(s, z) {
		var a = Math.random() * 2 * Math.PI, r = .03 + Math.sqrt(Math.random()) * .97;
		s.x = Math.cos(a) * r; s.y = Math.sin(a) * r; s.z = z; s.c = Math.random() < .25 ? 1 : 0;
		return s;
	}

	return {
		resize: function() {
			f = Math.max(env.w, env.box.b - env.box.t) * .12;
			var n = clamp(Math.round(env.w * (env.box.b - env.box.t) / 7000), 24, 160);
			while (list.length < n) list.push(place({}, .05 + Math.random() * .95));
			list.length = n;
		},
		step: function(dt) {
			speed += (env.speed - speed) * Math.min(1, dt * 1.5);
			var o = env.origin, b = env.box;
			for (var i = 0; i < list.length; i++) {
				var s = list[i];
				s.z -= speed * dt;
				var px = o.x + s.x * f / s.z, py = o.y + s.y * f / s.z;
				if (s.z <= .02 || px < -20 || px > env.w + 20 || py < b.t - 20 || py > b.b + 20) place(s, .8 + Math.random() * .2);
			}
		},
		draw: function(ctx) {
			var o = env.origin, paths = [ new Path2D(), new Path2D(), new Path2D(), new Path2D(), new Path2D(), new Path2D() ];
			for (var i = 0; i < list.length; i++) {
				var s = list[i], z0 = Math.min(1, s.z + speed * TRAIL + .004);
				var p = paths[(s.z > .5 ? 0 : s.z > .2 ? 1 : 2) * 2 + s.c];
				p.moveTo(o.x + s.x * f / z0, o.y + s.y * f / z0);
				p.lineTo(o.x + s.x * f / s.z, o.y + s.y * f / s.z);
			}
			ctx.lineCap = 'round';
			for (var k = 0; k < 6; k++) {
				ctx.globalAlpha = ALPHA[k >> 1];
				ctx.lineWidth = WIDTH[k >> 1];
				ctx.strokeStyle = (k & 1) ? env.colour : env.muted;
				ctx.stroke(paths[k]);
			}
			ctx.globalAlpha = 1;
		},
		size: function() { return list.length; },
		/* for tests */
		items: function() { return list; }
	};
}

/* ---------------------------------------------------------- the canvas */

/* host: the tile (the canvas covers its padding box, as the dot grid);
   band: the element whose height it draws over; style: one of STYLES.
   opts.external: no frame loop of its own; the caller's clock asks for
   each frame with frame(t) and takes the rate from period(), so the
   backdrop, the flow dots and the pulses share one frame (overview.js
   tickMotion). opts.unfocused: asked whether it goes on moving while
   another window has the focus. opts.unit: the pixels a unit of the
   stylesheet takes (one, without it) */
function mount(host, band, style, opts) {
	var external = !!(opts && opts.external), live = false;
	var unfocused = opts && typeof opts.unfocused === 'function' ? opts.unfocused : function() { return false; };
	var unitPx = opts && typeof opts.unit === 'function' ? opts.unit : function() { return 1; };
	var cv = document.createElement('canvas'), ctx = cv.getContext && cv.getContext('2d');
	var env = { w: 0, h: 0, box: { t: 0, b: 0 }, origin: { x: 0, y: 0 }, count: 2, speed: packetSpeed(0), share: 0.7, frame: frameMs(0), colour: '#7a9a3a', muted: '#8a9099' };
	var down = null, up = null, originEl = null;
	var scene = null, cur = 'none', raf = 0, timer = 0, last = 0, dpr = 1, unit = 1, inView = true, hidden = false, still = false, paused = false, mq = null;
	var focused = typeof document.hasFocus === 'function' ? document.hasFocus() : true;
	var ro = null, io = null, onMq = null, stillRated = false, mo = null, scheme = null, onScheme = null, stale = false, coloured = false;

	cv.className = 'vt-backdrop';
	cv.setAttribute('aria-hidden', 'true');
	if (!ctx || typeof Path2D !== 'function') return { style: function() {}, update: function() {}, stop: function() {}, canvas: null, frame: function() { return false; }, wants: function() { return false; }, period: function() { return 50; } };
	host.insertBefore(cv, host.firstChild);

	if (window.matchMedia) {
		mq = window.matchMedia('(prefers-reduced-motion: reduce)');
		still = !!mq.matches;
		onMq = function() { still = !!mq.matches; run(); paint(); };
		if (mq.addEventListener) mq.addEventListener('change', onMq);
	}

	/* a colour token of the app (set on .vt-app, often a color-mix())
	   as the canvas takes it: the computed colour of the canvas element,
	   kept only when the context parses it */
	function token(name, fallback) {
		var v = '';
		try { cv.style.color = 'var(' + name + ')'; v = getComputedStyle(cv).color; } catch (e) { v = ''; }
		if (!v || !cv.isConnected) return fallback;
		ctx.fillStyle = '#010203';
		ctx.fillStyle = v;
		return ctx.fillStyle !== '#010203' ? v : fallback;
	}

	/* read once the canvas is in the page (mounted before, it has none),
	   then again on a theme switch only */
	function colours() {
		env.colour = token('--vt-accent-line', env.colour);
		env.muted = token('--vt-text-3', env.muted);
		coloured = !!cv.isConnected;
	}

	function measure() {
		var hr = host.getBoundingClientRect(), br = band.getBoundingClientRect();
		var ox = hr.left + host.clientLeft, oy = hr.top + host.clientTop;
		unit = unitPx() || 1;
		env.w = host.clientWidth / unit; env.h = host.clientHeight / unit;
		var held = !!(host.classList && host.classList.contains('vt-held') && br.bottom > br.top);
		env.box = { t: Math.max(0, (br.top - oy) / unit), b: held ? env.h : Math.min(env.h, (br.bottom - oy) / unit) };
		if (originEl) {
			var r = originEl.getBoundingClientRect();
			env.origin = { x: (r.left + r.width / 2 - ox) / unit, y: (r.top + r.height / 2 - oy) / unit };
		}
		else env.origin = { x: env.w / 2, y: (env.box.t + env.box.b) / 2 };
	}

	function load() {
		var lvl = level((+down || 0) + (+up || 0));
		env.count = packetCount(env.w, env.box.b - env.box.t, lvl);
		env.speed = cur === 'stars' ? starSpeed(lvl) : packetSpeed(lvl);
		env.share = downShare(down, up);
		env.frame = frameMs(lvl);
	}

	function usable() { return cur !== 'none' && env.w > 40 && env.box.b - env.box.t > 40; }

	/* the scene to the size and level: built across the band the first
	   time it has room and run for a moment, so the trails are there;
	   adjusted after that. A still frame is built once more when the
	   first rate is in, and then left alone. */
	function fit(initial) {
		if (!scene || !usable()) return;
		var rated = down != null || up != null;
		if (initial || !scene.size() || (still && rated && !stillRated)) {
			stillRated = still && rated;
			scene.resize(true);
			for (var i = 0; i < 12; i++) scene.step(.05);
		}
		else if (!still) scene.resize(false);
	}

	/* a poll's rate and geometry: read with the frame drawn, not between
	   the poll's own DOM writes, where the read would make the browser lay
	   the page out an extra time */
	function refit() {
		stale = false;
		measure();
		load();
		fit(false);
		if (still) paint();
	}

	function size(initial) {
		stale = false;
		measure();
		dpr = Math.min(window.devicePixelRatio || 1, 1.5);
		cv.width = Math.round(env.w * unit * dpr); cv.height = Math.round(env.h * unit * dpr);
		cv.style.width = env.w * unit + 'px'; cv.style.height = env.h * unit + 'px';
		load();
		fit(initial);
		paint();
	}

	function paint() {
		ctx.setTransform(dpr * unit, 0, 0, dpr * unit, 0, 0);
		ctx.clearRect(0, 0, env.w, env.h);
		if (!scene || !usable()) return;
		ctx.save();
		ctx.beginPath(); ctx.rect(0, env.box.t, env.w, env.box.b - env.box.t); ctx.clip();
		scene.draw(ctx);
		ctx.restore();
	}

	/* one frame, then a wait: the browser is asked only for the frames
	   that are drawn (not one per display refresh), and they stay on its
	   frame clock; the clock starts when the loop does */
	function tick(t) {
		raf = 0;
		if (!running()) return;
		if (stale) refit();
		scene.step(clamp((t - last) / 1000, 0, .1));
		last = t;
		paint();
		/* the wait ends a little early, the browser's next frame is the one */
		timer = setTimeout(again, Math.max(0, env.frame - 12));
	}
	function again() { timer = 0; if (running() && !raf) raf = requestAnimationFrame(tick); }

	function running() { return !!scene && !still && !paused && !hidden && (focused || unfocused()) && inView && usable(); }
	function halt() {
		if (raf) cancelAnimationFrame(raf);
		if (timer) clearTimeout(timer);
		raf = timer = 0;
	}
	function run() {
		/* on the caller's clock: only whether the next frame(t) draws */
		if (external) { var on = running(); if (on && !live) last = performance.now(); live = on; return; }
		if (running()) { if (!raf && !timer) { last = performance.now(); raf = requestAnimationFrame(tick); } }
		else halt();
	}
	/* one frame at the caller's time t (external); false when there is
	   nothing to draw, so the caller's clock can rest */
	function frame(t) {
		if (!running()) { live = false; return false; }
		if (!live) { live = true; last = t; }
		if (stale) refit();
		scene.step(clamp((t - last) / 1000, 0, .1));
		last = t;
		paint();
		return true;
	}

	function setStyle(s) {
		s = STYLES.indexOf(s) >= 0 ? s : 'grid';
		if (s === cur && scene) return;
		cur = s;
		scene = s === 'grid' ? packets(env) : s === 'stars' ? starfield(env) : null;
		cv.hidden = !scene;
		colours();
		size(true);
		run();
	}

	if (typeof ResizeObserver === 'function') {
		ro = new ResizeObserver(function() { size(false); run(); });
		ro.observe(host);
		ro.observe(band);
	}
	if (typeof IntersectionObserver === 'function') {
		io = new IntersectionObserver(function(es) { inView = es.some(function(e) { return e.isIntersecting; }); run(); });
		io.observe(host);
	}
	/* a theme switch (the theme's data-darkmode / data-theme, or the
	   system's scheme): the new colours at once, not at the next poll */
	onScheme = function() { colours(); if (!running()) paint(); };
	if (typeof MutationObserver === 'function') {
		mo = new MutationObserver(onScheme);
		mo.observe(document.documentElement, { attributes: true, attributeFilter: [ 'data-darkmode', 'data-theme' ] });
	}
	if (window.matchMedia) {
		scheme = window.matchMedia('(prefers-color-scheme: dark)');
		if (scheme.addEventListener) scheme.addEventListener('change', onScheme);
	}
	var onVis = function() { hidden = !!document.hidden; run(); };
	document.addEventListener('visibilitychange', onVis);
	/* another window has the focus: the last frame stays (unless opts.unfocused says on) */
	var onBlur = function() { focused = false; run(); }, onFocus = function() { focused = true; run(); };
	window.addEventListener('blur', onBlur);
	window.addEventListener('focus', onFocus);

	setStyle(style);

	return {
		canvas: cv,
		style: setStyle,
		/* each poll: the uplink's rate (bit/s each way) and the node the
		   stars stream from; the colours follow a theme switch */
		/* (the colours follow a theme switch, onScheme) */
		update: function(o) {
			o = o || {};
			down = o.down; up = o.up;
			if (o.origin !== undefined) originEl = o.origin;
			stale = true;
			if (!coloured) colours();
			/* a still frame: at the next frame, after the poll's own DOM
			   writes (measuring here would lay the page out an extra
			   time); nothing to draw (none, folded, out of view): nothing
			   read, the resize observer measures */
			if (still && scene && !raf) raf = requestAnimationFrame(function() { raf = 0; if (still && scene && stale) refit(); });
			run();
		},
		running: running,
		/* external: draw one frame now; whether the next one is wanted;
		   ms between frames at the current rate */
		frame: frame,
		wants: running,
		period: function() { return env.frame; },
		/* the page's refresh is paused: the last frame stays */
		pause: function(on) { paused = !!on; run(); },
		stop: function() {
			halt(); scene = null;
			if (ro) ro.disconnect();
			if (io) io.disconnect();
			document.removeEventListener('visibilitychange', onVis);
			window.removeEventListener('blur', onBlur);
			window.removeEventListener('focus', onFocus);
			if (mq && onMq && mq.removeEventListener) mq.removeEventListener('change', onMq);
			if (scheme && scheme.removeEventListener) scheme.removeEventListener('change', onScheme);
			if (mo) mo.disconnect();
			if (cv.parentNode) cv.parentNode.removeChild(cv);
		}
	};
}

return baseclass.extend({
	STYLES: STYLES,
	GRID: GRID,
	DOT: DOT,
	level: level,
	downShare: downShare,
	packetCount: packetCount,
	packetSpeed: packetSpeed,
	starSpeed: starSpeed,
	frameMs: frameMs,
	packets: packets,
	starfield: starfield,
	mount: mount
});

},
"vantage.chart": function(){
const baseclass=load("baseclass");
const dom=load("dom");
const fmt=load("vantage.fmt");
const series=load("vantage.series");
const kit=load("vantage.kit");
'use strict';
'require baseclass';
'require dom';
'require vantage.fmt as fmt';
'require vantage.series as series';
'require vantage.kit as kit';

/* Throughput small-multiples chart: shared time axis (built once per span and
   fitted on layout/unfold/font load), SVG curves and interactive crosshair. */

var POLL_S = kit.POLL_S;
var WINDOW_MS = kit.WINDOW_MS;
var icon = kit.icon;
var svgRoot = kit.svgRoot;
var svgPath = kit.svgPath;
var fadeFill = kit.fadeFill;
var dirKey = kit.dirKey;
var dirArrow = kit.dirArrow;
var pos = kit.pos;
var txt = kit.txt;
var lineKey = kit.lineKey;
var gapMs = kit.gapMs;
var rateUnit = kit.rateUnit;
var bitsLabel = kit.bitsLabel;
var spanAgo = kit.spanAgo;
var spanShort = kit.spanShort;

var METHODS = {
	/* ------------------------------------------------------------ chart */

	buildChart: function() {
		var self = this, el = this.el;
		el.chartSub = E('span', { 'class': 'vt-chart-sub vt-tn' });
		el.chartRows = E('div', { 'class': 'vt-mults' });
		el.chartCursor = E('div', { 'class': 'vt-cursor', 'hidden': 'hidden' });
		el.chartTip = E('div', { 'class': 'vt-tip', 'hidden': 'hidden' });
		el.chartOver = E('div', { 'class': 'vt-mult-over', 'aria-hidden': 'true' }, [ el.chartCursor, el.chartTip ]);
		el.chartX = E('div', { 'class': 'vt-mult-x', 'aria-hidden': 'true' });
		var plot = E('div', { 'class': 'vt-mult-wrap', 'tabindex': '0', 'role': 'group',
			'aria-label': _('Throughput per link; arrow keys read the values over time') }, [ el.chartRows, el.chartOver, el.chartX ]);
		plot.addEventListener('pointermove', function(ev) { self.chartPointer(ev); });
		plot.addEventListener('pointerleave', function() { if (!self.ui.hover || self.ui.hover.x != null) self.chartHide(); });
		plot.addEventListener('keydown', function(ev) { self.chartKey(ev); });
		plot.addEventListener('blur', function() { self.chartHide(); });
		el.plot = plot;
		el.chartLive = E('p', { 'class': 'vt-sr', 'aria-live': 'polite' });
		return this.foldable('chart', E('section', { 'class': 'vt-tile vt-chart', 'aria-label': _('Throughput', 'vantage') }, [
			E('header', { 'class': 'vt-tile-head' }, [
				E('h3', { 'class': 'vt-tile-title' }, [ icon('pulse'), E('span', {}, [ _('Throughput', 'vantage') ]), el.chartSub ]),
				E('div', { 'class': 'vt-tile-extra' }, [
					E('span', { 'class': 'vt-legend vt-dir-legend' }, [
						E('span', { 'class': 'vt-legend-item' }, [ dirKey('dn'), E('span', {}, [ _('Download') ]) ]),
						E('span', { 'class': 'vt-legend-item' }, [ dirKey('up'), E('span', {}, [ _('Upload') ]) ])
					]),
					this.foldButton('chart', _('Show or hide the throughput chart'))
				])
			]),
			plot,
			el.chartLive
		]));
	},

	/* one small multiple per link: the uplink, the other lines to the
	   internet, then each radio, each with
	   its own y scale (a busy uplink would flatten an idle radio), on a
	   shared time axis and crosshair. Download (towards the clients) and
	   upload each keep their direction's colour; how they share the plot
	   is the viewer's chart style (series.chartGeom). Columns of a
	   history point [ t, rx, tx ]: the uplink receives what clients
	   download, a radio sends it. */
	chartSeries: function() {
		var m = this.m;
		var list = [ { key: m.uplink ? lineKey(m.uplink) : 'uplink', label: m.uplink ? _('Uplink %s').format(m.uplink.dev) : _('Uplink', 'vantage'), dn: 1, up: 2 } ];
		this.extraLines().forEach(function(x) { list.push({ key: lineKey(x), label: _('Uplink %s').format(x.dev), dn: 1, up: 2 }); });
		m.radios.forEach(function(r) { list.push({ key: r.id, label: _('%s radio').format(r.bandLabel), dn: 2, up: 1 }); });
		return list;
	},

	paintChart: function() {
		if (this.hiddenChart) return;
		var el = this.el, net = this.st.hist.net, W = 600, H = 100, now = Date.now(), style = this.chartStyle;
		var list = this.chartSeries();
		/* sample times follow the device's clock (model.sampleClock) and
		   can run ahead of the browser's: the axis ends at the newest one */
		list.forEach(function(s) { var h = net[s.key]; if (h && h.length) now = Math.max(now, h[h.length - 1][0]); });

		/* always the full five minutes: while history collects, the lines
		   start part way across and the minute labels stay where they are
		   (a span that grew with the history moved them every poll, #71) */
		var dm = series.domain(list.map(function(s) { return net[s.key]; }), now, WINDOW_MS, WINDOW_MS);
		/* history keeps only samples newer than the window, so its oldest is
		   up to one poll short of five minutes: allow two polls, or the
		   subtitle flips to "collecting" with a full history */
		dm.full = dm.age >= WINDOW_MS - POLL_S * 2000;
		var ticks = [];
		for (var k = 1; k * 60000 < dm.span - 20000; k++) ticks.push(k);
		var rows = [], samples = 0;
		this.chartMeta = { t0: dm.t0, t1: dm.t1, rows: rows };

		dom.content(el.chartRows, list.map(function(s) {
			var d = (net[s.key] || []).filter(function(p) { return p[0] >= dm.t0 - POLL_S * 1000; });
			var sd = series.stats(d, s.dn, dm.t0), su = series.stats(d, s.up, dm.t0);
			var last = d.length ? d[d.length - 1] : null, fresh = !!(last && now - last[0] < POLL_S * 3000);
			var g = series.chartGeom(style, sd.peak, su.peak, rateUnit()), pk = fmt.rateParts(sd.peak, su.peak);
			samples = Math.max(samples, sd.n);

			var svg = svgRoot('vt-mult-svg', '0 0 ' + W + ' ' + H);
			svg.setAttribute('preserveAspectRatio', 'none');
			/* lines keep half a unit inside the box, or the edge ones get cut */
			var yAt = function(f) { return Math.max(0.5, Math.min(H - 0.5, f * H)).toFixed(1); };
			svg.appendChild(svgPath(g.grid.map(function(f) { return 'M0 ' + yAt(f) + 'H' + W; }).join(''), 'vt-chart-grid'));
			ticks.forEach(function(k) {
				var x = (1 - k * 60000 / dm.span) * W;
				svg.appendChild(svgPath('M' + x.toFixed(1) + ' 0V' + H, 'vt-chart-vgrid'));
			});
			var segD = series.trace(d, s.dn, dm.t0, dm.t1, W, H, gapMs(), g.dn.frac);
			var segU = series.trace(d, s.up, dm.t0, dm.t1, W, H, gapMs(), g.up.frac);
			[ [ segD, g.dn, '' ], [ segU, g.up, ' vt-dir-up' ] ].forEach(function(h) {
				var area = svgPath(series.curveArea(h[0], h[1].base * H), 'vt-series-area' + h[2]);
				area.setAttribute('fill', fadeFill(svg, h[1].flip, h[2].trim()));
				svg.appendChild(area);
				svg.appendChild(svgPath(series.curvePath(h[0]), 'vt-series-line' + h[2]));
			});
			svg.appendChild(svgPath(g.axis.map(function(f) { return 'M0 ' + yAt(f) + 'H' + W; }).join(''), 'vt-chart-mid'));

			function tailDot(segs, cls) {
				var tail = segs.length ? segs[segs.length - 1] : null, pt = tail && tail[tail.length - 1];
				return pt && fresh ? pos(E('span', { 'class': 'vt-sk-dot' + cls }), pt[0] / W * 100, pt[1] / H * 100) : '';
			}
			function scaleLabel(l) {
				var lab = E('span', { 'class': 'vt-mult-max vt-tn' + (l.below ? ' vt-mult-max-below' : '') },
					(l.dir ? [ dirArrow(l.dir), ' ' ] : []).concat([ bitsLabel(l.v) ]));
				lab.style.top = (l.at * 100).toFixed(1) + '%';
				return lab;
			}
			/* stretches without samples, so a gap reads as missing data */
			function gapBand(gp) {
				var b = E('span', { 'class': 'vt-mult-gap' }, gp[1] - gp[0] > .12 ? [ E('span', {}, [ _('no data', 'vantage') ]) ] : []);
				b.style.left = (gp[0] * 100).toFixed(2) + '%';
				b.style.width = ((gp[1] - gp[0]) * 100).toFixed(2) + '%';
				return b;
			}
			var dotD = E('span', { 'class': 'vt-mult-dot', 'hidden': 'hidden' }), dotU = E('span', { 'class': 'vt-mult-dot vt-dir-up', 'hidden': 'hidden' });
			rows.push({ s: s, d: d, g: g, dotD: dotD, dotU: dotU });
			return E('div', { 'class': 'vt-mult' }, [
				E('div', { 'class': 'vt-mult-head' }, [
					E('span', { 'class': 'vt-mult-name' }, [ s.label ]),
					E('span', { 'class': 'vt-mult-now', 'title': _('Download') }, [ dirKey('dn'),
						E('b', { 'class': 'vt-tn' }, [ dirArrow('dn'), ' ', fresh && sd.now != null ? fmt.bits(last[s.dn]) : fmt.DASH ]) ]),
					E('span', { 'class': 'vt-mult-now vt-mult-now-up', 'title': _('Upload') }, [ dirKey('up'),
						E('b', { 'class': 'vt-tn' }, [ dirArrow('up'), ' ', fresh && su.now != null ? fmt.bits(last[s.up]) : fmt.DASH ]) ]),
					E('span', { 'class': 'vt-mult-stats vt-tn' }, sd.n > 1 ? [
						/* each direction its own item, so they wrap in the narrow readout column */
						/* the shared unit on both, so a wrapped line keeps its own */
						E('span', {}, [ _('peak', 'vantage'), ' ', E('b', {}, [ dirArrow('dn'), ' ' + pk.dn ]), pk.unit ? ' ' + pk.unit : '' ]),
						E('span', {}, [ E('b', {}, [ dirArrow('up'), ' ' + pk.up ]), pk.unit ? ' ' + pk.unit : '' ])
					] : [ E('span', {}, [ _('measuring…') ]) ])
				]),
				E('div', { 'class': 'vt-mult-plot vt-chart-' + style }, [
					svg
				].concat(sd.n ? g.labels.map(scaleLabel) : [], series.gaps(d, dm.t0, dm.t1, gapMs()).map(gapBand), [
					sd.n < 2 ? E('span', { 'class': 'vt-sk-note' }, [ _('collecting…') ]) : '',
					tailDot(segD, ''),
					tailDot(segU, ' vt-dir-up'),
					dotD, dotU
				]))
			]);
		}));

		this.paintAxis(dm.span);

		var age = dm.age;
		txt(el.chartSub, dm.full ? _('last 5 min')
			: samples < 2 ? _('collecting · first samples') : _('collecting · %s of data').format(spanShort(age)));
		if (this.ui.hover) this.scheduleHover();
	},

	/* build the shared time axis once per span; fitAxis() measures it on
	   layout, unfold and font load so polls never read layout */
	paintAxis: function(span) {
		if (this.chartAxis && this.chartAxis.span === span) return;
		var ticks = [];
		for (var k = 1; k * 60000 < span - 20000; k++) ticks.push(k);
		/* minute ticks get a label unless it would collide with the ends */
		var x0 = E('span', { 'class': 'vt-mx vt-mx-0' }, [ spanAgo(span) ]), x1 = E('span', { 'class': 'vt-mx vt-mx-1' }, [ _('now', 'vantage') ]);
		var xs = ticks.filter(function(k) {
			var f = 1 - k * 60000 / span;
			return f > 0.2 && f < 0.85;
		}).map(function(k) {
			var l = E('span', { 'class': 'vt-mx vt-mx-t' + (k % 2 ? ' vt-mx-odd' : '') }, [ _('−%d min').format(k) ]);
			l.style.left = ((1 - k * 60000 / span) * 100).toFixed(2) + '%';
			return l;
		});
		dom.content(this.el.chartX, [ x0 ].concat(xs, [ x1 ]));
		this.chartAxis = { span: span, x0: x0, xs: xs, x1: x1 };
		if (this.lay) this.scheduleAxis();
	},

	scheduleAxis: function() {
		if (this.axisRaf || !this.chartAxis || !window.requestAnimationFrame) return;
		var self = this;
		this.axisRaf = window.requestAnimationFrame(function() { self.axisRaf = null; self.fitAxis(); });
	},

	fitAxis: function() {
		var a = this.chartAxis;
		if (!a || (this.folds && this.folds.chart)) return;
		this.fitTicks(a.x0, a.xs, a.x1);
	},

	scheduleHover: function() {
		if (this.hoverRaf || !this.ui.hover) return;
		if (!window.requestAnimationFrame) { this.chartShow(this.ui.hover); return; }
		var self = this;
		this.hoverRaf = window.requestAnimationFrame(function() {
			self.hoverRaf = null;
			if (self.ui.hover) self.chartShow(self.ui.hover);
		});
	},

	chartPointer: function(ev) {
		var r = this.el.chartOver.getBoundingClientRect();
		if (!this.chartMeta || !r.width || ev.clientX < r.left - 6) { this.chartHide(); return; }
		this.chartShow({ x: Math.max(0, Math.min(1, (ev.clientX - r.left) / r.width)) });
	},

	/* the longest series gives the sample times the crosshair snaps to */
	chartRef: function() {
		var ref = [];
		(this.chartMeta ? this.chartMeta.rows : []).forEach(function(r) { if (r.d.length > ref.length) ref = r.d; });
		return ref;
	},

	/* at: { x: 0..1 of the plot width } (pointer) or { t: sample time } (keys) */
	chartShow: function(at) {
		var meta = this.chartMeta, el = this.el;
		if (this.hoverRaf) { window.cancelAnimationFrame(this.hoverRaf); this.hoverRaf = null; }
		if (!meta) return;
		var ref = this.chartRef(), span = meta.t1 - meta.t0;
		var t = at.t != null ? at.t : meta.t0 + at.x * span;
		var i = series.nearest(ref, t);
		if (i < 0 || ref[i][0] < meta.t0 - 1000 || (at.x != null && Math.abs(ref[i][0] - t) > POLL_S * 2000)) { this.chartHide(); return; }
		var tp = ref[i][0], x = (tp - meta.t0) / span * 100;
		this.ui.hover = at.t != null ? { t: tp } : at;
		el.chartCursor.hidden = false;
		el.chartCursor.style.left = x.toFixed(2) + '%';
		var said = [];
		var tipRows = meta.rows.map(function(r) {
			var j = series.nearest(r.d, tp), p = (j >= 0 && Math.abs(r.d[j][0] - tp) < POLL_S * 1000) ? r.d[j] : null;
			var vd = p ? p[r.s.dn] : null, vu = p ? p[r.s.up] : null;
			r.dotD.hidden = vd == null;
			r.dotU.hidden = vu == null;
			if (vd != null) pos(r.dotD, x, r.g.dn.frac(vd) * 100);
			if (vu != null) pos(r.dotU, x, r.g.up.frac(vu) * 100);
			var bd = vd == null ? fmt.DASH : fmt.bits(vd), bu = vu == null ? fmt.DASH : fmt.bits(vu);
			said.push(r.s.label + ': ↓ ' + bd + ' ↑ ' + bu);
			return E('div', { 'class': 'vt-tip-link' }, [
				E('div', { 'class': 'vt-tip-label' }, [ r.s.label ]),
				E('div', { 'class': 'vt-tip-row' }, [ dirKey('dn'), E('span', {}, [ _('Download') ]), E('b', { 'class': 'vt-tn' }, [ bd ]) ]),
				E('div', { 'class': 'vt-tip-row' }, [ dirKey('up'), E('span', {}, [ _('Upload') ]), E('b', { 'class': 'vt-tn' }, [ bu ]) ])
			]);
		});
		dom.content(el.chartTip, [ E('div', { 'class': 'vt-tip-time vt-tn' }, [ new Date(tp).toLocaleTimeString(), E('span', {}, [ fmt.ago(Date.now() - tp) ]) ]) ].concat(tipRows));
		el.chartTip.hidden = false;
		/* beside the crosshair, on the side it fits; on a narrow chart it
		   may cover the readouts on the left but never leaves the tile */
		var ow = el.chartOver.clientWidth, tw = el.chartTip.offsetWidth, px = x / 100 * ow, gap = 12;
		var lx = px + gap + tw <= ow ? px + gap : px - gap - tw;
		lx = Math.max(-el.chartOver.offsetLeft, Math.min(ow - tw, lx));
		el.chartTip.style.left = lx.toFixed(0) + 'px';
		if (at.t != null) txt(el.chartLive, [ new Date(tp).toLocaleTimeString() ].concat(said).join('; '));
	},

	chartHide: function() {
		var el = this.el;
		if (this.hoverRaf) { window.cancelAnimationFrame(this.hoverRaf); this.hoverRaf = null; }
		this.ui.hover = null;
		el.chartCursor.hidden = true;
		el.chartTip.hidden = true;
		(this.chartMeta ? this.chartMeta.rows : []).forEach(function(r) { r.dotD.hidden = true; r.dotU.hidden = true; });
	},

	chartKey: function(ev) {
		var ref = this.chartRef(), meta = this.chartMeta;
		if (!ref.length || !meta) return;
		var cur = this.ui.hover && this.ui.hover.t != null ? series.nearest(ref, this.ui.hover.t) : -1, i = cur;
		if (ev.key === 'ArrowLeft') i = cur < 0 ? ref.length - 1 : Math.max(0, cur - 1);
		else if (ev.key === 'ArrowRight') i = cur < 0 ? ref.length - 1 : Math.min(ref.length - 1, cur + 1);
		else if (ev.key === 'Home') i = 0;
		else if (ev.key === 'End') i = ref.length - 1;
		else if (ev.key === 'Escape' && this.ui.hover) { ev.stopPropagation(); this.chartHide(); return; }
		else return;
		ev.preventDefault();
		while (i < ref.length - 1 && ref[i][0] < meta.t0) i++;
		this.chartShow({ t: ref[i][0] });
	},

	/* The time axis as laid out: a minute's label that runs into an end
	   label, or into the minute kept before it, is hidden; the ends stay.
	   The fractions it was picked by are for a chart of ordinary width in
	   English: a narrow chart, a longer word or larger text need the
	   measure. Labels the layout hides already have no width */
	fitTicks: function(first, ticks, last) {
		var box = function(n) { return n.getBoundingClientRect ? n.getBoundingClientRect() : null; };
		var a = box(first), z = box(last);
		if (!a || !z || (!a.width && !z.width)) return;
		var free = a.right + 4;
		var measured = ticks.map(function(n) { return { n: n, b: box(n) }; });
		measured.forEach(function(t) {
			if ((!t.b || !(t.b.width > 0)) && t.n.style.visibility) t.n.style.visibility = '';
		});
		measured
			.filter(function(t) { return t.b && t.b.width > 0; })
			.sort(function(p, q) { return p.b.left - q.b.left; })
			.forEach(function(t) {
				if (t.b.left < free || t.b.right > z.left - 4) t.n.style.visibility = 'hidden';
				else {
					if (t.n.style.visibility) t.n.style.visibility = '';
					free = t.b.right + 4;
				}
			});
	}
};

return baseclass.extend({
	methods: METHODS
});

},
"vantage.clients": function(){
const baseclass=load("baseclass");
const dom=load("dom");
const fmt=load("vantage.fmt");
const wifi=load("vantage.wifi");
const kit=load("vantage.kit");
'use strict';
'require baseclass';
'require dom';
'require vantage.fmt as fmt';
'require vantage.wifi as wifi';
'require vantage.kit as kit';

/* Clients tile: Wi-Fi, wired and offline tables, quick filters, sorting,
   network grouping and persistent keyed row handles mutated in place. */

var icon = kit.icon;
var svgRoot = kit.svgRoot;
var svgRect = kit.svgRect;
var txt = kit.txt;
var setClass = kit.setClass;
var setTitle = kit.setTitle;
var setOptTitle = kit.setOptTitle;
var setW = kit.setW;
var hueOf = kit.hueOf;
var madeName = kit.madeName;
var pill = kit.pill;
var apPill = kit.apPill;
var switchNote = kit.switchNote;
var tileHead = kit.tileHead;
var reducedMotion = kit.reducedMotion;
var readSorts = kit.readSorts;
var writeSorts = kit.writeSorts;

var METHODS = {
	/* the Clients tile on its wired list, on one port's hosts, a paired
	   access point's (its id) or all */
	showWired: function(port, ap) {
		this.ui.kind = 'wired';
		this.ui.chip = ap ? 'ap:' + ap : port ? 'port:' + port : 'all';
		this.visitClients();
	},

	/* a paired access point's branch: the Clients list on its stations,
	   else on the wired hosts behind it */
	showAp: function(id) {
		var wifiHere = ((this.m && this.m.clients) || []).some(function(c) { return c.ap && c.ap.id === id; });
		if (wifiHere) this.showClients('ap:' + id);
		else this.showWired(null, id);
	},

	/* the Clients tile on its Wi-Fi list, on one quick filter (weak signal) */
	showClients: function(chip) {
		this.ui.kind = 'wifi';
		this.ui.chip = chip;
		this.visitClients();
	},

	visitClients: function() {
		/* A path click may temporarily show the list. Never save the reveal. */
		if (this.hiddenClients && !this.editing) {
			this.revealClients = true;
			this.doLayout();
		}
		this.setFilter('');
		this.el.clients.scrollIntoView({ behavior: reducedMotion() ? 'auto' : 'smooth', block: 'start' });
	},

	/* ----------------------------------------------------------- clients */

	buildClients: function() {
		var self = this, el = this.el, ui = this.ui;
		el.filter = E('input', { 'type': 'text', 'class': 'vt-filter-input', 'placeholder': _('Filter by name, address, SSID…'),
			'aria-label': _('Filter clients'), 'autocomplete': 'off', 'spellcheck': 'false',
			'input': function(ev) { self.ui.filter = ev.target.value; self.pickClients(); } });
		el.filterClear = E('button', { 'type': 'button', 'class': 'vt-filter-clear', 'aria-label': _('Clear filter', 'vantage'), 'hidden': 'hidden',
			'click': function() { self.setFilter(''); el.filter.focus(); } }, [ icon('close') ]);
		/* the quick filters sit in a menu at the end of the search box; the
		   one in force shows as a tag in the box, so none is ever hidden */
		el.filterTag = E('button', { 'type': 'button', 'class': 'vt-ftag', 'hidden': 'hidden',
			'click': function(ev) { ev.preventDefault(); ui.chip = 'all'; self.pickClients(); el.filter.focus(); } });
		el.filterBtn = E('button', { 'type': 'button', 'class': 'vt-filter-btn', 'aria-haspopup': 'true', 'aria-expanded': 'false',
			'aria-label': _('Quick filters'), 'title': _('Quick filters'),
			'click': function(ev) { ev.preventDefault(); self.filterMenu(); } }, [ icon('filter') ]);
		el.filterMenu = E('div', { 'class': 'vt-fmenu', 'role': 'menu', 'aria-label': _('Quick filters'), 'hidden': 'hidden',
			'keydown': function(ev) { self.filterMenuKey(ev); } });
		/* Wi-Fi or wired clients, on a device that has both */
		el.kinds = E('div', { 'class': 'vt-kinds', 'role': 'group', 'aria-label': _('Kind of client'), 'hidden': 'hidden' });
		el.count = E('span', { 'class': 'vt-count vt-tn' });
		el.thead = E('thead');
		el.tbody = E('tbody');
		el.clientsEmpty = E('div', { 'class': 'vt-empty', 'hidden': 'hidden' });
		this.rowMap = new Map();
		this.rowHandle = new Map();
		el.clients = E('section', { 'class': 'vt-tile vt-clients', 'id': 'vt-clients', 'aria-label': _('Clients') }, [
			tileHead('users', _('Clients'), [ el.kinds, el.count ]),
			E('div', { 'class': 'vt-toolbar' }, [
				E('div', { 'class': 'vt-filter-wrap' }, [
					E('label', { 'class': 'vt-filter' }, [ icon('search'), el.filterTag, el.filter, E('kbd', { 'class': 'vt-key-hint' }, [ 'F' ]), el.filterClear, el.filterBtn ]),
					el.filterMenu
				])
			]),
			E('div', { 'class': 'vt-table-wrap' }, [ E('table', { 'class': 'vt-ctable' }, [ el.thead, el.tbody ]) ]),
			el.clientsEmpty
		]);
		document.addEventListener('click', function(ev) {
			if (!el.filterMenu.hidden && !el.filterMenu.contains(ev.target) && !el.filterBtn.contains(ev.target)) self.filterMenu(false);
		});
		return el.clients;
	},

	/* open (true), close (false) or toggle the quick filter menu */
	filterMenu: function(open) {
		var el = this.el;
		if (open == null) open = el.filterMenu.hidden;
		el.filterMenu.hidden = !open;
		el.filterBtn.setAttribute('aria-expanded', String(!!open));
		if (open) {
			var on = el.filterMenu.querySelector('[aria-checked="true"]') || el.filterMenu.querySelector('button');
			if (on) on.focus();
		}
	},

	filterMenuKey: function(ev) {
		var items = Array.prototype.slice.call(this.el.filterMenu.querySelectorAll('button')), n = items.length, i = items.indexOf(document.activeElement);
		if (ev.key === 'Escape') { ev.preventDefault(); ev.stopPropagation(); this.filterMenu(false); this.el.filterBtn.focus(); }
		else if ((ev.key === 'ArrowDown' || ev.key === 'ArrowUp') && n) {
			ev.preventDefault();
			if (i < 0) i = ev.key === 'ArrowDown' ? n - 1 : 0;
			items[(i + (ev.key === 'ArrowDown' ? 1 : n - 1)) % n].focus();
		}
		else if ((ev.key === 'Home' || ev.key === 'End') && n) { ev.preventDefault(); items[ev.key === 'Home' ? 0 : n - 1].focus(); }
		else if (ev.key === 'Tab') this.filterMenu(false);
	},

	setFilter: function(v) {
		this.ui.filter = v;
		this.el.filter.value = v;
		this.pickClients();
	},

	/* the viewer changed what the Clients tile lists (filter, quick
	   filter, Wi-Fi or wired): its new height at once. The hold that
	   keeps the page still is for polls, not for a pick */
	pickClients: function() {
		if (this.held) delete this.held.clients;
		this.paintClients();
		this.scheduleLayout();
	},

	/* A branch has an interface identity. Aggregate cards use the exact
	   SSID, while the text box still searches across fields. */
	filterSsid: function(ssid, band, node, ap) {
		this.ui.scope = { ssid: ssid, band: band, node: node, ap: ap };
		this.showClients('ssid');
	},

	inScope: function(c) {
		var s = this.ui.scope;
		if (!s || c.gone || typeof c.port === 'string') return false;
		if (s.ap) return !!c.ap && c.ap.id === s.ap && c.ap.node === s.node;
		return s.node ? !c.ap && c.ssidId === s.node : c.ssid === s.ssid;
	},

	sortValue: function(c, key) {
		var r = typeof c.port === 'string' ? this.listRate(c) : this.st.staRates[c.mac];
		switch (key) {
		case 'name': return String(c.name).toLowerCase();
		case 'signal': return c.signal == null ? -999 : c.signal;
		case 'ssid': return (c.ssid + ' ' + c.band).toLowerCase();
		case 'rate': return Math.max(c.tx && c.tx.rate || 0, c.rx && c.rx.rate || 0);
		case 'exp': return c.exp ? c.exp.score : -1;
		case 'time': return c.connected || 0;
		case 'link': return c.shared || !c.speed ? -1 : c.speed.mbps;
		case 'net': return ((c.network || c.bridge || '') + ' ' + (c.vlan == null ? '' : c.vlan)).toLowerCase();
		case 'seen': return c.seen == null ? Infinity : c.seen;
		default: return r ? r.rx + r.tx : -1;
		}
	},

	/* the network a client is on, for the list's groups (#178), as the
	   model gives it: a wired host's (else its bridge's) with its VLAN, as
	   its row shows them; a station's SSID's; for a paired access point's
	   clients and a station on a VLAN's interface (#164), the model's
	   guess from their address (groupNet), which only the groups use:
	   their rows show no network, as before. Without any, not known. key
	   orders the groups: the networks, then the rest */
	groupOf: function(c) {
		var wired = typeof c.port === 'string', net = (wired ? c.network || c.bridge : c.network) || c.groupNet, vlan = wired && c.vlan != null ? c.vlan : null;
		if (!net) return { key: '1', label: _('Network not known'), net: null, vlan: null };
		return { key: '0' + String(net).toLowerCase() + '\u0000' + (vlan == null ? '' : ('000' + vlan).slice(-4)), label: net, net: net, vlan: vlan };
	},

	/* a group's heading row: the network, its VLAN, the address this
	   device has on it and how many of the list are there */
	groupRow: function(key, g, n, wired, width) {
		this.rowHandle = this.rowHandle || new Map();
		var tr = this.rowMap.get(key), h = this.rowHandle.get(key);
		var net = g.net ? (this.m.networks || []).filter(function(x) { return x.name === g.net; })[0] : null;
		if (!tr || !h) {
			var name = E('span', { 'class': 'vt-group-name' });
			var count = E('span', { 'class': 'vt-group-n vt-tn' });
			var head = E('span', { 'class': 'vt-group-head' }, [ name, count ]);
			var th = E('th', { 'colspan': String(width), 'scope': 'colgroup' }, [ head ]);
			if (!tr) {
				tr = E('tr', { 'class': 'vt-group' }, [ th ]);
				this.rowMap.set(key, tr);
			} else dom.content(tr, [ th ]);
			h = { tr: tr, th: th, head: head, name: name, count: count, metaSig: null };
			this.rowHandle.set(key, h);
		}
		var col = String(width);
		if (h.th.getAttribute('colspan') !== col) h.th.setAttribute('colspan', col);
		txt(h.name, g.label);
		var addr = net && net.ipv4 ? net.ipv4 : '';
		var metaSig = (g.vlan != null ? String(g.vlan) : '') + '\u0000' + addr;
		if (h.metaSig !== metaSig) {
			h.metaSig = metaSig;
			var kids = [ h.name ];
			if (g.vlan != null) kids.push(pill(_('VLAN %d').format(g.vlan), 'muted'));
			if (addr) kids.push(E('span', { 'class': 'vt-group-addr vt-mono' }, [ addr ]));
			kids.push(h.count);
			dom.content(h.head, kids);
		}
		txt(h.count, wired ? (n === 1 ? _('1 device') : _('%d devices').format(n)) : (n === 1 ? _('1 client') : _('%d clients').format(n)));
		return tr;
	},

	/* a client (Wi-Fi station or wired host, which has a port) in the
	   list as filtered */
	matches: function(c) {
		var chip = this.ui.chip, q = String(this.ui.filter || '').trim().toLowerCase(), hay;
		if (chip === 'ssid' && !this.inScope(c)) return false;
		if (typeof c.port === 'string') {
			if (/^port:/.test(chip) && c.port !== chip.slice(5)) return false;
			/* here: what this device lists, a host behind an access point too */
			if (chip === 'here' && c.ap) return false;
			if (/^ap:/.test(chip) && !this.behindAp(c, chip.slice(3))) return false;
			hay = [ c.name, c.macLabel, c.mac, c.vendor, c.port, (this.portName(c.port) || {}).name, c.network, c.nameSourceLabel ].concat(this.apWords(c));
		}
		else {
			if (chip === 'weak' && !this.isWeak(c)) return false;
			if (chip === 'new' && !c.isNew) return false;
			if (chip === 'active' && !(this.st.staRates[c.mac] && this.st.staRates[c.mac].rx + this.st.staRates[c.mac].tx > 8000)) return false;
			if (/^band:/.test(chip) && c.band !== chip.slice(5)) return false;
			if (chip === 'here' && c.ap) return false;
			if (/^ap:/.test(chip) && !(c.ap && c.ap.id === chip.slice(3))) return false;
			hay = [ c.name, c.macLabel, c.mac, c.ssid, c.bandLabel, c.gen, c.vendor, c.wps, c.nameSourceLabel ].concat(this.apWords(c));
		}
		if (!q) return true;
		hay = hay.concat(c.ips || []).join(' ').toLowerCase();
		/* "vlan 3", as a wired host's row says it: that VLAN's, and what is called that; not every row with a "vlan" and a 3 in it */
		var vlan = /^vlan(?:[\s_-]+)?(\d+)$/.exec(q);
		if (vlan) return c.vlan === +vlan[1] || (hay.match(/vlan(?:[\s_-]+)?\d+/g) || []).some(function(w) { return +w.replace(/\D+/g, '') === +vlan[1]; });
		return q.split(/\s+/).every(function(w) { return hay.indexOf(w) >= 0; });
	},

	/* a wired host a paired access point reports: added from its report,
	   or one this device hears behind it */
	behindAp: function(c, id) {
		return !!((c.ap && c.ap.id === id) || (c.behind && c.behind.id === id));
	},

	/* the access point's name and address, for the search */
	apWords: function(c) {
		var a = c.ap || c.behind;
		return a ? [ a.name, a.addr ].filter(Boolean) : [];
	},

	/* the quick filters of the list shown: [ id, label, count, warn ] */
	filterDefs: function() {
		var self = this, m = this.m, st = this.st, out;
		/* the named devices in neither list: a filter only while there are any */
		var off = (m.offline || []).length;
		if (this.ui.kind === 'wired') {
			var hosts = m.wiredHosts, ports = [];
			out = [ [ 'all', _('All'), hosts.length ] ];
			/* a host behind a paired access point is on no port here */
			hosts.forEach(function(h) { if (!h.ap && ports.indexOf(h.port) < 0) ports.push(h.port); });
			/* a named port's chip goes by its name (config port) */
			if (ports.length > 1) ports.sort().forEach(function(p) { out.push([ 'port:' + p, (self.portName(p) || { name: p }).name, hosts.filter(function(h) { return h.port === p; }).length ]); });
			var via = this.aps().map(function(a) { return [ 'ap:' + a.id, _('Via %s').format(a.name), hosts.filter(function(h) { return self.behindAp(h, a.id); }).length ]; })
				.filter(function(d) { return d[2] > 0; });
			if (via.length) out = out.concat([ [ 'here', _('This device'), hosts.filter(function(h) { return !h.ap; }).length ] ], via);
			if (off) out.push([ 'offline', _('Offline'), off ]);
			return out;
		}
		var bands = [];
		out = [ [ 'all', _('All'), m.clients.length ] ];
		m.clients.forEach(function(c) { if (c.band && bands.indexOf(c.band) < 0) bands.push(c.band); });
		bands.sort().forEach(function(b) { out.push([ 'band:' + b, wifi.bandLabel(b), m.clients.filter(function(c) { return c.band === b; }).length ]); });
		/* where the stations are: this device or a paired access point */
		var aps = this.aps().map(function(a) { return [ 'ap:' + a.id, _('Via %s').format(a.name), m.clients.filter(function(c) { return c.ap && c.ap.id === a.id; }).length ]; })
			.filter(function(d) { return d[2] > 0; });
		if (aps.length) out = out.concat([ [ 'here', _('This device'), m.clients.filter(function(c) { return !c.ap; }).length ] ], aps);
		out.push([ 'active', _('Active'), m.clients.filter(function(c) { var r = st.staRates[c.mac]; return r && r.rx + r.tx > 8000; }).length ]);
		out.push([ 'weak', _('Weak signal'), m.clients.filter(function(c) { return self.isWeak(c); }).length, true ]);
		out.push([ 'new', _('New', 'vantage'), m.clients.filter(function(c) { return c.isNew; }).length ]);
		if (off) out.push([ 'offline', _('Offline'), off ]);
		return out;
	},

	/* the quick filter menu, its button and the tag of the one in force */
	paintFilters: function(defs) {
		var self = this, el = this.el, ui = this.ui;
		var on = defs.filter(function(d) { return d[0] === ui.chip; })[0];
		el.filterBtn.hidden = defs.length < 2;
		if (el.filterBtn.hidden && !el.filterMenu.hidden) this.filterMenu(false);
		el.filterTag.hidden = !on || on[0] === 'all';
		el.filterBtn.classList.toggle('vt-filter-btn-on', !el.filterTag.hidden);
		var tag = el.filterTag.hidden ? '' : on[1];
		if (this.tagSig !== tag) {
			this.tagSig = tag;
			dom.content(el.filterTag, tag ? [ E('span', {}, [ tag ]), icon('close') ] : []);
			el.filterTag.setAttribute('aria-label', tag ? _('Remove filter: %s').format(tag) : '');
		}
		/* new counts, and a name given to a port or an access point
		   meanwhile, go into the open menu in place: rebuilding it would
		   take the focus away */
		var ids = defs.map(function(d) { return d[0]; }).concat(ui.chip).join('\n'), items = el.filterMenu.children;
		if (this.filterIds === ids) {
			defs.forEach(function(d, i) {
				if (!items[i]) return;
				txt(items[i].querySelector('.vt-fmenu-label'), d[1]);
				txt(items[i].querySelector('.vt-fmenu-n'), d[2]);
				items[i].classList.toggle('vt-fmenu-warn', !!(d[3] && d[2]));
			});
			return;
		}
		this.filterIds = ids;
		dom.content(el.filterMenu, defs.map(function(d) {
			var sel = ui.chip === d[0];
			return E('button', { 'type': 'button', 'role': 'menuitemradio', 'aria-checked': String(sel), 'class': 'vt-fmenu-item' + (d[3] && d[2] ? ' vt-fmenu-warn' : ''),
				'click': function() { ui.chip = d[0]; self.filterMenu(false); self.pickClients(); el.filterBtn.focus(); } }, [
				E('span', { 'class': 'vt-fmenu-check', 'aria-hidden': 'true' }, [ sel ? icon('check') : '' ]),
				E('span', { 'class': 'vt-fmenu-label' }, [ d[1] ]),
				E('span', { 'class': 'vt-fmenu-n vt-tn' }, [ String(d[2]) ])
			]);
		}));
	},

	/* a header's click: its column, or the other way round on a second
	   one. Only this list's pick is written: the other one's may be newer
	   in the store, from another tab. */
	setSort: function(key) {
		var so = this.ui.sorts[this.ui.kind], all = readSorts();
		if (so.key === key) so.dir = -so.dir;
		else { so.key = key; so.dir = (key === 'name' || key === 'ssid' || key === 'net' || key === 'seen') ? 1 : -1; }
		if (this.ui.kind === 'wired') all.wired = { key: so.key, dir: so.dir };
		else all.wifi = { key: so.key, dir: so.dir };
		writeSorts(all);
		this.paintClients();
	},

	paintClients: function() {
		if (this.hiddenClients) return;
		var self = this, m = this.m, st = this.st, el = this.el, ui = this.ui;

		/* Wi-Fi or wired: the switch shows where there are both; a device
		   without radios lists its wired hosts only */
		/* a device without radios still lists a paired access point's
		   stations */
		var hosts = m.wiredHosts || [], wifiList = !m.wired || m.clients.length > 0, both = !!(hosts.length && wifiList);
		var apId = /^ap:/.test(ui.chip) ? ui.chip.slice(3) : ui.chip === 'ssid' && ui.scope && ui.scope.ap;
		var ap = apId && this.aps().filter(function(a) { return a.id === apId; })[0];
		var scoped = ui.chip === 'ssid' && ui.scope;
		if (!both && !scoped && !apId) ui.kind = wifiList ? 'wifi' : 'wired';
		var defs = this.filterDefs();
		if (scoped) {
			var label = [ scoped.ssid || _('(hidden)'), scoped.band ? wifi.bandLabel(scoped.band) : '', ap ? ap.name : '' ].filter(Boolean).join(' · ');
			defs.push([ 'ssid', label, m.clients.filter(function(c) { return self.inScope(c); }).length ]);
		}
		else if (apId && !defs.some(function(d) { return d[0] === ui.chip; }))
			defs.push([ ui.chip, ap ? _('Via %s').format(ap.name) : _('Access point'), 0 ]);
		if (!defs.some(function(d) { return d[0] === ui.chip; })) ui.chip = 'all';
		/* Offline: the named devices that are in neither list, a list of
		   its own (no Wi-Fi or wired count has them); a click on Wi-Fi or
		   Wired goes back to that list */
		var off = ui.chip === 'offline';
		var wired = !off && ui.kind === 'wired', all = off ? m.offline : wired ? hosts : m.clients;
		el.kinds.hidden = !both;
		var kindSig = both ? [ off ? 'offline' : ui.kind, m.clients.length, hosts.length ].join(' ') : '';
		if (this.kindSig !== kindSig) {
			this.kindSig = kindSig;
			dom.content(el.kinds, !both ? [] : [ [ 'wifi', _('Wi-Fi'), m.clients.length ], [ 'wired', _('Wired'), hosts.length ] ].map(function(k) {
				var on = !off && ui.kind === k[0];
				return E('button', { 'type': 'button', 'class': 'vt-kind' + (on ? ' vt-kind-on' : ''), 'aria-pressed': String(on),
					'click': function() { if (ui.kind !== k[0] || ui.chip === 'offline') { ui.kind = k[0]; ui.chip = 'all'; self.pickClients(); } } }, [
					E('span', {}, [ k[1] ]), E('span', { 'class': 'vt-kind-n vt-tn' }, [ String(k[2]) ])
				]);
			}));
		}
		var hint = ui.kind === 'wired' ? _('Filter by name, address, port…') : _('Filter by name, address, SSID…');
		if (el.filter.getAttribute('placeholder') !== hint) el.filter.setAttribute('placeholder', hint);

		this.paintFilters(defs);
		el.filterClear.hidden = !ui.filter;

		/* header with sort buttons; wired hosts have a link and when the
		   bridge last heard from them instead of radio figures */
		var cols = off ? [ [ 'name', _('Device') ], [ 'net', _('Last address') ], [ 'seen', _('Last seen') ] ]
			: wired ? [ [ 'name', _('Device') ], [ 'link', _('Link', 'vantage') ], [ 'net', _('Network') ], [ 'live', _('Live') ],
			[ 'seen', _('Last heard'), _('A device leaves this list about five minutes after it was last heard') ] ]
			: [ [ 'name', _('Device') ], [ 'signal', _('Signal') ], [ 'ssid', _('Network') ], [ 'rate', _('Link rate') ], [ 'live', _('Live') ], [ 'exp', _('Experience') ], [ 'time', _('Online', 'vantage') ] ];
		var so = ui.sorts[ui.kind];
		/* the offline list is by name, always: its headers are labels */
		if (off) so = { key: 'name', dir: 1 };
		var headSig = off ? 'offline' : ui.kind + ' ' + so.key + ' ' + so.dir;
		if (this.headSig !== headSig) dom.content(el.thead, [ E('tr', {}, cols.map(function(c) {
			if (off) return E('th', { 'class': 'vt-th-' + c[0], 'scope': 'col' }, [ E('span', { 'class': 'vt-label' }, [ c[1] ]) ]);
			var on = so.key === c[0];
			var btn = E('button', { 'type': 'button', 'class': 'vt-sort' + (on ? ' vt-sort-on' : ''), 'click': function() { self.setSort(c[0]); } }, [ E('span', {}, [ c[1] ]), E('span', { 'class': 'vt-sort-ind', 'aria-hidden': 'true' }, [ on ? (so.dir > 0 ? '↑' : '↓') : '' ]) ]);
			if (c[2]) btn.setAttribute('title', c[2]);
			return E('th', { 'class': 'vt-th-' + c[0], 'scope': 'col', 'aria-sort': on ? (so.dir > 0 ? 'ascending' : 'descending') : 'none' }, [ btn ]);
		})) ]);
		this.headSig = headSig;

		var list = all.filter(L.bind(this.matches, this));
		var gone = !wired && (ui.chip === 'all' || ui.chip === 'new') ? st.gone.map(function(g) { return Object.assign({}, g.client, { gone: true, goneAt: g.at }); }).filter(function(c) {
			return !ui.filter || self.matches(Object.assign({}, c, { isNew: false }));
		}) : [];
		if (ui.chip === 'new') gone = [];
		/* sorted by its Network column, a list that holds clients of two
		   networks or more is grouped (#178): a heading a network, the
		   networks in the order picked, the clients of each by name (those
		   that left last among them); one network shows no heading */
		var groups = null;
		if (!off && so.key === (wired ? 'net' : 'ssid') && all.length) {
			groups = new Map();
			all.concat(gone).forEach(function(c) { groups.set(c, self.groupOf(c)); });
			var first = groups.get(all[0]).key;
			if (all.every(function(c) { return groups.get(c).key === first; })) groups = null;
		}
		function order(a, b) {
			if (groups) {
				var ga = groups.get(a).key, gb = groups.get(b).key;
				if (ga !== gb) return ga < gb ? -so.dir : so.dir;
				if (!a.gone !== !b.gone) return a.gone ? 1 : -1;
			}
			var va = self.sortValue(a, so.key), vb = self.sortValue(b, so.key);
			if (so.key === 'exp' && (va == null) !== (vb == null)) return va == null ? 1 : -1;
			if (va < vb) return -so.dir;
			if (va > vb) return so.dir;
			if (groups) {
				var na = self.sortValue(a, 'name'), nb = self.sortValue(b, 'name');
				if (na !== nb) return na < nb ? -1 : 1;
			}
			return a.mac < b.mac ? -1 : 1;
		}
		var rows = groups ? list.concat(gone).sort(order) : list.sort(order).concat(gone);
		var counts = Object.create(null);
		if (groups) list.forEach(function(c) { var k = groups.get(c).key; counts[k] = (counts[k] || 0) + 1; });

		var maxRate = 0;
		all.forEach(function(c) { var r = wired ? self.listRate(c) : st.staRates[c.mac]; if (r && r.rx + r.tx > maxRate) maxRate = r.rx + r.tx; });

		var keep = new Set(), at = 0, under = null, added = false;
		this.rowHandle = this.rowHandle || new Map();
		rows.forEach(function(c) {
			var g = groups ? groups.get(c) : null;
			if (g && g.key !== under) {
				under = g.key;
				var gk = 'group:' + (wired ? 'wired:' : '') + g.key, head = self.groupRow(gk, g, counts[g.key] || 0, wired, cols.length);
				keep.add(gk);
				if (el.tbody.children[at] !== head) el.tbody.insertBefore(head, el.tbody.children[at] || null);
				at++;
			}
			var key = (off ? 'offline:' : wired ? 'wired:' : '') + (c.gone ? 'gone:' : '') + c.mac;
			keep.add(key);
			var tr = self.rowMap.get(key), h = self.rowHandle.get(key);
			if (!tr || !h) {
				if (!tr) {
					tr = E('tr', { 'class': 'vt-row vt-row-enter', 'tabindex': '0' });
					tr.addEventListener('click', function() { self.openDrawer('client', tr.getAttribute('data-mac')); });
					tr.addEventListener('keydown', function(ev) { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); self.openDrawer('client', tr.getAttribute('data-mac')); } });
					self.rowMap.set(key, tr);
					added = true;
				}
				h = off ? self.makeOfflineRow() : wired ? self.makeWiredRow() : self.makeClientRow(!!c.gone);
				dom.content(tr, []);
				h.tds.forEach(function(td) { tr.appendChild(td); });
				self.rowHandle.set(key, h);
			}
			if (tr.getAttribute('data-mac') !== c.mac) tr.setAttribute('data-mac', c.mac);
			tr.classList.toggle('vt-row-gone', !!c.gone);
			tr.classList.toggle('vt-row-off', off);
			tr.classList.toggle('vt-row-sel', !!(ui.drawer && ui.drawer.kind === 'client' && ui.drawer.id === c.mac));
			var aria = _('Open details of %s').format(c.name);
			if (tr.getAttribute('aria-label') !== aria) tr.setAttribute('aria-label', aria);
			/* each keyed row keeps its cells and mutates only changed values
			   in place; rows already in order stay where they are */
			if (off) self.updateOfflineRow(h, c);
			else if (wired) self.updateWiredRow(h, c, maxRate);
			else self.updateClientRow(h, c, maxRate);
			if (el.tbody.children[at] !== tr) el.tbody.insertBefore(tr, el.tbody.children[at] || null);
			at++;
		});
		this.rowMap.forEach(function(tr, key) {
			if (keep.has(key)) return;
			if (tr.parentNode) tr.parentNode.removeChild(tr);
			self.rowMap.delete(key);
			self.rowHandle.delete(key);
		});
		if (added) window.setTimeout(function() { self.rowMap.forEach(function(tr) { tr.classList.remove('vt-row-enter'); }); }, 600);

		var total = all.length;
		txt(el.count, list.length !== total ? _('%d of %d').format(list.length, total)
			: wired || off ? (total === 1 ? _('1 device') : _('%d devices').format(total))
			: (total === 1 ? _('1 connected') : _('%d connected').format(total)));
		el.count.hidden = both && !off && list.length === total;

		el.clientsEmpty.hidden = list.length + gone.length > 0;
		if (!el.clientsEmpty.hidden) {
			var tabPartial = wired ? m.wiredPartial : m.wifiMissing;
			dom.content(el.clientsEmpty, apId && (!ap || ap.state !== 'ok') ? [
				icon('info'), E('p', { 'class': 'vt-empty-title' }, [ _('No current report from this access point') ]),
				E('button', { 'type': 'button', 'class': 'vt-btn', 'click': function() { ui.chip = 'all'; self.setFilter(''); } }, [ _('Show all clients') ])
			] : !total && tabPartial && !(wired && this.lastRaw && this.lastRaw.fdbCrowded) ? [
				icon('info'), E('p', { 'class': 'vt-empty-title' }, [ _('Client list incomplete') ])
			] : total || scoped || apId ? [
				icon('search'), E('p', { 'class': 'vt-empty-title' }, [ ui.filter ? _('No clients match “%s”').format(fmt.safeText(ui.filter, 40)) : _('No clients in this view') ]),
				E('button', { 'type': 'button', 'class': 'vt-btn', 'click': function() { ui.chip = 'all'; self.setFilter(''); } }, [ _('Show all clients') ])
			] : wired && this.lastRaw && this.lastRaw.fdbCrowded ? [
				icon('router'), E('p', { 'class': 'vt-empty-title' }, [ _('Too many devices to list') ]),
				E('p', {}, [ _('The bridges have learned so many addresses that listing them here would strain this device.') ])
			] : wired ? [
				icon('router'), E('p', { 'class': 'vt-empty-title' }, [ _('No wired devices heard') ]),
				E('p', {}, [ _('Devices on the Ethernet ports appear here once they send traffic; quiet ones leave the list after about five minutes.') ])
			] : [
				icon('wifi'), E('p', { 'class': 'vt-empty-title' }, [ _('No clients connected') ]),
				E('p', {}, [ _('Stations appear here as soon as they associate with one of the SSIDs.') ])
			]);
		}
	},

	/* the device cell of a client row: avatar, name, where the name comes
	   from, tags and the address. A name made up from the address
	   ("Private device 53:0F") says where it comes from itself, and
	   drops the octets when the second line is the MAC */
	makeWho: function() {
		var av = E('span', { 'class': 'vt-av' });
		var label = E('div', { 'class': 'vt-who-label' });
		var id = E('span', { 'class': 'vt-mono vt-who-id' });
		var sub = E('div', { 'class': 'vt-who-sub' }, [ id ]);
		var td = E('td', { 'class': 'vt-td-name', 'data-title': _('Device') }, [
			E('div', { 'class': 'vt-who' }, [
				av,
				E('div', { 'class': 'vt-who-text' }, [ label, sub ])
			])
		]);
		return { td: td, av: av, label: label, sub: sub, id: id, icon: null, hue: null, gone: null, subSig: null };
	},

	updateWho: function(h, c, tagSpecs) {
		var gone = !!(c.gone || c.offline), ic = c.icon || 'device', hue = hueOf(c.mac).toFixed(0);
		if (h.gone !== gone) { h.gone = gone; h.av.classList.toggle('vt-av-gone', gone); }
		if (h.hue !== hue) { h.hue = hue; h.av.style.setProperty('--vt-h', hue); }
		if (h.icon !== ic) { h.icon = ic; dom.content(h.av, [ icon(ic) ]); }
		var made = madeName(c), label = made && c.secondary === c.macLabel ? c.plainName : c.name;
		txt(h.label, label);
		setTitle(h.label, label);
		var srcTitle = made ? '' : _('Name from: %s').format(this.sourceText(c));
		var subSig = made ? '0' : '1\u0000' + c.nameSource + '\u0000' + srcTitle + '\u0000' + c.nameSourceLabel;
		var raw = false, i;
		for (i = 0; i < tagSpecs.length; i++) {
			var t = tagSpecs[i];
			if (Array.isArray(t)) subSig += '\u0001' + t[0] + '\u0000' + (t[1] || '') + '\u0000' + (t[2] || '') + '\u0000' + (t[3] ? '1' : '0');
			else raw = true;
		}
		if (raw || h.subSig !== subSig) {
			h.subSig = raw ? null : subSig;
			var kids = made ? [] : [ E('span', { 'class': 'vt-src vt-src-' + c.nameSource, 'title': srcTitle }, [ c.nameSourceLabel ]) ];
			for (i = 0; i < tagSpecs.length; i++) {
				var s = tagSpecs[i];
				kids.push(Array.isArray(s) ? (s[3] ? apPill(s[0], s[2]) : pill(s[0], s[1], s[2])) : s);
			}
			kids.push(h.id);
			dom.content(h.sub, kids);
		}
		txt(h.id, c.secondary);
	},

	whoCell: function(c, tags) {
		var h = this.makeWho();
		this.updateWho(h, c, tags || []);
		return h.td;
	},

	/* a wired host's row. Its link is its port's when it has the port to
	   itself; on a shared port (a switch or another access point behind
	   it) neither the speed nor the traffic is its own, unless a paired
	   access point it is behind has it alone on a port, or this router
	   counts it (luci-app-vantage-traffic; listRate) */
	makeWiredRow: function() {
		var who = this.makeWho();
		var linkVal = E('b');
		var linkSub = E('div', { 'class': 'vt-phy vt-phy-up vt-tn' });
		var linkTd = E('td', { 'class': 'vt-td-link', 'data-title': _('Link', 'vantage') }, [
			E('div', { 'class': 'vt-phy vt-tn' }, [ linkVal ]),
			linkSub
		]);
		var netSsid = E('span', { 'class': 'vt-net-ssid' });
		var netTd = E('td', { 'class': 'vt-td-net', 'data-title': _('Network') }, [ E('div', { 'class': 'vt-net' }, [ netSsid ]) ]);
		var liveMuted = E('span', { 'class': 'vt-muted', 'title': _('Not counted per device on a shared port') }, [ fmt.DASH ]);
		/* no title (null: no attribute) on any other row */
		var liveTotal = E('span', { 'class': 'vt-tn vt-live-total' });
		var liveBar = E('span', { 'class': 'vt-mini-fill' });
		var liveSplit = E('span', { 'class': 'vt-live-split vt-tn' });
		var liveCell = E('div', { 'class': 'vt-live-cell' }, [
			liveTotal,
			E('span', { 'class': 'vt-mini' }, [ liveBar ]),
			liveSplit
		]);
		var liveTd = E('td', { 'class': 'vt-td-live', 'data-title': _('Live') });
		/* a paired access point's host: not heard by this device's bridge */
		var seenTd = E('td', { 'class': 'vt-td-seen vt-tn', 'data-title': _('Last heard') });
		return {
			tds: [ who.td, linkTd, netTd, liveTd, seenTd ],
			who: who, linkTd: linkTd, linkVal: linkVal, linkSub: linkSub,
			netSsid: netSsid, liveTd: liveTd, liveMuted: liveMuted, liveCell: liveCell,
			liveTotal: liveTotal, liveBar: liveBar, liveSplit: liveSplit, liveMode: null,
			seenTd: seenTd
		};
	},

	updateWiredRow: function(h, c, maxRate) {
		var r = this.listRate(c), total = r ? r.rx + r.tx : 0;
		var theirs = this.theirs(c), ours = c.shared && !!r && !theirs;
		var tags = [];
		if (c.gateway) tags.push([ _('Gateway'), 'accent', _('The router this device sends its traffic to'), false ]);
		else if (c.ap) tags.push([ _('via %s').format(c.ap.name), 'muted', _('Wired to %s, port %s').format(c.ap.name, c.ap.port), true ]);
		else if (this.linePort(c.port)) tags.push([ _('Upstream'), 'muted', _('Reached through the uplink port %s, not connected to this device').format(c.port), false ]);
		/* heard here, and behind a paired access point: a note, nothing more */
		if (c.behind) tags.push([ _('behind %s').format(c.behind.name), 'muted', this.behindText(c.behind), true ]);
		/* a paired access point's own entry: its other addresses, left out of the list (#167) */
		if (c.own) tags.push([ fmt.N_(c.own.macs.length, '%s more address', '%s more addresses').format(fmt.count(c.own.macs.length)), 'muted', this.ownText(c.own), true ]);
		if (c.vlan != null) tags.push([ _('VLAN %d').format(c.vlan), 'muted', null, false ]);
		this.updateWho(h.who, c, tags);
		var speed = c.speed ? fmt.phyRate(c.speed.mbps * 1000) : fmt.DASH;
		if (c.ap) {
			setTitle(h.linkTd, _('Port %s of %s').format(c.ap.port, c.ap.name));
			setClass(h.linkVal, '');
			txt(h.linkVal, speed);
			setClass(h.linkSub, 'vt-phy vt-phy-up vt-phy-ap vt-tn');
			txt(h.linkSub, c.ap.name + ' · ' + c.ap.port);
		} else {
			setTitle(h.linkTd, (c.shared ? (c.switch ? _('%s is shared by %d devices behind the switch').format(c.port, c.peers)
				: _('%s is shared by %d devices (a switch or another access point behind it); its %s link is not theirs').format(c.port, c.peers, speed)) : _('Port %s').format(c.port)) +
				(c.switch ? '\n' + switchNote(c.switch) : ''));
			setClass(h.linkVal, c.carrier === false ? 'vt-t-warn' : '');
			txt(h.linkVal, c.carrier === false ? _('down') : c.shared ? _('Shared port') : speed);
			setClass(h.linkSub, 'vt-phy vt-phy-up vt-tn');
			txt(h.linkSub, c.shared ? _('%s · %d devices').format(c.port, c.peers) : c.switchPort ? c.port + ' · ' + c.switchPort : c.port);
		}
		txt(h.netSsid, c.network || c.bridge || fmt.DASH);
		var muted = (c.shared || c.mixed) && !theirs && !ours, mode = muted ? 'muted' : 'cell';
		if (h.liveMode !== mode) {
			h.liveMode = mode;
			dom.content(h.liveTd, [ muted ? h.liveMuted : h.liveCell ]);
		}
		if (!muted) {
			setOptTitle(h.liveTotal, theirs ? _('Counted by %s on its port %s').format(theirs.name, theirs.port) : ours ? this.trafficEvery() : null);
			txt(h.liveTotal, r ? fmt.bits(total) : fmt.DASH);
			setW(h.liveBar, maxRate > 0 ? total / maxRate * 100 : 0);
			setTitle(h.liveSplit, r ? _('To device %s, from device %s').format(fmt.bits(r.tx), fmt.bits(r.rx)) : '');
			txt(h.liveSplit, r ? fmt.rates(r.tx, r.rx) : '');
		}
		txt(h.seenTd, c.ap ? fmt.DASH : c.seen == null ? _('static entry') : fmt.ago(c.seen * 1000));
	},

	wiredCells: function(c, maxRate) {
		var h = this.makeWiredRow();
		this.updateWiredRow(h, c, maxRate);
		return h.tds;
	},

	/* a named device that is not connected: its name, icon and MAC as its
	   alias has them; an address and when it was last listed only where
	   still known (a dash in the table, no line on a card: app.css) */
	makeOfflineRow: function() {
		var who = this.makeWho();
		var netVal = E('span', { 'class': 'vt-muted' });
		var netTd = E('td', { 'class': 'vt-td-net', 'data-title': _('Last address') }, [ netVal ]);
		var seenTd = E('td', { 'class': 'vt-td-seen vt-tn', 'data-title': _('Last seen') });
		return { tds: [ who.td, netTd, seenTd ], who: who, netTd: netTd, netVal: netVal, seenTd: seenTd };
	},

	updateOfflineRow: function(h, c) {
		this.updateWho(h.who, c, []);
		var hasIp = c.ips.length > 0, seen = c.lastSeen != null;
		setClass(h.netTd, 'vt-td-net' + (hasIp ? '' : ' vt-td-none'));
		setClass(h.netVal, hasIp ? 'vt-mono' : 'vt-muted');
		txt(h.netVal, hasIp ? c.ips[0] : fmt.DASH);
		setClass(h.seenTd, 'vt-td-seen vt-tn' + (seen ? '' : ' vt-td-none'));
		txt(h.seenTd, seen ? fmt.ago(Date.now() - c.lastSeen) : fmt.DASH);
	},

	offlineCells: function(c) {
		var h = this.makeOfflineRow();
		this.updateOfflineRow(h, c);
		return h.tds;
	},

	/* where a host heard here sits behind a paired access point */
	behindText: function(b) {
		return _('Behind %s, its port %s').format(b.name, b.port);
	},

	ownText: function(o) {
		return _('%s reports these as addresses of its own too: %s').format(o.name, o.macs.join(', '));
	},

	makeClientRow: function(gone) {
		var who = this.makeWho();
		var sigTd, sigWrap = null, sigSvg = null, sigBars = null, sigVal = null;
		if (gone) sigTd = E('td', { 'class': 'vt-td-signal', 'data-title': _('Signal') }, [ E('span', { 'class': 'vt-muted' }, [ fmt.DASH ]) ]);
		else {
			sigSvg = svgRoot('vt-sig vt-lvl-muted', '0 0 20 16');
			sigBars = [];
			for (var i = 0; i < 4; i++) {
				var rect = svgRect(1 + i * 5, 12 - i * 3.5, 3.4, 3 + i * 3.5, 1, 'vt-sig-off');
				sigSvg.appendChild(rect);
				sigBars.push(rect);
			}
			sigVal = E('span', { 'class': 'vt-tn' });
			sigWrap = E('span', { 'class': 'vt-signal' }, [ sigSvg, sigVal ]);
			sigTd = E('td', { 'class': 'vt-td-signal', 'data-title': _('Signal') }, [ sigWrap ]);
		}
		/* without a paired access point the cell is as it was: no node added */
		var netSsid = E('span', { 'class': 'vt-net-ssid' });
		var netBand = E('span', { 'class': 'vt-band vt-band-x' });
		var netBadges = E('span', { 'class': 'vt-net-badges' }, [ netBand ]);
		var netGen = E('span', { 'class': 'vt-gen' });
		var netVia = E('div', { 'class': 'vt-net-via vt-muted' });
		var netTd = E('td', { 'class': 'vt-td-net', 'data-title': _('Network') }, [
			E('div', { 'class': 'vt-net' }, [ netSsid, netBadges ])
		]);
		var phyVal = E('b');
		var phyUp = E('div', { 'class': 'vt-phy vt-phy-up vt-tn' });
		var rateTd = E('td', { 'class': 'vt-td-rate', 'data-title': _('Link rate') }, [
			E('div', { 'class': 'vt-phy vt-tn' }, [ icon('down', 'vt-ico-sm'), phyVal ]),
			phyUp
		]);
		var liveTotal = E('span', { 'class': 'vt-tn vt-live-total' });
		var liveBar = E('span', { 'class': 'vt-mini-fill' });
		var liveSplit = E('span', { 'class': 'vt-live-split vt-tn' });
		var liveTd = E('td', { 'class': 'vt-td-live', 'data-title': _('Live') }, [
			E('div', { 'class': 'vt-live-cell' }, [
				liveTotal,
				E('span', { 'class': 'vt-mini' }, [ liveBar ]),
				liveSplit
			])
		]);
		var expTd, expWrap = null, expScore = null, expGrade = null, expShort = null;
		if (gone) expTd = E('td', { 'class': 'vt-td-exp', 'data-title': _('Experience') }, [ E('span', { 'class': 'vt-muted' }, [ fmt.DASH ]) ]);
		else {
			expScore = E('span', { 'class': 'vt-score vt-score-muted vt-tn' });
			expGrade = E('b');
			expShort = E('span');
			expWrap = E('div', { 'class': 'vt-exp' }, [
				expScore,
				E('span', { 'class': 'vt-exp-text' }, [ expGrade, expShort ])
			]);
			expTd = E('td', { 'class': 'vt-td-exp', 'data-title': _('Experience') }, [ expWrap ]);
		}
		var timeTd = E('td', { 'class': 'vt-td-time vt-tn', 'data-title': _('Connected') });
		return {
			tds: [ who.td, sigTd, netTd, rateTd, liveTd, expTd, timeTd ],
			gone: !!gone, who: who,
			sigWrap: sigWrap, sigSvg: sigSvg, sigBars: sigBars, sigVal: sigVal,
			netTd: netTd, netSsid: netSsid, netBand: netBand, netBadges: netBadges,
			netGen: netGen, hasGen: false, netVia: netVia, hasVia: false,
			rateTd: rateTd, phyVal: phyVal, phyUp: phyUp,
			liveTotal: liveTotal, liveBar: liveBar, liveSplit: liveSplit,
			expWrap: expWrap, expScore: expScore, expGrade: expGrade, expShort: expShort,
			timeTd: timeTd
		};
	},

	updateClientRow: function(h, c, maxRate) {
		var r = c.gone ? null : this.st.staRates[c.mac], total = r ? r.rx + r.tx : 0;
		var tags = [];
		if (c.gone) tags.push([ _('Left %s').format(fmt.ago(Date.now() - c.goneAt)), 'muted', null, false ]);
		else if (c.isNew) tags.push([ _('New', 'vantage'), 'accent', _('Connected after you opened this page'), false ]);
		if (c.legacyOnRadio && !c.gone) tags.push([ c.gen === 'legacy' ? _('Legacy', 'vantage') : c.gen, 'warn', _('Older Wi-Fi generation than the radio; uses more airtime'), false ]);
		if (c.peer) tags.push([ _('Mesh peer'), 'muted', _('Another node of this mesh, not a client'), false ]);
		this.updateWho(h.who, c, tags);
		if (!h.gone) {
			setTitle(h.sigWrap, c.level.word);
			setClass(h.sigSvg, 'vt-sig vt-lvl-' + c.level.level);
			for (var i = 0; i < 4; i++) setClass(h.sigBars[i], i < c.level.bars ? 'vt-sig-on' : 'vt-sig-off');
			txt(h.sigVal, fmt.dbm(c.signal));
		}
		txt(h.netSsid, c.ssid);
		setClass(h.netBand, 'vt-band vt-band-' + (c.band || 'x'));
		txt(h.netBand, wifi.bandLabel(c.band));
		var hasGen = !!c.gen;
		if (hasGen !== h.hasGen) {
			h.hasGen = hasGen;
			if (hasGen) h.netBadges.appendChild(h.netGen);
			else h.netBadges.removeChild(h.netGen);
		}
		if (hasGen) txt(h.netGen, c.gen);
		var hasVia = !!c.ap;
		if (hasVia !== h.hasVia) {
			h.hasVia = hasVia;
			if (hasVia) h.netTd.appendChild(h.netVia);
			else h.netTd.removeChild(h.netVia);
		}
		if (hasVia) {
			setTitle(h.netVia, c.ap.addr || '');
			txt(h.netVia, _('via %s').format(c.ap.name));
		}
		setTitle(h.rateTd, _('To device: %s').format(c.tx ? c.tx.label : fmt.DASH) + '\n' + _('From device: %s').format(c.rx ? c.rx.label : fmt.DASH));
		txt(h.phyVal, c.tx ? fmt.phyRate(c.tx.rate) : fmt.DASH);
		txt(h.phyUp, [ c.tx && c.tx.mhz ? _('%s MHz').format(c.tx.mhz) : null, c.tx && c.tx.std ? (c.tx.std === 'legacy' ? _('legacy') : c.tx.std) : null ].filter(Boolean).join(' · '));
		txt(h.liveTotal, r ? fmt.bits(total) : fmt.DASH);
		setW(h.liveBar, maxRate > 0 ? total / maxRate * 100 : 0);
		setTitle(h.liveSplit, r ? _('To device %s, from device %s').format(fmt.bits(r.tx), fmt.bits(r.rx)) : '');
		txt(h.liveSplit, r ? fmt.rates(r.tx, r.rx) : '');
		if (!h.gone) {
			var exp = c.exp || { score: 0, level: 'muted', grade: fmt.DASH, reason: '' };
			setTitle(h.expWrap, exp.reason);
			setClass(h.expScore, 'vt-score vt-score-' + exp.level + ' vt-tn');
			h.expScore.hidden = exp.score == null;
			txt(h.expScore, exp.score == null ? '' : String(exp.score));
			txt(h.expGrade, exp.grade);
			txt(h.expShort, exp.short || exp.reason);
		}
		txt(h.timeTd, c.gone ? fmt.DASH : fmt.duration(c.connected));
	},

	clientCells: function(c, maxRate) {
		var h = this.makeClientRow(!!c.gone);
		this.updateClientRow(h, c, maxRate);
		return h.tds;
	}
};

return baseclass.extend({
	methods: METHODS
});

},
"vantage.drawer": function(){
const baseclass=load("baseclass");
const dom=load("dom");
const fmt=load("vantage.fmt");
const wifi=load("vantage.wifi");
const names=load("vantage.names");
const model=load("vantage.model");
const insight=load("vantage.insight");
const kit=load("vantage.kit");
'use strict';
'require baseclass';
'require dom';
'require vantage.fmt as fmt';
'require vantage.wifi as wifi';
'require vantage.names as names';
'require vantage.model as model';
'require vantage.insight as insight';
'require vantage.kit as kit';

/* Slide-over details drawer for clients, wired hosts, offline devices, radios,
   ports, uplinks and the device itself; writes delegate to overview.js. */

var SVGNS = kit.SVGNS;
var COPIED_MS = kit.COPIED_MS;
var PORT_HOSTS = kit.PORT_HOSTS;
var NETS_SHOWN = kit.NETS_SHOWN;
var icon = kit.icon;
var svgRoot = kit.svgRoot;
var signalGlyph = kit.signalGlyph;
var sparkline = kit.sparkline;
var txt = kit.txt;
var avatar = kit.avatar;
var madeName = kit.madeName;
var bandBadge = kit.bandBadge;
var kv = kit.kv;
var alsoLine = kit.alsoLine;
var lineAddr = kit.lineAddr;
var lineKey = kit.lineKey;
var switchLines = kit.switchLines;
var bitsLabel = kit.bitsLabel;
var rateCeil = kit.rateCeil;
var reducedMotion = kit.reducedMotion;

var METHODS = {
	/* ----------------------------------------------------------- drawer */

	buildDrawer: function() {
		var self = this, el = this.el;
		el.drawerTitle = E('div', { 'class': 'vt-drawer-title', 'id': 'vt-drawer-title' });
		el.drawerBody = E('div', { 'class': 'vt-drawer-body' });
		el.drawerClose = E('button', { 'type': 'button', 'class': 'vt-drawer-close', 'aria-label': _('Close'), 'click': function() { self.closeDrawer(); } }, [ icon('close') ]);
		/* what a Copy button did, for a screen reader (copyLine) */
		el.drawerSay = E('span', { 'class': 'vt-sr', 'role': 'status' });
		el.drawer = E('aside', { 'class': 'vt-drawer', 'role': 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'vt-drawer-title', 'hidden': 'hidden' }, [
			E('div', { 'class': 'vt-drawer-grip', 'aria-hidden': 'true' }),
			E('header', { 'class': 'vt-drawer-head' }, [ el.drawerTitle, el.drawerClose ]),
			el.drawerBody,
			el.drawerSay
		]);
		el.drawerBack = E('div', { 'class': 'vt-drawer-back', 'hidden': 'hidden', 'click': function() { self.closeDrawer(); } });
		return E('div', { 'class': 'vt-drawer-layer' }, [ el.drawerBack, el.drawer ]);
	},

	openDrawer: function(kind, id) {
		var el = this.el, switching = this.ui.drawer && !el.drawer.hidden;
		if (this.drawerHide) { window.clearTimeout(this.drawerHide); this.drawerHide = null; }
		this.ui.drawer = { kind: kind, id: id };
		this.ui.editing = null;
		/* the address names what is shown, also when the open drawer
		   moves on (from a radio to one of its clients) */
		try { history.replaceState(null, '', '#' + kind + (kind === 'uplink' && !id ? '' : '=' + encodeURIComponent(id))); } catch (e) {}
		if (switching) { this.paintDrawer(); this.paintClients(); return; }
		/* what gets the focus back (closeDrawer): the control that
		   opened this, or, once a poll has built another in its place,
		   its tile's control for the same client */
		var from = this.lastFocus = document.activeElement, tiles = this.tiles || {};
		this.lastFocusIn = Object.keys(tiles).map(function(t) { return tiles[t]; }).filter(function(t) { return !!from && t.contains(from); })[0] || null;
		this.lastFocusMac = kind === 'client' ? names.normMac(id) : null;
		el.drawer.hidden = false;
		el.drawerBack.hidden = false;
		this.paintDrawer();
		this.paintClients();
		var self = this;
		if (this.drawerFrame) { window.cancelAnimationFrame(this.drawerFrame); this.drawerFrame = null; }
		this.drawerFrame = window.requestAnimationFrame(function() {
			self.drawerFrame = null;
			if (!self.ui.drawer) return;
			el.root.classList.add('vt-drawer-open');
			el.drawerClose.focus();
		});
	},

	closeDrawer: function() {
		var el = this.el, self = this;
		if (el.drawer.hidden || !this.ui.drawer) return;
		if (this.drawerFrame) { window.cancelAnimationFrame(this.drawerFrame); this.drawerFrame = null; }
		this.ui.drawer = null;
		this.ui.editing = null;
		el.root.classList.remove('vt-drawer-open');
		this.drawerHide = window.setTimeout(function() {
			self.drawerHide = null;
			if (!self.ui.drawer) { el.drawer.hidden = true; el.drawerBack.hidden = true; }
		}, reducedMotion() ? 0 : 260);
		try { history.replaceState(null, '', location.pathname + location.search); } catch (e) {}
		this.paintClients();
		var back = this.lastFocus, mac = this.lastFocusMac;
		if (!(back && back.isConnected))
			back = (this.lastFocusIn && mac) ? Array.prototype.filter.call(this.lastFocusIn.querySelectorAll('[data-mac]'), function(n) { return !n.hidden && n.getAttribute('data-mac') === mac; })[0] : null;
		if (back) back.focus();
	},

	/* A deep link names an existing thing or nothing: a client by a
	   station MAC, a radio this device reports, a line to the internet by
	   its interface (#uplink alone: the main one, whichever it is), a
	   port this device has or a wired host was learned on; the device
	   takes no id. Anything else is dropped from the address bar,
	   so a crafted link cannot put its own text in the drawer title. */
	openFromHash: function() {
		var hash = location.hash || '', m = /^#(client|radio|uplink|device|port)=(.{1,128})$/.exec(hash), id = null;
		if (hash === '#uplink') { this.openDrawer('uplink', ''); return; }
		if (m) {
			try { id = decodeURIComponent(m[2]); } catch (e) { id = null; }
			if (id == null) { /* malformed escape */ }
			else if (m[1] === 'client') id = names.normMac(id);
			else if (m[1] === 'radio') id = this.m && this.m.radios.some(function(r) { return r.id === id; }) ? id : null;
			else if (m[1] === 'uplink') id = ((this.m && this.m.uplinks) || []).some(function(x) { return x.iface === id; }) ? id : '';
			else if (m[1] === 'port') id = this.portKnown(id) ? id : null;
			else id = m[1];
		}
		if (id != null) { this.openDrawer(m[1], id); return; }
		if (/^#(client|radio|uplink|device|port)=/.test(hash)) {
			try { history.replaceState(null, '', location.pathname + location.search); } catch (e) {}
		}
	},

	paintDrawer: function() {
		var d = this.ui.drawer, el = this.el;
		if (!d || !el.drawer || el.drawer.hidden) return;
		if (this.ui.editing) return;   /* do not replace a form being typed in */
		/* nor a text someone selected in the details, to copy by hand */
		var body = el.drawerBody, sel = body.contains && window.getSelection ? window.getSelection() : null;
		if (sel && !sel.isCollapsed && sel.anchorNode && body.contains(sel.anchorNode)) return;
		var content;
		if (d.kind === 'client') content = this.drawerClient(d.id);
		else if (d.kind === 'radio') content = this.drawerRadio(d.id);
		else if (d.kind === 'uplink') content = this.drawerUplink(d.id);
		else if (d.kind === 'port') content = this.drawerPort(d.id);
		else content = this.drawerDevice();
		/* a poll's rebuild takes the focus with the old controls: the one
		   in the same place (a Copy button say) has it again. A host's
		   row (data-mac) is that host's wherever the poll lists it now,
		   and no other host's when it is gone: Enter opens what it names */
		var focusable = function() { return body.querySelectorAll ? Array.prototype.slice.call(body.querySelectorAll('button, a[href], input, select')) : []; };
		var had = focusable(), at = had.indexOf(document.activeElement);
		var mac = at >= 0 && had[at].getAttribute ? had[at].getAttribute('data-mac') : null;
		dom.content(el.drawerTitle, content.title);
		dom.content(body, content.body);
		var now = focusable(), row = mac ? now.filter(function(n) { return n.getAttribute('data-mac') === mac; })[0] : null;
		if (mac) { if (row) row.focus(); }
		else if (at >= 0 && now.length === had.length) now[at].focus();
	},

	section: function(title, children, cls) {
		return E('section', { 'class': 'vt-dsec' + (cls ? ' ' + cls : '') }, [ E('h4', { 'class': 'vt-dsec-title' }, [ title ]) ].concat(children));
	},

	/* Copies `text`, the value shown in `node`. The async clipboard needs
	   a secure context, and LuCI is often served over plain HTTP: then
	   the value's own text is selected and execCommand('copy') takes it
	   (selecting plain text leaves the focus on the button). Where
	   neither works the text stays selected, to copy by hand.
	   -> Promise<boolean> */
	copyText: function(text, node) {
		var fallback = function() {
			var ok = false, sel = window.getSelection(), range = document.createRange();
			range.selectNodeContents(node);
			sel.removeAllRanges();
			sel.addRange(range);
			try { ok = document.execCommand('copy') === true; } catch (e) {}
			if (ok) sel.removeAllRanges();
			return ok;
		};
		if (window.isSecureContext && navigator.clipboard && typeof navigator.clipboard.writeText === 'function')
			return navigator.clipboard.writeText(text).then(function() { return true; }, fallback);
		return Promise.resolve(fallback());
	},

	/* A value of the details (a MAC, an address) with a Copy button on
	   its line; `tail` is shown after the value and not copied. The
	   button's name ends in the value, so it says what it copies; its
	   label reads "Copied" for a moment (COPIED_MS), and the drawer's
	   status line says so to a screen reader. The drawer is rebuilt on
	   every poll, so what was copied and when is the view's
	   (this.copied): a rebuilt button shows the same. */
	copyLine: function(text, tail) {
		var self = this, value = E('span', {}, [ text ]);
		var word = function(c) { return !c ? _('Copy') : c.ok ? _('Copied') : _('Not copied'); };
		var now = this.copied && this.copied.text === text && Date.now() - this.copied.at < COPIED_MS ? this.copied : null;
		var label = E('span', { 'class': 'vt-copy-label' }, [ word(now) ]);
		var btn = E('button', { 'type': 'button', 'class': 'vt-btn vt-btn-ghost vt-copy', 'click': function() {
			self.copyText(text, value).then(function(ok) {
				var mine = self.copied = { text: text, at: Date.now(), ok: ok }, say = self.el.drawerSay, body = self.el.drawerBody;
				txt(label, word(mine));
				/* a poll may have rebuilt the details between the click and
				   this answer: the button that is there now for this value
				   says it too */
				if (body) Array.prototype.forEach.call(body.querySelectorAll('.vt-copy'), function(b) {
					var parts = b.childNodes;
					if (parts.length === 2 && parts[1].textContent === ' ' + text) txt(parts[0], word(mine));
				});
				if (say) { txt(say, ''); window.setTimeout(function() { txt(say, word(mine)); }, 30); }
				window.setTimeout(function() {
					/* a later copy has its own timer; every button, also one
					   a poll has rebuilt since, reads Copy again */
					if (self.copied !== mine) return;
					self.copied = null;
					txt(label, word(null));
					if (body) Array.prototype.forEach.call(body.querySelectorAll('.vt-copy-label'), function(l) { txt(l, word(null)); });
				}, COPIED_MS);
			});
		} }, [ label, E('span', { 'class': 'vt-sr' }, [ ' ' + text ]) ]);
		return E('span', { 'class': 'vt-copyline' }, [ E('span', {}, [ value, tail || '' ]), btn ]);
	},

	/* an address with its Copy button; of "address/length" the address
	   is what is copied */
	addrLine: function(a) {
		var p = String(a).split('/');
		return this.copyLine(p[0], p.length > 1 ? '/' + p.slice(1).join('/') : '');
	},

	/* a client's drawer title: its name, where the name comes from and
	   its address; a name made up from the MAC shows the MAC instead */
	drawerWho: function(c) {
		var made = madeName(c);
		return [
			avatar(c),
			E('div', { 'class': 'vt-drawer-titles' }, [
				E('div', { 'class': 'vt-drawer-name', 'id': 'vt-drawer-name' }, [ made ? c.plainName : c.name ]),
				E('div', { 'class': 'vt-drawer-sub' }, made ? [ E('span', { 'class': 'vt-mono' }, [ c.macLabel ]) ] : [
					E('span', { 'class': 'vt-src vt-src-' + c.nameSource }, [ c.nameSourceLabel ]),
					E('span', { 'class': 'vt-mono' }, [ c.secondary ])
				])
			])
		];
	},

	drawerClient: function(mac) {
		var self = this, st = this.st, c = null, gone = null;
		this.m.clients.forEach(function(x) { if (x.mac === mac) c = x; });
		/* on a cable now: that, not the Wi-Fi it left a moment ago */
		if (!c) (this.m.wiredHosts || []).forEach(function(x) { if (x.mac === mac) c = x; });
		if (!c) st.gone.forEach(function(g) { if (g.client.mac === mac) gone = g; });
		if (!c && gone) c = Object.assign({}, gone.client, { gone: true, goneAt: gone.at });
		if (c && typeof c.port === 'string') return this.drawerWired(c);
		if (!c) (this.m.offline || []).forEach(function(x) { if (x.mac === mac) c = x; });
		if (c && c.offline) return this.drawerOffline(c);
		if (!c) return {
			title: [ E('span', { 'class': 'vt-drawer-name' }, [ names.normMac(mac) ? fmt.mac(mac) : _('Unknown device', 'vantage') ]) ],
			body: [ E('div', { 'class': 'vt-empty' }, [ icon('wifi'), E('p', { 'class': 'vt-empty-title' }, [ _('Not connected') ]), E('p', {}, [ _('This station is not associated right now.') ]) ]) ]
		};

		var r = c.gone ? null : st.staRates[c.mac], hist = st.clientHist[c.mac] || [];
		var exp = c.exp || insight.experience(c);
		/* #110: a weak station far away on purpose can be left out of the
		   warnings; shown while it is weak or set so, and then kept while
		   its details are open (a signal around the line would make the
		   row come and go under the pointer) */
		var quietOn = !!(this.quiet && this.quiet[c.mac]);
		if (quietOn || (c.signal != null && c.signal < insight.WEAK_DBM)) this.quietShown = c.mac;
		var quietRow = !c.gone && (quietOn || this.quietShown === c.mac) ? this.quietRow(c, quietOn) : '';
		/* a paired access point's station is in no warning here (isWeak) */
		if (c.ap) quietRow = '';
		var radio = this.m.radios.filter(function(x) { return x.id === c.radio; })[0];

		var title = this.drawerWho(c);

		var rename = this.el.renameBtn = this.canWrite ? E('button', { 'type': 'button', 'class': 'vt-btn vt-btn-ghost', 'click': function() { self.startRename(c); } }, [ icon('pencil'), E('span', {}, [ c.alias ? _('Rename', 'vantage') : _('Name this device') ]) ]) : '';
		var sigSeries = hist.map(function(p) { return [ p[0], p[1] ]; }).filter(function(p) { return isFinite(p[1]); });
		/* dBm as headroom above -95 dBm: -30 dBm at the top, the -75 dBm
		   weak-signal line dashed */
		var sigSpark = sparkline(sigSeries.map(function(p) { return [ p[0], Math.max(0, 95 - p[1]) ]; }), [ 1 ], 65, 'vt-spark-' + (c.band || 'x'),
			{ thresh: 95 + insight.WEAK_DBM, threshLabel: fmt.dbm(insight.WEAK_DBM) });
		var sigVals = sigSeries.map(function(p) { return -p[1]; });

		var body = [
			c.gone ? E('div', { 'class': 'vt-banner vt-banner-muted' }, [ icon('info'), E('span', {}, [ _('Disconnected %s; shown from the last sample.').format(fmt.ago(Date.now() - c.goneAt)) ]) ]) : ''
		].concat(c.ap && !c.gone ? [ E('div', { 'class': 'vt-banner vt-banner-muted' }, [ icon('info'), E('span', {}, [ _('Connected to %s, a paired access point: signal, link rates and traffic as it reports them.').format(c.ap.name) ]) ]) ] : [], [
			/* no link to the access point's own LuCI: its address is text only */
			E('div', { 'class': 'vt-dactions' }, [ rename, c.ap ? '' : this.pageLink(insight.PAGES.wireless, _('Wireless settings')) ]),
			this.el.renameSlot = E('div', { 'class': 'vt-rename-slot' }),
			quietRow,
			c.gone ? '' : E('div', { 'class': 'vt-expcard vt-expcard-' + exp.level }, [
				exp.score == null ? '' : E('div', { 'class': 'vt-ring vt-tn' }, [ this.ring(exp.score), E('span', { 'class': 'vt-ring-n' }, [ String(exp.score) ]) ]),
				E('div', { 'class': 'vt-expcard-text' }, [
					E('div', { 'class': 'vt-expcard-grade' }, [ exp.score == null ? exp.grade : _('%s experience').format(exp.grade) ]),
					E('div', { 'class': 'vt-expcard-reason' }, [ exp.reason ]),
					exp.factors.length > 1 ? E('ul', { 'class': 'vt-factors' }, exp.factors.filter(function(f) { return f.cost > 0; }).map(function(f) {
						return E('li', {}, [ E('span', { 'class': 'vt-tn' }, [ '−' + f.cost ]), E('span', {}, [ f.text ]) ]);
					})) : ''
				])
			]),
			E('div', { 'class': 'vt-dgrid' }, [
				E('div', { 'class': 'vt-dcard' }, [
					E('div', { 'class': 'vt-dcard-label' }, [ _('Signal') ]),
					E('div', { 'class': 'vt-dcard-value' }, [ c.gone ? fmt.DASH : fmt.dbm(c.signal) ]),
					E('div', { 'class': 'vt-dcard-sub' }, [ c.gone ? '' : c.level.word + (sigVals.length > 1 ? ' · ' + _('range %s … %s').format(fmt.dbm(Math.min.apply(null, sigVals)), fmt.dbm(Math.max.apply(null, sigVals))) : '') ]),
					sigSpark
				]),
				E('div', { 'class': 'vt-dcard' }, [
					E('div', { 'class': 'vt-dcard-label' }, [ _('Throughput', 'vantage') ]),
					E('div', { 'class': 'vt-dcard-value' }, [ r ? fmt.bits(r.tx + r.rx) : fmt.DASH ]),
					E('div', { 'class': 'vt-dcard-sub vt-tn' }, [ r ? '↓ ' + fmt.bits(r.tx) + ' · ↑ ' + fmt.bits(r.rx) : _('measuring') ]),
					sparkline(hist, [ 2, 3 ], 0, 'vt-spark-' + (c.band || 'x'), { min: 1000, scale: bitsLabel, ceil: rateCeil })
				])
			]),
			c.ap ? this.section(_('Link', 'vantage'), [ E('dl', { 'class': 'vt-kvs' }, [
				kv(_('To device'), c.tx ? c.tx.label : fmt.DASH),
				kv(_('From device'), c.rx ? c.rx.label : fmt.DASH)
			]) ]) : this.section(_('Link', 'vantage'), [ E('dl', { 'class': 'vt-kvs' }, [
				kv(_('To device'), c.tx ? [ c.tx.label, c.tx.detail ? E('small', {}, [ c.tx.detail ]) : '' ] : fmt.DASH),
				kv(_('From device'), c.rx ? [ c.rx.label, c.rx.detail ? E('small', {}, [ c.rx.detail ]) : '' ] : fmt.DASH),
				kv(_('Generation', 'vantage'), c.gen ? [ c.gen, c.legacyOnRadio ? E('small', { 'class': 'vt-t-warn' }, [ _('older than the radio (%s)').format(radio && radio.gen || '') ]) : '' ] : fmt.DASH),
				kv(_('Capabilities', 'vantage'), [ c.wmm ? 'WMM' : null, c.mfp ? _('PMF') : null, c.caps && c.caps.rrm ? '802.11k' : null, c.caps && c.caps.mbo ? 'MBO' : null ].filter(Boolean).join(' · ') || fmt.DASH),
				kv(_('Noise / SNR'), c.noise != null && c.signal != null ? fmt.dbm(c.noise) + ' · ' + (c.signal - c.noise) + ' dB' : E('span', { 'class': 'vt-muted' }, [ _('not reported by the driver') ]))
			]) ]),
			this.section(_('Connection'), [ E('dl', { 'class': 'vt-kvs' }, [
				kv(_('Network'), [ c.ssid, ' ', bandBadge(c.band) ]),
				/* a channel that is not known is a dash, as on the tiles, and
				   a width that is not known is left out: neither is made up */
				c.ap ? kv(_('Access point'), [ c.ap.name, c.ap.addr ? E('small', {}, [ c.ap.addr ]) : '', alsoLine(c.ap) ]) :
					kv(_('Radio', 'vantage'), !radio ? c.radio : radio.channel && radio.width ? _('%s · channel %d · %d MHz').format(radio.id, radio.channel, radio.width)
						: radio.id + ' · ' + (radio.channel ? _('channel %d').format(radio.channel) : fmt.DASH))
			].concat(c.ap && c.ap.bssid ? [ kv(_('BSSID'), [ fmt.mac(c.ap.bssid), c.ap.channel ? E('small', {}, [ _('channel %d').format(c.ap.channel) ]) : '' ]) ] : [],
				/* on the interface of one of the network's VLANs (#164) */
				c.vlanIf ? [ kv(_('Interface'), c.vlanIf) ] : [], [
				kv(_('Connected for'), c.gone ? fmt.DASH : fmt.duration(c.connected)),
				kv(_('Last activity', 'vantage'), c.inactive == null || c.gone ? fmt.DASH : fmt.ago(c.inactive)),
				kv(_('Seen since'), c.firstSeen ? (c.isNew ? _('%s (new this session)').format(new Date(c.firstSeen).toLocaleTimeString()) : _('before this page opened')) : fmt.DASH)
			])) ]),
			c.ap ? '' : this.section(_('Traffic'), [ E('dl', { 'class': 'vt-kvs' }, [
				kv(_('Downloaded', 'vantage'), fmt.bytes(c.txBytes)),
				kv(_('Uploaded', 'vantage'), fmt.bytes(c.rxBytes)),
				kv(_('Frames to device'), c.txPackets ? _('%s sent · %s retried · %s failed').format(fmt.count(c.txPackets), fmt.pct(c.txRetries / Math.max(1, c.txPackets) * 100, 1), fmt.pct(c.txFailed / Math.max(1, c.txPackets + c.txFailed) * 100, 1)) : fmt.DASH)
			]) ]),
			this.section(_('Identity'), [ E('dl', { 'class': 'vt-kvs' }, [
				kv(_('MAC address'), this.copyLine(c.macLabel), true),
				kv(_('Address type'), c.isPrivate ? _('Private Wi-Fi address (randomised by the device)') : (c.vendor ? _('Globally unique · %s').format(c.vendor) : _('Globally unique'))),
				kv(_('IP addresses'), c.ips && c.ips.length ? c.ips.map(this.addrLine, this) : E('span', { 'class': 'vt-muted' }, [ _('not known to this AP') ]), true),
				madeName(c) ? '' : kv(_('Name from'), this.sourceText(c)),
				c.wps && c.nameSource !== 'wps' ? kv(_('WPS device name'), c.wps) : ''
			]) ])
		]);
		return { title: title, body: body };
	},

	drawerWired: function(c) {
		var self = this, r = this.listRate(c), shared = c.shared ? this.st.devRates[c.port] : null;
		var theirs = this.theirs(c), ours = c.shared && !!r && !theirs;
		var counting = this.st.traffic;
		var title = this.drawerWho(c);
		var rename = this.el.renameBtn = this.canWrite ? E('button', { 'type': 'button', 'class': 'vt-btn vt-btn-ghost', 'click': function() { self.startRename(c); } }, [ icon('pencil'), E('span', {}, [ c.alias ? _('Rename', 'vantage') : _('Name this device') ]) ]) : '';
		var speed = c.speed ? model.speedLabel(c.speed) : fmt.DASH;
		var body = [
			/* a paired access point's host: no LuCI page of this device is
			   about it, and none of the access point's is linked (its
			   address is text only) */
			E('div', { 'class': 'vt-dactions' }, [ rename, c.ap ? '' : this.pageLink(insight.PAGES.network, _('Interfaces')) ]),
			this.el.renameSlot = E('div', { 'class': 'vt-rename-slot' }),
			c.ap ? this.section(_('Connection'), [ E('dl', { 'class': 'vt-kvs' }, [
				kv(_('Access point'), [ c.ap.name, c.ap.addr ? E('small', {}, [ c.ap.addr ]) : '', alsoLine(c.ap) ]),
				kv(_('Port'), c.ap.port, true),
				kv(_('Link', 'vantage'), c.ap.speed ? model.speedLabel(c.ap.speed) : fmt.DASH),
				kv(_('Traffic'), r ? '↓ ' + fmt.bits(r.tx) + ' · ↑ ' + fmt.bits(r.rx) : E('span', { 'class': 'vt-muted' }, [ _('not reported') ]))
			]) ]) : this.section(_('Connection'), [ E('dl', { 'class': 'vt-kvs' }, [
				kv(_('Port'), typeof c.port === 'string' && c.port ? this.portRef(c.port) : c.port, true),
				kv(_('Link', 'vantage'), c.carrier === false ? _('down') : c.shared ? [ _('Shared by %d devices').format(c.peers),
					E('small', {}, [ c.switch ? _('behind %s, VLAN %d').format(c.switch.name, c.switch.vlan) : _('the port: %s').format(speed) ]) ]
					: c.switchPort ? [ speed, E('small', {}, [ _('switch port %s').format(c.switchPort) ]) ] : speed),
				c.switch ? kv(_('Switch ports'), switchLines(c.switch).map(function(l) { return E('div', {}, [ l ]); })) : '',
				kv(_('Traffic'), theirs ? [
					'↓ ' + fmt.bits(r.tx) + ' · ↑ ' + fmt.bits(r.rx),
					E('small', {}, [ _('Counted by %s on its port %s').format(theirs.name, theirs.port) ]),
					shared ? E('small', {}, [ _('the port in total: %s').format('↓ ' + fmt.bits(shared.tx) + ' · ↑ ' + fmt.bits(shared.rx)) ]) : ''
				] : ours ? [
					'↓ ' + fmt.bits(r.tx) + ' · ↑ ' + fmt.bits(r.rx),
					E('small', {}, [ this.trafficEvery() ]),
					E('small', {}, [ _('Not counted: traffic with devices on the same network') ])
				].concat(this.trafficNotes().map(function(n) { return E('small', {}, [ n ]); }), [
					shared ? E('small', {}, [ _('the port in total: %s').format('↓ ' + fmt.bits(shared.tx) + ' · ↑ ' + fmt.bits(shared.rx)) ]) : ''
				]) : c.shared || (c.mixed && !r) ? [
					E('span', { 'class': 'vt-muted' }, [ _('Not counted per device on a shared port') ])
				].concat(counting && counting.acct === false ? [ E('small', {}, [ _('Connection accounting is off on this router: per-device traffic counts nothing') ]) ] : [], [
					shared ? E('small', {}, [ _('the port in total: %s').format('↓ ' + fmt.bits(shared.tx) + ' · ↑ ' + fmt.bits(shared.rx)) ]) : ''
				]) : r ?'↓ ' + fmt.bits(r.tx) + ' · ↑ ' + fmt.bits(r.rx) : _('measuring')),
				kv(_('Network'), [ c.network || c.bridge || fmt.DASH, c.vlan != null ? E('small', {}, [ _('VLAN %d').format(c.vlan) ]) : '' ]),
				kv(_('Last heard'), c.seen == null ? _('static entry') : fmt.ago(c.seen * 1000))
			].concat(c.behind ? [ kv(_('Access point'), [ c.behind.name, E('small', {}, [ _('its port %s').format(c.behind.port) ]), alsoLine(c.behind) ]) ] : [])) ]),
			this.section(_('Identity'), [ E('dl', { 'class': 'vt-kvs' }, [
				kv(_('MAC address'), this.copyLine(c.macLabel), true),
				c.own ? kv(_('Access point'), [ c.own.name, E('small', {}, [ this.ownText(c.own) ]) ]) : '',
				kv(_('Address type'), c.isPrivate ? _('Private address (randomised by the device)') : (c.vendor ? _('Globally unique · %s').format(c.vendor) : _('Globally unique'))),
				kv(_('IP addresses'), c.ips && c.ips.length ? c.ips.map(this.addrLine, this) : E('span', { 'class': 'vt-muted' }, [ _('not known to this device') ]), true),
				madeName(c) ? '' : kv(_('Name from'), this.sourceText(c))
			]) ])
		];
		return { title: title, body: body };
	},

	/* a named device that is not connected: what is known of it, and its
	   name to change or remove as for one that is */
	drawerOffline: function(c) {
		var self = this;
		var rename = this.el.renameBtn = this.canWrite ? E('button', { 'type': 'button', 'class': 'vt-btn vt-btn-ghost', 'click': function() { self.startRename(c); } }, [ icon('pencil'), E('span', {}, [ _('Rename', 'vantage') ]) ]) : '';
		/* the vendor table comes only when a name needs it: here for these details */
		if (!c.isPrivate) this.loadOui();
		return { title: this.drawerWho(c), body: [
			E('div', { 'class': 'vt-banner vt-banner-muted' }, [ icon('info'), E('span', {}, [ _('Not connected right now. A wired device that stays quiet is forgotten after about five minutes.') ]) ]),
			E('div', { 'class': 'vt-dactions' }, [ rename ]),
			this.el.renameSlot = E('div', { 'class': 'vt-rename-slot' }),
			this.section(_('Identity'), [ E('dl', { 'class': 'vt-kvs' }, [
				kv(_('MAC address'), c.macLabel, true),
				kv(_('Address type'), c.isPrivate ? _('Private address (randomised by the device)') : (c.vendor ? _('Globally unique · %s').format(c.vendor) : _('Globally unique'))),
				c.ips.length ? kv(_('Last address'), c.ips.join('\n'), true) : '',
				c.lastSeen != null ? kv(_('Last seen'), [ fmt.ago(Date.now() - c.lastSeen), E('small', {}, [ new Date(c.lastSeen).toLocaleTimeString() ]) ]) : '',
				kv(_('Name from'), this.sourceText(c))
			]) ])
		] };
	},

	sourceText: function(c) {
		switch (c.nameSource) {
		case 'alias': return _('Your name for this device');
		case 'dns': return _('Reverse DNS of its address');
		case 'mdns': return _('mDNS announcement');
		case 'dhcp': return _('DHCP hostname');
		case 'wps': return _('The name the device announces (WPS)');
		}
		return _('Nothing better known');
	},

	ring: function(score) {
		var s = svgRoot('vt-ring-svg', '0 0 36 36');
		var c = 2 * Math.PI * 15.5, f = Math.max(0, Math.min(100, score)) / 100 * c;
		var track = document.createElementNS(SVGNS, 'circle');
		track.setAttribute('cx', '18'); track.setAttribute('cy', '18'); track.setAttribute('r', '15.5');
		track.setAttribute('class', 'vt-ring-track');
		var arc = document.createElementNS(SVGNS, 'circle');
		arc.setAttribute('cx', '18'); arc.setAttribute('cy', '18'); arc.setAttribute('r', '15.5');
		arc.setAttribute('class', 'vt-ring-arc');
		arc.setAttribute('stroke-dasharray', f.toFixed(2) + ' ' + c.toFixed(2));
		s.appendChild(track);
		s.appendChild(arc);
		return s;
	},

	/* inline alias editor; Enter saves, Escape cancels, empty clears */
	startRename: function(c) {
		var self = this;
		this.nameForm({ editing: { mac: c.mac }, value: c.alias || '', icon: (this.aliases[c.mac] && this.aliases[c.mac].icon) || null, icons: names.ICONS,
			placeholder: _('e.g. Living room TV', 'vantage'), label: _('Device name'), group: _('Device type'),
			save: function(name, ic) { return self.saveAlias(c.mac, name, ic); } });
	},

	/* a port's name (#196), in the same form: what the port leads to, its
	   icon a station's or an access point's */
	startPortRename: function(dev) {
		var self = this, named = this.portName(dev);
		this.nameForm({ editing: { port: dev }, value: named ? named.name : '', icon: named ? named.icon : null, icons: names.PORT_ICONS,
			placeholder: _('e.g. Upstairs access point'), label: _('Port name'), group: _('What the port leads to'),
			save: function(name, ic) { return self.savePort(dev, name, ic); } });
	},

	/* The name form in the drawer's slot. o: editing (what ui.editing
	   holds while it is open), value and icon (the stored ones), icons
	   (to pick from), placeholder, label, group (the picks' name), save
	   (name, icon) -> Promise<true | false | error text> */
	nameForm: function(o) {
		var self = this, slot = this.el.renameSlot, chosen = { icon: o.icon };
		/* this editor, and no other one opened later (for another client,
		   or for this one again) */
		var me = this.ui.editing = o.editing;
		var err = E('p', { 'class': 'vt-form-err', 'role': 'alert', 'hidden': 'hidden' });
		var input = E('input', { 'type': 'text', 'class': 'vt-rename-input', 'maxlength': String(names.NAME_MAX * 2), 'autocomplete': 'off',
			'placeholder': o.placeholder, 'aria-label': o.label });
		input.value = o.value;
		var iconBtns = o.icons.map(function(ic) {
			return E('button', { 'type': 'button', 'class': 'vt-icon-pick', 'title': ic, 'aria-label': ic, 'aria-pressed': String(chosen.icon === ic),
				'click': function(ev) {
					chosen.icon = chosen.icon === ic ? null : ic;
					iconBtns.forEach(function(b) { b.setAttribute('aria-pressed', String(b.getAttribute('aria-label') === chosen.icon)); });
				} }, [ icon(ic) ]);
		});
		function save() {
			/* one save at a time: Enter does not pass the disabled button */
			if (saveBtn.disabled) return;
			var v = names.validateAlias(input.value);
			if (!v.ok) { txt(err, v.error); err.hidden = false; input.focus(); return; }
			saveBtn.disabled = true;
			o.save(v.value, chosen.icon).then(function(ok) {
				saveBtn.disabled = false;
				if (typeof ok === 'string') { txt(err, ok); err.hidden = false; return; }
				if (!ok) { txt(err, _('Could not save the name (no permission or the device refused it).')); err.hidden = false; return; }
				/* a save that finishes late: its name shows for its client
				   (the page is rebuilt), and an editor opened since keeps
				   its form (paintDrawer leaves an open one alone) */
				if (self.ui.editing === me) self.ui.editing = null;
				self.rerender();
			});
		}
		/* the details are painted anew: the keyboard goes back to their
		   control for the name (el.renameBtn, as they built it now) */
		function cancel() {
			self.ui.editing = null; dom.content(slot, []); self.paintDrawer();
			if (self.el.renameBtn) self.el.renameBtn.focus();
		}
		input.addEventListener('keydown', function(ev) {
			if (ev.key === 'Enter') { ev.preventDefault(); save(); }
		});
		var saveBtn = E('button', { 'type': 'button', 'class': 'vt-btn vt-btn-primary', 'click': save }, [ _('Save') ]);
		/* Escape ends the form from any of its controls, the text field or
		   a button: left to the page (handleKey) it would close the details */
		dom.content(slot, [ E('div', { 'class': 'vt-rename', 'keydown': function(ev) {
			if (ev.key === 'Escape') { ev.preventDefault(); ev.stopPropagation(); cancel(); }
		} }, [
			E('label', { 'class': 'vt-rename-label' }, [ _('Name'), input ]),
			E('div', { 'class': 'vt-icon-picks', 'role': 'group', 'aria-label': o.group }, iconBtns),
			err,
			E('div', { 'class': 'vt-rename-actions' }, [
				saveBtn,
				E('button', { 'type': 'button', 'class': 'vt-btn', 'click': cancel }, [ _('Cancel') ]),
				o.value ? E('button', { 'type': 'button', 'class': 'vt-btn vt-btn-ghost', 'click': function() { input.value = ''; save(); } }, [ _('Remove name') ]) : '',
				E('span', { 'class': 'vt-hint' }, [ _('Stored on this device in /etc/config/vantage') ])
			])
		]) ]);
		input.focus();
	},

	/* #110: whether a station's weak signal stays out of the warnings; a
	   checkbox for a login that may name stations, else a line when set */
	quietRow: function(c, on) {
		var self = this, key = names.normMac(c.mac), busy = this.quietBusy || {}, said = this.quietSaid || {};
		if (!this.canWrite) return on ? E('p', { 'class': 'vt-quiet vt-muted' }, [ _('Its weak signal is left out of the warnings.') ]) : '';
		var box = E('input', { 'type': 'checkbox' });
		/* the drawer is rebuilt on every poll: what is under way and what
		   the last attempt said come from the view, not this row */
		box.checked = on;
		box.disabled = !!busy[key];
		box.addEventListener('change', function() { box.disabled = true; self.saveQuiet(c.mac, box.checked); });
		return E('label', { 'class': 'vt-quiet' }, [ box, E('span', {}, [ _('Don\'t warn about its signal') ]),
			E('span', { 'class': 'vt-quiet-err', 'role': 'status' }, [ said[key] || '' ]) ]);
	},

	drawerRadio: function(id) {
		var self = this, r = this.m.radios.filter(function(x) { return x.id === id; })[0];
		if (!r) return { title: [ E('span', { 'class': 'vt-drawer-name' }, [ _('Unknown radio') ]) ], body: [ E('p', { 'class': 'vt-empty-inline' }, [ _('This radio is not reported any more.') ]) ] };
		var rr = this.st.radioRates[r.id], ins = this.st.radioInsights[r.id] || { notes: [] };
		var clients = this.m.clients.filter(function(c) { return c.radio === r.id && !c.peer; });
		return {
			title: [ E('span', { 'class': 'vt-drawer-ico' }, [ icon('radio') ]), E('div', { 'class': 'vt-drawer-titles' }, [
				E('div', { 'class': 'vt-drawer-name' }, [ r.bandLabel + ' · ' + (r.gen || r.id) ]),
				E('div', { 'class': 'vt-drawer-sub vt-mono' }, [ r.id + (r.htmode ? ' · ' + r.htmode : '') ])
			]) ],
			body: [
				E('div', { 'class': 'vt-dactions' }, [ this.pageLink(insight.PAGES.wireless, _('Radio settings')) ]),
				E('div', { 'class': 'vt-dgrid' }, [
					E('div', { 'class': 'vt-dcard' }, [ E('div', { 'class': 'vt-dcard-label' }, [ _('Channel') ]), E('div', { 'class': 'vt-dcard-value' }, [ r.channel ? String(r.channel) : fmt.DASH ]), E('div', { 'class': 'vt-dcard-sub' }, [ [ r.width ? _('%s MHz').format(r.width) : null, r.freq ? fmt.mhz(r.freq) : null ].filter(Boolean).join(' · ') ]) ]),
					E('div', { 'class': 'vt-dcard' }, [ E('div', { 'class': 'vt-dcard-label' }, [ _('Traffic') ]), E('div', { 'class': 'vt-dcard-value' }, [ rr ? fmt.bits(rr.tx + rr.rx) : fmt.DASH ]), E('div', { 'class': 'vt-dcard-sub vt-tn' }, [ rr ? '↓ ' + fmt.bits(rr.tx) + ' · ↑ ' + fmt.bits(rr.rx) : '' ]), sparkline(this.st.hist.net[r.id] || [], [ 2, 1 ], 0, 'vt-spark-' + (r.band || 'x'), { min: 1000, scale: bitsLabel, ceil: rateCeil }) ])
				]),
				ins.notes.length ? E('ul', { 'class': 'vt-notes' }, ins.notes.map(function(n) { return E('li', { 'class': 'vt-note vt-note-' + n.level }, [ icon(n.level === 'warn' ? 'warn' : 'info', 'vt-ico-sm'), E('span', {}, [ n.text ]) ]); })) : '',
				this.section(_('Radio', 'vantage'), [ E('dl', { 'class': 'vt-kvs' }, [
					kv(_('Status'), r.disabled ? _('Disabled') : r.up ? _('Up', 'vantage') : _('Down', 'vantage')),
					kv(_('Mode'), [ r.htmode || fmt.DASH, r.hwmodes ? E('small', {}, [ r.hwmodes ]) : '' ]),
					kv(_('Centre frequency'), r.spectrum ? _('%d MHz (%d–%d MHz)').format(r.spectrum.centre, r.spectrum.lo, r.spectrum.hi) : fmt.DASH),
					kv(_('Tx power'), r.txpower != null ? _('%s dBm').format(r.txpower) + (r.txpowerCfg != null && r.txpowerCfg !== r.txpower ? ' ' + _('(configured %d dBm, limited by regulatory rules)').format(r.txpowerCfg) : '') : fmt.DASH),
					/* a placeholder from the driver says why there is none */
					r.noise != null ? kv(_('Noise floor'), fmt.dbm(r.noise))
						: r.noiseRaw != null ? kv(_('Noise floor'), E('span', { 'class': 'vt-muted' }, [ _('not reported (driver placeholder %s)').format(fmt.dbm(r.noiseRaw)) ])) : '',
					kv(_('Country'), r.country || fmt.DASH)
				]) ]),
				this.section(_('Clients on this radio'), clients.length ? [ E('div', { 'class': 'vt-dlist' }, clients.map(function(c) {
					return E('button', { 'type': 'button', 'class': 'vt-dlist-row', 'data-mac': c.mac, 'click': function() { self.openDrawer('client', c.mac); } }, [
						avatar(c, true), E('span', { 'class': 'vt-dlist-name' }, [ c.name ]),
						E('span', { 'class': 'vt-signal' }, [ signalGlyph(c.level), E('span', { 'class': 'vt-tn' }, [ fmt.dbm(c.signal) ]) ])
					]);
				})) ] : [ E('p', { 'class': 'vt-empty-inline' }, [ _('No clients connected') ]) ])
			]
		};
	},

	/* A port (#196): what its cell of the Ports tile says, in full, the
	   wired hosts learned on it, and its name: what it leads to, set or
	   removed here by a login that may name things (startPortRename). id:
	   a port of the tile, or the device a wired host was learned on where
	   that is none of them (a swconfig VLAN's, a network's own port). The
	   name is the device's: a swconfig chip's port has none, its hosts
	   being its VLAN's device's. Where the hosts cannot be told apart by
	   port, none are listed */
	drawerPort: function(id) {
		var self = this, m = this.m, st = this.st;
		var p = (m.ports || []).filter(function(x) { return x.id === id; })[0] || null;
		var dev = p ? p.dev : id, key = p && p.sw ? null : id;
		/* a swconfig port that is the one port of several VLANs has the
		   hosts of each one's device */
		var devs = p ? p.devs : [ id ];
		var hosts = (m.wiredHosts || []).filter(function(c) { return !c.ap && devs.indexOf(c.port) >= 0; });
		/* the wired list filters by one device: a control for each with hosts */
		var listed = devs.filter(function(d) { return hosts.some(function(c) { return c.port === d; }); });
		var named = key ? this.portName(key) : null;
		var title = function(name, sub) {
			return [ E('span', { 'class': 'vt-drawer-ico' }, [ icon(named && named.icon ? named.icon : 'port') ]), E('div', { 'class': 'vt-drawer-titles' }, [
				E('div', { 'class': 'vt-drawer-name' }, [ name ]), E('div', { 'class': 'vt-drawer-sub vt-mono' }, [ sub ]) ]) ];
		};
		/* a device the poll does not report (portHere): said of this
		   port, whatever else is reported. Its name, kept in the config,
		   can be removed here by a login that may name things
		   (dropPortName), where the poll can tell that the port is away
		   (portAway): nothing else leads to it */
		var drop = this.portDrop && this.portDrop.dev === id ? this.portDrop : null;
		if (!p && !hosts.length && !this.portHere(id)) return { title: title(named ? named.name : id, named ? id : _('Port')), body: [
			E('p', { 'class': 'vt-empty-inline' }, [ _('This port is not reported right now.') ])
		].concat(drop && drop.said ? [ E('p', { 'class': 'vt-form-err', 'role': 'alert' }, [ drop.said ]) ] : [],
			named && this.canWrite && names.validPortDev(id) && this.portAway(id) ? [ E('div', { 'class': 'vt-rename-actions' }, [
				E('button', { 'type': 'button', 'class': 'vt-btn vt-btn-ghost', 'click': function() { self.dropPortName(id); } }, [ _('Remove name') ]),
				E('span', { 'class': 'vt-hint' }, [ _('Stored on this device in /etc/config/vantage') ])
			]) ] : []) };
		/* a line's device that is no port of the tile (a VLAN of a swconfig
		   switch, opened from its gateway's details) is the line's too */
		var up = p ? null : (m.uplinks || []).filter(function(u) { return u.dev === id || u.statsDev === id; })[0] || null;
		var line = p ? p.lines.length > 0 : !!up, c = p ? p.counters : null, counted = [];
		var r = p ? (p.link && !p.sw ? st.devRates[p.id] || null : null) : st.devRates[id] || null;
		if (c && (c.rxErrors || c.txErrors)) counted.push(_('Errors: %s in · %s out').format(fmt.count(c.rxErrors), fmt.count(c.txErrors)));
		if (c && (c.rxDropped || c.txDropped)) counted.push(_('Dropped: %s in · %s out').format(fmt.count(c.rxDropped), fmt.count(c.txDropped)));
		if (c && c.collisions) counted.push(_('Collisions: %s').format(fmt.count(c.collisions)));
		var rename = this.el.renameBtn = this.canWrite && key && names.validPortDev(key) ? E('button', { 'type': 'button', 'class': 'vt-btn vt-btn-ghost', 'click': function() { self.startPortRename(key); } },
			[ icon('pencil'), E('span', {}, [ named ? _('Rename', 'vantage') : _('Name this port') ]) ]) : '';
		/* luci.vantage wired listed no bridge's hosts (crowded): who is on
		   a bridge's port is not known. A network's own port has its
		   hosts from the neighbours, whatever the bridges hold */
		var crowded = !!(this.lastRaw && this.lastRaw.fdbCrowded) && !devs.some(function(d) { return (m.routedDevs || []).indexOf(d) >= 0; });
		/* PORT_HOSTS of its hosts, and the way to the rest: the Clients
		   tile's wired list, or here where the layout hides that tile
		   (kept open in ui.drawer, so until the drawer shows another) */
		var tile = this.el.clients, away = !!tile && !tile.getClientRects().length, open = this.ui && this.ui.drawer;
		var more = open && open.all && open.kind === 'port' && open.id === id ? 0 : Math.max(0, hosts.length - PORT_HOSTS);
		var ways = away ? (more ? [ E('button', { 'type': 'button', 'class': 'vt-btn vt-btn-ghost', 'click': function() {
			if (!self.ui.drawer) return;
			self.ui.drawer.all = true;
			self.paintDrawer();
			var row = self.el.drawerBody.querySelectorAll('.vt-dlist-row')[PORT_HOSTS];
			if (row) row.focus();
		} }, [ _('+%d more').format(more) ]) ] : []) : listed.map(function(d) {
			return E('button', { 'type': 'button', 'class': 'vt-btn vt-btn-ghost', 'click': function() { self.closeDrawer(); self.showWired(d); } }, [ _('Show the devices on %s').format(d) ]);
		}).concat(more ? [ E('span', { 'class': 'vt-hint' }, [ _('+%d more').format(more) ]) ] : []);
		return {
			title: title(named ? named.name : p ? p.name : id, p && p.sw ? _('Port %s of %s').format(p.sw.num, p.sw.name) : named ? id : _('Port')),
			body: [
				E('div', { 'class': 'vt-dactions' }, [ rename, this.pageLink(insight.PAGES.network, _('Interfaces')) ]),
				this.el.renameSlot = E('div', { 'class': 'vt-rename-slot' }),
				this.section(_('Connection'), [ E('dl', { 'class': 'vt-kvs' }, [
					p ? kv(_('Link', 'vantage'), p.link === null ? fmt.DASH : !p.link ? _('No link') : p.speed ? model.speedLabel(p.speed) : _('link up')) : '',
					/* as the cell counts: ↓ to the devices on the port; on a line's port, from the internet */
					p && p.sw ? '' : kv(_('Traffic'), r ? (line ? '↓ ' + fmt.bits(r.rx) + ' · ↑ ' + fmt.bits(r.tx) : '↓ ' + fmt.bits(r.tx) + ' · ↑ ' + fmt.bits(r.rx)) : fmt.DASH),
					line ? kv(_('Uplink', 'vantage'), p ? p.lines.join(', ') : up.iface) : ''
				]) ]),
				counted.length ? this.section(_('Counters since boot'), counted.map(function(t) { return E('p', { 'class': 'vt-dline vt-tn' }, [ t ]); })) : '',
				dev ? this.section(_('Devices on this port'), hosts.length ? [ E('div', { 'class': 'vt-dlist' }, hosts.slice(0, hosts.length - more).map(function(h) {
					return E('button', { 'type': 'button', 'class': 'vt-dlist-row', 'data-mac': h.mac, 'click': function() { self.openDrawer('client', h.mac); } }, [ avatar(h, true), E('span', { 'class': 'vt-dlist-name' }, [ h.name ]) ]);
				})), ways.length ? E('div', { 'class': 'vt-dactions' }, ways) : '' ] : crowded ? [
					E('p', { 'class': 'vt-empty-inline' }, [ _('Too many devices to list') ]),
					E('p', { 'class': 'vt-empty-inline' }, [ _('The bridges have learned so many addresses that listing them here would strain this device.') ])
				] : [ E('p', { 'class': 'vt-empty-inline' }, [ _('No devices heard on this port') ]) ]) : ''
			]
		};
	},

	/* the main line (id ''), whichever interface it is, or one line by
	   its interface: still that one after a failover makes it the main
	   line, and said to be down when it is no line any more (never
	   another interface under its name) */
	drawerUplink: function(id) {
		var m = this.m, st = this.st, lines = m.uplinks || [];
		var up = id ? lines.filter(function(x) { return x.iface === id; })[0] : m.uplink;
		var r = up && up === m.uplink ? st.uplinkRate : model.lineRate(up, st.devRates);
		var hist = up ? st.hist.net[lineKey(up)] : null, several = lines.length > 1;
		var tunR = up && up.tunnel ? st.devRates[up.tunnel.dev] || null : null;
		function errors(n) { return fmt.N_(n, '%s error', '%s errors').format(fmt.count(n)); }
		if (id && !up) return {
			title: [ E('span', { 'class': 'vt-drawer-ico' }, [ icon('globe') ]), E('div', { 'class': 'vt-drawer-titles' }, [
				E('div', { 'class': 'vt-drawer-name' }, [ _('Uplink · %s').format(id) ])
			]) ],
			body: [
				E('div', { 'class': 'vt-dactions' }, [ this.pageLink(insight.PAGES.network, _('Interfaces')) ]),
				E('p', { 'class': 'vt-empty-inline' }, [ _('This line is down or has no default route now.') ])
			]
		};
		if (!up) return { title: [ E('span', { 'class': 'vt-drawer-name' }, [ _('Uplink', 'vantage') ]) ], body: [ E('p', { 'class': 'vt-empty-inline' }, [ _('No interface with a route is up.') ]) ] };
		var s = up.stats || {};
		/* a router behind another NAT (model.lineNat): said here, plain,
		   and in no health check: it is how the line is, not a fault */
		var nat = model.lineNat(up);
		var natText = nat === 'private' ? _('This line has a private address (%s): another router, or the provider, translates addresses in front of this one (double NAT). Port forwards can be reached from the internet only where that one passes them on.').format(lineAddr(up))
			: nat === 'shared' ? _('This line has a shared address (%s): the provider translates addresses for many customers (carrier-grade NAT). Port forwards cannot be reached from the internet over IPv4.').format(lineAddr(up)) : null;
		return {
			title: [ E('span', { 'class': 'vt-drawer-ico' }, [ icon('globe') ]), E('div', { 'class': 'vt-drawer-titles' }, [
				E('div', { 'class': 'vt-drawer-name' }, [ _('Uplink · %s').format(up.iface) ]),
				E('div', { 'class': 'vt-drawer-sub vt-mono' }, [ up.l3dev + (up.dev !== up.l3dev ? ' → ' + up.dev : '') ])
			]) ],
			body: [
				E('div', { 'class': 'vt-dactions' }, [ this.pageLink(insight.PAGES.network, _('Interfaces')), this.pageLink(insight.PAGES.realtime, _('Realtime graphs')) ]),
				E('div', { 'class': 'vt-dgrid' }, [
					E('div', { 'class': 'vt-dcard' }, [ E('div', { 'class': 'vt-dcard-label' }, [ _('From network') ]), E('div', { 'class': 'vt-dcard-value' }, [ r ? fmt.bits(r.rx) : fmt.DASH ]), E('div', { 'class': 'vt-dcard-sub' }, [ _('received on %s').format(up.dev) ]) ]),
					E('div', { 'class': 'vt-dcard' }, [ E('div', { 'class': 'vt-dcard-label' }, [ _('To network') ]), E('div', { 'class': 'vt-dcard-value' }, [ r ? fmt.bits(r.tx) : fmt.DASH ]), E('div', { 'class': 'vt-dcard-sub' }, [ _('sent on %s').format(up.dev) ]) ])
				]),
				E('div', { 'class': 'vt-dspark' }, [ sparkline(hist || [], [ 1, 2 ], 0, 'vt-spark-up', { min: 1000, scale: bitsLabel, ceil: rateCeil }) ]),
				natText ? E('ul', { 'class': 'vt-notes' }, [ E('li', { 'class': 'vt-note vt-note-info' }, [ icon('info', 'vt-ico-sm'), E('span', {}, [ natText ]) ]) ]) : '',
				this.section(_('Link', 'vantage'), [ E('dl', { 'class': 'vt-kvs' }, [
					kv(_('Carrier'), up.carrier === false ? _('No link') : _('Up', 'vantage')),
					kv(_('Speed', 'vantage'), model.speedLabel(up.speed)),
					kv(_('Protocol'), up.proto || fmt.DASH),
					kv(_('Interface up for'), up.uptime != null ? fmt.duration(up.uptime) : fmt.DASH),
					/* a full-tunnel VPN over this line: ordinary traffic goes through it */
					up.tunnel ? kv(_('Tunnel'), up.tunnel.iface + (up.tunnel.proto ? ' · ' + up.tunnel.proto : '')) : '',
					up.tunnel ? kv(_('In the tunnel'), tunR ? '↓ ' + fmt.bits(tunR.rx) + ' · ↑ ' + fmt.bits(tunR.tx) : fmt.DASH) : ''
				]) ]),
				this.section(_('Addresses'), [ E('dl', { 'class': 'vt-kvs' }, [
					kv(_('IPv4'), up.ipv4.length ? up.ipv4.map(this.addrLine, this) : fmt.DASH, true),
					kv(_('IPv6'), up.ipv6.length ? up.ipv6.map(this.addrLine, this) : fmt.DASH, true),
					/* the prefix the provider delegated, where there is one */
					up.prefix6 && up.prefix6.length ? kv(_('IPv6 prefix'), up.prefix6.join('\n'), true) : '',
					kv(_('Gateway'), up.gateway ? this.addrLine(up.gateway) : fmt.DASH, true),
					/* beside other lines, the metric says which one the kernel takes */
					several ? kv(_('Route metric'), up.metric != null ? String(up.metric) : fmt.DASH, true) : '',
					kv(_('DNS'), up.dns.length ? up.dns.map(this.addrLine, this) : fmt.DASH, true)
				]) ]),
				this.section(_('Counters since boot'), [ E('dl', { 'class': 'vt-kvs' }, [
					kv(_('Received', 'vantage'), fmt.bytes(s.rx_bytes) + ' · ' + errors(+s.rx_errors || 0)),
					kv(_('Sent', 'vantage'), fmt.bytes(s.tx_bytes) + ' · ' + errors(+s.tx_errors || 0)),
					kv(_('Dropped', 'vantage'), _('%s in · %s out').format(fmt.count(+s.rx_dropped || 0), fmt.count(+s.tx_dropped || 0)))
				]) ])
			]
		};
	},

	drawerDevice: function() {
		var d = this.m.device, cpu = this.cpuShown(), temps = this.st.temps || [];
		return {
			title: [ E('span', { 'class': 'vt-drawer-ico' }, [ icon('ap') ]), E('div', { 'class': 'vt-drawer-titles' }, [
				E('div', { 'class': 'vt-drawer-name' }, [ d.model ]),
				E('div', { 'class': 'vt-drawer-sub' }, [ d.hostname || '' ])
			]) ],
			body: [
				E('div', { 'class': 'vt-dactions' }, [ this.pageLink([ 'admin', 'system', 'system' ], _('System settings')), this.pageLink(insight.PAGES.processes, _('Processes')) ]),
				this.section(_('Device'), [ E('dl', { 'class': 'vt-kvs' }, [
					kv(_('Model'), d.model),
					kv(_('Platform', 'vantage'), [ d.target || fmt.DASH, d.system ? E('small', {}, [ d.system ]) : '' ]),
					kv(_('Firmware', 'vantage'), d.firmware || fmt.DASH),
					this.builtRow(d.built),
					kv(_('Kernel'), d.kernel || fmt.DASH),
					kv(_('Uptime'), d.uptime != null ? fmt.duration(d.uptime) : fmt.DASH),
					kv(_('Local time'), d.localtime != null ? new Date(d.localtime * 1000).toISOString().replace('T', ' ').replace(/\.\d+Z$/, '') : fmt.DASH, true)
				]) ]),
				this.deviceNets(),
				this.section(_('Load'), [ E('dl', { 'class': 'vt-kvs' }, [
					kv(_('CPU', 'vantage'), cpu ? fmt.N_(cpu.cores.length || 1, '%s over %d core', '%s over %d cores').format(fmt.pct(cpu.pct), cpu.cores.length || 1) : fmt.DASH),
					kv(_('Load average', 'vantage'), d.load.map(fmt.load).join(' · ')),
					kv(_('Memory in use'), d.memory ? _('%s of %s').format(fmt.bytes(d.memory.used), fmt.bytes(d.memory.total)) : fmt.DASH)
				]) ]),
				/* every sensor, the hottest first: the System tile names
				   that one and keeps the others in a tooltip */
				temps.length ? this.section(_('Temperature'), [ E('dl', { 'class': 'vt-kvs' }, temps.map(function(t) {
					return kv(t.name || _('Sensor'), fmt.celsius(t.celsius));
				})) ], 'vt-dsec-temps') : ''
			]
		};
	},

	/* this device's own networks, each with the addresses it has there
	   (#213): the path's node has room for one. Those that are up or
	   hold an address, a line to the internet among them
	   (model.addrNets): an access point's LAN is its line */
	deviceNets: function() {
		var self = this, nets = (this.m.addrNets || []).filter(function(n) { return n && (n.up || (n.addrs || []).length); });
		if (!nets.length) return '';
		return this.section(_('Networks', 'vantage'), [ E('dl', { 'class': 'vt-kvs' }, nets.slice(0, NETS_SHOWN).map(function(n) {
			return kv([ n.name, n.dev && n.dev !== n.name ? E('small', {}, [ n.dev ]) : '' ], (n.addrs || []).length ? n.addrs.map(function(a) { return self.addrLine(a.addr); }) : n.up ? fmt.DASH : _('down'), true);
		})), nets.length > NETS_SHOWN ? E('span', { 'class': 'vt-hint' }, [ _('+%d more').format(nets.length - NETS_SHOWN) ]) : '' ], 'vt-dsec-nets');
	}
};

return baseclass.extend({
	methods: METHODS
});

},
"vantage.fmt": function(){
const baseclass=load("baseclass");
'use strict';
'require baseclass';

/* Number and text formatting for the Vantage dashboard. Pure functions:
   no DOM, no rpc. Every function accepts junk (null, strings, NaN) and
   returns a placeholder instead of "NaN" or "undefined". */

var DASH = '—';

function num(v) { if (v == null || v === '') return null; v = +v; return isFinite(v) ? v : null; }

/* 3 significant digits, at most 2 decimals: 1.23, 12.3, 123 */
function sig3(v) {
	return v >= 100 ? v.toFixed(0) : v >= 10 ? v.toFixed(1) : v.toFixed(2).replace(/\.?0+$/, '') || '0';
}

/* Characters that reorder or hide text (bidi controls, zero-width, C0/C1
   controls, fillers, tag characters). Client-chosen names and SSIDs may
   carry them; they become a visible replacement mark. ZWJ/ZWNJ and the
   emoji presentation selectors are kept. */
var UNSAFE_TEXT = /[\u0000-\u001f\u007f-\u009f\u00ad\u034f\u061c\u115f\u1160\u17b4\u17b5\u180e\u200b\u200e\u200f\u2028-\u202e\u2060-\u206f\u3164\ufe00-\ufe0d\ufeff\uffa0\ufff9-\ufffb]|\uDB40[\uDC00-\uDC7F]/g;

/* the unit traffic reads in: bits (as always) or bytes, as the Vantage
   theme's Appearance picked (the dashboard sets it from data-vt-units) */
var SPEED_UNITS = 'bits';

return baseclass.extend({
	DASH: DASH,

	/* N_() with English's rule where no catalogue has the string: LuCI
	   picks the form by the language's rule even then, and a one-form
	   language (Japanese, Korean...) would show "2 radio up" */
	N_: function(n, singular, plural, ctx) {
		var t = N_(n, singular, plural, ctx);
		if (n !== 1 && t === singular) return plural;
		if (n === 1 && t === plural) return singular;
		return t;
	},

	/* "Dropped: 0 in · 3 out" as its label and the rest, at the first
	   colon (Chinese's too), so that a narrow cell can break between the
	   two (#168): [ 'Dropped: ', '0 in · 3 out' ]; a text without one: [ text ] */
	labelled: function(text) {
		var m = /^(.*?[:\uff1a]\s*)(.+)$/.exec(String(text == null ? '' : text));
		return m ? [ m[1], m[2] ] : [ String(text == null ? '' : text) ];
	},

	/* the traffic's unit, 'bits' or 'bytes' */
	speedUnits: function() { return SPEED_UNITS; },

	setSpeedUnits: function(u) { if (u === 'bytes' || u === 'bits') SPEED_UNITS = u; },

	/* the parts, always in bits: link and PHY rates are negotiated
	   bitrates, so they don't follow the traffic unit pick */
	bitParts: function(bps) {
		bps = num(bps);
		if (bps == null || bps < 0) return { v: DASH, u: '' };
		var u = [ _('bit/s', 'vantage'), _('kbit/s', 'vantage'), _('Mbit/s'), _('Gbit/s', 'vantage'), _('Tbit/s') ], i = 0;
		while (bps >= 1000 && i < u.length - 1) { bps /= 1000; i++; }
		return { v: i === 0 ? bps.toFixed(0) : sig3(bps), u: u[i] };
	},

	/* bits per second -> { v: '372', u: 'Mbit/s' }; as bytes (the theme's
	   Appearance) the same traffic reads /8, in decimal B/s steps */
	bitsParts: function(bps) {
		if (SPEED_UNITS !== 'bytes') return this.bitParts(bps);
		bps = num(bps);
		if (bps == null || bps < 0) return { v: DASH, u: '' };
		bps /= 8;
		var u = [ _('B/s', 'vantage'), _('kB/s', 'vantage'), _('MB/s', 'vantage'), _('GB/s', 'vantage'), _('TB/s', 'vantage') ], i = 0;
		while (bps >= 1000 && i < u.length - 1) { bps /= 1000; i++; }
		return { v: i === 0 ? bps.toFixed(0) : sig3(bps), u: u[i] };
	},

	bits: function(bps) {
		var p = this.bitsParts(bps);
		return p.u ? p.v + ' ' + p.u : p.v;
	},

	/* a download and upload rate for a row, as { dn, up, unit }: one
	   unit for both when they read in the same one ('376', '3.4',
	   'Mbit/s'), else each with its own and unit '' */
	rateParts: function(down, up) {
		var a = this.bitsParts(down), b = this.bitsParts(up);
		if (a.u && a.u === b.u) return { dn: a.v, up: b.v, unit: a.u };
		return { dn: a.u ? a.v + ' ' + a.u : a.v, up: b.u ? b.v + ' ' + b.u : b.v, unit: '' };
	},

	/* '↓ 376  ↑ 3.4 Mbit/s', '↓ 12.3 Mbit/s  ↑ 800 bit/s'; 'idle' when
	   nothing moves */
	rates: function(down, up) {
		if (num(down) === 0 && num(up) === 0) return _('idle');
		var p = this.rateParts(down, up);
		return '↓ ' + p.dn + '  ↑ ' + p.up + (p.unit ? ' ' + p.unit : '');
	},

	/* a count, its thousands set apart by a narrow no-break space (as SI
	   writes them) from five digits on: 20224239 -> '20 224 239' */
	count: function(n) {
		n = num(n);
		if (n == null) return DASH;
		var s = String(Math.round(Math.abs(n)));
		if (s.length > 4) s = s.replace(/\B(?=(\d{3})+$)/g, '\u202f');
		return (n < 0 ? '−' : '') + s;
	},

	/* binary units for memory/storage */
	bytes: function(b) {
		b = num(b);
		if (b == null || b < 0) return DASH;
		var u = [ _('B', 'vantage'), _('KiB', 'vantage'), _('MiB', 'vantage'), _('GiB', 'vantage'), _('TiB', 'vantage'), _('PiB') ], i = 0;
		while (b >= 1024 && i < u.length - 1) { b /= 1024; i++; }
		return (i === 0 ? b.toFixed(0) : b >= 100 ? b.toFixed(0) : b >= 10 ? b.toFixed(1) : b.toFixed(2)) + ' ' + u[i];
	},

	/* PHY rate from iwinfo (kbit/s) -> '576 Mbit/s' */
	phyRate: function(kbit) {
		kbit = num(kbit);
		if (kbit == null || kbit <= 0) return DASH;
		var p = this.bitParts(kbit * 1000);
		return p.u ? p.v + ' ' + p.u : p.v;
	},

	pct: function(p, digits) {
		p = num(p);
		if (p == null) return DASH;
		return p.toFixed(digits || 0) + '%';
	},

	/* seconds -> '5d 23h', '4h 12m', '3m 20s', '12s' */
	duration: function(s) {
		s = num(s);
		if (s == null || s < 0) return DASH;
		s = Math.floor(s);
		var d = Math.floor(s / 86400), h = Math.floor(s % 86400 / 3600), m = Math.floor(s % 3600 / 60);
		if (d) return d + 'd ' + h + 'h';
		if (h) return h + 'h ' + m + 'm';
		if (m) return m + 'm ' + (s % 60) + 's';
		return s + 's';
	},

	/* milliseconds since -> 'just now', '12 s ago', '3 min ago' */
	ago: function(ms) {
		ms = num(ms);
		if (ms == null || ms < 0) return DASH;
		var s = Math.round(ms / 1000);
		if (s < 3) return _('just now', 'vantage');
		if (s < 60) return _('%d s ago', 'vantage').format(s);
		if (s < 3600) return _('%d min ago', 'vantage').format(Math.floor(s / 60));
		return _('%d h ago', 'vantage').format(Math.floor(s / 3600));
	},

	/* whole days since -> 'today', '12 days ago', '5 months ago', '3 years
	   ago': days for two months, months for two years, then full years */
	daysAgo: function(d) {
		d = num(d);
		if (d == null || d < 0) return DASH;
		d = Math.floor(d);
		if (d < 1) return _('today');
		if (d < 60) return this.N_(d, '%d day ago', '%d days ago').format(d);
		if (d < 731) return this.N_(Math.round(d / 30.44), '%d month ago', '%d months ago').format(Math.round(d / 30.44));
		return this.N_(Math.floor(d / 365.25), '%d year ago', '%d years ago').format(Math.floor(d / 365.25));
	},

	dbm: function(v) {
		v = num(v);
		if (v == null || v === 0) return DASH;
		return (v < 0 ? '−' + Math.abs(v) : String(v)) + ' ' + _('dBm');
	},

	/* load average as reported by system.info (fixed point, 65536 = 1.0) */
	load: function(v) {
		v = num(v);
		return v == null ? DASH : (v / 65536).toFixed(2);
	},

	/* degrees Celsius, whole: 77.8 -> '78 °C' (no-break space) */
	celsius: function(c) {
		c = num(c);
		return c == null ? DASH : Math.round(c) + '\u00a0°C';
	},

	/* upper-case, colon separated; anything else is returned unchanged */
	mac: function(mac) {
		var s = String(mac == null ? '' : mac).trim();
		return /^([0-9a-f]{2}[:-]){5}[0-9a-f]{2}$/i.test(s) ? s.replace(/-/g, ':').toUpperCase() : s;
	},

	/* last two octets: '53:C1', what tells devices apart in a one-line
	   name; '' for anything but a MAC */
	macTail: function(mac) {
		var m = this.mac(mac);
		return /^([0-9A-F]{2}:){5}[0-9A-F]{2}$/.test(m) ? m.slice(12) : '';
	},

	/* Client- or radio-supplied text for display: control, reordering and
	   a list of zero-width characters (UNSAFE_TEXT) become U+FFFD and long
	   values are cut (by code point) with an ellipsis. The result is still
	   only ever used as a text node. Only the first 2 * maxLen + 2 code
	   units are read: each code point takes two at most, and one becomes
	   one, so the rest cannot change the result */
	safeText: function(s, maxLen) {
		if (s == null) return '';
		maxLen = maxLen > 1 ? maxLen : 64;
		var chars = Array.from(String(s).slice(0, 2 * maxLen + 2).replace(UNSAFE_TEXT, '\ufffd'));
		return chars.length > maxLen ? chars.slice(0, maxLen - 1).join('') + '…' : chars.join('');
	},

	/* frequency MHz -> '5975 MHz' / '5.975 GHz' is less readable; keep MHz */
	mhz: function(v) {
		v = num(v);
		return v ? _('%s MHz').format(v) : DASH;
	}
});

},
"vantage.fwglance": function(){
const baseclass=load("baseclass");
'use strict';
'require baseclass';

/* Firewall at a glance: what a firewall configuration (uci `firewall`, as
   `uci get` returns it) lets in from the internet, read the way fw4
   (firewall4 as OpenWrt 25.12 ships it, /usr/share/ucode/fw4.uc) reads
   it. Pure functions over the config and the interface dump; the view
   renders the result. What fw4 does that this follows:
   - options parse like fw4's parse_options: booleans are 1/on/true/yes
     and 0/off/false/no, policies and targets match by prefix in any case
     ('acc' is accept, an empty value the first choice), and a value fw4
     cannot parse makes it skip the whole section;
   - a switched-off or skipped zone does not exist: rules naming it are
     skipped, and its networks, like an uplink no zone holds or the
     family a zone leaves out, meet the `defaults` policies;
   - zones match devices: networks on one device (a modem's wan and
     wan_4, wan and wan6) are one, whichever of them a zone names;
   - zone policies fall back to `defaults`, whose own fallback is DROP; a
     zone's forward policy only covers traffic back out of the same zone,
     so traffic into another zone without a forwarding or rule meets
     defaults.forward;
   - a forwarding or rule from '*' applies to every zone, the internet's
     included;
   - protocols: unset is tcp and udp; 'tcpudp', 6, 17, 1 and 58 are
     spelled out; 'all' matches everything; fw4 drops a leading '!'; ports
     only apply to tcp and udp;
   - an ipset limits who connects only when it matches the source
     address;
   - a rule without a target does nothing; a redirect whose target is not
     snat is a DNAT, to the router itself without dest_ip, else for each
     family to the first dest_ip address of that family (masked to the
     prefix given), and is skipped from '*' or without a source zone;
   - a script include needs fw4_compatible (default on, except for
     /etc/firewall.user).
   A zone faces the internet when it masquerades (masq or masq6), holds an
   uplink (an interface with the IPv4 default route and a public address,
   or the IPv6 default route and a global address or delegated prefix: a
   router with public addresses routes without NAT), or by OpenWrt's
   naming is called wan or wan6 or holds the wan or wan6 network. It
   then does so for both families, whichever the uplink's: IPv6 can
   come in over an IPv4 uplink's device without this seeing an IPv6
   uplink there (a prefix routed to the lan), so a rule of the other
   family from such a zone is listed and warned about all the same.
   Some setups depend on what fw4 does at run time in ways this does not
   follow: a zone with covered subnets (it takes some source addresses,
   on any device when it names none), several zones that can take
   traffic on an internet device (the first in config order wins; device
   names compare as patterns, and a device need not be in the dump), and
   internet rules or port forwards that use a set this config does not
   define and enable (its definition may come from a service this cannot
   see). Nor can it place an IPv6 default route that is no uplink (no
   global address or prefix on its interface, or on a device behind
   another router) and that no internet zone takes: where IPv6 comes in
   is then not known. For those it gives no verdict (complex lists why),
   and the warnings it would give are only settings to check
   (unconfirmed). */

/* ports whose exposure from the internet deserves a warning: the router's
   own SSH, telnet and web admin */
var ADMIN_PORTS = [ 22, 23, 80, 443 ];
/* the device fw4 puts in place of an excluded '+': none has that name */
var NEVER = '/never/';
/* control messages and multicast membership: open nothing a scanner
   could talk to */
var QUIET_PROTO = /^(icmp|ipv6-icmp|igmp)$/;
/* UDP ports a router answers as a client: DHCP (68), DHCPv6 (546) */
var CLIENT_UDP = [ 68, 546 ];
/* IPsec passed on to a host behind the router: OpenWrt's stock
   Allow-IPSec-ESP and Allow-ISAKMP are forward rules into lan. To the
   router itself they reach its own IKE responder: an opening */
var IPSEC_PROTO = /^(esp|ah)$/;
var IPSEC_UDP = [ 500, 4500 ];

var WAN = /^wan6?$/;

/* IPv4 blocks of the IANA special-purpose registry that are not globally
   reachable, plus multicast, as [ octets..., prefix length, reachable ]:
   numbers, not dotted text. The most specific block decides, so the two
   reachable anycast addresses inside 192.0.0.0/24 count as public. */
var SPECIAL4 = [
	[ 0, 0, 0, 0, 8, false ],          /* "this network" */
	[ 10, 0, 0, 0, 8, false ],         /* private */
	[ 100, 64, 0, 0, 10, false ],      /* shared (CGNAT) */
	[ 127, 0, 0, 0, 8, false ],        /* loopback */
	[ 169, 254, 0, 0, 16, false ],     /* link local */
	[ 172, 16, 0, 0, 12, false ],      /* private */
	[ 192, 0, 0, 0, 24, false ],       /* IETF protocol assignments */
	[ 192, 0, 0, 9, 32, true ],        /* PCP anycast */
	[ 192, 0, 0, 10, 32, true ],       /* TURN anycast */
	[ 192, 0, 2, 0, 24, false ],       /* documentation */
	[ 192, 88, 99, 2, 32, false ],     /* 6a44 relay anycast */
	[ 192, 168, 0, 0, 16, false ],     /* private */
	[ 198, 18, 0, 0, 15, false ],      /* benchmarking */
	[ 198, 51, 100, 0, 24, false ],    /* documentation */
	[ 203, 0, 113, 0, 24, false ],     /* documentation */
	[ 224, 0, 0, 0, 4, false ],        /* multicast */
	[ 240, 0, 0, 0, 4, false ]         /* reserved, limited broadcast */
];

function num4(o) { return ((o[0] << 24) >>> 0) + (o[1] << 16) + (o[2] << 8) + o[3]; }

function public4(addr) {
	var o = String(addr || '').split('.');
	if (o.length !== 4 || o.some(function(x) { return !/^\d{1,3}$/.test(x) || +x > 255; })) return false;
	var n = num4(o.map(Number)), best = null;
	SPECIAL4.forEach(function(b) {
		var mask = b[4] ? (0xffffffff << (32 - b[4])) >>> 0 : 0;
		if (((n & mask) >>> 0) === ((num4(b) & mask) >>> 0) && (!best || b[4] > best[4])) best = b;
	});
	return !best || best[5];
}

/* ---- fw4's option parsers; null is a value fw4 refuses */

function lc(v) { return String(v).toLowerCase(); }

/* to_array: a uci list as it is, an option split at blanks */
function toArray(v) {
	if (Array.isArray(v)) return v.map(String);
	if (v == null) return [];
	v = String(v).trim();
	return v === '' ? [] : v.split(/[ \t]+/);
}

function invert(v) {
	var neg = false;
	v = String(v).replace(/^[ \t]*!/, function() { neg = true; return ''; }).trim();
	return v.length ? { invert: neg, val: v } : null;
}

function bool(v) {
	if (v === '1' || v === 'on' || v === 'true' || v === 'yes') return true;
	if (v === '0' || v === 'off' || v === 'false' || v === 'no') return false;
	return null;
}

function oneOf(choices) {
	return function(v) {
		v = lc(v);
		for (var i = 0; i < choices.length; i++)
			if (choices[i].substr(0, v.length) === v) return choices[i];
		return null;
	};
}

var policy = oneOf([ 'accept', 'reject', 'drop' ]);
var target = oneOf([ 'accept', 'reject', 'drop', 'notrack', 'helper', 'mark', 'dscp', 'dnat', 'snat', 'masquerade' ]);
var includeType = oneOf([ 'script', 'nftables' ]);

function family(v) {
	if (v === 'any' || v === 'all' || v === '*') return 0;
	if (v === 'inet' || v.indexOf('4') > -1) return 4;
	return v.indexOf('6') > -1 ? 6 : null;
}

function str(v) { return v; }
function identifier(v) { return /^[a-zA-Z_.][a-zA-Z0-9\/_.-]*$/.test(v) ? v : null; }
function device(v) { return invert(v); }

/* -> [ name ]: 'tcpudp' is two */
function protocol(v) {
	var p = invert(v);
	if (!p) return null;
	switch (lc(p.val)) {
	case 'all': case 'any': case '*': return [ 'all' ];
	case '1': case 'icmp': return [ 'icmp' ];
	case '58': case 'icmpv6': case 'ipv6-icmp': return [ 'ipv6-icmp' ];
	case 'tcpudp': return [ 'tcp', 'udp' ];
	case '6': return [ 'tcp' ];
	case '17': return [ 'udp' ];
	}
	return [ lc(p.val) ];
}

function port(v) {
	var p = invert(v), m = p && /^([0-9]{1,5})([-:]([0-9]{1,5}))?$/.exec(p.val);
	if (!m) return null;
	var lo = +m[1], hi = m[3] ? +m[3] : lo;
	return (lo > hi || hi > 65535) ? null : { invert: p.invert, min: lo, max: hi };
}

function mac(v) {
	var m = invert(v);
	return m && /^[0-9a-f]{1,2}([:-][0-9a-f]{1,2}){5}$/i.test(m.val) ? m : null;
}

/* a set reference: its name, then the direction of each of its fields
   ('src', 'dst' or null: the set's own) */
function setmatch(v) {
	var m = invert(v);
	if (!m) return null;
	var name = /^[^ \t]+/.exec(m.val)[0];
	var dir = m.val.slice(name.length).trim().split(/[ \t,]/).slice(0, 3).map(function(d) {
		return (d === 'dst' || d === 'dest') ? 'dst' : d === 'src' ? 'src' : null;
	});
	return { invert: m.invert, val: name, dir: dir };
}

/* an ipset's match entry -> { dir, type } */
function ipsettype(v) {
	var m = /^(src|dst|dest)_(.+)$/.exec(v);
	var t = oneOf([ 'ip', 'port', 'mac', 'net', 'set' ])(m ? m[2] : v);
	return t ? { dir: (!m || m[1] === 'src') ? 'src' : 'dst', type: t } : null;
}

/* ucode's +val: a number, NaN refused */
function int(v) {
	if (/^\s*[+-]?(inf|nan)/i.test(v)) return null;
	var n = Number(v);
	return n === n ? n : null;
}

function limit(v) {
	var l = invert(v), m = l && /^([0-9]+)(\/([a-z]+))?$/.exec(l.val);
	return m && (!m[3] || oneOf([ 'second', 'minute', 'hour', 'day' ])(m[3])) ? l : null;
}

var rejectCode = oneOf([ 'tcp-reset', 'port-unreachable', 'admin-prohibited', 'host-unreachable', 'no-route' ]);

/* conntrack helpers firewall4 defines (/usr/share/firewall4/helpers); fw4
   refuses any other name */
var HELPERS = [ 'amanda', 'ftp', 'RAS', 'Q.931', 'irc', 'netbios-ns', 'pptp', 'sane', 'sip', 'snmp', 'tftp', 'rtsp' ];
function cthelper(v) {
	var h = invert(v);
	return h && HELPERS.indexOf(h.val) >= 0 ? h : null;
}

/* inet_pton: a dotted quad without leading zeros, or IPv6 with an
   optional :: and trailing quad -> [ byte ], null when it is neither */
function ipBytes(a) {
	a = String(a);
	var q = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(a);
	if (q) {
		q = q.slice(1);
		return q.every(function(x) { return (x === '0' || x[0] !== '0') && +x <= 255; }) ? q.map(Number) : null;
	}
	if (a.indexOf(':') < 0) return null;
	var tail = [], m = /^(.*:)(\d{1,3}(?:\.\d{1,3}){3})$/.exec(a);
	if (m) {
		tail = ipBytes(m[2]);
		if (!tail) return null;
		a = /::$/.test(m[1]) ? m[1] : m[1].slice(0, -1);
	}
	var halves = a.split('::');
	if (halves.length > 2) return null;
	var groups = function(s) { return s === '' ? [] : s.split(':'); };
	var head = groups(halves[0]), rest = halves.length === 2 ? groups(halves[1]) : [];
	var need = 8 - tail.length / 2, n = head.length + rest.length;
	if (head.concat(rest).some(function(g) { return !/^[0-9a-f]{1,4}$/i.test(g); })) return null;
	if (halves.length === 2 ? n > need - 1 : n !== need) return null;
	while (halves.length === 2 && head.length + rest.length < need) head.push('0');
	var out = [];
	head.concat(rest).forEach(function(g) { var x = parseInt(g, 16); out.push(x >> 8, x & 255); });
	return out.concat(tail);
}

/* the leading one bits of a mask, -1 when they are not contiguous */
function maskBits(m) {
	var bits = 0, zero = false;
	for (var i = 0; i < m.length; i++) {
		for (var b = 7; b >= 0; b--) {
			if (m[i] & (1 << b)) { if (zero) return -1; bits++; }
			else zero = true;
		}
	}
	return bits;
}

/* the address with all but its first `bits` bits cleared */
function masked(bytes, bits) {
	return bytes.map(function(x, i) {
		var b = Math.max(0, Math.min(8, bits - 8 * i));
		return x & ((0xff << (8 - b)) & 0xff);
	});
}

function cmpBytes(a, b) {
	for (var i = 0; i < a.length; i++) if (a[i] !== b[i]) return a[i] - b[i];
	return 0;
}

/* an address, address/bits, address/mask or range -> { family, all,
   bytes, bits, nc } or { family, all, range: [ lo, hi ] } (all: the
   whole address space, as 0.0.0.0/0 or ::/0; nc: a mask that is not
   a prefix, for which fw4 writes a masked comparison); null when it is
   malformed, undefined when it is no address (a network name) */
function subnet(s) {
	var p = s.split('/'), r, a, b, bits, m;
	if (p.length === 2) {
		a = ipBytes(p[0]);
		if (!a) return null;
		b = ipBytes(p[1]);
		if (b) {
			if (b.length !== a.length) return null;
			bits = maskBits(b);
			return { family: a.length === 4 ? 4 : 6, all: bits === 0, nc: bits < 0,
				bytes: bits < 0 ? a.map(function(x, i) { return x & b[i]; }) : a, bits: bits };
		}
		/* the length is a number as ucode converts one: a sign, then
		   digits (decimal, 0x, 0b, 0o); none, or a bare 0b or 0o, is 0.
		   Not followed: a blank before it, a blank or sign after 0b or 0o */
		m = /^([-+]?)(0x[0-9a-f]+|0b[01]*|0o[0-7]*|\d*)$/i.exec(p[1]);
		if (!m) return null;
		bits = Number(m[2]) || 0;
		/* a negative length compares the address's last bits instead
		   (::1234/-64), all of them when none is left to compare */
		if (m[1] === '-' && bits > 0)
			return { family: a.length === 4 ? 4 : 6, nc: true, bytes: a, bits: -1,
				all: bits === a.length * 8 && a.every(function(x) { return x === 0; }) };
		return { family: a.length === 4 ? 4 : 6, all: bits === 0, bytes: a, bits: bits };
	}
	if (p.length > 2) return null;
	r = s.split('-');
	if (r.length === 2 && ipBytes(r[0])) {
		a = ipBytes(r[0]);
		b = ipBytes(r[1]);
		if (!b || b.length !== a.length) return null;
		return { family: a.length === 4 ? 4 : 6, range: [ a, b ],
			all: a.every(function(x) { return x === 0; }) && b.every(function(x) { return x === 255; }) };
	}
	a = ipBytes(s);
	return a ? { family: a.length === 4 ? 4 : 6, all: false, bytes: a, bits: a.length * 8 } : undefined;
}

/* ---- the interface dump */

/* an up interface with the default route of a family ('0.0.0.0' or '::') */
function routes(i, target) {
	return !!i.up && Array.isArray(i.route) && i.route.some(function(r) { return r && r.target === target && +r.mask === 0; });
}

function isUplink(i) {
	return routes(i, '0.0.0.0') && (i['ipv4-address'] || []).some(function(a) { return a && public4(a.address); });
}

/* private-use and link-local IPv4: what a router hands the devices behind
   it (a carrier's shared range is the carrier's, and is not) */
function private4(addr) {
	var o = String(addr || '').split('.').map(Number);
	return o.length === 4 && (o[0] === 10 || (o[0] === 172 && (o[1] & 0xf0) === 16) || (o[0] === 192 && o[1] === 168) || (o[0] === 169 && o[1] === 254));
}

/* global unicast, the addresses whose first three bits are 001: IPv6
   has no private range inside them */
function global6(a) {
	var b = a && a.address != null ? ipBytes(a.address) : null;
	return !!b && b.length === 16 && (b[0] & 0xe0) === 0x20;
}

function l3(i) { return i.l3_device != null ? i.l3_device : i.device; }

/* network.interface dump -> { name: { up, uplink, uplink4, route6,
   device, zone, addrs, ips } }, null when there is none. As fw4 reads
   it: the device is l3_device, else device; addrs are the interface's
   subnets (what its name stands for in a rule), ips the router's own
   addresses on it as bytes. uplink: it holds the IPv4 default route and
   a public address (uplink4), or the IPv6 default route and a global
   address or delegated prefix; IPv6 makes none on a device behind
   another router: one whose IPv4 default route runs over a private or
   link-local address (an access point's bridge), where IPv6 has passed
   that router too. route6: it holds the IPv6 default route and is no
   uplink by it, so where that route leads is not known. */
function interfaces(dump) {
	if (!Array.isArray(dump)) return null;
	var out = Object.create(null), inner = Object.create(null);
	var list = function(v) { return (Array.isArray(v) ? v : []).filter(function(a) { return a && a.address && ipBytes(a.address); }); };
	dump.forEach(function(i) {
		if (i && i.interface && l3(i) && routes(i, '0.0.0.0') && !isUplink(i) && (i['ipv4-address'] || []).some(function(a) { return a && private4(a.address); }))
			inner[String(l3(i))] = true;
	});
	dump.forEach(function(i) {
		if (!i || !i.interface) return;
		var dev = l3(i);
		var own = list(i['ipv4-address']).concat(list(i['ipv6-address']),
			list((Array.isArray(i['ipv6-prefix-assignment']) ? i['ipv6-prefix-assignment'] : []).map(function(p) { return p && p['local-address']; })));
		var u4 = isUplink(i), r6 = routes(i, '::');
		var u6 = r6 && !(dev && inner[String(dev)]) && list(i['ipv6-address']).concat(list(i['ipv6-prefix'])).some(global6);
		out[String(i.interface)] = {
			up: !!i.up, uplink: u4 || u6, uplink4: u4, route6: r6 && !u6,
			device: dev ? String(dev) : null,
			zone: (i.data && i.data.zone) ? String(i.data.zone) : null,
			addrs: own.map(function(a) {
				var b = ipBytes(a.address);
				return { family: b.length === 4 ? 4 : 6, all: +a.mask === 0, bytes: b, bits: +a.mask };
			}),
			ips: own.map(function(a) { return ipBytes(a.address); })
		};
	});
	return out;
}

/* ---- ports and protocols */

function inRange(p) { return function(r) { return p >= r[0] && p <= r[1]; }; }

/* ports: null (every port) or { pos: [ [ min, max ] ], neg: [...] } */
function hasPort(ports, p) {
	return !ports || ((!ports.pos.length || ports.pos.some(inRange(p))) && !ports.neg.some(inRange(p)));
}

function portRanges(list) {
	if (!list || !list.length) return null;
	var pr = function(neg) { return list.filter(function(x) { return x.invert === neg; }).map(function(x) { return [ x.min, x.max ]; }); };
	return { pos: pr(false), neg: pr(true) };
}

function rangeText(rs) {
	return rs.map(function(r) { return r[0] === r[1] ? String(r[0]) : r[0] + '-' + r[1]; }).join(', ');
}

/* every port in the ranges is one of the list */
function within(rs, list) {
	return rs.length > 0 && rs.every(function(r) {
		if (r[1] - r[0] >= list.length) return false;
		for (var x = r[0]; x <= r[1]; x++) if (list.indexOf(x) < 0) return false;
		return true;
	});
}

function lenient(fn, v) {
	return toArray(v).map(fn).filter(Boolean).reduce(function(a, x) { return a.concat(x); }, []);
}

/* fw4's infer_family over the families a section refers to -> [ 4 ], [ 6 ],
   [ 4, 6 ], or false when two of them conflict (fw4 skips it) */
function families(fam, refs, has4, has6, redirect) {
	var res = fam;
	for (var i = 0; i < refs.length; i++) {
		if (!refs[i] || refs[i] === res) continue;
		if (!res) { res = refs[i]; continue; }
		return false;
	}
	/* a redirect with neither family nor address is IPv4 (fw4 keeps fw3's
	   behaviour) */
	if (redirect && !res && !has4 && !has6) return res === 0 ? [ 4, 6 ] : [ 4 ];
	if (res == null) res = (has4 && !has6) ? 4 : (has6 && !has4) ? 6 : 0;
	return res ? [ res ] : [ 4, 6 ];
}

function famOf(addrs) {
	var f = 0;
	(addrs || []).forEach(function(a) { f |= a.family === 4 ? 1 : 2; });
	return f === 1 ? 4 : f === 2 ? 6 : f ? 0 : null;
}

return baseclass.extend({
	ADMIN_PORTS: ADMIN_PORTS,

	public4: public4,

	/* uplinks of a network.interface dump: interfaces that are up and hold
	   the IPv4 default route and a public IPv4 address, or the IPv6
	   default route and a global address or delegated prefix. An access
	   point's default route runs to the main router over a private
	   address and does not count, in either family. -> [ interface name ] */
	uplinks: function(ifaces) {
		var ifs = interfaces(ifaces) || {};
		return Object.keys(ifs).filter(function(n) { return ifs[n].uplink; });
	},

	/* values: { section: { '.type', '.name', '.index', option: value } },
	   dump: network.interface dump, or null when it could not be read ->
	   { routed, internet: [ zone ], outside: [...], anyTo, defaults, zones, open,
	     forwards, standard, off, ignored, warnings, complex, includes, level }.
	   level is err, warn, info (open, nothing risky), ok, or unknown (no
	   internet-facing zone or uplink, or a setup this does not follow:
	   complex says why, and unconfirmed holds the warnings that apply if
	   traffic reaches them as configured; either way this cannot tell
	   what the internet reaches, and there are no warnings). Only what this config says: ports UPnP opens at run time
	   and rules in included files are not in it (includes lists those). */
	analyse: function(values, dump) {
		var secs = Object.keys(values || {}).map(function(k) { return values[k]; })
			.filter(function(s) { return s && typeof s === 'object'; })
			.sort(function(a, b) { return (a['.index'] || 0) - (b['.index'] || 0); });
		var of = function(type) { return secs.filter(function(s) { return s['.type'] === type; }); };
		var ifs = interfaces(dump);
		var ups = ifs ? Object.keys(ifs).filter(function(n) { return ifs[n].uplink; }) : [];
		var warnings = [], off = [], ignored = [];

		/* fw4's parse_options: { option: [ parser, default, list ] } ->
		   values, or { bad: option } for a value fw4 refuses */
		var parse = function(s, spec) {
			var out = {};
			for (var k in spec) {
				var fn = spec[k][0], v = s[k] != null ? s[k] : spec[k][1], r;
				if (v == null) { out[k] = null; continue; }
				if (spec[k][2]) {
					r = [];
					var items = toArray(v);
					for (var i = 0; i < items.length; i++) {
						var x = fn(items[i]);
						if (x === null) return { bad: k };
						r = r.concat(x);
					}
					out[k] = r.length ? r : null;
				}
				else {
					if (Array.isArray(v)) return { bad: k };
					r = fn(String(v));
					if (r === null) return { bad: k };
					out[k] = r;
				}
			}
			return out;
		};

		/* an invalid defaults section stops fw4 before it writes any
		   ruleset: what is loaded is then unknown */
		var dsec = of('defaults')[0] || {};
		var DEFS = { input: [ policy, 'drop' ], output: [ policy, 'drop' ], forward: [ policy, 'drop' ],
			tcp_reject_code: [ rejectCode, 'tcp-reset' ], any_reject_code: [ rejectCode, 'port-unreachable' ],
			synflood_rate: [ limit, '25/second' ], synflood_burst: [ int, '50' ], tcp_ecn: [ int ] };
		[ 'drop_invalid', 'syn_flood', 'synflood_protect', 'tcp_syncookies', 'tcp_window_scaling', 'accept_redirects',
			'accept_source_route', 'auto_helper', 'custom_chains', 'disable_ipv6', 'flow_offloading', 'flow_offloading_hw',
			'auto_includes' ].forEach(function(k) { DEFS[k] = [ bool ]; });
		var defs = parse(dsec, DEFS);
		if (defs.bad) {
			warnings.push({ level: 'warn', code: 'defaults-invalid', option: defs.bad });
			defs = { input: 'drop', output: 'drop', forward: 'drop' };
		}

		/* network: an address, or a network name with the dump's addresses
		   -> { invert, text, addrs } (addrs null: unknown, no dump) */
		var network = function(v) {
			var n = invert(v);
			if (!n) return null;
			var s = subnet(n.val);
			if (s === null) return null;
			if (s) return { invert: n.invert, text: n.val, addrs: [ s ] };
			if (!ifs) return { invert: n.invert, text: n.val, addrs: null };
			return ifs[n.val] ? { invert: n.invert, text: n.val, addrs: ifs[n.val].addrs } : null;
		};

		/* zones; a network or device entry is { net | dev, neg }. With the
		   dump a network stands for its device, as fw4 matches it, and a
		   network the dump puts in a zone (data.zone) joins that zone; a
		   network the dump does not have, or without a device, matches
		   nothing. Without it, networks compare by name. */
		var zones = [], lostNets = [];
		var internetish = function(s, nets) {
			return bool(s.masq) || bool(s.masq6) || WAN.test(String(s.name)) || nets.some(function(n) { return WAN.test(n) || ups.indexOf(n) >= 0; });
		};
		var resolve = function(e) {
			if (e.net == null || !ifs) return e;
			var i = ifs[e.net];
			return i && i.device ? { net: e.net, dev: i.device, neg: e.neg } : null;
		};
		of('zone').forEach(function(s) {
			var nets = toArray(s.network).map(invert).filter(function(e) { return e && !e.invert; }).map(function(e) { return e.val; });
			var item = { kind: 'zone', name: s.name != null ? String(s.name) : null };
			/* every option fw4 parses: a value it refuses in any of them
			   skips the zone */
			var z = bool(s.enabled) === false ? null : parse(s, {
				enabled: [ bool, '1' ], name: [ identifier ], family: [ family ],
				network: [ device, null, true ], device: [ device, null, true ], subnet: [ network, null, true ],
				input: [ policy, defs.input ], output: [ policy, defs.output ], forward: [ policy, defs.forward ],
				masq: [ bool ], masq_allow_invalid: [ bool ], masq_src: [ network, null, true ], masq_dest: [ network, null, true ],
				masq6: [ bool ], extra: [ str ], extra_src: [ str ], extra_dest: [ str ], mtu_fix: [ bool ], custom_chains: [ bool ],
				log: [ int ], log_limit: [ limit ], auto_helper: [ bool, '1' ], helper: [ cthelper, null, true ], counter: [ bool, '1' ]
			});
			if (!z || z.bad || !z.name) {
				if (!z) off.push(item);
				else { item.bad = z.bad || 'name'; ignored.push(item); }
				/* its networks fall to the default policies */
				if (internetish(s, nets)) lostNets = lostNets.concat(nets);
				return;
			}
			var ents = (z.network || []).map(function(e) { return { net: e.val, neg: e.invert }; })
				.concat(ifs ? Object.keys(ifs).filter(function(n) { return ifs[n].zone === z.name; }).map(function(n) { return { net: n, neg: false }; }) : [])
				.map(resolve)
				.concat((z.device || []).map(function(e) { return { dev: e.val, neg: e.invert }; }))
				/* fw4 skips a wildcard that is not at the end */
				.filter(function(e) { return e && !(e.dev != null && /\+./.test(e.dev)); })
				/* and makes an excluded '+' a device that never matches */
				.map(function(e) { return (e.neg && e.dev === '+') ? { dev: NEVER, neg: false } : e; });
			zones.push({
				name: z.name, family: z.family || null,
				input: z.input.toUpperCase(), output: z.output.toUpperCase(), forward: z.forward.toUpperCase(),
				masq: !!(z.masq || z.masq6),
				networks: nets,
				pos: ents.filter(function(e) { return !e.neg && e.dev !== '+'; }),
				neg: ents.filter(function(e) { return e.neg; }),
				anyDev: ents.some(function(e) { return !e.neg && e.dev === '+'; }),
				/* covered subnets: fw4 takes only those addresses into the
				   zone (of a family without one, none) */
				subnet: !!z.subnet,
				to: [], internet: false
			});
		});
		var byName = Object.create(null);
		zones.forEach(function(z) { if (!byName[z.name]) byName[z.name] = z; });

		/* traffic from network n: its name and, with the dump, its device */
		var via = function(n) { return { net: n, dev: ifs && ifs[n] ? ifs[n].device : null }; };
		var hit = function(e, t) {
			if (e.dev == null) return e.net === t.net;
			if (!t.dev) return false;
			return /\+$/.test(e.dev) ? t.dev.indexOf(e.dev.slice(0, -1)) === 0 : t.dev === e.dev;
		};
		/* does zone z take traffic t (fw4's zone match on devices: one
		   excluded is never taken; with none named, an exclusion or '+'
		   takes every other device)? */
		var takes = function(z, t) {
			if (z.neg.some(function(e) { return hit(e, t); })) return false;
			return z.pos.length ? z.pos.some(function(e) { return hit(e, t); }) : (z.neg.length > 0 || z.anyDev);
		};
		var covers = function(z, n) { return takes(z, via(n)); };
		var zoned = function(n) { return zones.some(function(z) { return covers(z, n); }); };

		/* outer: the internet's side by masquerading, by name or by the
		   IPv4 uplink. An IPv6 uplink makes its zone face the internet as
		   well, but what is sent on into such a zone warns as it did before
		   IPv6 uplinks were followed: the zone may hold more than the uplink */
		zones.forEach(function(z) {
			z.outer = z.masq || WAN.test(z.name) ||
				z.networks.some(function(n) { return WAN.test(n); }) ||
				ups.some(function(u) { return ifs[u].uplink4 && covers(z, u); });
			z.internet = z.outer || ups.some(function(u) { return covers(z, u); });
		});
		var internet = zones.filter(function(z) { return z.internet; });

		/* internet traffic no zone takes: it meets the default policies */
		var outside = [];
		var addOut = function(name, fam, zone) {
			if (!outside.some(function(o) { return o.name === name && o.family === fam; }))
				outside.push({ name: name, family: fam, zone: !!zone });
		};
		ups.forEach(function(u) { if (!zoned(u)) addOut(u, null); });
		lostNets.forEach(function(n) {
			if (ifs && !(ifs[n] && ifs[n].up)) return;
			if (!zoned(n)) addOut(n, null);
		});
		/* what a zone takes: with the dump the interfaces that are up on its
		   devices, else the networks and devices it names */
		var reach = function(z) {
			return ifs ? Object.keys(ifs).filter(function(n) { return ifs[n].up && covers(z, n); }).map(via)
				: z.pos.map(function(e) { return { net: e.net != null ? e.net : null, dev: e.dev != null ? e.dev : null }; });
		};
		/* a zone limited to one family leaves the other family of what it
		   takes to another zone, or to the default policies */
		internet.forEach(function(z) {
			if (!z.family) return;
			var other = z.family === 4 ? 6 : 4;
			var what = reach(z);
			var taken = what.length > 0 && what.every(function(t) {
				return zones.some(function(y) { return y !== z && y.family !== z.family && takes(y, t); });
			});
			if (!taken) addOut(z.name, other, true);
		});

		var routed = internet.length > 0 || outside.length > 0;
		var fromInternet = function(src) { return routed && (src === '*' || !!(byName[src] && byName[src].internet)); };
		var intoInternet = function(dest) { return dest !== '*' && !!(byName[dest] && byName[dest].outer); };
		var zoneRef = function(v) { return (v === '*' || byName[v]) ? v : null; };
		var zoneFam = function(ref) { return (ref && ref !== '*') ? byName[ref].family : null; };

		/* setups this does not follow (see the top), as { why, name, other }:
		   it gives no verdict for them */
		var complex = [];
		var addComplex = function(why, name, other) {
			if (!complex.some(function(c) { return c.why === why && ((c.name === name && c.other === (other || null)) || (c.name === other && c.other === name)); }))
				complex.push({ why: why, name: name, other: other || null });
		};
		/* covered subnets on an internet zone, or on a zone that names no
		   device and so takes those addresses on every one */
		zones.forEach(function(z) { if (z.subnet && (z.internet || !z.pos.length)) addComplex('subnet', z.name); });
		/* an IPv6 default route that is no uplink, on an interface whose
		   IPv6 no internet zone takes or leaves to the default policies
		   (outside): the page would speak for IPv4 alone */
		var placed6 = function(n) {
			return internet.some(function(z) {
				return covers(z, n) && (z.family !== 4 || outside.some(function(o) { return o.zone && o.name === z.name && o.family === 6; }));
			});
		};
		if (routed && ifs) Object.keys(ifs).forEach(function(n) { if (ifs[n].route6 && !placed6(n)) addComplex('route6', n); });
		/* another zone that does or may take traffic on an internet zone's
		   devices (in a family both have); without the dump a network and a
		   device do not compare, so that may. Device names compare as
		   patterns (a '+' at the end matches any rest): do a and b share a
		   device, and does a take every device b does? */
		var stem = function(d) { return /\+$/.test(d) ? d.slice(0, -1) : null; };
		var overlaps = function(a, b) {
			var p = stem(a), q = stem(b);
			return p != null ? (q != null ? p.indexOf(q) === 0 || q.indexOf(p) === 0 : b.indexOf(p) === 0)
				: q != null ? a.indexOf(q) === 0 : a === b;
		};
		var covering = function(a, b) {
			var p = stem(a), q = stem(b);
			return p != null ? (q != null ? q : b).indexOf(p) === 0 : q == null && a === b;
		};
		/* the devices both a and b take, as a pattern (null for none) */
		var both = function(a, b) {
			if (!overlaps(a, b)) return null;
			var p = stem(a), q = stem(b);
			return p == null ? a : q == null ? b : p.length >= q.length ? a : b;
		};
		/* t is a network or device an internet zone takes, less those it
		   excludes (t.not), or { any, not }: every device but those. Does e,
		   an entry of another zone that excludes not, take some of it (as an
		   exclusion, all of it)? */
		var hit3 = function(e, t, neg, not) {
			var gone = function(d, n) {
				return (t.not || []).concat(not || []).some(function(x) { return x.dev != null ? d != null && covering(x.dev, d) : n != null && x.net === n; });
			};
			if (e.dev === NEVER || t.dev === NEVER) return false;
			if (t.any) return neg ? false : !gone(e.dev, e.net);
			if (e.dev == null ? t.net != null : t.dev != null) {
				if (e.dev == null) return e.net === t.net && (neg || !gone(null, e.net));
				if (neg) return covering(e.dev, t.dev);
				var d = both(e.dev, t.dev);
				return d != null && !gone(d, null);
			}
			return ifs ? false : null;
		};
		var takes3 = function(z, t) {
			var out = z.neg.map(function(e) { return hit3(e, t, true); });
			if (out.indexOf(true) >= 0) return false;
			var into = z.pos.length ? z.pos.map(function(e) { return hit3(e, t, false, z.neg); }) : [ z.neg.length > 0 || z.anyDev ];
			var r = into.indexOf(true) >= 0 ? true : into.indexOf(null) >= 0 ? null : false;
			return (r && out.indexOf(null) >= 0) ? null : r;
		};
		/* what an internet zone takes: its interfaces, the devices it names
		   (one may exist outside the dump, a VPN's say), and with no device
		   named, every one it does not exclude */
		var points = function(z) {
			var pts = reach(z);
			if (ifs) pts = pts.concat(z.pos.filter(function(e) { return e.net == null; }).map(function(e) { return { net: null, dev: e.dev }; }));
			if (!z.pos.length && (z.anyDev || z.neg.length)) pts.push({ any: true });
			return pts.map(function(t) { t.not = z.neg; return t; });
		};
		internet.forEach(function(z) {
			points(z).forEach(function(t) {
				zones.forEach(function(y) {
					if (y === z || (y.family && z.family && y.family !== z.family)) return;
					if (takes3(y, t) !== false) addComplex('shared', z.name, y.name);
				});
			});
		});

		/* the router's own addresses: none known without the dump */
		var own = ifs ? Object.keys(ifs).reduce(function(a, n) { return a.concat(ifs[n].ips); }, []) : null;
		/* is an address (as fw4 DNATs to it: masked to its prefix, or a
		   range) one of them? */
		var isOwn = function(x) {
			return own.some(function(b) {
				if (x.range) return b.length === x.range[0].length && cmpBytes(b, x.range[0]) >= 0 && cmpBytes(b, x.range[1]) <= 0;
				return b.length === x.bytes.length && cmpBytes(b, masked(x.bytes, x.bits)) === 0;
			});
		};

		/* ipsets fw4 loads from this config: { name: { family, match } }. A
		   set it does not define may come from a service at run time, or
		   not exist: either way it says nothing this page can rely on */
		var ipsets = Object.create(null);
		of('ipset').forEach(function(s) {
			var p = parse(s, {
				enabled: [ bool, '1' ], reload_set: [ bool ], counters: [ bool ], comment: [ str ],
				name: [ identifier ], family: [ family, '4' ], storage: [ str ], match: [ ipsettype, null, true ],
				iprange: [ str ], portrange: [ str ], netmask: [ int ], maxelem: [ int ], hashsize: [ int ],
				timeout: [ int, '-1' ], external: [ str ], entry: [ str, null, true ], loadfile: [ str ]
			});
			if (p.bad || !p.enabled || !p.name || !p.match) return;
			var types = p.match.map(function(m) { return m.type; });
			if (types.indexOf('set') >= 0 || (p.family === 0 && (types.indexOf('ip') >= 0 || types.indexOf('net') >= 0))) return;
			if (!ipsets[p.name]) ipsets[p.name] = { family: p.family, match: p.match };
		});
		/* a set limits the source when it matches the source address in
		   one of its fields: the reference's direction, else the set's.
		   A negated, unknown, destination or MAC/port-only set does not */
		var sourceSet = function(x) {
			var set = !x.invert && ipsets[x.val];
			return !!set && set.match.some(function(m, i) {
				return (m.type === 'ip' || m.type === 'net') && (x.dir[i] || m.dir) === 'src';
			});
		};
		/* a rule or port forward from the internet that uses a set this
		   config does not define and enable, read from the config as it
		   is: the set may come from a service this cannot see, and whether
		   fw4 keeps the section depends on it */
		var setless = Object.create(null), hidden = [];
		of('rule').concat(of('redirect')).forEach(function(s) {
			if (bool(s.enabled) === false || s.ipset == null || s.src == null || !fromInternet(String(s.src))) return;
			var ref = Array.isArray(s.ipset) ? null : setmatch(String(s.ipset));
			if (!ref || !ipsets[ref.val]) {
				addComplex('set', s.name != null ? String(s.name) : null);
				setless[s['.name']] = true;
			}
		});
		/* a warning about such a section is not even a setting to check */
		var warnFor = function(s, w) {
			warnings.push(w);
			if (setless[s['.name']]) hidden.push(w);
		};

		/* what a rule or redirect matches, read leniently so that a section
		   fw4 skips can still be described */
		var describe = function(kind, s) {
			var redirect = kind === 'redirect';
			var proto = lenient(protocol, s.proto != null ? s.proto : 'tcpudp');
			var any = proto.indexOf('all') >= 0;
			proto = any ? [ 'all' ] : proto.filter(function(p, i) { return proto.indexOf(p) === i; });
			var l4 = !any && proto.some(function(p) { return p === 'tcp' || p === 'udp'; });
			var ports = l4 ? portRanges(lenient(port, redirect ? s.src_dport : s.dest_port)) : null;
			/* ipset is one option, not a list: 'name dst' is one set */
			var ips = lenient(network, s.src_ip);
			var sets = (Array.isArray(s.ipset) ? s.ipset : s.ipset != null ? [ s.ipset ] : [])
				.map(function(v) { return setmatch(String(v)); }).filter(Boolean);
			var srcSets = sets.filter(sourceSet);
			var pos = ips.filter(function(a) { return !a.invert; }), neg = ips.filter(function(a) { return a.invert; });
			var addrs = ips.reduce(function(a, x) { return a.concat(x.addrs || []); }, []);
			var dips = lenient(network, s.dest_ip).reduce(function(a, x) { return a.concat(x.addrs || []); }, []);
			var sdips = redirect ? lenient(network, s.src_dip).reduce(function(a, x) { return a.concat(x.addrs || []); }, []) : [];
			var fam = s.family != null ? family(String(s.family)) : null;
			var src = s.src != null ? String(s.src) : null, dest = s.dest != null ? String(s.dest) : null;
			var refs = [ sets.length && ipsets[sets[0].val] ? ipsets[sets[0].val].family : null,
				famOf(addrs), famOf(dips), famOf(sdips), byName[src] ? byName[src].family : null, byName[dest] ? byName[dest].family : null ];
			var has = function(f) { return addrs.concat(dips, sdips).some(function(a) { return a.family === f; }); };
			var fams = [];
			var add = function(f) {
				(families(f, refs, has(4), has(6), redirect) || []).forEach(function(x) { if (fams.indexOf(x) < 0) fams.push(x); });
			};
			/* ipv6-icmp is IPv6 whatever the family says */
			if (proto.some(function(p) { return p !== 'ipv6-icmp'; })) add(fam);
			if (proto.indexOf('ipv6-icmp') >= 0) add(6);
			/* restricted when every family the section applies to has a
			   positive source list that is not the whole address space, or
			   a set matches the source address; a negated address admits
			   everyone else, and a MAC address on internet traffic is the
			   upstream router's */
			var restricted = fams.length > 0 && (srcSets.length > 0 || fams.every(function(f) {
				var mine = pos.filter(function(a) { return !a.addrs || a.addrs.some(function(x) { return x.family === f; }); });
				return mine.length > 0 && !mine.some(function(a) { return a.addrs && a.addrs.some(function(x) { return x.family === f && x.all; }); });
			}));
			var only = pos.filter(function(a) { return !(a.addrs && a.addrs.length && a.addrs.every(function(x) { return x.all; })); }).map(function(a) { return a.text; })
				.concat(srcSets.map(function(x) { return '@' + x.val; }));
			return {
				kind: kind, name: s.name != null ? String(s.name) : null, src: src, dest: dest,
				proto: proto, ports: ports, portText: ports ? rangeText(ports.pos) : '',
				portsExcept: ports ? rangeText(ports.neg) : '',
				icmp: proto.some(function(p) { return /icmp/.test(p); }) ? toArray(s.icmp_type) : [],
				from: { anywhere: !restricted, only: restricted ? only : [], except: restricted ? [] : neg.map(function(a) { return a.text; }) },
				family: fams.length === 1 ? fams[0] : null,
				families: fams
			};
		};
		/* the admin ports (ADMIN_PORTS) it opens to any address, [] for none */
		var admin = function(item, ports) {
			if (!item.from.anywhere || !(item.proto[0] === 'all' || item.proto.indexOf('tcp') >= 0)) return [];
			return ADMIN_PORTS.filter(function(p) { return hasPort(ports, p); });
		};
		/* standard housekeeping: ping and other control messages, multicast
		   membership, DHCP client replies, IPsec passed on to a host */
		var quiet = function(item) {
			if (item.proto[0] === 'all') return false;
			return item.proto.every(function(p) {
				if (QUIET_PROTO.test(p)) return true;
				if (IPSEC_PROTO.test(p)) return !!item.dest;
				if (p !== 'udp' || !item.ports) return false;
				return within(item.ports.pos, item.dest ? CLIENT_UDP.concat(IPSEC_UDP) : CLIENT_UDP);
			});
		};

		/* zones every zone forwards to (forwardings from '*') */
		var anyTo = [];
		of('forwarding').forEach(function(s) {
			var item = { kind: 'forwarding', name: null, src: s.src != null ? String(s.src) : null, dest: s.dest != null ? String(s.dest) : null };
			if (bool(s.enabled) === false) { off.push(item); return; }
			var f = parse(s, { enabled: [ bool, '1' ], family: [ family ], src: [ zoneRef ], dest: [ zoneRef ] });
			if (!f.bad && (!f.src || !f.dest)) f.bad = !f.src ? 'src' : 'dest';
			if (f.bad) { item.bad = f.bad; ignored.push(item); return; }
			if (!families(f.family, [ zoneFam(f.src), zoneFam(f.dest) ])) { item.bad = 'family'; ignored.push(item); return; }
			if (f.src === '*' && anyTo.indexOf(f.dest) < 0) anyTo.push(f.dest);
			(f.src === '*' ? zones : [ byName[f.src] ]).forEach(function(z) {
				if (z.name !== f.dest && z.to.indexOf(f.dest) < 0) z.to.push(f.dest);
			});
			if (fromInternet(f.src) && !intoInternet(f.dest))
				warnings.push({ level: 'err', code: 'forward-into', zone: f.src, dest: f.dest });
		});

		if (routed && defs.forward === 'accept') warnings.push({ level: 'err', code: 'default-forward' });
		internet.forEach(function(z) {
			if (z.input === 'ACCEPT') warnings.push({ level: 'err', code: 'input-accept', zone: z.name });
		});
		outside.forEach(function(o) {
			if (defs.input === 'accept') warnings.push({ level: 'err', code: 'outside-input', iface: o.name, family: o.family });
		});
		/* without the dump an uplink outside every zone cannot be seen */
		if (!ifs && routed && defs.input === 'accept' && !outside.length) warnings.push({ level: 'warn', code: 'uplinks-unknown' });

		var open = [], fwd = [], standard = [];
		of('rule').forEach(function(s) {
			var item = describe('rule', s);
			if (bool(s.enabled) === false) { off.push(item); return; }
			var r = parse(s, {
				enabled: [ bool, '1' ], family: [ family ], src: [ zoneRef ], dest: [ zoneRef ],
				proto: [ protocol, 'tcpudp', true ], src_ip: [ network, null, true ], src_mac: [ mac, null, true ],
				src_port: [ port, null, true ], dest_ip: [ network, null, true ], dest_port: [ port, null, true ],
				ipset: [ setmatch ], target: [ target ]
			});
			if (r.bad || !item.families.length) { item.bad = r.bad || 'family'; ignored.push(item); return; }
			if (r.target !== 'accept' || !fromInternet(r.src)) return;
			if (quiet(item)) { standard.push(item); return; }
			if (r.dest) {
				fwd.push(item);
				/* every port from any address into another zone: the same
				   as a forwarding */
				if (!intoInternet(r.dest) && item.from.anywhere && !r.dest_ip &&
					(item.proto[0] === 'all' || (item.proto.some(function(p) { return p === 'tcp' || p === 'udp'; }) && !(item.ports && item.ports.pos.length))))
					warnFor(s, { level: 'err', code: 'rule-into', name: item.name, dest: r.dest });
				return;
			}
			open.push(item);
			var a = admin(item, item.ports);
			if (a.length)
				warnFor(s, { level: 'warn', code: 'admin-open', kind: 'rule', name: item.name, ports: item.portText, admin: a });
		});

		of('redirect').forEach(function(s) {
			var item = describe('redirect', s);
			item.host = s.dest_ip != null ? String(s.dest_ip) : null;
			if (bool(s.enabled) === false) { off.push(item); return; }
			var r = parse(s, {
				enabled: [ bool, '1' ], family: [ family ], src: [ zoneRef ], dest: [ zoneRef ],
				proto: [ protocol, 'tcpudp', true ], src_ip: [ network ], src_mac: [ mac, null, true ], src_port: [ port ],
				src_dip: [ network ], src_dport: [ port ], dest_ip: [ network ], dest_port: [ port ],
				ipset: [ setmatch ], target: [ target, 'dnat' ]
			});
			/* fw4 makes every target but snat a DNAT; SNAT opens nothing */
			if (!r.bad && r.target === 'snat') return;
			if (!r.bad && !r.src) r.bad = 'src';
			if (!r.bad && r.src === '*') r.bad = 'src-any';
			if (!r.bad && r.dest_ip && (r.dest_ip.invert || (r.dest_ip.addrs || []).some(function(a) { return a.nc; }))) r.bad = 'dest_ip';
			if (r.bad || !item.families.length) { item.bad = r.bad || 'family'; ignored.push(item); return; }
			if (!fromInternet(r.src)) return;
			/* the port on the target: dest_port, or the same as outside (fw4
			   copies src_dport); null when every port is sent on */
			var l4 = item.proto.some(function(p) { return p === 'tcp' || p === 'udp'; });
			var inner = !l4 ? null : r.dest_port ? portRanges([ r.dest_port ]) : item.ports;
			item.hostPort = inner ? rangeText(inner.pos) : '';
			/* local: to the router itself (no dest_ip, or in a family it
			   applies to the first dest_ip address of that family, which is
			   the one fw4 DNATs to, is one of the router's own however it is
			   spelled); null when that cannot be told without the dump */
			var first = function(f) { return r.dest_ip.addrs.filter(function(a) { return a.family === f; })[0]; };
			item.local = !r.dest_ip ? true : (!own || !r.dest_ip.addrs) ? null
				: item.families.some(function(f) { var a = first(f); return !a || isOwn(a); });
			var a = admin(item, inner);
			if (item.local === null) {
				fwd.push(item);
				if (a.length)
					warnFor(s, { level: 'warn', code: 'admin-unsure', kind: 'redirect', name: item.name, host: item.host, ports: item.portText, admin: a });
				return;
			}
			if (!item.local) { fwd.push(item); return; }
			open.push(item);
			if (a.length)
				warnFor(s, { level: 'warn', code: 'admin-open', kind: 'redirect', name: item.name, ports: item.portText, admin: a });
		});

		/* custom rules: files the firewall config names, whose rules this
		   config does not show (the Custom Rules tab, UPnP's include) */
		var includes = [];
		of('include').forEach(function(s) {
			var path = s.path != null ? String(s.path) : null;
			var item = { kind: 'include', name: null, path: path };
			if (bool(s.enabled) === false) return;
			var inc = parse(s, {
				enabled: [ bool, '1' ], path: [ str ], type: [ includeType, 'script' ],
				fw4_compatible: [ bool, path !== '/etc/firewall.user' ? '1' : '0' ]
			});
			if (!inc.bad && !path) inc.bad = 'path';
			if (!inc.bad && inc.type === 'script' && !inc.fw4_compatible) inc.bad = 'fw4_compatible';
			if (!inc.bad && inc.type !== 'nftables' && (s.position != null || s.chain != null)) inc.bad = s.position != null ? 'position' : 'chain';
			if (inc.bad) { item.bad = inc.bad; ignored.push(item); return; }
			includes.push(item);
		});

		/* errors first */
		warnings = warnings.filter(function(w) { return w.level === 'err'; }).concat(warnings.filter(function(w) { return w.level !== 'err'; }));
		var level = (complex.length || !routed) ? 'unknown'
			: warnings.some(function(w) { return w.level === 'err'; }) ? 'err'
			: warnings.length ? 'warn' : (open.length || fwd.length) ? 'info' : 'ok';
		return {
			routed: routed, internet: internet.map(function(z) { return z.name; }), outside: outside, anyTo: anyTo,
			defaults: { input: defs.input.toUpperCase(), output: defs.output.toUpperCase(), forward: defs.forward.toUpperCase() },
			zones: zones, open: open, forwards: fwd, standard: standard, off: off, ignored: ignored,
			warnings: (routed && !complex.length) ? warnings : [], complex: complex,
			/* what a rule with a set it cannot find opens is unknown too */
			unconfirmed: (routed && complex.length) ? warnings.filter(function(w) { return hidden.indexOf(w) < 0; }) : [],
			includes: includes, level: level, interfaces: !!ifs
		};
	}
});

},
"vantage.grid": function(){
const baseclass=load("baseclass");
const dom=load("dom");
const series=load("vantage.series");
const layout=load("vantage.layout");
const backdrop=load("vantage.backdrop");
const kit=load("vantage.kit");
'use strict';
'require baseclass';
'require dom';
'require vantage.series as series';
'require vantage.layout as layout';
'require vantage.backdrop as backdrop';
'require vantage.kit as kit';

/* Collapsible sections, responsive tile grid packing and Customize mode
   (drag-and-drop reordering, resizing, visibility and view preferences). */

var PATH_FORMS = kit.PATH_FORMS;
var icon = kit.icon;
var txt = kit.txt;
var unitPx = kit.unitPx;
var lowPower = kit.lowPower;
var vantageTheme = kit.vantageTheme;
var lookAttr = kit.lookAttr;
var lookSaves = kit.lookSaves;
var readUnsaved = kit.readUnsaved;
var writeUnsaved = kit.writeUnsaved;
var offerView = kit.offerView;
var writeFolds = kit.writeFolds;
var writeLayouts = kit.writeLayouts;
var writeChartStyle = kit.writeChartStyle;
var writePathForm = kit.writePathForm;
var writeBackdrop = kit.writeBackdrop;

var METHODS = {
	/* ------------------------------------------------------------ folds */

	foldButton: function(key, label) {
		var self = this;
		var btn = E('button', { 'type': 'button', 'class': 'vt-fold-btn', 'aria-expanded': 'true', 'aria-label': label, 'title': label,
			'click': function() { self.toggleFold(key); } }, [ icon('chevron') ]);
		this.foldBtns[key] = btn;
		return btn;
	},

	foldable: function(key, el) {
		this.foldEls[key] = el;
		el.classList.add('vt-fold');
		this.applyFold(key);
		return el;
	},

	applyFold: function(key) {
		var folded = !!this.folds[key], el = this.foldEls[key], btn = this.foldBtns[key];
		if (el) el.classList.toggle('vt-folded', folded);
		if (btn) btn.setAttribute('aria-expanded', String(!folded));
	},

	toggleFold: function(key) {
		this.folds[key] = !this.folds[key];
		writeFolds(this.folds);
		this.applyFold(key);
		if (this.held) delete this.held[key];
		if (key === 'hero' && !this.wireRo) this.scheduleWires();
		if (key === 'chart' && !this.folds.chart) { if (!this.chartAxis) this.paintChart(); this.fitAxis(); }
		if (key === 'talk') this.fitTalkers();
	},

	/* ----------------------------------------------------------- layout */

	/* the tiles in a fixed set; vantage.layout decides order and size */
	buildTiles: function() {
		var self = this;
		this.tiles = {
			hero: this.buildHero(), chart: this.buildChart(), radios: this.buildRadios(), clients: this.buildClients(),
			ports: this.buildPorts(),
			upnp: this.buildUpnp(),
			sys: this.buildSystem(), talk: this.buildTalkers(), ssids: this.buildSsids(), wg: this.buildWireguard()
		};
		this.tileNames = {
			hero: _('Network path'), chart: _('Throughput', 'vantage'), radios: _('Radios'), clients: _('Clients'),
			ports: _('Ports'),
			upnp: _('UPnP'),
			sys: _('System'), talk: _('Top talkers', 'vantage'), ssids: _('Wireless networks', 'vantage'), wg: _('WireGuard')
		};
		/* and one for each provider this login may ask (buildProvided) */
		this.tileList = layout.TILES.concat(this.buildProvided());
		this.ov = {};
		this.el.ghost = E('div', { 'class': 'vt-drop-ghost', 'aria-hidden': 'true' });
		return [ this.el.ghost ].concat(this.tileList.map(function(id) {
			var t = self.tiles[id];
			t.classList.add('vt-cell');
			t.appendChild(self.buildOverlay(id));
			return t;
		}));
	},

	/* the stored layout for this screen class, or the default; wg: with
	   the WireGuard tile (a tunnel was seen); ports: with the Ports tile
	   (two ports were); extra: with these provider tiles; upnp: with the
	   UPnP tile (LuCI's UPnP status answered) */
	layoutFor: function(tier, wired, wg, ports, extra, upnp) {
		var k = layout.key(tier, wired);
		return layout.normalize(this.layouts[k] || null, tier, wired, wg, ports, extra, upnp);
	},

	scheduleLayout: function() {
		if (this.layoutRaf || !this.el || !this.el.grid) return;
		var self = this;
		this.layoutRaf = window.requestAnimationFrame(function() { self.layoutRaf = null; self.doLayout(); });
	},

	/* measure the shown tiles at their widths, pack them, place them;
	   widths and columns come from CSS (--c, --w, --cols), only the
	   vertical positions from here */
	doLayout: function() {
		var self = this, grid = this.el.grid, tiles = this.tiles;
		var width = grid.clientWidth;
		if (!width || !this.m) return;
		var tier = layout.tier(width / unitPx()), cols = layout.cols(tier), wired = !!this.m.wired, wg = !!this.m.wg, ports = !!this.m.portsTile, extra = this.m.extra, upnp = !!this.m.upnp;
		var list = this.drag ? this.drag.list : this.layoutFor(tier, wired, wg, ports, extra, upnp);
		/* --vt-gap in pixels: the grid's own row-gap is it, computed (app.css) */
		var gap = parseFloat(window.getComputedStyle(grid).rowGap);
		if (!(gap >= 0)) gap = 16 * unitPx();
		var shown = list.filter(function(e) { return !e.hide || (e.id === 'clients' && self.revealClients); });
		var on = Object.create(null);
		shown.forEach(function(e) { on[e.id] = true; });

		/* keep what the viewer is reading in place when tiles above change */
		var sc = document.scrollingElement || document.documentElement, anchor = null, before = 0;
		if (sc.scrollTop > 0 && !this.drag) {
			for (var i = 0; i < shown.length && !anchor; i++) {
				var r0 = tiles[shown[i].id].getBoundingClientRect();
				if (r0.height && r0.bottom > 0) { anchor = tiles[shown[i].id]; before = r0.top; }
			}
		}

		grid.style.setProperty('--cols', cols.toFixed(0));
		Object.keys(tiles).forEach(function(id) { tiles[id].classList.toggle('vt-cell-off', !on[id]); });
		shown.forEach(function(e) {
			var t = tiles[e.id];
			t.style.setProperty('--c', Math.min(e.c, cols - 1).toFixed(0));
			t.style.setProperty('--w', Math.min(e.w, cols).toFixed(0));
			t.style.minHeight = '';
		});
		/* Paint the latest sample before measuring a revealed tile. */
		var clientsBack = this.hiddenClients && on.clients, chartBack = this.hiddenChart && on.chart;
		this.hiddenClients = !on.clients;
		this.hiddenChart = !on.chart;
		if (clientsBack) this.paintClients();
		if (chartBack) this.paintChart();
		/* arranging: each tile's content starts below its handle bar */
		if (this.editing) {
			var bars = shown.map(function(e) { return self.ov[e.id].bar.offsetHeight; });
			shown.forEach(function(e, k) { tiles[e.id].style.setProperty('--vt-ovh', bars[k].toFixed(0) + 'px'); });
		}
		/* live content changes hold a tile's height for a while; a new
		   width or an edit shows true sizes at once */
		if (this.heldWidth !== width || this.drag) { this.held = Object.create(null); this.heldWidth = width; }
		var held = this.held, now = Date.now();
		var items = shown.map(function(e) {
			var nat = tiles[e.id].getBoundingClientRect().height;
			held[e.id] = layout.settle(held[e.id], nat, now);
			return { id: e.id, c: e.c, w: e.w, h: held[e.id].h, nat: nat };
		});
		var p = layout.pack(items, cols, gap);
		items.forEach(function(it) {
			var r = p.rects[it.id], t = tiles[it.id];
			if (r.h > it.nat + 0.5) t.style.minHeight = r.h.toFixed(1) + 'px';
			t.classList.toggle('vt-held', it.h > it.nat + 0.5);
			t.style.setProperty('--y', r.top.toFixed(1) + 'px');
		});
		grid.style.height = p.height.toFixed(1) + 'px';
		/* polls no longer lay out, so the end of a hold needs its own wake-up */
		var wait = layout.nextRelease(held, now);
		if (this.holdTimer) { window.clearTimeout(this.holdTimer); this.holdTimer = null; }
		if (wait != null) this.holdTimer = window.setTimeout(function() { self.holdTimer = null; self.scheduleLayout(); }, wait + 50);
		var g = this.drag && p.rects[this.drag.id], ghost = this.el.ghost;
		ghost.classList.toggle('vt-on', !!g);
		if (g) {
			ghost.style.setProperty('--c', g.c.toFixed(0));
			ghost.style.setProperty('--w', g.w.toFixed(0));
			ghost.style.setProperty('--y', g.top.toFixed(1) + 'px');
			ghost.style.height = g.h.toFixed(1) + 'px';
		}
		this.lay = { tier: tier, cols: cols, wired: wired, wg: wg, ports: ports, extra: extra, upnp: upnp, list: list, rects: p.rects, gap: gap, width: width };

		/* reading and tab order follow the layout; not while dragging,
		   moving the dragged tile would end the drag */
		if (!this.drag) {
			var want = shown.map(function(e) { return tiles[e.id]; });
			var have = Array.prototype.filter.call(grid.children, function(c) { return c.classList.contains('vt-cell') && !c.classList.contains('vt-cell-off'); });
			if (want.some(function(t, k) { return have[k] !== t; })) {
				var focus = document.activeElement;
				want.forEach(function(t) { grid.appendChild(t); });
				if (focus && focus !== document.activeElement && grid.contains(focus)) focus.focus();
			}
		}
		if (anchor) {
			var d = anchor.getBoundingClientRect().top - before;
			if (Math.abs(d) > 0.5) sc.scrollTop += d;
		}
		grid.classList.remove('vt-grid-wait');
		/* measured before fitTalkers writes */
		if (this.axisRaf) { window.cancelAnimationFrame(this.axisRaf); this.axisRaf = null; }
		this.fitAxis();
		if (this.talkRaf) { window.cancelAnimationFrame(this.talkRaf); this.talkRaf = null; }
		this.fitTalkers();
		if (this.editing) this.paintEdit();
	},

	setLayout: function(list) {
		var l = this.lay;
		if (!l) return;
		var k = layout.key(l.tier, l.wired);
		if (layout.same(list, layout.defaults(l.tier, l.wired, l.wg, l.ports, l.extra, l.upnp))) this.clearLayout(k);
		else this.layouts[k] = layout.compact(this.keepAbsent(list, this.layouts[k]));
		writeLayouts(this.layouts);
		this.viewChanged(layout.option(k));
		this.held = Object.create(null);
		this.doLayout();
	},

	/* A tile that does not exist right now (no tunnel is reported, a
	   provider not answering or not installed) is in no list being
	   arranged. Where the stored layout has it, it keeps its entry,
	   hidden or not, after the tile it followed there, so that it is
	   where it was put once it is back. Provider tiles only while the
	   list has room: layout.EXTRA_MAX in all, those shown now first, so
	   a stored layout stays within the twelve tiles the theme keeps */
	keepAbsent: function(list, stored) {
		var out = list.slice(), prev = null;
		var room = layout.EXTRA_MAX - list.filter(function(e) { return layout.isExtra(e.id); }).length;
		(Array.isArray(stored) ? stored : []).forEach(function(e) {
			var at = -1, i;
			if (!e || !(layout.TILES.indexOf(e.id) >= 0 || layout.isExtra(e.id))) return;
			if (layout.isExtra(e.id) && layout.indexOf(out, e.id) < 0 && room-- <= 0) return;
			for (i = 0; i < out.length; i++) {
				if (out[i].id === e.id) { prev = e.id; return; }
				if (out[i].id === prev) at = i;
			}
			out.splice(at + 1, 0, e);
			prev = e.id;
		});
		return out;
	},

	/* back to the default. The router's layout would come back on reload
	   (for a login that can't save, or before Done), so this browser keeps
	   an empty one of its own, which normalize reads as the default. */
	clearLayout: function(k) {
		if (k in layout.decode(lookAttr('data-vt-look-layout'))) this.layouts[k] = [];
		else delete this.layouts[k];
	},

	editTile: function(id, fn, say) {
		var l = this.lay;
		if (!l) return;
		var next = fn(l.list);
		if (layout.same(next, l.list)) return;
		this.setLayout(next);
		if (say) this.announce(say);
	},

	announce: function(text) {
		var s = this.el.editSay;
		dom.content(s, []);
		window.setTimeout(function() { txt(s, text); }, 30);
	},

	/* leave: close without saving (Esc or the Customize button after a
	   failed save; Done tries again) */
	setEditing: function(on, leave) {
		if (!on && this.editing && !leave && this.saveView()) return;
		this.revealClients = false;
		this.editing = !!on;
		this.el.root.classList.toggle('vt-editing', this.editing);
		this.el.layoutBtn.setAttribute('aria-pressed', String(this.editing));
		this.el.editBar.hidden = !this.editing;
		/* the handle bars change the tiles' heights both ways: true sizes
		   at once, nothing held from the other mode */
		this.held = Object.create(null);
		this.doLayout();
		if (this.editing) {
			this.viewFailed = false;
			this.editNote(lookAttr('data-vt-look-save') === 'relogin' ? _('Log in again to save this for every browser.') : '');
			this.el.editDone.focus();
		}
		else this.el.layoutBtn.focus();
	},

	editNote: function(text) {
		this.el.editNote.hidden = !text;
		txt(this.el.editNote, text);
	},

	/* the options of /etc/config/vantage_theme this dashboard stands for */
	viewValues: function() {
		var self = this, out = { chart: this.chartStyle, path: this.pathForm };
		[ 'wide', 'mid', 'narrow' ].forEach(function(tier) {
			[ false, true ].forEach(function(wired) {
				var k = layout.key(tier, wired);
				out[layout.option(k)] = self.layouts[k] && self.layouts[k].length ? layout.encode(self.layouts[k]) : 'default';
			});
		});
		return out;
	},

	/* this option changed under Customize, for a login that may save it */
	viewChanged: function(opt) {
		if (!lookSaves()) return;
		var list = readUnsaved();
		if (list.indexOf(opt) < 0) writeUnsaved(list.concat(opt));
	},

	/* Done: what changed goes to the theme in one write. True while that
	   runs: Customize closes when it is saved, and stays open with a note
	   if it was not, so the pick can be saved again. */
	saveView: function() {
		var self = this, now = this.viewValues(), out = {};
		if (this.viewSaving) return true;
		readUnsaved().forEach(function(k) { out[k] = now[k]; });
		if (!Object.keys(out).length) return false;
		this.viewSaving = offerView(out, function(ok) {
			self.viewSaving = false;
			self.viewFailed = !ok;
			if (!ok) { self.editNote(_('Could not save this for every browser. Try again.')); return; }
			/* anything changed since it was sent goes out on this close */
			var then = self.viewValues();
			writeUnsaved(readUnsaved().filter(function(k) { return then[k] !== out[k]; }));
			self.setEditing(false);
		});
		return this.viewSaving;
	},

	/* the throughput chart style, picked under Customize */
	buildChartPick: function() {
		var self = this, names = {
			'overlay': _('Overlaid'),
			'log': _('Overlaid, log scale'),
			'mirror': _('Mirrored'),
			'mirror-split': _('Mirrored, scale per direction'),
			'lanes': _('Separate lanes')
		};
		var pick = E('select', { 'class': 'vt-select', 'id': 'vt-chart-style', 'change': function(ev) { self.setChartStyle(ev.target.value); } },
			series.CHART_STYLES.map(function(k) { return E('option', { 'value': k }, [ names[k] ]); }));
		pick.value = this.chartStyle;
		return E('div', { 'class': 'vt-edit-field' }, [ E('label', { 'for': 'vt-chart-style' }, [ _('Throughput chart') ]), pick ]);
	},

	/* the network path's form, picked beside the chart style */
	buildPathPick: function() {
		var self = this, names = {
			'full': _('Full', 'vantage'),
			'compact': _('Compact, one line each')
		};
		var pick = E('select', { 'class': 'vt-select', 'id': 'vt-path-form', 'change': function(ev) { self.setPathForm(ev.target.value); } },
			PATH_FORMS.map(function(k) { return E('option', { 'value': k }, [ names[k] ]); }));
		pick.value = this.pathForm;
		return E('div', { 'class': 'vt-edit-field' }, [ E('label', { 'for': 'vt-path-form' }, [ _('Network path') ]), pick ]);
	},

	/* the network path's backdrop, picked under Customize; under the
	   Vantage theme it is in Appearance instead (menu-vantage.js) */
	buildBackdropPick: function() {
		if (vantageTheme()) return '';
		var self = this, names = { 'grid': _('Grid'), 'stars': _('Starfield'), 'none': _('None') };
		var pick = E('select', { 'class': 'vt-select', 'id': 'vt-backdrop-style', 'change': function(ev) { self.setBackdrop(ev.target.value); } },
			backdrop.STYLES.map(function(k) { return E('option', { 'value': k }, [ names[k] ]); }));
		pick.value = this.backdropStyle;
		this.backdropPick = pick;
		return E('div', { 'class': 'vt-edit-field' }, [ E('label', { 'for': 'vt-backdrop-style' }, [ _('Network path background') ]), pick ]);
	},

	/* picked here (Customize): saved, and shown */
	setBackdrop: function(v) {
		if (backdrop.STYLES.indexOf(v) < 0 || v === this.backdropStyle) return;
		writeBackdrop(v);
		this.showBackdrop(v);
	},

	/* picked elsewhere (the theme's Appearance, another tab): shown only,
	   never saved back */
	showBackdrop: function(v) {
		if (backdrop.STYLES.indexOf(v) < 0 || v === this.backdropStyle) return;
		this.backdropStyle = v;
		if (this.backdrop) { this.backdrop.style(lowPower() ? 'none' : v); this.kickMotion(); }
		if (this.backdropPick && this.backdropPick.value !== v) this.backdropPick.value = v;
	},

	setChartStyle: function(v) {
		if (series.CHART_STYLES.indexOf(v) < 0 || v === this.chartStyle) return;
		this.chartStyle = v;
		writeChartStyle(v);
		this.viewChanged('chart');
		this.chartHide();
		this.paintChart();
	},

	/* the path built again in the other form; its tile takes its new
	   height at once, not after the 30 s a shrinking tile is held */
	setPathForm: function(v) {
		if (PATH_FORMS.indexOf(v) < 0 || v === this.pathForm) return;
		this.pathForm = v;
		writePathForm(v);
		this.viewChanged('path');
		if (this.held) delete this.held.hero;
		if (this.m && this.hero) this.paintHero();
		if (!this.wireRo) this.scheduleWires();
	},

	buildEditBar: function() {
		var self = this, el = this.el;
		el.editHint = E('span', { 'class': 'vt-hint' });
		el.editNote = E('span', { 'class': 'vt-edit-note', 'role': 'status', 'hidden': 'hidden' });
		el.editHidden = E('div', { 'class': 'vt-edit-hidden' });
		el.editSay = E('span', { 'class': 'vt-sr', 'role': 'status', 'aria-live': 'polite' });
		el.editBar = E('div', { 'class': 'vt-editbar', 'role': 'region', 'aria-label': _('Customize the dashboard'), 'hidden': 'hidden' }, [
			E('div', { 'class': 'vt-editbar-text' }, [ E('strong', {}, [ _('Customize the dashboard') ]), el.editHint, el.editNote ]),
			el.editHidden,
			E('div', { 'class': 'vt-edit-picks' }, [ this.buildChartPick(), this.buildPathPick(), this.buildBackdropPick() ]),
			E('div', { 'class': 'vt-editbar-actions' }, [
				E('button', { 'type': 'button', 'class': 'vt-btn', 'click': function() {
					var l = self.lay;
					if (!l) return;
					self.clearLayout(layout.key(l.tier, l.wired));
					writeLayouts(self.layouts);
					self.viewChanged(layout.option(layout.key(l.tier, l.wired)));
					self.held = Object.create(null);
					self.doLayout();
					self.announce(_('Layout reset'));
				} }, [ _('Reset') ]),
				el.editDone = E('button', { 'type': 'button', 'class': 'vt-btn vt-btn-primary', 'click': function() { self.setEditing(false); } }, [ _('Done', 'vantage') ])
			]),
			el.editSay
		]);
		return el.editBar;
	},

	/* the controls laid over a tile while arranging */
	buildOverlay: function(id) {
		var self = this, name = this.tileNames[id], o = {};
		function btn(cls, ic, label, fn) {
			return E('button', { 'type': 'button', 'class': 'vt-ov-btn ' + cls, 'aria-label': label, 'title': label, 'click': fn }, [ icon(ic) ]);
		}
		o.grip = E('button', { 'type': 'button', 'class': 'vt-ov-grip', 'aria-label': _('Move %s: drag, or use the arrow keys').format(name), 'title': _('Drag to move') }, [ icon('grip') ]);
		o.grip.addEventListener('pointerdown', function(ev) { self.dragStart(id, ev); });
		o.grip.addEventListener('keydown', function(ev) {
			var k = ev.key, act = k === 'ArrowLeft' ? o.left : k === 'ArrowRight' ? o.right : k === 'ArrowUp' ? o.up : k === 'ArrowDown' ? o.down : null;
			if (!act) return;
			ev.preventDefault();
			if (!act.disabled) act.click();
		});
		o.left = btn('vt-ov-col vt-ov-lr', 'left', _('Move %s left').format(name), function() {
			self.editTile(id, function(l) { return layout.shift(l, id, -1, self.lay.tier); }, _('%s moved left').format(name));
		});
		o.right = btn('vt-ov-col vt-ov-lr vt-ov-flip', 'left', _('Move %s right').format(name), function() {
			self.editTile(id, function(l) { return layout.shift(l, id, 1, self.lay.tier); }, _('%s moved right').format(name));
		});
		o.up = btn('', 'up', _('Move %s up').format(name), function() {
			self.editTile(id, function(l) { return layout.move(l, id, -1); }, _('%s moved up').format(name));
		});
		o.down = btn('', 'down', _('Move %s down').format(name), function() {
			self.editTile(id, function(l) { return layout.move(l, id, 1); }, _('%s moved down').format(name));
		});
		o.narrow = btn('vt-ov-col', 'minus', _('Make %s narrower').format(name), function() {
			self.editTile(id, function(l) { return layout.resize(l, id, -1, self.lay.tier); }, _('%s is narrower').format(name));
		});
		o.wide = btn('vt-ov-col', 'plus', _('Make %s wider').format(name), function() {
			self.editTile(id, function(l) { return layout.resize(l, id, 1, self.lay.tier); }, _('%s is wider').format(name));
		});
		o.size = E('span', { 'class': 'vt-ov-size vt-ov-col vt-tn' });
		o.hide = btn('vt-ov-hide', 'hide', _('Hide %s').format(name), function() {
			self.editTile(id, function(l) { return layout.setHidden(l, id, true); }, _('%s hidden').format(name));
			self.el.editDone.focus();
		});
		o.root = E('div', { 'class': 'vt-ov vt-fold-keep', 'role': 'group', 'aria-label': name }, [
			o.bar = E('div', { 'class': 'vt-ov-bar' }, [
				o.grip,
				E('span', { 'class': 'vt-ov-name' }, [ name ]),
				E('span', { 'class': 'vt-ov-btns' }, [ o.up, o.down, o.left, o.right, o.narrow, o.size, o.wide, o.hide ])
			])
		]);
		this.ov[id] = o;
		return o.root;
	},

	/* button states, sizes and the hidden-tile list for the current layout */
	paintEdit: function() {
		var self = this, l = this.lay;
		if (!l) return;
		var shown = l.list.filter(function(e) { return !e.hide; });
		var every = lookSaves();
		txt(this.el.editHint, l.tier === 'wide' ? (every ? _('Drag a tile by its handle or use its buttons. Done saves it for wide screens in every browser.') : _('Drag a tile by its handle or use its buttons. Saved in this browser for wide screens.'))
			: l.tier === 'mid' ? (every ? _('Drag a tile by its handle or use its buttons. Done saves it for medium screens in every browser.') : _('Drag a tile by its handle or use its buttons. Saved in this browser for medium screens.'))
			: every ? _('Drag a tile by its handle or use its buttons. Done saves it for narrow screens in every browser.') : _('Drag a tile by its handle or use its buttons. Saved in this browser for narrow screens.'));
		this.el.root.classList.toggle('vt-edit-1col', l.cols === 1);
		shown.forEach(function(e, i) {
			var o = self.ov[e.id];
			o.up.disabled = i === 0;
			o.down.disabled = i === shown.length - 1;
			o.left.disabled = e.c <= 0;
			o.right.disabled = e.c + e.w >= l.cols;
			o.narrow.disabled = e.w <= layout.minW(e.id, l.tier);
			o.wide.disabled = e.w >= l.cols;
			o.hide.disabled = shown.length <= 1;
			txt(o.size, e.w + '/' + l.cols);
			o.size.setAttribute('title', _('%d of %d columns').format(e.w, l.cols));
		});
		var hidden = l.list.filter(function(e) { return e.hide; });
		dom.content(this.el.editHidden, hidden.length ? [ E('span', { 'class': 'vt-label' }, [ _('Hidden', 'vantage') ]) ].concat(hidden.map(function(e) {
			var name = self.tileNames[e.id];
			return E('button', { 'type': 'button', 'class': 'vt-fchip', 'title': _('Show %s').format(name), 'click': function() {
				self.editTile(e.id, function(list) { return layout.setHidden(list, e.id, false); }, _('%s shown').format(name));
			} }, [ icon('plus'), E('span', {}, [ name ]) ]);
		})) : []);
	},

	/* dragging by the handle: the tile follows the pointer, the others
	   make room where it would land */
	dragStart: function(id, ev) {
		if (ev.button !== 0 || !this.lay || this.drag) return;
		ev.preventDefault();
		var self = this, t = this.tiles[id], grip = this.ov[id].grip, tr = t.getBoundingClientRect();
		try { grip.setPointerCapture(ev.pointerId); } catch (e) {}
		this.drag = { id: id, list: layout.copy(this.lay.list), start: layout.copy(this.lay.list), gx: ev.clientX - tr.left, gy: ev.clientY - tr.top, x: ev.clientX, y: ev.clientY, raf: null };
		t.classList.add('vt-dragging');
		this.el.root.classList.add('vt-drag-on');
		function move(e) { self.drag.x = e.clientX; self.drag.y = e.clientY; self.dragMove(); }
		function end(e) {
			grip.removeEventListener('pointermove', move);
			grip.removeEventListener('pointerup', end);
			grip.removeEventListener('pointercancel', end);
			self.dragEnd(e.type === 'pointercancel');
		}
		grip.addEventListener('pointermove', move);
		grip.addEventListener('pointerup', end);
		grip.addEventListener('pointercancel', end);
		this.dragMove();
		this.dragScroll();
	},

	dragMove: function() {
		var d = this.drag, l = this.lay;
		if (!d || !l) return;
		var t = this.tiles[d.id], gr = this.el.grid.getBoundingClientRect();
		var x = d.x - gr.left - d.gx, y = d.y - gr.top - d.gy;
		t.style.left = x.toFixed(1) + 'px';
		t.style.top = y.toFixed(1) + 'px';

		var step = (l.width + l.gap) / l.cols, me = d.list[layout.indexOf(d.list, d.id)];
		var c = Math.max(0, Math.min(l.cols - me.w, Math.round(x / step)));
		var px = d.x - gr.left, py = d.y - gr.top, target = null, after = false;
		d.list.forEach(function(e) {
			var r = l.rects[e.id];
			if (e.hide || e.id === d.id || !r) return;
			var rx = r.c * step, rw = r.w * step - l.gap;
			if (px >= rx && px <= rx + rw && py >= r.top && py <= r.top + r.h) {
				target = e.id;
				after = py > r.top + r.h / 2;
			}
		});
		var next = layout.drop(d.list, d.id, c, target, after, l.tier);
		if (!layout.same(next, d.list)) { d.list = next; this.doLayout(); }
	},

	/* scroll while the pointer rests near the top or bottom edge */
	dragScroll: function() {
		var self = this, d = this.drag;
		if (!d) return;
		var edge = 64, v = d.y < edge ? -(edge - d.y) / 4 : d.y > window.innerHeight - edge ? (d.y - window.innerHeight + edge) / 4 : 0;
		if (v) { window.scrollBy(0, Math.round(v)); this.dragMove(); }
		d.raf = window.requestAnimationFrame(function() { self.dragScroll(); });
	},

	dragEnd: function(cancel) {
		var d = this.drag;
		if (!d) return;
		if (d.raf) window.cancelAnimationFrame(d.raf);
		var t = this.tiles[d.id];
		t.classList.remove('vt-dragging');
		this.el.root.classList.remove('vt-drag-on');
		t.style.left = '';
		t.style.top = '';
		var list = cancel ? d.start : d.list;
		this.drag = null;
		if (!layout.same(list, d.start)) {
			this.setLayout(list);
			this.announce(_('%s moved').format(this.tileNames[d.id]));
		}
		else this.doLayout();
	}
};

return baseclass.extend({
	methods: METHODS
});

},
"vantage.hero": function(){
const baseclass=load("baseclass");
const dom=load("dom");
const fmt=load("vantage.fmt");
const wifi=load("vantage.wifi");
const model=load("vantage.model");
const insight=load("vantage.insight");
const wires=load("vantage.wires");
const backdrop=load("vantage.backdrop");
const kit=load("vantage.kit");
'use strict';
'require baseclass';
'require dom';
'require vantage.fmt as fmt';
'require vantage.wifi as wifi';
'require vantage.model as model';
'require vantage.insight as insight';
'require vantage.wires as wires';
'require vantage.backdrop as backdrop';
'require vantage.kit as kit';

/* Network path topology tile: gateway, uplinks, this device, radios, wired
   ports, paired access points, SVG connectors and compositor flow dots. */

var NETS_SHOWN = kit.NETS_SHOWN;
var STEP_DOTS = kit.STEP_DOTS;
/* a dot moves in steps this long (ms of wall time, at its wire's speed):
   smooth, the browser would draw a frame for every display refresh, sixty
   a second, however slow the dot; the pulses in app.css do the same */
var DOT_STEP_MS = 50;

/* a dot's easing: steps of DOT_STEP_MS of wall time, at its wire's rate */
function dotEasing(dur, rate) {
	return 'steps(' + Math.max(2, Math.round(dur / rate / DOT_STEP_MS)) + ', jump-end)';
}
var icon = kit.icon;
var svgRoot = kit.svgRoot;
var svgPath = kit.svgPath;
var txt = kit.txt;
var setClass = kit.setClass;
var setTitle = kit.setTitle;
var tileHead = kit.tileHead;
var lineAddr = kit.lineAddr;
var lanAddr = kit.lanAddr;
var otherAddrs = kit.otherAddrs;
var shortBits = kit.shortBits;
var sumRates = kit.sumRates;
var switchNote = kit.switchNote;
var unitPx = kit.unitPx;
var reducedMotion = kit.reducedMotion;
var lowPower = kit.lowPower;
var movesUnfocused = kit.movesUnfocused;

/* what a Wi-Fi or wired card is, without a label: a muted icon in its corner */
function kindIcon(name) {
	return E('span', { 'class': 'vt-node-kind' }, [ icon(name, 'vt-ico-sm') ]);
}

var METHODS = {
	/* ------------------------------------------------------------- hero */

	buildHero: function() {
		var el = this.el;
		el.path = E('div', { 'class': 'vt-path' });
		el.wires = svgRoot('vt-wires', '0 0 10 10');
		/* the flowing dots: small elements moved with transform */
		el.flows = E('div', { 'class': 'vt-flows', 'aria-hidden': 'true' });
		el.path.appendChild(el.wires);
		el.path.appendChild(el.flows);
		this.wireMap = Object.create(null);
		this.hero = null;
		var tile = this.foldable('hero', E('section', { 'class': 'vt-tile vt-hero', 'aria-label': _('Network path') }, [
			tileHead('pulse', _('Network path'), [ this.foldButton('hero', _('Show or hide the network path')) ]),
			el.path
		]));
		/* packets or stars behind the path, moved by the uplink's rate */
		this.backdrop = backdrop.mount(tile, el.path, lowPower() ? 'none' : this.backdropStyle, { external: true, unfocused: movesUnfocused, unit: unitPx });
		return tile;
	},

	/* the nodes the path shows: rebuilt only when this changes (a radio,
	   SSID, network or wired port comes or goes); a poll updates text in
	   place */
	heroKey: function() {
		/* an SSID node by its interface, 's:' before it: never the wired node's 'w'.
		   On an access point (sib), a paired one on a local port is wired from here
		   and the others from the gateway, so both mode and port presence key the path */
		var m = this.m, sib = !(m.uplink && m.uplink.isWan);
		var aps = this.aps().map(function(a) { return a.id + (a.parent ? '<' + a.parent.id : '') + (sib && a.port ? '!' : '') + '=' + a.nodes.map(function(n) { return 's:' + n.id; }).concat(a.wired ? [ 'w' ] : []).join(','); }).join(';');
		var tail = (this.pathForm === 'compact' ? '\ncompact' : '') + '\nwired=' + this.wiredPorts().join(',') + '\nlines=' + this.extraLines().map(function(x) { return x.iface; }).join(',') + (aps ? '\naps=' + aps + (sib ? '\nsib' : '') : '') + this.portIconKey();
		/* a network that leads to its own port (ownPorts) is another tree */
		var own = m.wired ? this.ownPorts() : null;
		if (m.wired) return 'w\n' + this.pathNets().map(function(n) { return n.name + (own[n.name] ? '>' + own[n.name] : ''); }).join('\n') + tail;
		return 'r\n' + m.radios.map(function(r) {
			return r.id + '=' + m.ssids.filter(function(s) { return s.radio === r.id; }).map(function(s) { return s.id; }).join(',');
		}).join('\n') + tail;
	},

	/* the paired access points, a branch each (also one at the gateway's
	   address: what it reports never makes it the gateway) */
	aps: function() {
		return (this.m && this.m.accessPoints) || [];
	},

	/* an access point's stations and wired hosts, in a few words */
	apCounts: function(a) {
		var out = [ a.clients === 1 ? _('1 client') : _('%d clients').format(a.clients) ];
		if (a.wired) out.push(a.wired === 1 ? _('1 wired') : _('%d wired').format(a.wired));
		return out.join(' · ');
	},

	/* an access point that is not reporting, in a few words for its
	   branch: why, where the collector says so */
	apState: function(a) {
		if (a.state === 'waiting') return _('Waiting for its first report');
		switch (a.error) {
		case 'unreachable': return _('Not reachable over SSH');
		case 'timeout': return _('Did not answer in time');
		case 'hostkey': return _('Host key changed: pair again');
		case 'denied': return _('Refused this device\'s key');
		case 'missing': return _('Vantage add-on not installed on it');
		}
		return a.state === 'offline' ? this.apOffline(a) : _('Sent a report that could not be read');
	},

	apOffline: function(a) {
		return a.age != null ? _('Offline · last report %s').format(fmt.ago(a.age * 1000)) : _('Offline');
	},

	/* the rest of it, for the branch's tooltip */
	apStateMore: function(a) {
		if (a.error === 'missing') return _('Vantage\'s access point add-on is not installed on it');
		return a.state === 'offline' && a.error ? this.apOffline(a) : null;
	},

	/* what the model gave the paired access points (never their raw
	   reports), sorted once a model: the stations by access point and
	   SSID node ('<id> <node>'), the wired hosts behind each by its id */
	apEntries: function() {
		var m = this.m;
		if (!this.apGiven || this.apGiven.m !== m) {
			var sta = Object.create(null), wired = Object.create(null);
			m.clients.forEach(function(c) {
				var k = c.ap ? c.ap.id + ' ' + c.ap.node : null;
				if (k) (sta[k] = sta[k] || []).push(c);
			});
			(m.wiredHosts || []).forEach(function(h) {
				var x = h.ap || h.behind;
				if (x) (wired[x.id] = wired[x.id] || []).push(h);
			});
			this.apGiven = { m: m, sta: sta, wired: wired };
		}
		return this.apGiven;
	},

	/* the lines to the internet beside the main one (failover, mwan3;
	   at most model.MAX_LINES) */
	extraLines: function(m) {
		m = m || this.m;
		return ((m && m.uplinks) || []).slice(1);
	},

	/* the ports with wired hosts downstream of this device, at most 8:
	   hosts on a line's port are the way to its gateway, not clients
	   (on a bridge with several ports whose gateway port is unknown, only
	   the gateway is left out) */
	wiredPorts: function() {
		var m = this.m, out = [], self = this;
		(m.wiredHosts || []).forEach(function(c) {
			/* a host behind a paired access point is on no port here */
			if (c.gateway || c.ap || self.linePort(c.port)) return;
			if (out.indexOf(c.port) < 0) out.push(c.port);
		});
		return out.sort().slice(0, 8);
	},

	/* the networks a device without Wi-Fi shows on the path, eight at most */
	pathNets: function() {
		return this.m.networks.filter(function(n) { return n.up; }).slice(0, 8);
	},

	/* a network on an adapter of its own (#178: lan on eth0, no bridge)
	   has its hosts on that adapter: on a device without Wi-Fi the path
	   leads from the network's node to that port, not from the Wired
	   node. { network: port }, for a network on the path whose port has
	   hosts; a bridge's ports stay under Wired (with VLANs, one port can
	   carry several networks) */
	ownPorts: function() {
		var m = this.m, ports = this.wiredPorts(), routed = m.routedDevs || [], out = Object.create(null);
		if (m.wired) this.pathNets().forEach(function(n) {
			if (n.dev && routed.indexOf(n.dev) >= 0 && ports.indexOf(n.dev) >= 0) out[n.name] = n.dev;
		});
		return out;
	},

	/* the port is one a line to the internet leaves through */
	linePort: function(port, m) {
		m = m || this.m;
		return ((m && m.uplinks) || []).some(function(x) { return x.port && x.port === port; });
	},

	/* the client is a paired access point itself: by its MAC, which it
	   has while it reports, or another address it calls its own (the
	   radio it is a station here with, on a wireless link) */
	pairedAp: function(c, m) {
		return ((m || this.m || {}).accessPoints || []).some(function(a) { return (!!a.mac && a.mac === c.mac) || (a.macs || []).indexOf(c.mac) >= 0; });
	},

	paintHero: function() {
		var key = this.heroKey();
		if (!this.hero || this.hero.key !== key) this.buildHeroNodes(key);
		this.updateHero();
		this.paintWireState();
	},

	buildHeroNodes: function(key) {
		var self = this, m = this.m, path = this.el.path;
		function span(cls) { return E('span', { 'class': cls }); }
		var h = { key: key, radios: [] };

		/* everything but the wires and the dots goes */
		Array.prototype.slice.call(path.childNodes).forEach(function(c) {
			if (c !== self.el.wires && c !== self.el.flows) path.removeChild(c);
		});

		/* more than one line to the internet: each by its interface, the
		   main one (the default route the kernel takes) marked */
		var extra = this.extraLines();
		h.gwKicker = span(extra.length ? 'vt-node-name' : 'vt-node-kicker'); h.gwTitle = span('vt-node-title'); h.gwSub = span('vt-node-sub');
		h.gwTag = extra.length ? E('span', { 'class': 'vt-node-tag' }, [ _('default route') ]) : null;
		h.gw = E('button', { 'type': 'button', 'class': 'vt-node vt-node-gw', 'click': function() { self.openDrawer('uplink', ''); } }, [
			E('span', { 'class': 'vt-node-ico' }, [ icon('globe') ]),
			E('span', { 'class': 'vt-node-body' }, [
				h.gwTag ? E('span', { 'class': 'vt-node-kicker vt-node-kicker-tag' }, [ h.gwKicker, h.gwTag ]) : h.gwKicker,
				h.gwTitle, h.gwSub
			])
		]);
		h.lines = extra.map(function(x) {
			/* its rates as two items, so a narrow node wraps them rather than cut them */
			var ln = { id: x.iface, kicker: span('vt-node-name'), title: span('vt-node-title'), dn: E('span'), up: E('span') };
			ln.el = E('button', { 'type': 'button', 'class': 'vt-node vt-node-gw vt-node-line', 'click': function() { self.openDrawer('uplink', ln.id); } }, [
				E('span', { 'class': 'vt-node-ico' }, [ icon('globe') ]),
				E('span', { 'class': 'vt-node-body' }, [ E('span', { 'class': 'vt-node-kicker' }, [ ln.kicker ]), ln.title, E('span', { 'class': 'vt-node-sub vt-node-rates vt-tn' }, [ ln.dn, ln.up ]) ])
			]);
			return ln;
		});
		h.linesEl = extra.length ? E('div', { 'class': 'vt-lines' }, h.lines.map(function(ln) { return ln.el; })) : null;
		/* paired access points: their branches and the rows at the ends
		   need the room (app.css, all under vt-path-mesh: without one the
		   path is as it was). On an access point the others are its
		   siblings, wired from the gateway, this device's node at the top */
		var mesh = this.aps().length > 0, sib = mesh && !(m.uplink && m.uplink.isWan);
		h.compact = this.pathForm === 'compact';
		setClass(path, 'vt-path' + (extra.length ? ' vt-path-lines' : '') + (mesh ? ' vt-path-mesh' : '') + (sib ? ' vt-path-sib' : '') + (h.compact ? ' vt-path-compact' : ''));

		h.dnVal = E('b'); h.dnUnit = E('small'); h.upVal = E('b'); h.upUnit = E('small'); h.linkMeta = span('vt-link-meta');
		/* a full-tunnel VPN over the line: named on the link it runs through */
		h.tunName = span('vt-link-tunnel-name'); h.tunProto = span('vt-link-tunnel-proto');
		h.tunnel = E('span', { 'class': 'vt-link-tunnel', 'hidden': '' }, [ icon('lock'), h.tunName, h.tunProto ]);
		h.link = E('div', { 'class': 'vt-link-label' }, [
			E('span', { 'class': 'vt-link-rate vt-link-down' }, [ icon('down'), h.dnVal, h.dnUnit ]),
			E('span', { 'class': 'vt-link-below' }, [
				E('span', { 'class': 'vt-link-rate vt-link-up' }, [ icon('up'), h.upVal, h.upUnit ]),
				h.linkMeta,
				h.tunnel
			])
		]);

		h.apKicker = span('vt-node-kicker'); h.apTitle = span('vt-node-title'); h.apAddr = span('vt-node-addr vt-mono'); h.apUp = span('vt-node-sub');
		/* its other addresses: a label that counts them and opens to list
		   them (#213). The click is the label's own, not the node's; no
		   second control inside the node's button for the keyboard: the
		   node's details list the same under Networks */
		h.apMore = E('span', { 'class': 'vt-node-more', 'click': function(ev) {
			ev.preventDefault(); ev.stopPropagation();
			h.apNets.vtAll = !h.apNets.vtAll;
			self.paintOwnAddrs(h, h.apNets.vtAlso || []);
		} });
		h.apNets = span('vt-node-nets');
		h.ap = E('button', { 'type': 'button', 'class': 'vt-node vt-node-ap', 'click': function() { self.openDrawer('device', 'device'); } }, [
			E('span', { 'class': 'vt-node-ico' }, [ icon('ap') ]),
			E('span', { 'class': 'vt-node-body' }, [ h.apKicker, h.apTitle, E('span', { 'class': 'vt-node-sub vt-node-own' }, [ h.apAddr, h.apMore ]), h.apNets, h.apUp ])
		]);

		h.branches = E('div', { 'class': 'vt-branches' });
		h.watch = [ path, h.gw, h.link, h.ap, h.branches ];
		h.lines.forEach(function(ln) { h.watch.push(ln.el); });
		/* a port with wired hosts: the Wired node's, or a network's own,
		   whose traffic is the network's, on the node it hangs from */
		function portNode(p, own) {
			var named = self.portName(p);
			var sn = { id: 'port:' + p, port: p, name: E('span'), count: span('vt-tn'), rate: own ? null : span('vt-node-sub vt-tn'),
				/* one named as an access point's looks like a paired one */
				cls: named && named.icon === 'ap' ? ' vt-node-port-ap' : '' };
			sn.el = E('button', { 'type': 'button', 'class': 'vt-node vt-node-ssid' + sn.cls, 'click': function() { self.showWired(p); } },
				(named && named.icon ? [ E('span', { 'class': 'vt-node-ico' }, [ icon(named.icon) ]) ] : []).concat([
					E('span', { 'class': 'vt-node-body' }, [ E('span', { 'class': 'vt-node-title vt-ssid-name' }, [ sn.name ]), E('span', { 'class': 'vt-node-sub' }, [ sn.count ]) ].concat(sn.rate ? [ sn.rate ] : []))
				]));
			return sn;
		}
		var own = this.ownPorts(), owned = Object.keys(own).map(function(k) { return own[k]; });
		if (m.wired) {
			this.pathNets().forEach(function(n) {
				var b = { id: n.name, ssids: [], kicker: span('vt-node-kicker'), title: span('vt-node-title'), addr: span('vt-node-sub vt-mono'), sub: span('vt-node-sub vt-tn') };
				b.el = E('a', { 'class': 'vt-node vt-node-radio vt-node-net', 'href': L.url.apply(L, insight.PAGES.network) }, [
					E('span', { 'class': 'vt-node-body' }, [ b.kicker, b.title, b.addr, b.sub ])
				]);
				/* on an adapter of its own: that port and its hosts under it (#178) */
				if (own[n.name]) b.ssids.push(portNode(own[n.name], true));
				b.wrap = E('div', { 'class': 'vt-branch' }, [ b.el ].concat(b.ssids.length ? [ E('div', { 'class': 'vt-branch-ssids' }, [ b.ssids[0].el ]) ] : []));
				h.radios.push(b);
			});
			if (!h.radios.length) h.branches.appendChild(E('div', { 'class': 'vt-empty-inline' }, [ _('No other interfaces are up') ]));
		}
		else {
			m.radios.forEach(function(r) {
				var b = { id: r.id, ssids: [], badge: span('vt-band'), gen: span('vt-node-gen'), title: span('vt-node-title vt-tn'), sub: span('vt-node-sub vt-tn') };
				b.el = E('button', { 'type': 'button', 'class': 'vt-node vt-node-radio', 'click': function() { self.openDrawer('radio', b.id); } }, [
					E('span', { 'class': 'vt-node-body' }, [ E('span', { 'class': 'vt-node-kicker' }, [ b.badge, b.gen ]), b.title, b.sub ])
				]);
				var col = E('div', { 'class': 'vt-branch-ssids' });
				m.ssids.filter(function(s) { return s.radio === r.id; }).forEach(function(s) {
					var sn = { id: s.id, data: s, tone: null, ico: null, name: E('span'), dots: span('vt-dots'), count: span('vt-tn'), sig: null, rows: mesh ? span('vt-leaf-rows') : null };
					sn.title = E('span', { 'class': 'vt-node-title vt-ssid-name' }, [ sn.name ]);
					sn.el = E('button', { 'type': 'button', 'class': 'vt-node vt-node-ssid',
						'click': function() { self.filterSsid(sn.data.ssid, sn.data.band, sn.id); } }, [
						E('span', { 'class': 'vt-node-body' }, [ sn.title, E('span', { 'class': 'vt-node-sub' }, [ sn.dots, sn.count ]) ].concat(sn.rows ? [ sn.rows ] : [])),
						kindIcon('wifi')
					]);
					b.ssids.push(sn);
					col.appendChild(sn.el);
				});
				if (!b.ssids.length) col.appendChild(E('span', { 'class': 'vt-empty-inline' }, [ _('No SSIDs') ]));
				b.wrap = E('div', { 'class': 'vt-branch' }, [ b.el, col ]);
				h.radios.push(b);
			});
			if (!h.radios.length) h.branches.appendChild(E('div', { 'class': 'vt-empty-inline' }, [ _('No radios reported') ]));
		}
		/* wired hosts downstream: one branch beside the radios or the
		   networks, a node per port but those a network leads to; its id
		   is no interface's name */
		var ports = this.wiredPorts().filter(function(p) { return owned.indexOf(p) < 0; });
		if (ports.length) {
			var wb = { id: ':wired', wired: true, ssids: [], title: span('vt-node-sub vt-tn'), sub: span('vt-node-sub vt-tn') };
			wb.el = E('button', { 'type': 'button', 'class': 'vt-node vt-node-radio', 'click': function() { self.showWired(null); } }, [
				E('span', { 'class': 'vt-node-body' }, [ E('span', { 'class': 'vt-node-title' }, [ _('Wired') ]), wb.title, wb.sub ]),
				kindIcon('port')
			]);
			var wcol = E('div', { 'class': 'vt-branch-ssids' });
			ports.forEach(function(p) {
				var sn = portNode(p);
				wb.ssids.push(sn);
				wcol.appendChild(sn.el);
			});
			wb.wrap = E('div', { 'class': 'vt-branch' }, [ wb.el, wcol ]);
			h.radios.push(wb);
		}
		/* the paired access points: a branch each, a node per SSID and one
		   for the wired hosts behind it, each opening the Clients list on
		   that access point; one not reporting has none of them */
		this.aps().forEach(function(a) {
			var ab = { id: ':ap:' + a.id, ap: true, apId: a.id, under: a.parent ? a.parent.id : null, ssids: [], title: span('vt-node-title'),
				sub: span('vt-node-sub vt-tn'), via: span('vt-node-sub'), rateEl: span('vt-node-sub vt-tn') };
			/* its name, its data in one line, the port it is reached through, its rate: no label, the icon says what it is */
			ab.el = E('button', { 'type': 'button', 'class': 'vt-node vt-node-peer', 'click': function() { self.showAp(a.id); } }, [
				E('span', { 'class': 'vt-node-ico' }, [ icon('ap') ]),
				E('span', { 'class': 'vt-node-body' }, [ ab.title, ab.sub, ab.via, ab.rateEl ])
			]);
			var acol = E('div', { 'class': 'vt-branch-ssids' });
			a.nodes.forEach(function(n) {
				var sn = { id: 's:' + n.id, node: n.id, apNode: n, badge: span('vt-band'), name: E('span'), dots: span('vt-dots'), count: span('vt-tn'), sig: null, rows: span('vt-leaf-rows') };
				sn.el = E('button', { 'type': 'button', 'class': 'vt-node vt-node-ssid', 'click': function() { self.filterSsid(sn.apNode.ssid, sn.apNode.band, sn.node, a.id); } }, [
					E('span', { 'class': 'vt-node-body' }, [ E('span', { 'class': 'vt-node-title vt-ssid-name' }, [ sn.badge, ' ', sn.name ]), E('span', { 'class': 'vt-node-sub' }, [ sn.dots, sn.count ]), sn.rows ]),
					kindIcon('wifi')
				]);
				ab.ssids.push(sn);
				acol.appendChild(sn.el);
			});
			/* the wired hosts behind it */
			if (a.wired) {
				var wn = { id: 'w', wiredNode: true, name: E('span'), count: span('vt-tn'), rows: span('vt-leaf-rows') };
				wn.el = E('button', { 'type': 'button', 'class': 'vt-node vt-node-ssid', 'click': function() { self.showWired(null, a.id); } }, [
					E('span', { 'class': 'vt-node-body' }, [ E('span', { 'class': 'vt-node-title vt-ssid-name' }, [ wn.name ]), E('span', { 'class': 'vt-node-sub' }, [ wn.count ]), wn.rows ]),
					kindIcon('port')
				]);
				ab.ssids.push(wn);
				acol.appendChild(wn.el);
			}
			if (!ab.ssids.length && a.state === 'ok') acol.appendChild(E('span', { 'class': 'vt-empty-inline' }, [ _('No SSIDs') ]));
			/* plugged into another: under it and further in, three steps at most */
			ab.wrap = E('div', { 'class': 'vt-branch vt-branch-peer' + (a.parent ? ' vt-branch-d' + Math.min(a.depth, 3) : '') }, [ ab.el, acol ]);
			h.radios.push(ab);
		});
		if (h.compact) this.lineNodes(h);
		/* the paired access points after this device's own branches,
		   under a label of their own: in a row of their own under the
		   path, side by side, each with what it leads to under it (app.css
		   .vt-peers); in the compact path lines among the branches */
		h.peers = mesh && !h.compact ? E('div', { 'class': 'vt-peers' }) : null;
		var firstPeer = true;
		h.radios.forEach(function(b) {
			var box = b.ap && h.peers ? h.peers : h.branches;
			if (b.ap && firstPeer) {
				firstPeer = false;
				box.appendChild(E('div', { 'class': 'vt-branches-label' }, [ m.uplink && m.uplink.isWan ? _('Access points') : _('Other access points') ]));
			}
			box.appendChild(b.wrap);
			h.watch.push(b.wrap, b.el);
			b.ssids.forEach(function(sn) { h.watch.push(sn.el); });
		});

		path.insertBefore(h.gw, this.el.wires);
		path.insertBefore(h.link, this.el.wires);
		/* after the main line's rates: on a phone they stay with it */
		if (h.linesEl) path.insertBefore(h.linesEl, this.el.wires);
		path.insertBefore(h.ap, this.el.wires);
		path.insertBefore(h.branches, this.el.wires);
		/* watched too: its cards change rows without changing size */
		if (h.peers) { path.insertBefore(h.peers, this.el.wires); h.watch.push(h.peers); }
		this.hero = h;
		if (this.wireRo) {
			var ro = this.wireRo;
			ro.disconnect();
			h.watch.forEach(function(el) { ro.observe(el); });
		}
	},

	/* this poll's text, classes and flow state on the nodes in place */
	updateHero: function() {
		var self = this, m = this.m, st = this.st, h = this.hero, up = m.uplink, upR = st.uplinkRate, d = m.device;
		/* a gateway the bridge hears (an access point's router) shows its
		   name once one is known beyond its vendor */
		var gwHost = (m.wiredHosts || []).filter(function(c) { return c.gateway; })[0];
		var gwName = gwHost && /^(alias|dhcp|mdns|dns)$/.test(gwHost.nameSource) ? gwHost.name : null;
		/* A line to the internet shows its own address, the one its
		   provider gave it: two lines of one provider end at the same
		   gateway and would read alike (#88). The gateway is in the
		   tooltip and the details. A device on its gateway's own network
		   (an access point: one line, not a WAN) shows the gateway as
		   before, and its own address stays on its node. */
		var own = up && (h.lines.length || up.isWan) ? lineAddr(up) : null;
		var probe = up && up.dns.length ? _('DNS %s').format(up.dns[0]) : _('Reachability not probed');
		txt(h.gwKicker, h.lines.length && up ? up.iface : up && up.isWan ? _('Internet') : _('Gateway'));
		txt(h.gwTitle, own || gwName || (up && up.gateway ? up.gateway : up && up.defaultRoute ? up.l3dev : _('No default route', 'vantage')));
		txt(h.gwSub, own ? gwName || probe : gwName ? up.gateway : probe);
		if (own && up.gateway) setTitle(h.gw, _('Gateway %s').format(up.gateway));
		else if (h.gw.getAttribute('title') != null) h.gw.removeAttribute('title');

		txt(h.dnVal, upR ? fmt.bitsParts(upR.rx).v : fmt.DASH);
		txt(h.dnUnit, upR ? fmt.bitsParts(upR.rx).u : '');
		txt(h.upVal, upR ? fmt.bitsParts(upR.tx).v : fmt.DASH);
		txt(h.upUnit, upR ? fmt.bitsParts(upR.tx).u : '');
		txt(h.linkMeta, up ? [ up.dev, up.speed ? (up.speed.mbps >= 1000 ? (up.speed.mbps / 1000) + 'G' : up.speed.mbps + 'M') + (up.speed.duplex === 'full' ? ' FD' : up.speed.duplex === 'half' ? ' HD' : '') : null ].filter(Boolean).join(' · ') : _('no uplink'));
		var tun = up && up.tunnel, tunR = tun ? st.devRates[tun.dev] : null;
		if (h.tunnel.hidden !== !tun) h.tunnel.hidden = !tun;
		txt(h.tunName, tun ? tun.iface : '');
		txt(h.tunProto, tun && tun.proto ? tun.proto : '');
		setTitle(h.tunnel, tun ? _('Traffic to the internet goes through %s, a tunnel over this line').format(tun.iface) +
			(tunR ? ' · ↓ ' + fmt.bits(tunR.rx) + ' · ↑ ' + fmt.bits(tunR.tx) : '') : '');
		if (h.gwTag) txt(h.gwTag, tun ? _('default route via %s').format(tun.iface) : _('default route'));

		txt(h.apKicker, m.wired ? _('This device') : _('This access point'));
		txt(h.apTitle, d.model);
		/* beside a line that shows its own address, this device shows the
		   one its own network reaches it at; else the uplink's, as before */
		var here = (own ? lanAddr(m.networks, m) : up ? lineAddr(up) : null) || null;
		txt(h.apAddr, here || fmt.DASH);
		this.paintOwnAddrs(h, otherAddrs(m.addrNets, [ here, own ].concat(this.extraLines().map(lineAddr))));
		txt(h.apUp, d.uptime != null ? _('up %s').format(fmt.duration(d.uptime)) : '');
		h.upActive = !!(upR && upR.rx + upR.tx > 50e3);
		h.upRate = upR ? upR.rx + upR.tx : 0;
		if (this.backdrop) { this.backdrop.update({ down: upR ? upR.rx : null, up: upR ? upR.tx : null, origin: h.ap }); this.kickMotion(); }

		var lines = Object.create(null);
		this.extraLines().forEach(function(x) { lines[x.iface] = x; });
		h.lines.forEach(function(ln) {
			var x = lines[ln.id], r = x ? model.lineRate(x, st.devRates) : null;
			if (!x) return;
			var addr = lineAddr(x);
			setTitle(ln.el, [ x.iface, x.dev, x.speed ? model.speedLabel(x.speed) : null, addr && x.gateway ? _('Gateway %s').format(x.gateway) : null ].filter(Boolean).join(' · '));
			setClass(ln.el, 'vt-node vt-node-gw vt-node-line' + (x.carrier === false ? ' vt-node-off' : ''));
			txt(ln.kicker, x.iface);
			txt(ln.title, addr || x.gateway || x.l3dev);
			var p = r && !(r.rx === 0 && r.tx === 0) ? fmt.rateParts(r.rx, r.tx) : null;
			txt(ln.dn, p ? '↓ ' + p.dn : r ? _('idle') : fmt.DASH);
			txt(ln.up, p ? '↑ ' + p.up + (p.unit ? ' ' + p.unit : '') : '');
			ln.active = !!(r && r.rx + r.tx > 50e3);
			ln.rate = r ? r.rx + r.tx : 0;
		});

		if (m.wired) {
			var nets = Object.create(null);
			m.networks.forEach(function(n) { if (n.up && !nets[n.name]) nets[n.name] = n; });
			h.radios.forEach(function(b) {
				if (b.wired) { self.updateWiredBranch(b); return; }
				if (b.ap) { self.updateApBranch(b); return; }
				var n = nets[b.id];
				if (!n) return;
				var r = n.dev ? st.devRates[n.dev] : null;
				setTitle(b.el, [ n.name, n.dev, n.ipv4 ].filter(Boolean).join(' · '));
				txt(b.kicker, n.proto || _('Interface'));
				txt(b.title, n.name);
				txt(b.addr, n.ipv4 ? n.ipv4.split('/')[0] : (n.dev || fmt.DASH));
				txt(b.sub, r ? fmt.rates(r.tx, r.rx) : fmt.DASH);
				b.active = !!(r && r.rx + r.tx > 50e3);
				b.rate = r ? r.rx + r.tx : 0;
				if (h.compact) self.paintLine(b, r || null);
				/* its own port (ownPorts) */
				self.paintPortNodes(b.ssids);
			});
			return;
		}

		var radios = Object.create(null), ssids = Object.create(null);
		m.radios.forEach(function(r) { radios[r.id] = r; });
		m.ssids.forEach(function(s) { ssids[s.id] = s; });
		h.radios.forEach(function(b) {
			if (b.wired) { self.updateWiredBranch(b); return; }
			if (b.ap) { self.updateApBranch(b); return; }
			var r = radios[b.id], rr = st.radioRates[b.id];
			if (!r) return;
			setClass(b.el, 'vt-node vt-node-radio' + (r.up ? '' : ' vt-node-off'));
			setClass(b.badge, 'vt-band vt-band-' + (r.band || 'x'));
			txt(b.badge, wifi.bandLabel(r.band));
			txt(b.gen, r.gen || '');
			txt(b.title, r.channel ? (r.width ? _('Ch %d · %d MHz').format(r.channel, r.width) : _('Ch %d').format(r.channel)) : _('Channel —'));
			txt(b.sub, r.disabled ? _('Disabled') : !r.up ? _('Down', 'vantage') : rr ? fmt.rates(rr.tx, rr.rx) : fmt.DASH);
			b.active = !!(rr && rr.rx + rr.tx > 50e3);
			b.rate = rr ? rr.rx + rr.tx : 0;
			if (h.compact) self.paintLine(b, rr || null, r.disabled ? _('Disabled') : !r.up ? _('Down', 'vantage') : null);
			b.ssids.forEach(function(sn) {
				var s = ssids[sn.id];
				if (!s) return;
				sn.data = s;
				/* a lock only where the security is open or weak */
				var tone = s.security.tone === 'open' ? 'unlock' : s.security.tone === 'weak' ? 'lock' : null;
				if (sn.tone !== tone) {
					var ico = tone ? icon(tone, 'vt-ico-sm') : null;
					if (sn.ico) sn.title.removeChild(sn.ico);
					if (ico) sn.title.insertBefore(ico, sn.name);
					sn.ico = ico;
					sn.tone = tone;
				}
				setClass(sn.el, 'vt-node vt-node-ssid' + (s.clients ? '' : ' vt-node-idle'));
				setTitle(sn.el, (s.mode === 'mesh' ? _('Show the peers of %s') : _('Show the clients of %s')).format(s.ssid) + (tone ? '\n' + s.security.long : ''));
				txt(sn.name, s.ssid || _('(hidden)'));
				/* a weak client in words beside the dots, so colour is not all there is
				   (the compact line has its own dot and its label says it) */
				var weakN = h.compact ? 0 : self.weakOf(m.clients.filter(function(c) { return c.ssidId === s.id; })).length;
				txt(sn.count, self.ssidCount(s) + (weakN ? ' · ' + _('%d weak').format(weakN) : ''));
				var dots = m.clients.filter(function(c) { return c.ssidId === s.id; }).slice(0, 8);
				var sig = dots.map(function(c) { return c.level.level + ' ' + c.name + ' · ' + fmt.dbm(c.signal); }).join('\n');
				if (sn.sig !== sig) {
					sn.sig = sig;
					dom.content(sn.dots, dots.map(function(c) { return E('span', { 'class': 'vt-dot vt-lvl-' + c.level.level, 'title': c.name + ' · ' + fmt.dbm(c.signal) }); }));
				}
				if (sn.rows) self.paintLeaf(sn.rows, m.clients.filter(function(c) { return c.ssidId === s.id; }).map(function(c) {
					return { mac: c.mac, name: c.name, ips: c.ips, signal: c.signal, level: c.level.level, rate: st.staRates[c.mac] || null };
				}), false);
				var sr = st.ssidRates[s.id];
				sn.active = !!(sr && sr.rx + sr.tx > 50e3);
				if (h.compact) self.paintLine(sn, sr || null, null, self.weakOf(m.clients.filter(function(c) { return c.ssidId === s.id; })));
			});
		});
	},

	/* the Wired branch of the path: its hosts, and per port (paintPortNodes) */
	updateWiredBranch: function(b) {
		var t = this.paintPortNodes(b.ssids);
		txt(b.title, t.n === 1 ? _('1 device') : _('%d devices').format(t.n));
		txt(b.sub, t.seen ? fmt.rates(t.tx, t.rx) : fmt.DASH);
		b.active = !!(t.seen && t.rx + t.tx > 50e3);
		b.rate = t.seen ? t.rx + t.tx : 0;
		if (b.dn) this.paintLine(b, t.seen ? { rx: t.rx, tx: t.tx } : null);
	},

	/* port nodes (the Wired branch's, or a network's own, #178): per port
	   the one host with its link speed or how many share the port, and the
	   port's traffic: all of its hosts' together, never split between
	   them. A host behind a paired access point is counted in that one's
	   branch, not here; the access point itself goes by its pairing name.
	   -> their hosts and traffic together, { n, rx, tx, seen } */
	paintPortNodes: function(list) {
		var st = this.st, hosts = (this.m.wiredHosts || []).filter(function(c) { return !c.behind; }), n = 0, rx = 0, tx = 0, seen = false;
		var apHosts = this.m.apHosts || {};
		list.forEach(function(sn) {
			var on = hosts.filter(function(c) { return c.port === sn.port; }), r = st.devRates[sn.port], one = on.length === 1 ? on[0] : null;
			var peer = one && apHosts[one.mac], oneName = one ? (peer && peer.port === one.port ? peer.name : one.name) : null;
			var sw = on.length ? on[0].switch : null;
			n += on.length;
			if (r) { rx += r.rx; tx += r.tx; seen = true; }
			/* a port the user named shows that name; its device stays in the tooltip */
			var named = this.portName(sn.port), label = named ? named.name : sn.port;
			/* one that looks like an access point's, with a paired one heard on it: the accent is that one's own card's */
			var paired = on.some(function(c) { return apHosts[c.mac]; });
			setClass(sn.el, 'vt-node vt-node-ssid' + (paired ? '' : sn.cls || '') + (on.length ? '' : ' vt-node-idle'));
			setTitle(sn.el, _('Show the devices on %s').format(sn.port) + (r ? '\n' + _('Port total: %s').format('↓ ' + fmt.bits(r.tx) + ' · ↑ ' + fmt.bits(r.rx)) : '') +
				(sw ? '\n' + switchNote(sw) : ''));
			txt(sn.name, one ? label + ' · ' + oneName : label);
			/* under the user's name for it, the port itself leads its card's data line (the compact line keeps its count alone) */
			txt(sn.count, one ? (one.speed ? fmt.phyRate(one.speed.mbps * 1000) : fmt.DASH) : (named && !sn.dn ? sn.port + ' · ' : '') + _('%d devices').format(on.length));
			if (sn.rate) txt(sn.rate, r ? fmt.rates(r.tx, r.rx) : fmt.DASH);
			sn.active = !!(r && r.rx + r.tx > 50e3);
			if (sn.dn) this.paintLine(sn, r || null);
		}, this);
		return { n: n, rx: rx, tx: tx, seen: seen };
	},

	/* where an access point is reached: this device's port, by the user's
	   name for it where there is one, or '' */
	apVia: function(a) {
		if (!a.port) return '';
		var named = this.portName(a.port);
		return _('via %s').format(named ? named.name + ' · ' + a.port : a.port);
	},

	/* a paired access point's branch: its pairing name, address and
	   counts, port and traffic, its stations per SSID and the wired
	   hosts behind it, all as the model gave them to it (apEntries): a
	   MAC it reports that stayed this device's, or another's, is not
	   here. Dimmed, with its state, while it is not reporting */
	updateApBranch: function(b) {
		var a = this.aps().filter(function(x) { return x.id === b.apId; })[0];
		if (!a) return;
		var self = this, r = a.rate, ok = a.state === 'ok', info = a.info || {}, given = this.apEntries();
		var nodes = Object.create(null);
		a.nodes.forEach(function(n) { nodes[n.id] = n; });
		/* what it calls itself only as a detail: the name is the pairing's */
		/* the compact line counts all in one: the split in its tooltip */
		setTitle(b.el, [ ok ? _('Show the clients of %s').format(a.name) : this.apState(a), ok ? (b.dn ? this.apCounts(a) : null) : this.apStateMore(a),
			info.name && info.name !== a.name ? _('Calls itself %s').format(info.name) : null, info.model, a.addr,
			b.dn ? this.apVia(a) : null, ok && info.uptime != null ? _('up %s').format(fmt.duration(info.uptime)) : null,
			a.parent ? _('Wired to %s on %s').format(a.parent.name, a.parent.port) : null,
			ok && a.age != null ? _('Last report %s').format(fmt.ago(a.age * 1000)) : null ].filter(Boolean).join('\n'));
		txt(b.title, a.name);
		/* the card's data in one line: its address, and its counts or why it is not reporting */
		txt(b.sub, [ b.dn ? null : a.addr, ok ? this.apCounts(a) : this.apState(a) ].filter(Boolean).join(' · '));
		txt(b.via, this.apVia(a));
		txt(b.rateEl, ok && r ? fmt.rates(r.tx, r.rx) : '');
		setClass(b.el, 'vt-node vt-node-peer' + (!ok ? ' vt-node-off' : a.clients || a.wired ? '' : ' vt-node-idle'));
		b.ssids.forEach(function(sn) {
			if (sn.wiredNode) {
				txt(sn.name, _('Wired'));
				txt(sn.count, a.wired === 1 ? _('1 device') : _('%d devices').format(a.wired));
				setTitle(sn.el, _('Show the wired devices of %s').format(a.name));
				self.paintLeaf(sn.rows, (given.wired[a.id] || []).map(function(h) {
					var x = h.ap || h.behind;
					return { mac: h.mac, name: h.name, ips: h.ips, speed: x.speed, rate: x.rate };
				}), true);
				sn.active = false;
				return;
			}
			var n = nodes[sn.node];
			if (!n) return;
			sn.apNode = n;
			var heard = given.sta[a.id + ' ' + n.id] || [];
			self.paintLeaf(sn.rows, heard.map(function(c) {
				return { mac: c.mac, name: c.name, ips: c.ips, signal: c.signal, level: c.level.level, rate: c.ap.rate };
			}), false);
			setClass(sn.badge, 'vt-band vt-band-' + (n.band || 'x'));
			txt(sn.badge, wifi.bandLabel(n.band));
			txt(sn.name, n.ssid || _('(hidden)'));
			/* its signal dots, as the router's own networks have, up to eight */
			var sig = heard.slice(0, 8).map(function(c) { return c.level.level + ' ' + c.name + ' · ' + fmt.dbm(c.signal); }).join('\n');
			if (sn.sig !== sig) {
				sn.sig = sig;
				dom.content(sn.dots, heard.slice(0, 8).map(function(c) { return E('span', { 'class': 'vt-dot vt-lvl-' + c.level.level, 'title': c.name + ' · ' + fmt.dbm(c.signal) }); }));
			}
			var weakN = b.dn ? 0 : self.weakOf(heard).length;
			txt(sn.count, (n.clients === 1 ? _('1 client') : _('%d clients').format(n.clients)) + (weakN ? ' · ' + _('%d weak').format(weakN) : ''));
			setClass(sn.el, 'vt-node vt-node-ssid' + (n.clients ? '' : ' vt-node-idle'));
			setTitle(sn.el, [ n.ifname, n.bssid ? fmt.mac(n.bssid) : null, n.channel ? _('channel %d').format(n.channel) : null, n.freq ? fmt.mhz(n.freq) : null ].filter(Boolean).join(' · '));
			sn.active = false;
		});
		b.active = !!(ok && r && r.rx + r.tx > 50e3);
		b.rate = ok && r ? r.rx + r.tx : 0;
		if (!b.dn) return;
		/* compact: all it has in one count, its state beside its name;
		   a node's rate is what its rows would have added up to */
		var all = a.clients + a.wired;
		txt(b.cstate, ok ? '' : this.apState(a));
		txt(b.cnum, ok ? (all === 1 ? _('1 device') : _('%d devices').format(all)) : '');
		this.paintLine(b, ok ? r : null, ok ? null : '');
		b.ssids.forEach(function(sn) {
			var list = (sn.wiredNode ? given.wired[a.id] : given.sta[a.id + ' ' + sn.node]) || [];
			/* none there: nothing moves */
			var rate = list.length ? sumRates(list.map(function(c) { return (c.ap || c.behind).rate; })) : { rx: 0, tx: 0 };
			self.paintLine(sn, rate, null, sn.wiredNode ? null : self.weakOf(list));
		});
	},

	/* The compact path (Customize, #157): every node of the branches one
	   line. A node keeps its element, its click, its classes and the
	   spans a poll writes; instead of a card's body it holds cells: its
	   name, how many (after a dot where a client there has a weak
	   signal), and its rate down and up, in columns every line shares
	   (app.css). Left out: the client rows, the signal dot of every
	   client, a radio's generation, a network's protocol, an access
	   point's address, port and uptime (in its tooltip) */
	lineNodes: function(h) {
		function span(cls) { return E('span', { 'class': cls }); }
		function oneLine(x, name, num, weak) {
			x.cname = E('span', { 'class': 'vt-cl-name' }, name);
			/* its tooltip carries the name from now on (setTitle) */
			x.el.vtTip = '';
			x.weak = weak ? span('vt-dots') : null;
			x.cnum = E('span', { 'class': 'vt-cl-num vt-tn' }, (x.weak ? [ x.weak ] : []).concat(num));
			/* the rate down in full, and short for a narrow tree (app.css) */
			x.dnl = span('vt-cl-long');
			x.dns = span('vt-cl-short');
			x.dn = E('span', { 'class': 'vt-cl-dn vt-tn' }, [ x.dnl, x.dns ]);
			x.up = span('vt-cl-up vt-tn');
			x.rows = null;
			dom.content(x.el, [ x.cname, x.cnum, x.dn, x.up ]);
		}
		h.radios.forEach(function(b) {
			if (b.ap) {
				b.cstate = span('vt-cl-state');
				oneLine(b, [ icon('ap', 'vt-ico-sm'), b.title, ' ', b.cstate ], []);
				/* its name in the tooltip, not why it is not reporting: that follows there */
				b.tip = b.title;
			}
			else if (b.wired) {
				/* its count in the count's cell, as the other lines' */
				setClass(b.title, 'vt-tn');
				oneLine(b, [ E('span', { 'class': 'vt-node-title' }, [ _('Wired') ]) ], [ b.title ]);
			}
			else if (b.badge) oneLine(b, [ b.badge, ' ', b.title ], []);
			else oneLine(b, [ b.title, ' ', b.addr ], []);
			b.ssids.forEach(function(sn) {
				if (sn.data) oneLine(sn, [ sn.title ], [ sn.count ], true);
				else oneLine(sn, [ E('span', { 'class': 'vt-node-title vt-ssid-name' }, sn.badge ? [ sn.badge, ' ', sn.name ] : [ sn.name ]) ], [ sn.count ], !!sn.badge);
			});
		});
	},

	/* a compact line's rate, its weak-signal dot and its label: one
	   control, named with every cell's text and both directions of the
	   rate (the narrow layouts show only the first). r: { rx, tx } as the
	   node counts them, ↓ what went towards its devices as the cards
	   read; null before the first counters. state: words in the rate's
	   place ('' for none). weak: the clients there whose signal is weak */
	paintLine: function(x, r, state, weak) {
		var idle = !!r && r.rx === 0 && r.tx === 0, word = state != null ? state : !r ? fmt.DASH : idle ? _('idle') : null;
		txt(x.dnl, word != null ? word : '↓ ' + fmt.bits(r.tx));
		txt(x.dns, word != null ? word : '↓' + shortBits(r.tx));
		txt(x.up, state != null || !r || idle ? '' : '↑ ' + fmt.bits(r.rx));
		if (x.weak) {
			var tip = (weak || []).slice(0, 8).map(function(c) { return c.name + ' · ' + fmt.dbm(c.signal); }).join('\n');
			if (x.weakSig !== tip) {
				x.weakSig = tip;
				dom.content(x.weak, tip ? [ E('span', { 'class': 'vt-dot vt-lvl-crit', 'title': tip }) ] : []);
			}
		}
		/* without a count (a radio, a network, an access point not
		   reporting) the name takes the count's cell too (app.css) */
		setClass(x.cname, 'vt-cl-name' + (x.cnum.textContent ? '' : ' vt-cl-wide'));
		var tip = (x.tip || x.cname).textContent.replace(/\s+/g, ' ').trim();
		if (x.el.vtTip !== tip) { x.el.vtTip = tip; setTitle(x.el, x.el.vtTitle || ''); }
		var label = [ x.cname.textContent.trim(), x.cnum.textContent, state != null ? state : r ? fmt.rates(r.tx, r.rx) : '',
			weak && weak.length ? _('%d weak').format(weak.length) : '' ].filter(Boolean).join(', ');
		if (x.el.getAttribute('aria-label') !== label) x.el.setAttribute('aria-label', label);
	},

	/* the clients whose signal the Signal check would call weak, those
	   set quiet left out (#110); a paired access point's too, on its own
	   lines, where its rows would have shown them red */
	weakOf: function(list) {
		var quiet = this.quiet || {};
		return list.filter(function(c) { return c.signal != null && c.signal < insight.WEAK_DBM && !quiet[c.mac]; });
	},

	/* the devices at the end of a branch (only with paired access points),
	   a line each: name, address, signal (or link speed when wired) and
	   traffic; the busiest first, at most five.
	   list: [ { mac, name, ips, signal, level, speed, rate: { rx, tx } } ] */
	paintLeaf: function(el, list, wired) {
		if (!el) return;
		var self = this, MAX = 5;
		var rows = list.slice().sort(function(a, b) {
			var va = a.rate ? a.rate.rx + a.rate.tx : -1, vb = b.rate ? b.rate.rx + b.rate.tx : -1;
			return vb - va || (a.name < b.name ? -1 : a.name > b.name ? 1 : 0);
		});
		/* the "+n more" line opens the rest, as the WireGuard tile's does
		   (a click like the rows' own); "Show fewer" closes it again */
		el.vtAll = el.vtAll === true && rows.length > MAX;
		var shown = el.vtAll ? rows : rows.slice(0, MAX), more = rows.length - shown.length;
		var cells = shown.map(function(c) {
			var r = c.rate, live = !!(r && r.rx + r.tx > 0);
			var mid = wired ? (c.speed ? fmt.phyRate(c.speed.mbps * 1000) : '') : (c.signal != null ? String(c.signal) : '');
			return [ c.mac, c.name, mid, c.level || '', live ? '↓' + shortBits(r.tx) : '', (c.ips || []).filter(function(ip) { return model.parseIPv4(ip); })[0] || '',
				live ? '↑' + shortBits(r.rx) : '', live ? '↓ ' + fmt.bits(r.tx) + ' · ↑ ' + fmt.bits(r.rx) : '' ];
		});
		var sig = JSON.stringify([ cells, more, el.vtAll ]);
		if (el.vtSig === sig) return;
		el.vtSig = sig;
		/* a row opens the device's details, the click its own, not the
		   node's; no second control inside the node's button for the
		   keyboard: the node opens the same list */
		function open(ev, mac) { ev.preventDefault(); ev.stopPropagation(); self.openDrawer('client', mac); }
		dom.content(el, cells.map(function(x) {
			return E('span', { 'class': 'vt-leaf-row',
				'title': [ _('Show details'), x[1], x[5], wired ? x[2] : x[2] ? fmt.dbm(+x[2]) : '', x[7] ].filter(Boolean).join(' · '),
				'click': function(ev) { open(ev, x[0]); } }, [
				E('span', { 'class': 'vt-leaf-name' }, [ x[1] ]),
				E('span', { 'class': 'vt-leaf-ip vt-tn' }, [ x[5] ]),
				E('span', { 'class': 'vt-leaf-sig vt-tn' + (x[3] ? ' vt-lvl-' + x[3] : '') }, [ x[2] ]),
				E('span', { 'class': 'vt-leaf-rate vt-tn' }, [ x[4] ]),
				E('span', { 'class': 'vt-leaf-rate vt-tn' }, [ x[6] ])
			]);
		}).concat(more > 0 || el.vtAll ? [ E('span', { 'class': 'vt-leaf-more', 'title': el.vtAll ? _('Show fewer') : _('Show all'),
			'click': function(ev) { ev.preventDefault(); ev.stopPropagation(); el.vtAll = !el.vtAll; el.vtSig = null; self.paintLeaf(el, list, wired); } },
			[ el.vtAll ? _('Show fewer') : _('+%d more').format(more) ]) ] : []));
	},

	/* the addresses this device has on its other networks, on its node
	   (#213): their number, and each with its network once the label is
	   opened */
	paintOwnAddrs: function(h, also) {
		var el = h.apNets, open = !!el.vtAll && also.length > 0, sig = JSON.stringify([ also, open ]);
		el.vtAlso = also;
		if (el.vtSig === sig) return;
		el.vtSig = sig;
		txt(h.apMore, !also.length ? '' : open ? _('Show fewer') : _('+%d more').format(also.length));
		setTitle(h.apMore, !also.length ? '' : open ? _('Show fewer') : _('Show all'));
		if (h.apMore.hidden !== !also.length) h.apMore.hidden = !also.length;
		if (el.hidden !== !open) el.hidden = !open;
		/* closed and nothing listed: nothing to take away */
		if (open || el.vtListed) dom.content(el, open ? also.slice(0, NETS_SHOWN).map(function(x) {
			return E('span', { 'class': 'vt-node-net' }, [ E('span', { 'class': 'vt-node-net-name' }, [ x.name ]), E('span', { 'class': 'vt-node-net-addr vt-mono' }, [ x.addr ]) ]);
		}).concat(also.length > NETS_SHOWN ? [ E('span', { 'class': 'vt-node-net vt-hint' }, [ _('+%d more').format(also.length - NETS_SHOWN) ]) ] : []) : []);
		el.vtListed = open;
	},

	scheduleWires: function() {
		var self = this;
		if (!window.requestAnimationFrame) { this.drawWires(); return; }
		if (this.wirePending) return;
		this.wirePending = true;
		window.requestAnimationFrame(function() { self.wirePending = false; self.drawWires(); });
	},

	/* the wires the nodes call for: key, ends, and how busy */
	wireList: function() {
		var self = this, h = this.hero, out = [], peer = Object.create(null), at = Object.create(null), n = 0;
		if (!h) return out;
		h.radios.forEach(function(b) { if (b.ap) { peer[b.apId] = b.el; at[b.apId] = n++; } });
		out.push({ key: 'gw', from: h.gw, to: h.ap, active: h.upActive, speed: wires.speed(h.upRate), main: true, tunnel: !!(this.m && this.m.uplink && this.m.uplink.tunnel) });
		h.lines.forEach(function(ln, k) { out.push({ key: 'l:' + ln.id, from: ln.el, to: h.ap, active: ln.active, speed: wires.speed(ln.rate), line: k }); });
		h.radios.forEach(function(b) {
			/* one plugged into another paired one: from that one, down its
			   left side as its own SSIDs' wires go when stacked. On an
			   access point the other paired ones are its siblings: wired
			   from the gateway (drawWires falls back to this device), but
			   for one on a port of this device, as its card says (apVia).
			   `card` and `under`: its card's place among the access
			   points' and that of the one it is plugged into (none: -1),
			   for their row (drawWires, wires.row) */
			var w = { key: 'r:' + b.id, from: h.ap, to: b.el, active: b.active, speed: wires.speed(b.rate) };
			if (b.ap) {
				w.card = at[b.apId];
				w.under = peer[b.under] ? at[b.under] : -1;
				if (peer[b.under]) w.from = peer[b.under];
				else if (!(self.m && self.m.uplink && self.m.uplink.isWan) && !self.aps().some(function(a) { return a.id === b.apId && a.port; })) { w.from = h.gw; w.elbow = true; w.alt = h.ap; }
			}
			out.push(w);
			b.ssids.forEach(function(sn) { out.push({ key: 's:' + b.id + ':' + sn.id, from: b.el, to: sn.el, active: sn.active, speed: 1 }); });
		});
		return out;
	},

	/* connectors between the hero nodes, measured after layout (called
	   from the ResizeObserver); wires are kept by key so the flow does not
	   restart when nothing moved */
	drawWires: function() {
		var self = this, path = this.el && this.el.path, svg = this.el && this.el.wires;
		if (!path || !svg || !this.hero || !path.isConnected) return;
		var box = path.getBoundingClientRect();
		/* folded or hidden: no dots running where nobody sees them, and
		   none rebuilt by a poll until the path has a size again */
		if (!box.width) { this.stopFlows(); return; }
		this.flowsHidden = false;
		/* the wires are drawn in the stylesheet's units (wires.js): the
		   boxes divided by the pixels a unit takes, and the SVG's viewBox
		   in units over its size in pixels */
		var u = unitPx(), bw = Math.round(box.width), bh = Math.round(box.height);
		var vb = '0 0 ' + +(bw / u).toFixed(2) + ' ' + +(bh / u).toFixed(2);
		if (svg.getAttribute('viewBox') !== vb || svg.getAttribute('width') !== String(bw)) {
			svg.setAttribute('viewBox', vb);
			svg.setAttribute('width', String(bw));
			svg.setAttribute('height', String(bh));
		}
		var rects = new Map();
		function rect(el) {
			var r = rects.get(el);
			if (!r) {
				var b = el.getBoundingClientRect();
				r = { l: (b.left - box.left) / u, r: (b.right - box.left) / u, t: (b.top - box.top) / u, b: (b.bottom - box.top) / u, cy: ((b.top + b.bottom) / 2 - box.top) / u };
				rects.set(el, r);
			}
			return r;
		}

		var list = this.wireList(), seen = Object.create(null), map = this.wireMap;
		list.forEach(function(w) { rect(w.from); rect(w.to); if (w.alt) rect(w.alt); });
		/* the paired access points' row is one (wires.row) where its
		   first card lies below this device's node and starts left of it;
		   on a phone the cards are stacked under the device and set in,
		   as the branches are, and wired as those */
		var h = this.hero, cards = h.peers ? h.radios.filter(function(b) { return b.ap; }).map(function(b) { return rect(b.el); }) : [];
		var row = cards.length && cards[0].t >= rect(h.ap).b && cards[0].l < rect(h.ap).l ? { cards: cards, left: rect(h.peers).l,
			/* wireList lists their wires in the cards' order */
			under: list.filter(function(w) { return w.card != null; }).map(function(w) { return w.under; }),
			/* mixed roots (both this device and the gateway feed cards in the row): separate their buses */
			mixed: list.some(function(w) { return w.card != null && w.under < 0 && w.from === h.ap; }) &&
				list.some(function(w) { return w.card != null && w.under < 0 && w.from === h.gw; }) } : null;
		list.forEach(function(w) {
			seen[w.key] = true;
			var g = map[w.key];
			if (!g) {
				g = map[w.key] = { base: svgPath('', 'vt-wire'), flow: svgPath('', 'vt-flow'), fw: E('div', { 'class': 'vt-fwire' }), dots: [], anims: [], steps: [], d: null };
				svg.appendChild(g.base);
				svg.appendChild(g.flow);
				self.el.flows.appendChild(g.fw);
			}
			/* the elbow only where it passes clear of this device's node:
			   the branch to the right of the gateway and below the device
			   (not when the narrow layouts stack them) */
			var elbow = !!w.elbow && rect(w.to).l > rect(w.from).r && rect(w.to).cy > rect(w.alt).b;
			var c = row && w.card != null ? wires.row(rect(w.from), row.cards, w.card, row.under, row.left, row.mixed && w.from === h.gw ? 1 : 0)
				: w.line != null ? wires.line(rect(w.from), rect(w.to), w.line) : elbow ? wires.elbow(rect(w.from), rect(w.to))
				: wires.curve(rect(w.elbow ? w.alt : w.from), rect(w.to));
			g.from = w.from;
			g.elbow = !!w.elbow;
			g.under = w.under;
			if (g.d !== c.d) {
				g.base.setAttribute('d', c.d);
				g.flow.setAttribute('d', c.d);
				g.d = c.d;
				var rs = wires.resample(c.pts, 8);
				g.samples = rs.pts;
				g.len = rs.len;
			}
		});
		Object.keys(map).forEach(function(k) {
			if (seen[k]) return;
			var g = map[k];
			self.clearDots(g);
			svg.removeChild(g.base);
			svg.removeChild(g.flow);
			self.el.flows.removeChild(g.fw);
			delete map[k];
		});
		this.paintWireState(true);
	},

	/* which wires carry traffic and how fast: classes only, no geometry */
	paintWireState: function(drawn) {
		var self = this, map = this.wireMap, still = reducedMotion() || !!this.flowsHidden || lowPower();
		if (!map) return;
		var list = this.wireList();
		if (!drawn && list.some(function(w) { var g = map[w.key]; return g && g.from !== undefined && (g.from !== w.from || g.elbow !== !!w.elbow || g.under !== w.under); })) {
			this.scheduleWires();
			return;
		}
		list.forEach(function(w) {
			var g = map[w.key];
			if (!g) return;
			setClass(g.base, 'vt-wire' + (w.main ? ' vt-wire-main' : '') + (w.tunnel ? ' vt-wire-tunnel' : '') + (w.active ? ' vt-wire-on' : ''));
			setClass(g.flow, 'vt-flow vt-flow-' + w.speed + (w.active ? ' vt-flow-on' : ''));
			self.syncFlow(g, !!(w.active && !still && g.d), w.speed);
		});
	},

	/* The flow: about one dot every 16 px moving along the wire, each
	   animated with transform only (the compositor runs it; the old
	   stroke-dashoffset animation repainted the wire layer every frame).
	   Dots exist only while a wire is busy; reduced motion shows the static
	   dotted path (app.css) instead. */
	syncFlow: function(g, on, speed) {
		if (on) {
			if (g.offTimer) { window.clearTimeout(g.offTimer); g.offTimer = null; }
			if (g.dotsFor !== g.d) this.buildDots(g, speed);
			else if (g.speed !== speed) {
				/* the steps follow the speed: one every DOT_STEP_MS of wall time */
				var rate = wires.rate(speed), easing = dotEasing(wires.trip(g.len), rate);
				g.anims.forEach(function(a) {
					a.playbackRate = rate;
					if (a.effect && typeof a.effect.updateTiming === 'function') a.effect.updateTiming({ easing: easing });
				});
			}
			g.speed = speed;
		}
		else if (g.dots.length && !g.offTimer) {
			/* fade out (app.css), then stop */
			var self = this;
			g.offTimer = window.setTimeout(function() { g.offTimer = null; self.clearDots(g); }, 450);
		}
		setClass(g.fw, 'vt-fwire' + (g.speed === 3 ? ' vt-fwire-3' : '') + (on ? ' vt-fwire-on' : ''));
	},

	buildDots: function(g, speed) {
		this.clearDots(g);
		g.dotsFor = g.d;
		if (!g.samples || g.samples.length < 2 || !(g.len >= 8) || typeof g.fw.animate !== 'function') return;
		var n = wires.dots(g.len), dur = wires.trip(g.len), rate = wires.rate(speed);
		g.steps = [];
		for (var i = 0; i < n; i++) {
			var dot = E('span', { 'class': 'vt-fdot' });
			g.fw.appendChild(dot);
			/* every dot takes the whole trip, started i/n of the way along;
			   paused: the clock moves it (stepMotion), at the wire's rate */
			var a = dot.animate(wires.keyframes(g.samples), { duration: dur, iterations: Infinity, easing: dotEasing(dur, rate) });
			a.playbackRate = rate;
			a.currentTime = dur * i / n;
			if (STEP_DOTS) { a.pause(); g.steps.push({ a: a, dur: dur, at: dur * i / n }); }
			else if (this.motionOn === false || this.pathSeen === false) a.pause();
			g.dots.push(dot);
			g.anims.push(a);
		}
		this.kickMotion();
	},

	/* the dots move while the page's motion is on and the path is in view:
	   out of sight the browser stops drawing a dot but not ticking it */
	syncDots: function() {
		/* stepped dots are paused for good: the clock moves them */
		if (STEP_DOTS) return;
		var go = this.motionOn !== false && this.pathSeen !== false, map = this.wireMap || {};
		Object.keys(map).forEach(function(k) { map[k].anims.forEach(function(a) { if (go) a.play(); else a.pause(); }); });
	},

	/* is the path in view (as the backdrop asks of its own box)? */
	watchPath: function() {
		var self = this;
		if (typeof IntersectionObserver !== 'function' || !this.el || !this.el.path) return;
		this.pathIo = new IntersectionObserver(function(es) {
			self.pathSeen = !!es[es.length - 1].isIntersecting;
			self.syncDots();
		});
		this.pathIo.observe(this.el.path);
	},

	clearDots: function(g) {
		if (g.offTimer) { window.clearTimeout(g.offTimer); g.offTimer = null; }
		g.anims.forEach(function(a) { a.cancel(); });
		g.dots.forEach(function(d) { if (d.parentNode) d.parentNode.removeChild(d); });
		g.anims = [];
		g.steps = [];
		g.dots = [];
		g.dotsFor = null;
	},

	stopFlows: function() {
		var self = this, map = this.wireMap || {};
		this.flowsHidden = true;
		Object.keys(map).forEach(function(k) { self.clearDots(map[k]); setClass(map[k].fw, 'vt-fwire'); });
	}
};

return baseclass.extend({
	methods: METHODS
});

},
"vantage.insight": function(){
const baseclass=load("baseclass");
const fmt=load("vantage.fmt");
const wifi=load("vantage.wifi");
'use strict';
'require baseclass';
'require vantage.fmt as fmt';
'require vantage.wifi as wifi';

/* Explainable judgements over the model: health checks, per-client
   experience, top talkers, session presence and radio insights. Every
   verdict carries a one-line reason and, where something can be done
   about it, the LuCI page that does it. Pure functions. */

var PAGES = {
	network: [ 'admin', 'network', 'network' ],
	wireless: [ 'admin', 'network', 'wireless' ],
	processes: [ 'admin', 'status', 'processes' ],
	mounts: [ 'admin', 'system', 'mounts' ],
	realtime: [ 'admin', 'status', 'realtime' ]
};

var WEAK_DBM = -75;

function num(v) { v = +v; return isFinite(v) ? v : 0; }
function finite(v) { return typeof v === 'number' && isFinite(v); }
function own(o, k) { return o != null && Object.prototype.hasOwnProperty.call(o, k); }
function speedLong(mbps) { return mbps >= 1000 ? _('%s Gbit/s').format(mbps / 1000) : _('%s Mbit/s').format(mbps); }
function rank(level) { return { err: 3, warn: 2, info: 1, ok: 0 }[level] || 0; }

return baseclass.extend({
	PAGES: PAGES,
	WEAK_DBM: WEAK_DBM,

	/* ------------------------------------------------------------ health */

	/* model + { cpu: { pct, cores } | null, uplinkRate: { rx, tx } | null,
	   temps: model.temps() | null }
	   (model.wired: no Wi-Fi checks)
	   -> [ { id, level, title, value, reason, detail, page } ]
	   value and reason are short enough for a health chip; detail is the
	   full sentence (tooltip / accessible description). */
	health: function(model, live) {
		model = model || {};
		live = live || {};
		var out = [], dev = model.device || {}, up = model.uplink;

		/* uplink: live traffic is the value, the negotiated link the context */
		if (!up) out.push({ id: 'uplink', level: 'err', title: _('Uplink', 'vantage'), value: _('Down', 'vantage'), reason: _('No interface with a route'),
			detail: _('No network interface with a route is up'), page: PAGES.network });
		else if (up.carrier === false) out.push({ id: 'uplink', level: 'err', title: _('Uplink', 'vantage'), value: _('No link'), reason: _('%s: no carrier').format(up.dev),
			detail: _('%s has no carrier: cable unplugged or switch port down').format(up.dev), page: PAGES.network });
		else if (up.speed && up.speed.duplex === 'half') out.push({ id: 'uplink', level: 'warn', title: _('Uplink', 'vantage'), value: _('Half duplex'), reason: _('%s · check cable').format(up.dev),
			detail: _('%s negotiated half duplex; check the cable and switch port').format(up.dev), page: PAGES.network });
		/* under 1 Gbit/s, unless that is the fastest the port and the one
		   at the other end both offer (a Fast Ethernet port, a modem's
		   100 Mbit/s hand-off); where that is not known, as before */
		else if (up.speed && up.speed.mbps < 1000 && !(finite(up.linkMax) && up.speed.mbps >= up.linkMax)) out.push({ id: 'uplink', level: 'warn', title: _('Uplink', 'vantage'), value: _('%s Mbit/s').format(up.speed.mbps), reason: _('%s · slow link').format(up.dev),
			detail: _('%s negotiated only %d Mbit/s; a cable pair or port may be faulty').format(up.dev, up.speed.mbps), page: PAGES.network });
		else {
			var rate = live.uplinkRate && finite(live.uplinkRate.rx) && finite(live.uplinkRate.tx) ? live.uplinkRate : null;
			/* no-break spaces keep '↑ 2.9 Mbit/s' and '2.5 Gbit/s link' whole when the chip wraps */
			var link = up.speed ? _('%s link').format(speedLong(up.speed.mbps)).replace(/ /g, '\u00a0') : null;
			out.push({ id: 'uplink', level: 'ok', title: _('Uplink', 'vantage'), value: rate ? '↓ ' + fmt.bits(rate.rx) : _('Up', 'vantage'),
				/* the device name only until there is a rate (the path names it) */
				reason: [ rate ? ('↑ ' + fmt.bits(rate.tx)).replace(/ /g, '\u00a0') : up.dev, link ].filter(Boolean).join(' · '),
				detail: (up.speed ? _('%s up at %s').format(up.dev, speedLong(up.speed.mbps)) : _('%s up').format(up.dev)) +
					(up.gateway ? ', ' + _('gateway %s').format(up.gateway) : '') +
					(rate ? '; ' + _('now %s down, %s up').format(fmt.bits(rate.rx), fmt.bits(rate.tx)) : ''),
				page: PAGES.network });
		}

		/* CPU */
		var cpu = live.cpu && finite(live.cpu.pct) ? live.cpu.pct : null, cores = (live.cpu && live.cpu.cores && live.cpu.cores.length) || 1;
		var load = (dev.load || [])[0];
		/* the hottest sensor, when the device has any */
		var hot = live.temps && live.temps[0] ? fmt.celsius(live.temps[0].celsius) : null;
		if (cpu == null) out.push({ id: 'cpu', level: 'info', title: _('CPU', 'vantage'), value: fmt.DASH, reason: _('Measuring…'), detail: _('Measuring over the next poll'), page: PAGES.processes });
		else out.push({ id: 'cpu', level: cpu >= 90 ? 'err' : cpu >= 70 ? 'warn' : 'ok', title: _('CPU', 'vantage'), value: fmt.pct(cpu),
			reason: (cpu >= 70 ? _('Busy · load %s').format(fmt.load(load)) : fmt.N_(cores, 'Load %s · %d core', 'Load %s · %d cores').format(fmt.load(load), cores)) + (hot ? ' · ' + hot : ''),
			detail: (cpu >= 70 ? fmt.N_(cores, 'Busy; load %s on %d core; see the busiest processes', 'Busy; load %s on %d cores; see the busiest processes').format(fmt.load(load), cores)
				: fmt.N_(cores, 'Load %s on %d core', 'Load %s on %d cores').format(fmt.load(load), cores)) +
				(hot ? ' · ' + _('Temperature %s').format(hot) : ''),
			page: PAGES.processes });

		/* memory, framed as available (as in the System tile) */
		var mem = dev.memory;
		if (mem) {
			var avail = finite(mem.availPct) ? mem.availPct : 100 - num(mem.usedPct);
			out.push({ id: 'memory', level: mem.usedPct >= 90 ? 'err' : mem.usedPct >= 80 ? 'warn' : 'ok', title: _('Memory'), value: _('%s available', 'vantage').format(fmt.pct(avail)),
				reason: _('%s of %s').format(fmt.bytes(mem.available), fmt.bytes(mem.total)),
				detail: _('%s of %s available (%s in use)').format(fmt.bytes(mem.available), fmt.bytes(mem.total), fmt.pct(mem.usedPct)), page: PAGES.processes });
		}

		/* radios and signal; neither applies to a wired-only device */
		if (!model.wired) this.wifiHealth(model, out, live.quiet);

		/* storage: the root filesystem, by its key (the model's list starts
		   with /tmp where system info has no root); without one, no check.
		   An overlay on most devices, a plain ext4 root on others */
		var root = (dev.storage || []).filter(function(s) { return s && s.key === 'root'; })[0];
		if (root) out.push({ id: 'storage', level: root.usedPct >= 95 ? 'err' : root.usedPct >= 85 ? 'warn' : 'ok', title: _('Storage'), value: _('%s used').format(fmt.pct(root.usedPct)),
			reason: _('%s free').format(fmt.bytes(root.free)), detail: _('%s free on the root filesystem (%s used)').format(fmt.bytes(root.free), fmt.pct(root.usedPct)), page: PAGES.mounts });

		return out;
	},

	/* the Wi-Fi and Signal checks, appended to out; an SSID without
	   clients is idle, not a fault */
	wifiHealth: function(model, out, quietMacs) {
		var radios = model.radios || [], nSsid = (model.ssids || []).length;
		var off = radios.filter(function(r) { return r.disabled; }), down = radios.filter(function(r) { return !r.disabled && !r.up; });
		var idle = (model.ssids || []).filter(function(s) { return s.up && !s.clients; });
		if (!radios.length) out.push({ id: 'radios', level: 'info', title: _('Wi-Fi'), value: _('None'), reason: _('No radios reported'), detail: _('This device reports no radios'), page: PAGES.wireless });
		else if (down.length) out.push({ id: 'radios', level: 'err', title: _('Wi-Fi'), value: fmt.N_(down.length, '%d radio down', '%d radios down').format(down.length), reason: _('%s is not up').format(down[0].bandLabel),
			detail: _('%s (%s) is enabled but not up').format(down[0].id, down[0].bandLabel), page: PAGES.wireless });
		/* a radio switched off in the configuration is a choice, not a
		   fault: shown, never tinted or counted as needing attention */
		else if (off.length) out.push({ id: 'radios', level: 'info', title: _('Wi-Fi'), value: fmt.N_(off.length, '%d radio off', '%d radios off').format(off.length), reason: _('%s is disabled').format(off[0].bandLabel),
			detail: _('%s (%s) is disabled').format(off[0].id, off[0].bandLabel), page: PAGES.wireless });
		else out.push({ id: 'radios', level: 'ok', title: _('Wi-Fi'), value: fmt.N_(radios.length, '%d radio up', '%d radios up').format(radios.length),
			reason: idle.length ? fmt.N_(nSsid, '%d SSID · %d idle', '%d SSIDs · %d idle').format(nSsid, idle.length) : fmt.N_(nSsid, '%d SSID on air', '%d SSIDs on air').format(nSsid),
			detail: idle.length ? fmt.N_(nSsid, '%d SSID broadcasting, %d idle', '%d SSIDs broadcasting, %d idle').format(nSsid, idle.length) : fmt.N_(nSsid, '%d SSID broadcasting', '%d SSIDs broadcasting').format(nSsid),
			page: PAGES.wireless });

		/* signal; a station set quiet (#110: far away on purpose) is left
		   out, of the warning and of the weakest; so are a paired access
		   point's stations (this device cannot help them). A mesh peer
		   (#167) is no client: a weak one warns as any weak link does,
		   and the lines that count clients leave it out */
		var links = (model.clients || []).filter(function(c) { return !c.ap; }), quiet = quietMacs || {};
		var clients = links.filter(function(c) { return !c.peer; });
		var counted = clients.filter(function(c) { return !quiet[c.mac]; });
		var weak = links.filter(function(c) { return !quiet[c.mac] && c.signal != null && c.signal < WEAK_DBM; }).sort(function(a, b) { return a.signal - b.signal; });
		var heard = counted.filter(function(c) { return c.signal != null; }).sort(function(a, b) { return a.signal - b.signal; });
		if (model.wifiMissing && !clients.length && !weak.length) out.push({ id: 'signal', level: 'info', title: _('Signal'), value: fmt.DASH,
			reason: _('Client list incomplete'), detail: _('Some devices may be missing'), page: PAGES.wireless });
		else if (!clients.length && !weak.length) out.push({ id: 'signal', level: 'info', title: _('Signal'), value: _('No clients'), reason: '', detail: _('No stations are associated right now'), page: PAGES.wireless });
		else if (weak.length) out.push({ id: 'signal', level: 'warn', title: _('Signal'), value: _('%d weak').format(weak.length),
			/* the level stays in one piece when the line wraps */
			reason: _('%s · %s').format(weak[0].name, fmt.dbm(weak[0].signal).replace(/ /g, '\u00a0')),
			detail: _('%s at %s; below %s roaming and throughput suffer').format(weak[0].name, fmt.dbm(weak[0].signal), fmt.dbm(WEAK_DBM)), page: PAGES.wireless,
			/* one weak client opens its details, several the list of them
			   (the weakest's details where the layout hides that list) */
			client: weak[0].mac, list: weak.length > 1 ? 'weak' : null });
		/* all fine: the weakest, which is how close the network is to a problem */
		else if (!counted.length) out.push({ id: 'signal', level: 'ok', title: _('Signal'), value: fmt.DASH,
			reason: _('No warnings asked for'), detail: _('Every client here is set not to warn about its signal'), page: PAGES.wireless });
		else out.push({ id: 'signal', level: 'ok', title: _('Signal'), value: heard.length ? fmt.dbm(heard[0].signal) : fmt.DASH,
			reason: !heard.length ? _('Not reported by the driver') : heard.length === 1 ? _('The only measured client')
				: fmt.N_(heard.length, 'Weakest of %d client', 'Weakest of %d clients').format(heard.length),
			detail: !heard.length ? _('The driver reports no signal levels')
				: heard.length === 1 ? _('The one measured client is above %s').format(fmt.dbm(WEAK_DBM))
				: fmt.N_(heard.length, '%d measured client is above %s', '%d measured clients are above %s').format(heard.length, fmt.dbm(WEAK_DBM)), page: PAGES.wireless });
	},

	/* -> { level, count (warn+err), headline } */
	summary: function(checks) {
		var worst = 'ok', n = 0;
		(checks || []).forEach(function(c) {
			if (rank(c.level) > rank(worst)) worst = c.level;
			if (c.level === 'warn' || c.level === 'err') n++;
		});
		var headline = n === 0 ? _('Everything looks healthy') : n === 1 ? _('1 thing needs attention') : _('%d things need attention').format(n);
		return { level: worst === 'info' ? 'ok' : worst, count: n, headline: headline };
	},

	/* -------------------------------------------------------- experience */

	/* Per-client experience 0..100 from signal, link rate, delivery
	   failures and the generation gap to the radio. The explanation is
	   the factor that cost the most. -> { score, grade, level, reason, short, factors } */
	experience: function(c) {
		c = c || {};
		var factors = [], s = c.signal;
		if (s == null) factors.push({ cost: 0, text: _('Signal not reported'), short: _('Signal not reported') });
		else if (s < -80) factors.push({ cost: 70, text: _('Very weak signal %s; expect drops').format(fmt.dbm(s)), short: _('Very weak signal; expect drops') });
		else if (s < WEAK_DBM) factors.push({ cost: 55, text: _('Weak signal %s; may roam poorly').format(fmt.dbm(s)), short: _('Weak signal') });
		else if (s < -67) factors.push({ cost: 30, text: _('Fair signal %s; lower rates at range').format(fmt.dbm(s)), short: _('Fair signal') });
		else if (s < -60) factors.push({ cost: 10, text: _('Good signal %s').format(fmt.dbm(s)), short: _('Good signal') });

		var best = Math.max(c.rx && c.rx.rate || 0, c.tx && c.tx.rate || 0);
		if (s == null && !best && !(num(c.txPackets) + num(c.txFailed)))
			return { score: null, level: 'none', grade: _('Not enough data'), short: '', reason: _('No signal, link rate or delivery measurements'), factors: [] };
		var active = c.inactive == null || c.inactive < 10000;
		if (best > 0 && best < 20000 && active && s != null && s >= -70)
			factors.push({ cost: 20, text: _('Low link rate %s despite good signal; interference or an old device').format(fmt.phyRate(best)), short: _('Low link rate for its signal') });

		var sent = num(c.txPackets) + num(c.txFailed);
		if (sent >= 200) {
			var fail = num(c.txFailed) / sent * 100;
			if (fail >= 10) factors.push({ cost: 25, text: _('%s of frames to the device fail; interference likely').format(fmt.pct(fail)), short: _('%s of frames fail').format(fmt.pct(fail)) });
			else if (fail >= 4) factors.push({ cost: 10, text: _('%s of frames to the device fail').format(fmt.pct(fail)), short: _('%s of frames fail').format(fmt.pct(fail)) });
		}

		if (c.legacyOnRadio)
			factors.push({ cost: 5, text: _('%s device on a newer radio; uses more airtime per byte').format(c.gen === 'legacy' ? _('Legacy', 'vantage') : c.gen),
				short: _('Older %s device').format(c.gen === 'legacy' ? _('legacy') : c.gen) });

		var cost = factors.reduce(function(a, f) { return a + f.cost; }, 0);
		var score = Math.max(0, Math.min(100, 100 - cost));
		var grade = score >= 85 ? _('Excellent', 'vantage') : score >= 65 ? _('Good', 'vantage') : score >= 40 ? _('Fair', 'vantage') : _('Poor', 'vantage');
		var level = score >= 65 ? 'ok' : score >= 40 ? 'warn' : 'err';
		var worst = factors.slice().sort(function(a, b) { return b.cost - a.cost; })[0];
		var reason = (worst && worst.cost > 0) ? worst.text
			: (s != null ? _('Strong signal %s, %s link').format(fmt.dbm(s), fmt.phyRate(best)) : _('No problems detected'));
		var short = (worst && worst.cost > 0) ? worst.short
			: (s != null ? (best > 0 ? _('Strong signal, %s').format(fmt.phyRate(best)) : _('Strong signal')) : _('No problems detected'));
		return { score: score, grade: grade, level: level, reason: reason, short: short, factors: factors };
	},

	/* ------------------------------------------------------ top talkers */

	/* clients + rates { mac: { rx, tx } } (AP view: tx = to the client)
	   -> top n [ { mac, name, down, up, total, share, pct } ] with total > 0.
	   pct: the share in whole percentage points, to show: each rounded
	   down, and the points that leaves handed out by the largest
	   remainders, the higher row first, so that the rows never add up to
	   more than 100 (33.5, 33.5 and 33 % read 34, 33 and 33).
	   This device's clients and its paired access points' (c.ap) alike,
	   as the Clients list has them (#204); not a mesh peer (c.peer),
	   which carries its node's traffic, not its own.
	   hosts + hostRates: the wired hosts that have a rate of their own
	   (the view's pick: a port to themselves, here or on a paired access
	   point), ranked with the stations and marked wired. A port counts as a radio does, from this side of
	   the link: its tx went to the device, so down is tx in every row */
	topTalkers: function(clients, rates, n, hosts, hostRates) {
		var list = [], sum = 0, seen = Object.create(null);
		function add(c, r, wired) {
			if (!r) return;
			var down = num(r.tx), up = num(r.rx), total = down + up;
			/* a device once: its rate is kept by MAC, whichever list has it twice */
			if (!(total > 0) || seen[c.mac]) return;
			seen[c.mac] = true;
			sum += total;
			var t = { mac: c.mac, name: c.name, down: down, up: up, total: total };
			if (wired) t.wired = true;
			list.push(t);
		}
		(clients || []).forEach(function(c) { add(c, !c.peer && own(rates, c.mac) ? rates[c.mac] : null, false); });
		(hosts || []).forEach(function(h) { add(h, own(hostRates, h.mac) ? hostRates[h.mac] : null, true); });
		list.sort(function(a, b) { return b.total - a.total || (a.mac < b.mac ? -1 : 1); });
		var left = 100;
		list.forEach(function(t) {
			t.share = sum > 0 ? t.total / sum : 0;
			t.pct = sum > 0 ? Math.floor(100 * t.total / sum) : 0;
			left -= t.pct;
		});
		/* the remainders in the rates' own units, not as shares: two alike
		   (57.5 and 42.5 %) stay alike, and the higher row has the point */
		list.map(function(t, i) { return { t: t, i: i, rest: 100 * t.total - t.pct * sum }; })
			.sort(function(a, b) { return b.rest - a.rest || a.i - b.i; })
			.slice(0, Math.max(0, left)).forEach(function(x) { x.t.pct++; });
		return list.slice(0, n > 0 ? n : 5);
	},

	/* --------------------------------------------------------- presence */

	/* Session presence. state: { baseline: [macs] | null, present: { mac: client },
	   gone: { mac: { client, at } }, firstSeen: { mac: ms }, aps: [ id ] }.
	   The first call fixes the baseline (what was there when the page
	   opened); later arrivals are "new". Stations that leave are kept as
	   gone for keepMs. -> { state, isNew: { mac: true }, gone: [ { client, at } ] }
	   okAps: the paired access points reporting now, by id. One that
	   reports for the first time (state.aps has those that did) brings
	   stations that were there before the page opened: they join the
	   baseline. A station of one (c.ap) that is no longer listed is not
	   kept as gone: its access point may only have stopped reporting, and
	   how many they are is the access points' say. */
	presence: function(state, clients, now, keepMs, okAps) {
		state = state || {};
		var baseline = Array.isArray(state.baseline) ? state.baseline : null;
		var present = Object.create(null), gone = Object.create(null), firstSeen = Object.create(null), isNew = Object.create(null);
		var prevPresent = state.present || {}, prevGone = state.gone || {}, prevFirst = state.firstSeen || {};
		var reported = Array.isArray(state.aps) ? state.aps : [];
		var first = (Array.isArray(okAps) ? okAps : []).filter(function(id) { return reported.indexOf(id) < 0; });
		if (baseline && first.length) {
			baseline = baseline.slice();
			(clients || []).forEach(function(c) { if (c.ap && first.indexOf(c.ap.id) >= 0 && baseline.indexOf(c.mac) < 0) baseline.push(c.mac); });
		}

		(clients || []).forEach(function(c) {
			present[c.mac] = c;
			firstSeen[c.mac] = own(prevFirst, c.mac) ? prevFirst[c.mac] : now;
			if (baseline && baseline.indexOf(c.mac) < 0) isNew[c.mac] = true;
		});
		Object.keys(prevGone).forEach(function(mac) {
			var g = prevGone[mac];
			if (!own(present, mac) && g && now - g.at < keepMs) { gone[mac] = g; firstSeen[mac] = prevFirst[mac]; }
		});
		Object.keys(prevPresent).forEach(function(mac) {
			if (!own(present, mac) && !prevPresent[mac].ap) { gone[mac] = { client: prevPresent[mac], at: now }; firstSeen[mac] = prevFirst[mac]; }
		});

		var goneList = Object.keys(gone).map(function(k) { return gone[k]; }).sort(function(a, b) { return b.at - a.at; });
		return {
			state: { baseline: baseline || Object.keys(present), present: present, gone: gone, firstSeen: firstSeen, aps: reported.concat(first) },
			isNew: isNew,
			gone: goneList
		};
	},

	/* ---------------------------------------------------------- radios */

	/* radios + per-radio rates { id: { rx, tx } } -> { id: { busiest, share, notes: [ { level, text } ] } } */
	radioInsights: function(radios, rates) {
		var out = {}, sum = 0, top = null, topV = 0;
		(radios || []).forEach(function(r) {
			var v = own(rates, r.id) ? num(rates[r.id].rx) + num(rates[r.id].tx) : 0;
			sum += v;
			if (v > topV) { topV = v; top = r.id; }
		});
		(radios || []).forEach(function(r) {
			var v = own(rates, r.id) ? num(rates[r.id].rx) + num(rates[r.id].tx) : 0;
			var notes = [];
			if (r.disabled) notes.push({ level: 'info', text: _('Radio is disabled') });
			else if (!r.up) notes.push({ level: 'err', text: _('Radio is enabled but not up') });
			if (top === r.id && sum > 0 && (radios.length > 1)) notes.push({ level: 'info', text: _('Busiest radio: %s of Wi-Fi traffic').format(fmt.pct(v / sum * 100)) });
			if (r.legacy) notes.push({ level: 'info', text: r.legacy === 1 ? _('1 older device (Wi-Fi 4 or earlier) slows airtime') : _('%d older devices (Wi-Fi 4 or earlier) slow airtime').format(r.legacy) });
			out[r.id] = { busiest: top === r.id && sum > 0, share: sum > 0 ? v / sum : 0, notes: notes };
		});
		return out;
	}
});

},
"vantage.kit": function(){
const baseclass=load("baseclass");
const fmt=load("vantage.fmt");
const wifi=load("vantage.wifi");
const series=load("vantage.series");
const layout=load("vantage.layout");
const backdrop=load("vantage.backdrop");
'use strict';
'require baseclass';
'require vantage.fmt as fmt';
'require vantage.wifi as wifi';
'require vantage.series as series';
'require vantage.layout as layout';
'require vantage.backdrop as backdrop';

/* Shared UI primitives, SVG kit, DOM helpers and browser preference storage
   for the Vantage dashboard view and its feature modules. */

var POLL_S = 5;
var FAST_S = 2;
var LOW_IDLE_POLL_MS = 30 * 1000;
var WINDOW_MS = 5 * 60 * 1000;
var HIST_MAX = 90;
var HIST_FAST = 160;
var PORT_HOSTS = 12;
var NETS_SHOWN = 16;
var COPIED_MS = 2000;
var STEP_DOTS = false;
var SVGNS = 'http://www.w3.org/2000/svg';

/* Pixels per unit of length: the numbers here (a wire's corner, a width
   that picks the layout) are in the stylesheet's units (layout.unit) */
function unitPx() { return layout.unit(); }


function reducedMotion() {
	return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
}

/* is the page rendered by the Vantage theme (L.env.media '/luci-static/vantage')? */
/* the media path of the Vantage theme ('/luci-static/vantage'). Not a
   literal after `return`, and no slash-star in it: LuCI's jsmin takes
   both for a division and a comment, and the minified view stops parsing */
var VANTAGE_MEDIA = /(^|[/])vantage[/]*$/;
function vantageTheme() {
	var media = L.env.media || '';
	return VANTAGE_MEDIA.test(media);
}

/* ------------------------------------------------------------- SVG kit */

var ICONS = {
	filter: [ 'M4 5.5h16l-6.2 7.3v5.2l-3.6 1.8v-7Z' ],
	globe: [ 'M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18Z', 'M3.4 9.2h17.2M3.4 14.8h17.2', 'M12 3c2.4 2.5 3.6 5.5 3.6 9s-1.2 6.5-3.6 9c-2.4-2.5-3.6-5.5-3.6-9s1.2-6.5 3.6-9Z' ],
	ap: [ 'M4.5 15h15a1.5 1.5 0 0 1 1.5 1.5v1.5a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 18v-1.5A1.5 1.5 0 0 1 4.5 15Z', 'M7 17.25h.01', 'M8.6 10.6a4.8 4.8 0 0 1 6.8 0', 'M6.1 8.1a8.4 8.4 0 0 1 11.8 0', 'M11.3 12.9a1 1 0 0 1 1.4 0' ],
	radio: [ 'M12 12.5v8', 'M8.5 20.5h7', 'M9.2 8.7a4 4 0 0 0 0 5.6', 'M14.8 8.7a4 4 0 0 1 0 5.6', 'M6.4 5.9a8 8 0 0 0 0 11.2', 'M17.6 5.9a8 8 0 0 1 0 11.2', 'M12 10.3a1.2 1.2 0 1 1 0 2.4a1.2 1.2 0 1 1 0-2.4Z' ],
	wifi: [ 'M3.3 9.4a12.3 12.3 0 0 1 17.4 0', 'M6.3 12.4a8 8 0 0 1 11.4 0', 'M9.3 15.4a3.8 3.8 0 0 1 5.4 0', 'M12 18.6h.01' ],
	cpu: [ 'M7.5 6h9A1.5 1.5 0 0 1 18 7.5v9a1.5 1.5 0 0 1-1.5 1.5h-9A1.5 1.5 0 0 1 6 16.5v-9A1.5 1.5 0 0 1 7.5 6Z', 'M10 10h4v4h-4z', 'M9.5 3v3M14.5 3v3M9.5 18v3M14.5 18v3M3 9.5h3M3 14.5h3M18 9.5h3M18 14.5h3' ],
	memory: [ 'M4 7.5h16a1 1 0 0 1 1 1v7a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1v-7a1 1 0 0 1 1-1Z', 'M7 16.5v2.5M11 16.5v2.5M15 16.5v2.5M19 16.5v2.5', 'M6.5 10.5h3v3h-3zM10.5 10.5h3v3h-3zM14.5 10.5h3v3h-3z' ],
	disk: [ 'M4.5 6.5c0-1.4 3.4-2.5 7.5-2.5s7.5 1.1 7.5 2.5v11c0 1.4-3.4 2.5-7.5 2.5s-7.5-1.1-7.5-2.5z', 'M4.5 6.5c0 1.4 3.4 2.5 7.5 2.5s7.5-1.1 7.5-2.5', 'M4.5 12c0 1.4 3.4 2.5 7.5 2.5s7.5-1.1 7.5-2.5' ],
	/* an Ethernet jack, front on */
	port: [ 'M5 5.5h14a1.5 1.5 0 0 1 1.5 1.5v8a1.5 1.5 0 0 1-1.5 1.5h-3v2.5h-8V16.5H5A1.5 1.5 0 0 1 3.5 15V7A1.5 1.5 0 0 1 5 5.5Z', 'M8 9v2.5M10.67 9v2.5M13.33 9v2.5M16 9v2.5' ],
	signal: [ 'M5 19.5v-3', 'M9.5 19.5v-6.5', 'M14 19.5v-10', 'M18.5 19.5v-14' ],
	down: [ 'M12 5v14', 'M6.5 13.5 12 19l5.5-5.5' ],
	up: [ 'M12 19V5', 'M6.5 10.5 12 5l5.5 5.5' ],
	close: [ 'M6.5 6.5l11 11M17.5 6.5l-11 11' ],
	search: [ 'M10.5 4.5a6 6 0 1 0 0 12a6 6 0 1 0 0-12Z', 'M15 15l4.5 4.5' ],
	chevron: [ 'M9.5 6l6 6-6 6' ],
	check: [ 'M5 12.5l4.5 4.5L19 7.5' ],
	warn: [ 'M10.3 4.6 3 17.5A2 2 0 0 0 4.7 20.5h14.6A2 2 0 0 0 21 17.5L13.7 4.6a2 2 0 0 0-3.4 0Z', 'M12 9.5v4.5', 'M12 17h.01' ],
	err: [ 'M12 3.5a8.5 8.5 0 1 0 0 17a8.5 8.5 0 1 0 0-17Z', 'M9 9l6 6M15 9l-6 6' ],
	info: [ 'M12 3.5a8.5 8.5 0 1 0 0 17a8.5 8.5 0 1 0 0-17Z', 'M12 11v5.5', 'M12 7.8h.01' ],
	pencil: [ 'M4.5 19.5h4l10-10-4-4-10 10z', 'M13 7l4 4' ],
	lock: [ 'M6.5 11h11a1 1 0 0 1 1 1v7a1 1 0 0 1-1 1h-11a1 1 0 0 1-1-1v-7a1 1 0 0 1 1-1Z', 'M8.5 11V8a3.5 3.5 0 0 1 7 0v3' ],
	unlock: [ 'M6.5 11h11a1 1 0 0 1 1 1v7a1 1 0 0 1-1 1h-11a1 1 0 0 1-1-1v-7a1 1 0 0 1 1-1Z', 'M8.5 11V8a3.5 3.5 0 0 1 6.8-1.2' ],
	users: [ 'M9 11a3.5 3.5 0 1 0 0-7a3.5 3.5 0 1 0 0 7Z', 'M2.5 20c.8-3.4 3.3-5.5 6.5-5.5s5.7 2.1 6.5 5.5', 'M16 4.3a3.5 3.5 0 0 1 0 6.4', 'M18 14.8c1.8.8 3 2.6 3.5 5.2' ],
	pulse: [ 'M3 12h4l2.5-6 5 12 2.5-6H21' ],
	phone: [ 'M8 3h8a1.5 1.5 0 0 1 1.5 1.5v15A1.5 1.5 0 0 1 16 21H8a1.5 1.5 0 0 1-1.5-1.5v-15A1.5 1.5 0 0 1 8 3Z', 'M11 18h2' ],
	laptop: [ 'M5.5 5.5h13a1 1 0 0 1 1 1v8.5h-15V6.5a1 1 0 0 1 1-1Z', 'M2.5 18.5h19l-1.5-3.5h-16z' ],
	tablet: [ 'M6.5 3h11A1.5 1.5 0 0 1 19 4.5v15a1.5 1.5 0 0 1-1.5 1.5h-11A1.5 1.5 0 0 1 5 19.5v-15A1.5 1.5 0 0 1 6.5 3Z', 'M11 18h2' ],
	desktop: [ 'M4.5 4.5h15a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1h-15a1 1 0 0 1-1-1v-9a1 1 0 0 1 1-1Z', 'M9 20h6', 'M12 15.5V20' ],
	tv: [ 'M4 6h16a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1Z', 'M8 20.5h8' ],
	speaker: [ 'M7.5 3h9A1.5 1.5 0 0 1 18 4.5v15a1.5 1.5 0 0 1-1.5 1.5h-9A1.5 1.5 0 0 1 6 19.5v-15A1.5 1.5 0 0 1 7.5 3Z', 'M12 7h.01', 'M12 11a3 3 0 1 0 0 6a3 3 0 1 0 0-6Z' ],
	printer: [ 'M7 8V3.5h10V8', 'M7 16.5H4.5A1.5 1.5 0 0 1 3 15V9.5A1.5 1.5 0 0 1 4.5 8h15A1.5 1.5 0 0 1 21 9.5V15a1.5 1.5 0 0 1-1.5 1.5H17', 'M7 13h10v7.5H7z' ],
	camera: [ 'M4.5 7.5h3l1.5-2h6l1.5 2h3a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1h-15a1 1 0 0 1-1-1v-10a1 1 0 0 1 1-1Z', 'M12 10a3.2 3.2 0 1 0 0 6.4a3.2 3.2 0 1 0 0-6.4Z' ],
	console: [ 'M7.5 8h9a4.5 4.5 0 0 1 4.5 4.5v.5a3.5 3.5 0 0 1-6.3 2.1L14 14h-4l-.7 1.1A3.5 3.5 0 0 1 3 13v-.5A4.5 4.5 0 0 1 7.5 8Z', 'M7.5 10.5v3M6 12h3', 'M15.5 11.5h.01M17.5 13h.01' ],
	watch: [ 'M8.5 6h7A1.5 1.5 0 0 1 17 7.5v9a1.5 1.5 0 0 1-1.5 1.5h-7A1.5 1.5 0 0 1 7 16.5v-9A1.5 1.5 0 0 1 8.5 6Z', 'M9 6l.5-3h5l.5 3M9 18l.5 3h5l.5-3' ],
	iot: [ 'M9 18h6', 'M10 21h4', 'M12 3a6 6 0 0 0-3.5 10.9V16h7v-2.1A6 6 0 0 0 12 3Z' ],
	router: [ 'M4.5 13h15a1 1 0 0 1 1 1v4a1 1 0 0 1-1 1h-15a1 1 0 0 1-1-1v-4a1 1 0 0 1 1-1Z', 'M7 16h.01M10 16h.01', 'M8 13 6 6.5M16 13l2-6.5' ],
	device: [ 'M7 3.5h10A1.5 1.5 0 0 1 18.5 5v14a1.5 1.5 0 0 1-1.5 1.5H7A1.5 1.5 0 0 1 5.5 19V5A1.5 1.5 0 0 1 7 3.5Z', 'M10 17.5h4', 'M9 7.5h6' ],
	layout: [ 'M4.5 4.5h6v7h-6zM13.5 4.5h6v4h-6zM13.5 11.5h6v8h-6zM4.5 14.5h6v5h-6z' ],
	grip: [ 'M9 6h.01M15 6h.01M9 12h.01M15 12h.01M9 18h.01M15 18h.01' ],
	left: [ 'M14.5 6l-6 6 6 6' ],
	plus: [ 'M12 5.5v13M5.5 12h13' ],
	minus: [ 'M5.5 12h13' ],
	hide: [ 'M3.5 12s3-6 8.5-6 8.5 6 8.5 6-3 6-8.5 6-8.5-6-8.5-6Z', 'M12 9.5a2.5 2.5 0 1 0 0 5a2.5 2.5 0 1 0 0-5Z', 'M4.5 19.5l15-15' ],
	/* a way in from outside: an arrow into a box (UPnP's port maps) */
	enter: [ 'M3.5 12h10', 'M10 8.5l3.5 3.5-3.5 3.5', 'M9.5 7V5a1.5 1.5 0 0 1 1.5-1.5h7.5A1.5 1.5 0 0 1 20 5v14a1.5 1.5 0 0 1-1.5 1.5H11A1.5 1.5 0 0 1 9.5 19v-2' ]
};

function svgRoot(cls, viewBox) {
	var s = document.createElementNS(SVGNS, 'svg');
	s.setAttribute('class', cls);
	s.setAttribute('viewBox', viewBox);
	s.setAttribute('aria-hidden', 'true');
	s.setAttribute('focusable', 'false');
	return s;
}

function svgPath(d, cls) {
	var p = document.createElementNS(SVGNS, 'path');
	p.setAttribute('d', d);
	if (cls) p.setAttribute('class', cls);
	return p;
}

function svgRect(x, y, w, h, rx, cls) {
	var r = document.createElementNS(SVGNS, 'rect');
	r.setAttribute('x', String(x));
	r.setAttribute('y', String(y));
	r.setAttribute('width', String(w));
	r.setAttribute('height', String(h));
	r.setAttribute('rx', String(rx));
	if (cls) r.setAttribute('class', cls);
	return r;
}

function icon(name, cls) {
	var s = svgRoot('vt-ico' + (cls ? ' ' + cls : ''), '0 0 24 24');
	var list = Object.prototype.hasOwnProperty.call(ICONS, name) ? ICONS[name] : ICONS.device;
	list.forEach(function(d) { s.appendChild(svgPath(d)); });
	return s;
}

/* four rising bars, `bars` of them lit, coloured by level */
function signalGlyph(sig) {
	var s = svgRoot('vt-sig vt-lvl-' + sig.level, '0 0 20 16');
	for (var i = 0; i < 4; i++)
		s.appendChild(svgRect(1 + i * 5, 12 - i * 3.5, 3.4, 3 + i * 3.5, 1, i < sig.bars ? 'vt-sig-on' : 'vt-sig-off'));
	return s;
}

/* vertical fade for area fills: the series colour (--vt-sc) at the
   chart fill opacity at the top, transparent at the baseline (flip: an
   area hanging down from its baseline). cls goes on the gradient, which
   takes --vt-sc from where it sits, not from the area using it. Returns
   the paint reference for the fill attribute. */
var gradSeq = 0;
function fadeFill(svg, flip, cls) {
	var id = 'vt-fade-' + (++gradSeq);
	var defs = document.createElementNS(SVGNS, 'defs');
	var lg = document.createElementNS(SVGNS, 'linearGradient');
	lg.setAttribute('id', id);
	if (cls) lg.setAttribute('class', cls);
	lg.setAttribute('x1', '0'); lg.setAttribute('y1', flip ? '1' : '0');
	lg.setAttribute('x2', '0'); lg.setAttribute('y2', flip ? '0' : '1');
	[ [ '0', 'vt-fade-top' ], [ '1', 'vt-fade-end' ] ].forEach(function(st) {
		var stop = document.createElementNS(SVGNS, 'stop');
		stop.setAttribute('offset', st[0]);
		stop.setAttribute('class', st[1]);
		lg.appendChild(stop);
	});
	defs.appendChild(lg);
	svg.appendChild(defs);
	return 'url(#' + id + ')';
}

/* throughput direction: the same colour in every row, the legend, the
   readouts and the tooltip ('dn' download, 'up' upload) */
function dirKey(dir) { return E('span', { 'class': 'vt-lg-key vt-k-' + dir }); }
function dirArrow(dir) { return E('span', { 'class': 'vt-arr vt-arr-' + dir }, [ dir === 'up' ? '↑' : '↓' ]); }

function pos(el, xPct, yPct) {
	el.style.left = Math.max(0, Math.min(100, xPct)).toFixed(2) + '%';
	el.style.top = Math.max(0, Math.min(100, yPct)).toFixed(2) + '%';
	return el;
}

/* Compact chart in the dashboard's chart language: the first column as a
   line over a fading area, a second column as a faint dashed line, a
   marker on the newest value, a faint top grid line and (opts.scale) the
   axis maximum with its unit. Before a minute of history the data is
   drawn from the right edge. opts: { min: axis floor, scale: fn(max),
   ceil: fn(v) rounding the maximum up (series.niceCeil unless given),
   thresh: value for a dashed reference line, threshLabel, quiet: no
   'collecting…' note before there is a line, bare: the line and its
   area only (no grid, baseline or end marker) } */
function sparkline(data, cols, vmax, cls, opts) {
	opts = opts || {};
	var W = 100, H = 26;
	var wrap = E('div', { 'class': 'vt-sk' + (cls ? ' ' + cls : '') });
	var s = svgRoot('vt-spark', '0 0 ' + W + ' ' + H);
	s.setAttribute('preserveAspectRatio', 'none');
	wrap.appendChild(s);
	if (!opts.bare) {
		s.appendChild(svgPath('M0 0H' + W, 'vt-spark-grid'));
		s.appendChild(svgPath('M0 ' + H + 'H' + W, 'vt-spark-base'));
	}
	if (!data || data.length < 2) {
		wrap.classList.add('vt-sk-empty');
		if (!opts.quiet) wrap.appendChild(E('span', { 'class': 'vt-sk-note' }, [ _('collecting…') ]));
		return wrap;
	}
	/* bare (a card's edge): whatever history there is, across the width,
	   with headroom so a steady rate doesn't run along the top */
	var t1 = data[data.length - 1][0], t0 = opts.bare ? data[0][0] : Math.min(data[0][0], t1 - 60000);
	var max = vmax > 0 ? vmax : opts.bare ? Math.max(series.max(data, cols) * 1.35, opts.min || 0)
		: (opts.ceil || series.niceCeil)(Math.max(series.max(data, cols) * 1.05, opts.min || 0));
	if (opts.thresh != null) {
		var ty = H - Math.max(0, Math.min(1, opts.thresh / max)) * H;
		s.appendChild(svgPath('M0 ' + ty.toFixed(1) + 'H' + W, 'vt-spark-thresh'));
		if (opts.threshLabel) wrap.appendChild(pos(E('span', { 'class': 'vt-sk-thresh' }, [ opts.threshLabel ]), 100, ty / H * 100));
	}
	cols.slice().reverse().forEach(function(ci) {
		var k = cols.indexOf(ci);
		var segs = series.segments(data, ci, t0, t1, max, W, H, gapMs());
		var g = document.createElementNS(SVGNS, 'g');
		g.setAttribute('class', 'vt-spark-s' + k);
		if (k === 0) {
			var area = svgPath(series.areaPath(segs, H), 'vt-spark-area');
			area.setAttribute('fill', fadeFill(s));
			g.appendChild(area);
		}
		g.appendChild(svgPath(series.linePath(segs), 'vt-spark-line'));
		s.appendChild(g);
		if (k === 0) {
			var last = segs.length ? segs[segs.length - 1] : null, pt = last && last[last.length - 1];
			if (pt && !opts.bare) wrap.appendChild(pos(E('span', { 'class': 'vt-sk-dot' }), pt[0] / W * 100, pt[1] / H * 100));
		}
	});
	if (opts.scale) wrap.appendChild(E('span', { 'class': 'vt-sk-max vt-tn' }, [ opts.scale(max) ]));
	return wrap;
}

/* a thin bar filled to pct, in the warning colours at warn and err */
function fillBar(pct, level) {
	var f = E('span', { 'class': 'vt-bar-fill' + (level === 'err' ? ' vt-bg-err' : level === 'warn' ? ' vt-bg-warn' : '') });
	setW(f, Math.max(+pct || 0, 0.8));
	return E('span', { 'class': 'vt-bar vt-chip-bar' }, [ f ]);
}

/* each health check's own icon (insight.health ids) */
var CHECK_ICONS = { uplink: 'port', cpu: 'cpu', memory: 'memory', radios: 'wifi', signal: 'signal', storage: 'disk' };

/* -------------------------------------------------------------- helpers */

/* text writes only when the text changes: an unchanged poll leaves the
   node, and its layout, alone */
function txt(el, s) { s = (s == null ? '' : String(s)); if (el.textContent !== s) el.textContent = s; return el; }
function setClass(el, c) { if (el.getAttribute('class') !== c) el.setAttribute('class', c); }
/* a line of the compact path (paintLine) puts its full name, which its
   cell may cut, above what the node's tooltip says, unless that names it */
function setTitle(el, v) {
	if (el.vtTip != null) { el.vtTitle = v; if (el.vtTip && String(v || '').indexOf(el.vtTip) < 0) v = el.vtTip + (v ? '\n' + v : ''); }
	if (el.getAttribute('title') !== v) el.setAttribute('title', v);
}
/* omit the attribute when v is null; remove it if a prior state set one */
function setOptTitle(el, v) {
	if (v == null) {
		if (el.getAttribute('title') != null) el.removeAttribute('title');
	} else setTitle(el, v);
}
/* a line's own IPv4 address, without its prefix length */
function lineAddr(x) { return x && x.ipv4 && x.ipv4[0] ? String(x.ipv4[0]).split('/')[0] : null; }
/* the address this device has on its own network: lan's; without a
   network of that name, that of the one its SSIDs and wired hosts are on
   (a LAN by another name, beside a container bridge); else that of the
   first network that is up */
function lanAddr(nets, m) {
	var with4 = (nets || []).filter(function(n) { return n && n.ipv4; }), on = Object.create(null);
	function add(name, k) { if (typeof name === 'string') on[name] = (on[name] || 0) + k; }
	((m && m.wiredHosts) || []).forEach(function(h) { if (h) add(h.network, 1); });
	((m && m.ssids) || []).forEach(function(s) { ((s && s.networks) || []).forEach(function(n) { add(n, 1 + (s.clients > 0 ? s.clients : 0)); }); });
	var up = with4.filter(function(n) { return n.up; }), most = null;
	up.forEach(function(n) { if (on[n.name] > 0 && (!most || on[n.name] > on[most.name])) most = n; });
	var n = with4.filter(function(n) { return n.name === 'lan'; })[0] || most || up[0];
	return n ? String(n.ipv4).split('/')[0] : null;
}
/* the addresses this device has on its networks beside those the path
   shows already (shown: its own node's, and each line's on that line's
   node): a router with a guest network, a VPN and a lab has one on
   each (#213), an access point may have a second on its LAN. nets:
   model.addrNets, the lines among them. -> [ { name, addr } ], each of
   a network that is up, by that network's own name and state */
function otherAddrs(nets, shown) {
	var out = [];
	(nets || []).forEach(function(n) {
		((n && n.addrs) || []).forEach(function(a) {
			var ip = String(a.addr).split('/')[0];
			if (a.up && shown.indexOf(ip) < 0) out.push({ name: a.name, addr: ip });
		});
	});
	return out;
}
/* the throughput history of a line to the internet, the main one too,
   by its interface: a failover starts the new main line's own history
   instead of continuing the old one's. ':' keeps it apart from a radio's
   (a uci section name). */
function lineKey(x) { return 'up:' + x.iface; }
function histMax(key) { return key.indexOf('up:') === 0 ? HIST_FAST : HIST_MAX; }

/* an element's own tag and attributes, or a text node's text */
function nodeSig(n) {
	if (n.nodeType !== 1) return n.nodeType + '"' + n.data;
	return '<' + n.tagName + n.getAttributeNames().map(function(a) { return ' ' + a + '=' + n.getAttribute(a); }).join('');
}

/* put freshly built nodes (Nodes only) into parent, keeping every old
   subtree that would come out the same and descending into elements whose
   own tag and attributes did not change: a poll that moves one sparkline
   replaces that sparkline, not the card around it. Old elements keep their
   listeners, so whatever a handler acts on must show in an attribute. */
function patch(parent, nodes) {
	nodes = nodes.filter(function(n) { return n != null && n !== ''; }).map(function(n) { return typeof n === 'object' ? n : document.createTextNode(String(n)); });
	var old = parent.childNodes;
	if (old.length !== nodes.length) {
		while (parent.firstChild) parent.removeChild(parent.firstChild);
		nodes.forEach(function(n) { parent.appendChild(n); });
		return;
	}
	nodes.slice().forEach(function(n, i) {
		var o = old[i];
		if (nodeSig(o) !== nodeSig(n)) parent.replaceChild(n, o);
		else if (o.nodeType === 1) patch(o, Array.prototype.slice.call(n.childNodes));
	});
}
function setW(el, pct) { var w = Math.max(0, Math.min(100, +pct || 0)).toFixed(2) + '%'; if (el.style.width !== w) el.style.width = w; }
function hueOf(mac) {
	var h = 0, s = String(mac || '');
	for (var i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) % 360;
	return h;
}

function avatar(c, small) {
	var el = E('span', { 'class': 'vt-av' + (small ? ' vt-av-sm' : '') + (c.gone || c.offline ? ' vt-av-gone' : '') }, [ icon(c.icon || 'device') ]);
	el.style.setProperty('--vt-h', hueOf(c.mac).toFixed(0));
	return el;
}

/* a client named after its address (vendor, private or MAC fallback,
   names.resolve): plainName is the name without the MAC's octets */
function madeName(c) { return !!c.plainName && c.plainName !== c.name; }

function bandBadge(band, label) {
	return E('span', { 'class': 'vt-band vt-band-' + (band || 'x') }, [ label || wifi.bandLabel(band) ]);
}

function pill(text, tone, title) {
	var el = E('span', { 'class': 'vt-pill vt-pill-' + (tone || 'muted') }, [ text ]);
	if (title) el.setAttribute('title', title);
	return el;
}

/* a pill naming a paired access point: a name up to 63 characters is cut (app.css) */
function apPill(text, title) {
	var el = pill(text, 'muted', title);
	el.classList.add('vt-pill-ap');
	return el;
}

function rateLine(down, up, cls) {
	return E('span', { 'class': 'vt-rates' + (cls ? ' ' + cls : '') }, [
		E('span', { 'class': 'vt-rate vt-rate-down', 'title': _('Download (to clients)') }, [ icon('down'), fmt.bits(down) ]),
		E('span', { 'class': 'vt-rate vt-rate-up', 'title': _('Upload (from clients)') }, [ icon('up'), fmt.bits(up) ])
	]);
}

/* a rate in few characters, so columns fit every card alike: 176, 62.2k,
   3.42M (bit/s, or B/s where the traffic reads in bytes) */
function shortBits(bps) {
	var u = [ '', 'k', 'M', 'G' ], i = 0;
	bps /= rateUnit();
	while (bps >= 1000 && i < u.length - 1) { bps /= 1000; i++; }
	return (i ? (bps >= 100 ? bps.toFixed(0) : bps >= 10 ? bps.toFixed(1) : bps.toFixed(2)) : bps.toFixed(0)) + u[i];
}

/* several rates ({ rx, tx } or null) added up; null when none is known */
function sumRates(list) {
	return list.reduce(function(out, r) { return r ? { rx: (out ? out.rx : 0) + r.rx, tx: (out ? out.tx : 0) + r.tx } : out; }, null);
}

/* a switch VLAN's ports, a line each: "LAN 2 · 2.5 Gbit/s" (model.switchOf) */
function switchLines(sw) {
	return sw.ports.map(function(p) {
		return p.label + ' · ' + (p.link === null ? fmt.DASH : !p.link ? _('down') : p.speed ? fmt.phyRate(p.speed.mbps * 1000) : _('link up'));
	});
}

function switchNote(sw) {
	return _('Switch ports of VLAN %d on %s: %s').format(sw.vlan, sw.name, switchLines(sw).join(', '));
}

function kv(label, value, mono) {
	return E('div', { 'class': 'vt-kv' }, [
		E('dt', {}, [].concat(label)),
		E('dd', { 'class': mono ? 'vt-mono' : '' }, [].concat(value == null || value === '' ? fmt.DASH : value))
	]);
}

/* the other paired access points that list an entry too (the model's
   ap.also and behind.also), for its details only: their names, as text */
function alsoLine(x) {
	var l = x && Array.isArray(x.also) ? x.also : [];
	return l.length ? E('small', {}, [ _('Also reported by %s').format(l.map(function(a) { return a.name; }).join(', ')) ]) : '';
}

function tileHead(ic, title, extra) {
	return E('header', { 'class': 'vt-tile-head' }, [
		E('h3', { 'class': 'vt-tile-title' }, [ icon(ic), E('span', {}, [ title ]) ]),
		E('div', { 'class': 'vt-tile-extra' }, [].concat(extra || []))
	]);
}

/* a rate axis is round in the unit its labels show: 8 bits to a step
   where the traffic reads in bytes */
function rateUnit() { return fmt.speedUnits() === 'bytes' ? 8 : 1; }
function rateCeil(v) { var k = rateUnit(); return series.niceCeil(v / k) * k; }

/* axis labels: round numbers without a trailing '.0' ('15 Mbit/s') */
function bitsLabel(v) {
	var p = fmt.bitsParts(v);
	return p.u ? String(+p.v || p.v) + ' ' + p.u : p.v;
}

/* '5 min ago' / '45 s ago' for the left end of a time axis */
function spanAgo(ms) {
	var s = Math.round(ms / 1000);
	return s >= 90 ? _('%d min ago', 'vantage').format(Math.round(s / 60)) : _('%d s ago', 'vantage').format(s);
}

/* '1 min' / '40 s' of collected history */
function spanShort(ms) {
	var s = Math.max(0, Math.round(ms / 1000));
	return s >= 60 ? _('%d min', 'vantage').format(Math.floor(s / 60)) : _('%d s', 'vantage').format(s);
}

/* Sections that fold on narrow screens; the choice is remembered per
   browser. The radios start condensed; the network path starts open
   (since 1.0.15: v1 kept it folded, so its other
   choices carry over without that one). */
var FOLD_KEY = 'vantage.fold.v2';
var FOLD_KEY_V1 = 'vantage.fold.v1';
var FOLD_DEFAULT = { radios: true, hero: false, ssids: false, chart: false, sys: false };

function readFolds() {
	var out = Object.assign({}, FOLD_DEFAULT), v = null, old = false;
	try { v = JSON.parse(window.localStorage.getItem(FOLD_KEY) || 'null'); } catch (e) { v = null; }
	if (!v || typeof v !== 'object') {
		try { v = JSON.parse(window.localStorage.getItem(FOLD_KEY_V1) || 'null'); } catch (e) { v = null; }
		old = true;
	}
	if (v && typeof v === 'object')
		Object.keys(FOLD_DEFAULT).forEach(function(k) { if (typeof v[k] === 'boolean' && !(old && k === 'hero')) out[k] = v[k]; });
	return out;
}

function writeFolds(v) {
	try { window.localStorage.setItem(FOLD_KEY, JSON.stringify(v)); } catch (e) {}
}

/* The client table's order, Wi-Fi and wired: by name until a header is
   clicked, and that pick is remembered per browser (#132: by live
   traffic the rows changed places at every poll). */
var SORT_KEY = 'vantage.sort.v1';
var SORT_COLS = { wifi: [ 'name', 'signal', 'ssid', 'rate', 'live', 'exp', 'time' ], wired: [ 'name', 'link', 'net', 'live', 'seen' ] };

function readSorts() {
	var out = { wifi: { key: 'name', dir: 1 }, wired: { key: 'name', dir: 1 } }, v = null;
	try { v = JSON.parse(window.localStorage.getItem(SORT_KEY) || 'null'); } catch (e) { v = null; }
	Object.keys(out).forEach(function(k) {
		var s = v && typeof v === 'object' ? v[k] : null;
		if (s && SORT_COLS[k].indexOf(s.key) >= 0 && (s.dir === 1 || s.dir === -1)) out[k] = { key: s.key, dir: s.dir };
	});
	return out;
}

function writeSorts(v) {
	try { window.localStorage.setItem(SORT_KEY, JSON.stringify(v)); } catch (e) {}
}

/* What the Vantage theme's template hands over (data-vt-look-*): under it
   the router keeps the layouts and the chart style with the Appearance */
function lookAttr(name) {
	var root = typeof document !== 'undefined' ? document.documentElement : null;
	return (root && root.getAttribute ? root.getAttribute(name) : null) || '';
}

function lookSaves() { return lookAttr('data-vt-look-save') === 'yes'; }

/* What Customize changed and the router doesn't have yet, as the options
   it's saved in. Kept across a failed save or a reload, so Done sends
   this and nothing else: a browser's earlier picks stay its own until
   someone changes them. */
var UNSAVED_KEY = 'vantage.view.unsaved';

function readUnsaved() {
	var v = null;
	try { v = JSON.parse(window.localStorage.getItem(UNSAVED_KEY) || 'null'); } catch (e) { v = null; }
	return Array.isArray(v) ? v.filter(function(k) { return /^(chart|path|layout_(wide|mid|narrow)(_wired)?)$/.test(k); }) : [];
}

function writeUnsaved(list) {
	try {
		if (list.length) window.localStorage.setItem(UNSAVED_KEY, JSON.stringify(list));
		else window.localStorage.removeItem(UNSAVED_KEY);
	} catch (e) {}
}

/* Done hands the theme what changed; true if it took it (a login that may
   save). Without it, or for any other login, it stays in this browser. */
function offerView(values, done) {
	var ev = null;
	try { ev = new CustomEvent('vantage:view-save', { detail: { values: values, done: done }, cancelable: true }); } catch (e) { ev = null; }
	return !!ev && typeof window.dispatchEvent === 'function' && !window.dispatchEvent(ev);
}

/* Tile layouts the viewer arranged, per screen class, this browser's copy
   of them and the router's; vantage.layout validates whatever comes back */
var LAYOUT_KEY = 'vantage.layout.v1';

function readLayouts() {
	var v = null;
	try { v = JSON.parse(window.localStorage.getItem(LAYOUT_KEY) || 'null'); } catch (e) { v = null; }
	var out = Object.create(null);
	if (v && typeof v === 'object' && !Array.isArray(v))
		Object.keys(v).forEach(function(k) { if (/^(wide|mid|narrow)(-wired)?$/.test(k) && Array.isArray(v[k])) out[k] = v[k]; });
	/* changed here and not saved yet: this browser's stands, until Done sends it */
	var saved = layout.decode(lookAttr('data-vt-look-layout')), unsaved = readUnsaved();
	Object.keys(saved).forEach(function(k) { if (unsaved.indexOf(layout.option(k)) >= 0) delete saved[k]; });
	return layout.merge(out, saved, lookSaves());
}

/* a login that can't save follows the router: what is the router's isn't
   this browser's to keep */
function writeLayouts(v) {
	var saved = lookSaves() ? null : layout.decode(lookAttr('data-vt-look-layout')), out = {};
	Object.keys(v).forEach(function(k) {
		if (!saved || !saved[k] || layout.encode(saved[k]) !== layout.encode(v[k])) out[k] = v[k];
	});
	try {
		if (Object.keys(out).length) window.localStorage.setItem(LAYOUT_KEY, JSON.stringify(out));
		else window.localStorage.removeItem(LAYOUT_KEY);
	} catch (e) {}
}

/* The throughput chart style the viewer picked (series.CHART_STYLES),
   this browser's copy of it and the router's */
var CHART_KEY = 'vantage.chart.v1';

function readChartStyle() {
	var v = null;
	try { v = window.localStorage.getItem(CHART_KEY); } catch (e) { v = null; }
	return series.chartPick(lookAttr('data-vt-look-chart'), v, lookSaves() && readUnsaved().indexOf('chart') < 0);
}

function writeChartStyle(v) {
	try {
		/* the default needs no entry, unless the router has another */
		if (v === series.CHART_STYLES[0] && !lookAttr('data-vt-look-chart')) window.localStorage.removeItem(CHART_KEY);
		else window.localStorage.setItem(CHART_KEY, v);
	} catch (e) {}
}

/* The network path's form, picked under Customize beside the chart
   style (#157): full, its cards as always (the default), or compact,
   every node of its branches one line. Kept as the chart style is:
   this browser's copy of it and the router's */
var PATH_KEY = 'vantage.path.v1';
var PATH_FORMS = [ 'full', 'compact' ];

/* the pick in force, as series.chartPick decides the chart style's: the
   router's first for a login that may save there, for any other only
   where this browser has none */
function lookPick(ok, saved, mine, first) {
	if (ok.indexOf(saved) >= 0 && (first || ok.indexOf(mine) < 0)) return saved;
	return ok.indexOf(mine) >= 0 ? mine : ok[0];
}

function readPathForm() {
	var v = null;
	try { v = window.localStorage.getItem(PATH_KEY); } catch (e) { v = null; }
	return lookPick(PATH_FORMS, lookAttr('data-vt-look-path'), v, lookSaves() && readUnsaved().indexOf('path') < 0);
}

function writePathForm(v) {
	try {
		/* the default needs no entry, unless the router has another */
		if (v === PATH_FORMS[0] && !lookAttr('data-vt-look-path')) window.localStorage.removeItem(PATH_KEY);
		else window.localStorage.setItem(PATH_KEY, v);
	} catch (e) {}
}

/* The network path's backdrop the viewer picked (backdrop.STYLES). Under
   the Vantage theme its Appearance decides (saved for every browser on
   the router where the viewer may) and keeps the one in force in
   data-vt-backdrop; elsewhere this browser keeps it. */
var BACKDROP_KEY = 'vantage.backdrop.v1';

function readBackdrop() {
	var root = typeof document !== 'undefined' ? document.documentElement : null;
	var v = root && root.getAttribute ? root.getAttribute('data-vt-backdrop') : null;
	if (backdrop.STYLES.indexOf(v) >= 0) return v;
	try { v = window.localStorage.getItem(BACKDROP_KEY); } catch (e) { v = null; }
	return backdrop.STYLES.indexOf(v) >= 0 ? v : backdrop.STYLES[0];
}

/* a gap in a series: no sample for longer than this. A Low-power router
   left idle asks every LOW_IDLE_POLL_MS: its samples are no gaps */
function gapMs() { return lowPower() ? LOW_IDLE_POLL_MS * 1.75 : POLL_S * 3500; }

function lowPower() {
	var root = typeof document !== 'undefined' ? document.documentElement : null;
	return !!(root && root.getAttribute && root.getAttribute('data-vt-power') === 'low');
}

/* Motion when not in focus (#131; the Vantage theme's Appearance,
   data-vt-unfocused): things go on moving while another window has the
   focus */
function movesUnfocused() {
	var root = typeof document !== 'undefined' ? document.documentElement : null;
	return !!(root && root.getAttribute && root.getAttribute('data-vt-unfocused') === 'moving');
}

/* Speed units (the Vantage theme's Appearance, data-vt-units): what the
   dashboard reads its traffic in (fmt); bits unless picked otherwise */
function speedUnits() {
	var root = typeof document !== 'undefined' ? document.documentElement : null;
	return root && root.getAttribute && root.getAttribute('data-vt-units') === 'bytes' ? 'bytes' : 'bits';
}

/* Client rates (the Vantage theme's Appearance, data-vt-rates): every
   2 s where picked; else, and under another theme, every POLL_S */
function fastRates() {
	var root = typeof document !== 'undefined' ? document.documentElement : null;
	return !!(root && root.getAttribute && root.getAttribute('data-vt-rates') === '2');
}

function writeBackdrop(v) {
	/* the theme takes it (and cancels the event) */
	var ev = null;
	try { ev = new CustomEvent('vantage:backdrop-set', { detail: v, cancelable: true }); } catch (e) { ev = null; }
	if (ev && typeof window.dispatchEvent === 'function' && !window.dispatchEvent(ev)) return;
	try {
		if (v === backdrop.STYLES[0]) window.localStorage.removeItem(BACKDROP_KEY);
		else window.localStorage.setItem(BACKDROP_KEY, v);
	} catch (e) {}
}

return baseclass.extend({
	POLL_S: POLL_S,
	FAST_S: FAST_S,
	LOW_IDLE_POLL_MS: LOW_IDLE_POLL_MS,
	WINDOW_MS: WINDOW_MS,
	HIST_MAX: HIST_MAX,
	HIST_FAST: HIST_FAST,
	PORT_HOSTS: PORT_HOSTS,
	NETS_SHOWN: NETS_SHOWN,
	COPIED_MS: COPIED_MS,
	STEP_DOTS: STEP_DOTS,
	SVGNS: SVGNS,
	ICONS: ICONS,
	CHECK_ICONS: CHECK_ICONS,
	PATH_FORMS: PATH_FORMS,
	unitPx: unitPx,
	reducedMotion: reducedMotion,
	vantageTheme: vantageTheme,
	svgRoot: svgRoot,
	svgPath: svgPath,
	svgRect: svgRect,
	icon: icon,
	signalGlyph: signalGlyph,
	fadeFill: fadeFill,
	dirKey: dirKey,
	dirArrow: dirArrow,
	pos: pos,
	sparkline: sparkline,
	fillBar: fillBar,
	txt: txt,
	setClass: setClass,
	setTitle: setTitle,
	setOptTitle: setOptTitle,
	lineAddr: lineAddr,
	lanAddr: lanAddr,
	otherAddrs: otherAddrs,
	lineKey: lineKey,
	histMax: histMax,
	nodeSig: nodeSig,
	patch: patch,
	setW: setW,
	hueOf: hueOf,
	avatar: avatar,
	madeName: madeName,
	bandBadge: bandBadge,
	pill: pill,
	apPill: apPill,
	rateLine: rateLine,
	shortBits: shortBits,
	sumRates: sumRates,
	switchLines: switchLines,
	switchNote: switchNote,
	kv: kv,
	alsoLine: alsoLine,
	tileHead: tileHead,
	rateUnit: rateUnit,
	rateCeil: rateCeil,
	bitsLabel: bitsLabel,
	spanAgo: spanAgo,
	spanShort: spanShort,
	readFolds: readFolds,
	writeFolds: writeFolds,
	readSorts: readSorts,
	writeSorts: writeSorts,
	lookAttr: lookAttr,
	lookSaves: lookSaves,
	lookPick: lookPick,
	readUnsaved: readUnsaved,
	writeUnsaved: writeUnsaved,
	offerView: offerView,
	readLayouts: readLayouts,
	writeLayouts: writeLayouts,
	readChartStyle: readChartStyle,
	writeChartStyle: writeChartStyle,
	readPathForm: readPathForm,
	writePathForm: writePathForm,
	BACKDROP_KEY: BACKDROP_KEY,
	readBackdrop: readBackdrop,
	writeBackdrop: writeBackdrop,
	gapMs: gapMs,
	lowPower: lowPower,
	movesUnfocused: movesUnfocused,
	speedUnits: speedUnits,
	fastRates: fastRates
});

},
"vantage.layout": function(){
const baseclass=load("baseclass");
'use strict';
'require baseclass';

/* Dashboard layout: which tiles show, where and how wide, per screen
   class. The view measures the tiles and positions them; this module
   only holds the rules. Pure functions.

   A layout is a list of { id, c, w, hide } in reading order: the tile
   starts in column c and spans w columns. Each tile goes below what
   earlier tiles left in its columns, so a column keeps its tiles
   whatever their heights, and a short tile never stretches a tall
   neighbour. */

var TILES = [ 'hero', 'chart', 'radios', 'clients', 'sys', 'talk', 'ssids', 'wg', 'ports', 'upnp' ];

/* tiles that only exist with Wi-Fi (Clients lists wired hosts too, and
   Top talkers ranks those with a port to themselves) */
var WIFI = { radios: true, ssids: true };

/* the tile that only exists with a WireGuard tunnel, with Wi-Fi or
   without. A tunnel makes no layouts of its own, as having no Wi-Fi
   does (key): a layout is stored under the same key with a tunnel and
   without, and one that does not mention the tile (any stored before
   there was one, or arranged without a tunnel) gets it where the
   default has it */
var TUNNEL = { wg: true };

/* the tile that only exists on a device with two Ethernet ports or more
   (the view counts them: model.ports), with Wi-Fi or without. Like a
   tunnel, ports make no layouts of their own: the same keys, and a
   layout that does not mention the tile gets it where the default has
   it */
var PORTS = { ports: true };

/* the tile that only exists where LuCI's UPnP app is installed and the
   login may read its status (the view's askUpnp), with Wi-Fi or
   without. Like a tunnel, it makes no layouts of its own: the same
   keys, and a layout that does not mention the tile gets it where the
   default has it */
var UPNP = { upnp: true };

/* Provider tiles (#129): tiles another package fills with data (the
   view's askTiles). Each goes by 'x' and its provider's id, a-z: a layout
   keeps the theme's form for an id ([a-z]{1,8}), and no tile of this
   package starts with x. At most EXTRA_MAX of them, the first by id, so
   that a stored layout with every tile of its own (ten) stays within
   the thirteen the theme keeps. Like a tunnel, they make no layouts of
   their own: a layout that does not mention one gets it where the
   default has it, one column wide at the end of the right-hand column */
var EXTRA = /^x[a-z]{1,7}$/;
var EXTRA_MAX = 3;
var EXTRA_AT = { wide: 3, mid: 1, narrow: 0 };

var COLS = { wide: 4, mid: 2, narrow: 1 };

/* narrowest each tile may get, in columns of that screen class */
var MIN = {
	wide: { hero: 3, chart: 2, clients: 2 },
	mid: { hero: 2 }
};

/* tiles whose content grows to fill a taller slot */
var FLEX = { chart: true, radios: true };

/* how far a column's last tile stretches to end level with the page */
var SNAP = 48;

/* [ id, column, width ]; the WireGuard tile last: under Clients on a
   wide screen, beside the right-hand column; the UPnP tile under it,
   as wide (beside it on a mid screen); then the Ports tile, as wide as
   Clients there, the full width anywhere else: its cells wrap */
var DEFAULTS = {
	wide: [ [ 'hero', 0, 4 ], [ 'chart', 0, 2 ], [ 'radios', 2, 2 ], [ 'clients', 0, 3 ], [ 'sys', 3, 1 ], [ 'talk', 3, 1 ], [ 'ssids', 3, 1 ], [ 'wg', 0, 2 ], [ 'upnp', 0, 2 ], [ 'ports', 0, 3 ] ],
	mid: [ [ 'hero', 0, 2 ], [ 'radios', 0, 2 ], [ 'clients', 0, 2 ], [ 'chart', 0, 2 ], [ 'sys', 0, 1 ], [ 'talk', 1, 1 ], [ 'ssids', 1, 1 ], [ 'wg', 0, 1 ], [ 'upnp', 1, 1 ], [ 'ports', 0, 2 ] ],
	narrow: [ [ 'clients', 0, 1 ], [ 'talk', 0, 1 ], [ 'radios', 0, 1 ], [ 'hero', 0, 1 ], [ 'ssids', 0, 1 ], [ 'chart', 0, 1 ], [ 'sys', 0, 1 ], [ 'wg', 0, 1 ], [ 'upnp', 0, 1 ], [ 'ports', 0, 1 ] ]
};
var DEFAULTS_WIRED = {
	wide: [ [ 'hero', 0, 4 ], [ 'chart', 0, 3 ], [ 'sys', 3, 1 ], [ 'clients', 0, 3 ], [ 'talk', 3, 1 ], [ 'wg', 0, 2 ], [ 'upnp', 0, 2 ], [ 'ports', 0, 4 ] ],
	mid: [ [ 'hero', 0, 2 ], [ 'chart', 0, 2 ], [ 'clients', 0, 2 ], [ 'talk', 0, 1 ], [ 'sys', 1, 1 ], [ 'wg', 0, 2 ], [ 'upnp', 0, 2 ], [ 'ports', 0, 2 ] ],
	narrow: [ [ 'hero', 0, 1 ], [ 'clients', 0, 1 ], [ 'talk', 0, 1 ], [ 'chart', 0, 1 ], [ 'sys', 0, 1 ], [ 'wg', 0, 1 ], [ 'upnp', 0, 1 ], [ 'ports', 0, 1 ] ]
};

function own(o, k) { return o != null && Object.prototype.hasOwnProperty.call(o, k); }
function int(v, d) { v = Math.round(+v); return isFinite(v) ? v : d; }

/* the provider tiles a page has: well-formed ids, each once, the first
   EXTRA_MAX in id order */
function extras(list) {
	var out = [];
	(Array.isArray(list) ? list : []).forEach(function(id) { if (typeof id === 'string' && EXTRA.test(id) && out.indexOf(id) < 0) out.push(id); });
	return out.sort().slice(0, EXTRA_MAX);
}

return baseclass.extend({
	TILES: TILES,
	SNAP: SNAP,
	EXTRA_MAX: EXTRA_MAX,

	/* a provider tile's id ('xdns'): a tile of another package */
	isExtra: function(id) { return typeof id === 'string' && EXTRA.test(id); },

	extras: extras,

	/* Pixels per unit of length. The dashboard's stylesheets are in rem,
	   drawn for a root font size of 16 px, and a script's geometry (a
	   wire's corner, a width that picks the layout) counts as they do,
	   in sixteenths of a rem: one number, the root's font size, scales
	   the whole page. That is the Vantage theme's Text size times the
	   browser's own; under another theme, whatever root size it has. */
	unit: function() {
		var v = 0;
		try { v = parseFloat(window.getComputedStyle(document.documentElement).fontSize); } catch (e) {}
		return v > 0 ? v / 16 : 1;
	},

	/* screen class for a layout width in units; the breakpoints match app.css */
	tier: function(width) {
		return width >= 1100 ? 'wide' : width >= 700 ? 'mid' : 'narrow';
	},

	cols: function(tier) { return own(COLS, tier) ? COLS[tier] : 1; },

	/* the storage key of a layout: Wi-Fi and wired devices differ */
	key: function(tier, wired) { return tier + (wired ? '-wired' : ''); },

	/* wg: a WireGuard tunnel exists (the view says: one seen this session);
	   ports: the device has two Ethernet ports or more (seen likewise);
	   extra: the provider tiles this page has; upnp: LuCI's UPnP status
	   answered this login (likewise) */
	available: function(id, wired, wg, ports, extra, upnp) {
		if (EXTRA.test(id)) return extras(extra).indexOf(id) >= 0;
		return TILES.indexOf(id) >= 0 && !(wired && WIFI[id]) && !(TUNNEL[id] && !wg) && !(PORTS[id] && !ports) && !(UPNP[id] && !upnp);
	},

	minW: function(id, tier) {
		var m = own(MIN, tier) && own(MIN[tier], id) ? MIN[tier][id] : 1;
		return Math.min(m, this.cols(tier));
	},

	/* a tile with its width in range and its column inside the grid */
	fit: function(e, tier) {
		var n = this.cols(tier);
		var w = Math.max(this.minW(e.id, tier), Math.min(n, int(e.w, 1)));
		var c = Math.max(0, Math.min(n - w, int(e.c, 0)));
		return { id: e.id, c: c, w: w, hide: e.hide === true };
	},

	defaults: function(tier, wired, wg, ports, extra, upnp) {
		var src = own(DEFAULTS, tier) ? (wired ? DEFAULTS_WIRED : DEFAULTS)[tier] : DEFAULTS.narrow;
		var self = this, at = own(EXTRA_AT, tier) ? EXTRA_AT[tier] : 0;
		return src.filter(function(d) { return self.available(d[0], wired, wg, ports, null, upnp); })
			.concat(extras(extra).map(function(id) { return [ id, at, 1 ]; }))
			.map(function(d) { return self.fit({ id: d[0], c: d[1], w: d[2] }, tier); });
	},

	/* a stored layout made safe: known tiles only, each once, sizes in
	   range, tiles it does not mention added after the tile that
	   precedes them by default */
	normalize: function(saved, tier, wired, wg, ports, extra, upnp) {
		var self = this, seen = Object.create(null), out = [];
		var def = this.defaults(tier, wired, wg, ports, extra, upnp);
		if (!Array.isArray(saved)) return def;
		saved.slice(0, 32).forEach(function(e) {
			if (!e || typeof e !== 'object' || typeof e.id !== 'string' || seen[e.id] || !self.available(e.id, wired, wg, ports, extra, upnp)) return;
			seen[e.id] = true;
			out.push(self.fit(e, tier));
		});
		if (!out.length) return def;
		def.forEach(function(d, i) {
			if (seen[d.id]) return;
			var at = 0;
			for (var j = i - 1; j >= 0; j--) {
				var k = self.indexOf(out, def[j].id);
				if (k >= 0) { at = k + 1; break; }
			}
			out.splice(at, 0, d);
		});
		if (!out.some(function(e) { return !e.hide; })) out[0].hide = false;
		return out;
	},

	/* the option of a layout in /etc/config/vantage_theme */
	option: function(key) { return 'layout_' + key.replace('-', '_'); },

	/* a layout as that option's value: 'hero:0:4 chart:0:2:h' */
	encode: function(list) {
		return list.filter(function(e) { return e && typeof e === 'object'; })
			.map(function(e) { return e.id + ':' + e.c + ':' + e.w + (e.hide ? ':h' : ''); }).join(' ');
	},

	/* the template's data-vt-look-layout, 'wide=hero:0:4 chart:0:2:h;mid=default',
	   as { wide: [ ... ], mid: null }: null is the default layout. Lists go
	   through normalize like any stored layout. */
	decode: function(text) {
		var out = Object.create(null);
		String(text || '').split(';').forEach(function(part) {
			var m = /^(wide|mid|narrow)(_wired)?=(.+)$/.exec(part);
			if (!m) return;
			out[m[1] + (m[2] ? '-wired' : '')] = m[3] === 'default' ? null : m[3].split(' ').map(function(t) {
				var f = t.split(':'), e = { id: f[0], c: int(f[1], 0), w: int(f[2], 1) };
				if (f[3] === 'h') e.hide = true;
				return e;
			});
		});
		return out;
	},

	/* this browser's layouts with the router's (decode): the router's
	   first for a login that may save there, for any other only where
	   this browser has none */
	merge: function(mine, saved, first) {
		var out = Object.create(null);
		Object.keys(mine).forEach(function(k) { out[k] = mine[k]; });
		Object.keys(saved).forEach(function(k) {
			if (!first && own(out, k)) return;
			if (saved[k]) out[k] = saved[k];
			else delete out[k];
		});
		return out;
	},

	/* what is worth storing */
	compact: function(list) {
		return list.map(function(e) { var o = { id: e.id, c: e.c, w: e.w }; if (e.hide) o.hide = true; return o; });
	},

	same: function(a, b) {
		return a.length === b.length && a.every(function(e, i) {
			return e.id === b[i].id && e.c === b[i].c && e.w === b[i].w && !!e.hide === !!b[i].hide;
		});
	},

	indexOf: function(list, id) {
		for (var i = 0; i < list.length; i++) if (list[i].id === id) return i;
		return -1;
	},

	copy: function(list) { return list.map(function(e) { return { id: e.id, c: e.c, w: e.w, hide: !!e.hide }; }); },

	/* swap with the next shown tile before (-1) or after (+1) */
	move: function(list, id, dir) {
		var out = this.copy(list), i = this.indexOf(out, id);
		if (i < 0) return out;
		for (var j = i + dir; j >= 0 && j < out.length; j += dir) {
			if (out[j].hide) continue;
			var t = out.splice(i, 1)[0];
			out.splice(j, 0, t);
			break;
		}
		return out;
	},

	/* one column left (-1) or right (+1) */
	shift: function(list, id, dc, tier) {
		var self = this;
		return this.copy(list).map(function(e) { return e.id === id ? self.fit({ id: e.id, c: e.c + dc, w: e.w, hide: e.hide }, tier) : e; });
	},

	/* wider or narrower; a tile at the right edge grows to the left */
	resize: function(list, id, dw, tier) {
		var self = this, n = this.cols(tier);
		return this.copy(list).map(function(e) {
			if (e.id !== id) return e;
			var w = Math.max(self.minW(id, tier), Math.min(n, e.w + dw));
			return self.fit({ id: id, c: Math.min(e.c, n - w), w: w, hide: e.hide }, tier);
		});
	},

	/* dragging: put a tile in column c, before or after another tile */
	drop: function(list, id, c, target, after, tier) {
		var out = this.copy(list), i = this.indexOf(out, id);
		if (i < 0) return out;
		var t = this.fit({ id: id, c: c, w: out[i].w, hide: out[i].hide }, tier);
		out.splice(i, 1);
		var j = target != null && target !== id ? this.indexOf(out, target) : -1;
		if (j < 0) out.splice(i, 0, t);
		else out.splice(after ? j + 1 : j, 0, t);
		return out;
	},

	/* hiding keeps the tile's place, so showing it again restores it;
	   the last shown tile cannot be hidden */
	setHidden: function(list, id, hide) {
		var out = this.copy(list), i = this.indexOf(out, id);
		if (i < 0) return out;
		if (hide && out.filter(function(e) { return !e.hide; }).length <= 1) return out;
		out[i].hide = !!hide;
		return out;
	},

	/* a tile's height between polls: it grows at once but shrinks only
	   after its content stayed smaller for HOLD_MS, so a talker or a
	   client dropping out for one poll doesn't move the page. prev is
	   the last { h, since } (or null); returns the next one */
	HOLD_MS: 30000,
	settle: function(prev, natural, now) {
		if (!prev || natural >= prev.h) return { h: natural, since: null };
		var since = prev.since == null ? now : prev.since;
		if (now - since >= this.HOLD_MS) return { h: natural, since: null };
		return { h: prev.h, since: since };
	},

	/* ms until the earliest held height may be released (0 when one is
	   already due), or null when nothing is held */
	nextRelease: function(held, now) {
		var next = null, self = this;
		Object.keys(held || {}).forEach(function(id) {
			var s = held[id];
			if (!s || s.since == null) return;
			var left = Math.max(0, s.since + self.HOLD_MS - now);
			if (next == null || left < next) next = left;
		});
		return next;
	},

	/* where shown tiles go. items: [{ id, c, w, h }] in order, h measured;
	   returns { rects: { id: { c, w, top, h } }, height }. A tile that
	   ends above the next one stretches to meet it when that one spans
	   all its columns, so a short column leaves no hole over a wide tile
	   (#173). Partly under the next one, or at the end of the page, only
	   a little (any amount for FLEX tiles): stretching moves what comes
	   later in its other columns, and at the end a short column just
	   ends. */
	pack: function(items, cols, gap) {
		var bottoms = [], last = [], rects = Object.create(null), c, i;
		for (c = 0; c < cols; c++) { bottoms.push(0); last.push(null); }

		/* the next tile is w columns from column `at` (none at the page's
		   end). Only a tile with nothing under it in any of its columns
		   grows, or it would grow over that tile */
		function stretch(col, top, at, w) {
			var id = last[col], r = id && rects[id];
			if (!r) return;
			var g = top - bottoms[col];
			if (g <= 0 || !(FLEX[id] || g <= SNAP || (r.c >= at && r.c + r.w <= at + w))) return;
			for (var j = r.c; j < r.c + r.w; j++) if (last[j] !== id) return;
			r.h += g;
			for (var k = r.c; k < r.c + r.w; k++)
				if (last[k] === id) bottoms[k] = r.top + r.h + gap;
		}

		items.forEach(function(it) {
			var w = Math.max(1, Math.min(cols, it.w | 0)), at = Math.max(0, Math.min(cols - w, it.c | 0)), top = 0;
			for (i = at; i < at + w; i++) top = Math.max(top, bottoms[i]);
			for (i = at; i < at + w; i++) stretch(i, top, at, w);
			rects[it.id] = { c: at, w: w, top: top, h: Math.max(0, +it.h || 0) };
			for (i = at; i < at + w; i++) { bottoms[i] = top + rects[it.id].h + gap; last[i] = it.id; }
		});

		var end = Math.max.apply(null, bottoms);
		for (c = 0; c < cols; c++) stretch(c, end, 0, 0);
		end = Math.max.apply(null, bottoms);
		return { rects: rects, height: Math.max(0, end - gap) };
	}
});

},
"main": function(){
const view=load("view");
const rpc=load("rpc");
const poll=load("poll");
const ui=load("ui");
const dom=load("dom");
const fmt=load("vantage.fmt");
const wifi=load("vantage.wifi");
const names=load("vantage.names");
const model=load("vantage.model");
const insight=load("vantage.insight");
const series=load("vantage.series");
const layout=load("vantage.layout");
const wires=load("vantage.wires");
const backdrop=load("vantage.backdrop");
const kit=load("vantage.kit");
const grid=load("vantage.grid");
const hero=load("vantage.hero");
const chart=load("vantage.chart");
const clients=load("vantage.clients");
const drawer=load("vantage.drawer");
'use strict';
'require view';
'require rpc';
'require poll';
'require ui';
'require dom';
'require vantage.fmt as fmt';
'require vantage.wifi as wifi';
'require vantage.names as names';
'require vantage.model as model';
'require vantage.insight as insight';
'require vantage.series as series';
'require vantage.layout as layout';
'require vantage.wires as wires';
'require vantage.backdrop as backdrop';
'require vantage.kit as kit';
'require vantage.grid as grid';
'require vantage.hero as hero';
'require vantage.chart as chart';
'require vantage.clients as clients';
'require vantage.drawer as drawer';

/* Vantage dashboard (luci-app-vantage): a live, read-only overview of the
   device, its uplink, radios, SSIDs and stations. The only write is the
   station alias (uci vantage, own ACL). All DOM is built with E() and
   text nodes; no string is ever parsed as markup. */

var POLL_S = 5;
/* uplink traffic and CPU are sampled every FAST_S on their own: two
   small reads (/proc/stat, the uplink device's counters), where the full
   poll makes eight */
var FAST_S = 2;
/* Client rates every 2 s (#178; the Vantage theme's Appearance,
   data-vt-rates; 5 s unless picked): a lane of its own rates this
   router's Wi-Fi clients and the hosts alone on a port the kernel counts
   every FAST_S (refreshRates), by their counters alone: iwinfo assoclist
   (in rpcd, about 1.2 ms an interface on a four-core access point) and a
   port's status (netifd), RATES_MAX calls at most; and the traffic
   add-on where it reads faster than the poll asks: its plugin follows
   this pick, saved for every browser (takeTraffic, trafficCame). Not the
   other rates, whose sources read no faster: a switch chip's counters
   start programs (askSwitch), the collector reads an access point every
   10 s at most. After an answer that
   took over RATES_SLOW_MS the next waits ten times as long (slowWait),
   and the full poll rates them meanwhile */
var RATES_MAX = 16;
var RATES_SLOW_MS = 500;
/* Low-power router (#101; the Vantage theme's Appearance, data-vt-power):
   the live numbers as always, the slow parts (Wi-Fi state, the radios'
   iwinfo, client capabilities, temperatures, wired hosts) once every
   LOW_SLOW_MS, their last replies in between; nothing moves, and nothing
   stands still mid-move: no backdrop, no flow dots (applyPower) */
var LOW_SLOW_MS = 30 * 1000;
/* ... and after LOW_IDLE_MS without input (a page left open), the full
   poll every LOW_IDLE_POLL_MS and no fast lane, until the next input */
var LOW_IDLE_MS = 5 * 60 * 1000;
var LOW_IDLE_POLL_MS = 30 * 1000;
/* iwinfo info costs the router 15-22 ms an interface: asked again after
   IWINFO_MS, or at once when the interface's state moved (its radio up,
   down, pending or reconfigured in luci.vantage wireless; its channel,
   frequency, BSSID or SSID in hostapd's get_status, asked every poll).
   The noise floor, which moves, comes every poll from luci.vantage
   survey (1.5-2.5 ms a radio), its entry for the radio's channel */
var IWINFO_MS = 30 * 1000;
/* hostapd's get_clients gives what each station said when it joined (its
   capabilities, WPS name, MFP, WMM), up to a kilobyte a station: asked
   again when an interface's stations change, by the last poll's lists,
   else after HAPD_MS; in between, its last answer */
var HAPD_MS = 30 * 1000;
/* luci-rpc getHostHints reads the DHCP leases and the ARP table: asked
   again after HINTS_MS, and on each of the HINTS_HOT polls after a
   station or wired host first appears, since its lease follows its
   association by a moment; in between, its last reply */
var HINTS_MS = 30 * 1000;
var HINTS_HOT = 3;
/* a reverse DNS answer, a name or none, is asked again after this long
   (resolveMore): an address gets another name, or its first */
var RDNS_MS = 10 * 60 * 1000;
/* what Tab stops at (holdTab) */
var TAB_STOPS = 'a[href], button, input, select, textarea, summary, [tabindex]';
/* What moves: the status circle's ring and the Live beat (app.css) and the
   flow dots (hero.js) are native animations quantised to 20 steps a second
   (steps() timing): smooth, a compositor animation makes the browser draw a
   frame on every display refresh, sixty a second, however slow the motion,
   and stepping it from a script costs the page's thread a style
   recalculation at every step. The clock here moves the backdrop's canvas
   at its own rate (up to 30 frames a second), MOTION_MS apart otherwise,
   and the flow dots when STEP_DOTS is on. Under the Vantage theme its
   ticks go out as vantage:tick, so the theme's refresh dot moves on the
   same frames (menu-vantage.js) */
var MOTION_MS = 50;
/* the flow dots on the clock too, paused and stepped by script (false: native, quantised) */
var STEP_DOTS = false;
var MOTION_EVENT = 'vantage:tick';
var WINDOW_MS = 5 * 60 * 1000;        /* throughput history shown */
var HIST_MAX = 90;
var HIST_FAST = 160;                  /* five minutes at FAST_S, and some */
var GONE_KEEP_MS = 5 * 60 * 1000;     /* disconnected stations stay listed */
var COPIED_MS = 2000;                 /* a Copy button reads "Copied" this long */
var PORT_HOSTS = 12;                  /* wired hosts a port's drawer lists; the Clients list has them all */
var NETS_SHOWN = 16;                  /* networks the device's details list, and addresses its node opens to */
var TALKERS = 3;                      /* top talkers the tile keeps room for */
var TALKERS_MAX = 10;                 /* and shows at most, where the layout makes it taller (fitTalkers) */
var SWITCH_MS = 30 * 1000;            /* LuCI runs swconfig for each switch's link state: at most this often */
/* how long a poll waits for the paired access points' report (the add-on's
   collector) before it goes on without this call's answer: under POLL_S,
   so a collector that does not answer costs no poll, and far above what
   an answer from its memory takes */
var COLLECTOR_WAIT_MS = 4 * 1000;
/* where no collector answers at all (the add-on installed and nothing
   paired: no such object), it is asked again only this often */
var COLLECTOR_RETRY_MS = 60 * 1000;
/* how long a poll waits for a switch chip's own counters (askSwitch):
   the plugin reads no port after its first second */
var SWITCH_WAIT_MS = 2 * 1000;
/* answers of a swconfig switch in a row, on a page that has had no
   counter, that bring none of any port: the page asks no more after
   them (a switch whose driver gives none, whatever the plugin makes of
   its reason). A DSA switch's answers are not counted: the first one
   decides there, as before (#156) */
var SWITCH_DRY = 6;
/* how long the line counted by its switch port's chip keeps the last
   rate measured there while polls bring no new one (another call was
   reading the chip, a counter went back), and its port while they bring
   no switch map: three polls and a little, by the browser's clock */
var CHIP_HOLD_MS = 20 * 1000;
/* After a slow answer (slowWait) the next call waits ten times as long as
   that one took, SLOW_WAIT_MAX_MS at most. A call measured over
   REQUEST_MAX_MS (LuCI gives a request up after 20 s) was out while the
   computer slept or the tab was frozen: it says nothing of the router
   and makes no wait */
var REQUEST_MAX_MS = 30 * 1000;
var SLOW_WAIT_MAX_MS = 4 * 60 * 1000;
/* LuCI's WireGuard status (luci.wireguard getWgInstances) has the router
   run `wg show all dump` and, for each peer whose endpoint is configured
   by name, look that name up: inside rpcd, which answers nothing else
   meanwhile. So after an answer that took longer than WG_SLOW_MS (or no
   answer after as long) it is asked again only after ten times that,
   SLOW_WAIT_MAX_MS at most: a resolver that does not answer cannot keep
   the router busy for this tile. WG_RETRY_MS when the object went away
   under an open page */
var WG_WAIT_MS = 2000;
var WG_SLOW_MS = 1000;
var WG_RETRY_MS = 60 * 1000;
/* the answers that say the call is not there for this login: no such
   object (the package is not installed) or method, or access denied */
var WG_ABSENT = /ubus code [346]\b|error -3200[02]\b/;
var WG_PEERS = 5;                     /* peers a tunnel lists before "+n more" */
/* LuCI's UPnP status (luci.upnp get_status) has the router read the
   maps' lease file, run `nft` and, through a shell, `iptables` to list
   them, and then read the host hints: the first two inside rpcd, which
   answers nothing else meanwhile. A map changes when a client asks for
   one, not by the second, and its time left runs on in the browser:
   asked with the slow poll at most every UPNP_MS, as the dashboard reads
   the host hints itself, and after an answer that took over
   UPNP_SLOW_MS ten times as late (slowWait) */
var UPNP_MS = 30 * 1000;
var UPNP_SLOW_MS = 1000;
var UPNP_ROWS = 6;                    /* maps the tile lists before "+n more" */
/* how long a poll waits for it (askUpnp), as for a switch chip's
   counters: a slow answer holds up no poll, and is shown as it comes in */
var UPNP_WAIT_MS = 2 * 1000;
/* Provider tiles (#129): tiles another package fills with data, never
   with markup or script. A provider is the ubus object vantage.tile.<id>
   (id: a-z, 1-7 letters) of that package, with one method, status, which
   takes nothing and answers what model.tile reads. No group of the
   dashboard grants it: the provider's package ships an rpcd ACL group of
   its own, and a login has the tile only where that group gives it the
   call by name. Which ones it has, the page reads once from rpcd: the
   session's own ACL (askTiles). A provider is asked with the slow part
   of the poll, in a request of its own, and the poll waits for it
   TILE_WAIT_MS at most; an answer that took over TILE_SLOW_MS makes the
   next wait ten times as long (slowWait), as LuCI's WireGuard status
   does: a provider answers inside rpcd, which answers nothing else
   meanwhile */
var TILE_OBJ = /^vantage\.tile\.[a-z]{1,7}$/;
var TILE_WAIT_MS = 2 * 1000;
var TILE_SLOW_MS = 500;
/* a provider gone under an open page is asked once a minute; its last
   answer stands that long after a call that failed */
var TILE_RETRY_MS = 60 * 1000;
var STORE_KEY = 'vantage.hist.v1';
var VERSION = '1.3.7';                /* this package's, as its Makefile has it (tests/version.test.js) */
var SVGNS = 'http://www.w3.org/2000/svg';
var HOSTAPD_OBJ = /^[A-Za-z0-9_.-]{1,64}$/;

/* An expect default would turn a missing list into an answered empty one. */
function listField(key) {
	return function(v) { return record(v) && Array.isArray(v[key]) ? v[key] : null; };
}

var callBoard = rpc.declare({ object: 'system', method: 'board' });
var callInfo = rpc.declare({ object: 'system', method: 'info' });
var callRead = rpc.declare({ object: 'file', method: 'read', params: [ 'path' ], expect: { data: '' } });
var callIfDump = rpc.declare({ object: 'network.interface', method: 'dump', reject: true, filter: listField('interface') });
var callDevs = rpc.declare({ object: 'network.device', method: 'status', reject: true });
var callDev = rpc.declare({ object: 'network.device', method: 'status', params: [ 'name' ], expect: { '': {} } });
/* luci.vantage is the app's own rpcd ucode plugin: network.wireless status
   without keys or RADIUS secrets, and the validated alias write */
var callWifi = rpc.declare({ object: 'luci.vantage', method: 'wireless', reject: true });
var callThermal = rpc.declare({ object: 'luci.vantage', method: 'thermal', reject: true, filter: listField('zones') });
/* { hosts, crowded, switches, neighbours }: crowded when a bridge holds
   too many entries to list; switches, the swconfig switch ports behind a
   port; neighbours, the hosts on a network without a bridge (#178) */
var callWired = rpc.declare({ object: 'luci.vantage', method: 'wired', reject: true });
/* the route the kernel takes to the internet: which one it kept of two
   with one metric; { routes: null } when it could not be asked */
var callRoutes = rpc.declare({ object: 'luci.vantage', method: 'routes', expect: { '': {} } });
/* the paired access points as the collector service last read them;
   fails when none is paired (no object) or the ACL lacks it. In a request
   of its own (nobatch): LuCI sends the calls of one moment as one request
   and answers them together, so a collector that does not answer would
   hold back every other reply of the poll */
var callCollector = rpc.declare({ object: 'vantage.collector', method: 'report', expect: { '': {} }, nobatch: true });
/* luci-app-vantage-traffic's plugin (experimental, #110): the bytes from
   and to each host as this router's connection tracking counts them, by
   MAC, one read shared by every caller. No group of the dashboard grants
   it: the package's own does, so only a login that holds that one asks
   (canTraffic, looked up once a page). It takes no argument. In a request
   of its own (nobatch), never waited for (takeTraffic): rpcd runs the
   plugin as a process, and a read of a large table takes it a second or
   two. A failed call rejects (reject), so that one that says the plugin
   is not there (WG_ABSENT) is told from its empty answer ({}: no read
   yet); then it is asked again only TRAFFIC_RETRY_MS later */
var callTraffic = rpc.declare({ object: 'luci.vantage.traffic', method: 'hosts', expect: { '': {} }, reject: true, nobatch: true });
var TRAFFIC_RETRY_MS = 60 * 1000;
/* the byte counters a DSA switch chip keeps for its ports, which count
   what it forwards from port to port too (#156): the app's executable
   rpcd plugin, which runs ethtool once a port in a process of its own.
   It takes no argument. In a request of its own (nobatch), so that its
   runs hold back no other reply of the poll; a failed call is rejected,
   so that no object is told from an answer */
var callSwitchCounters = rpc.declare({ object: 'luci.vantage.ports', method: 'counters', expect: { '': {} }, reject: true, nobatch: true });
/* LuCI's own (luci-proto-wireguard's rpcd plugin, its status page's
   call): every WireGuard interface with its peers, without private or
   preshared keys; it takes no argument and writes nothing. No group of
   the dashboard grants it: LuCI's group for it does, so only a login
   that holds that one is answered (askWireguard). A failed call is
   rejected: {} would read as no tunnels */
var callWireguard = rpc.declare({ object: 'luci.wireguard', method: 'getWgInstances', expect: { '': {} }, reject: true, nobatch: true });
/* LuCI's own (luci-app-upnp's rpcd plugin, its status page's call): the
   port maps clients made through UPnP IGD and PCP/NAT-PMP; it takes no
   argument and writes nothing (delete_rule, which removes one, is not
   declared). No group of the dashboard grants it: the package's own
   group does, so only a login that holds that one asks (askUpnp). In a
   request of its own (nobatch): the plugin runs nft inside rpcd, and a
   slow answer would hold back every other reply of the poll. A failed
   call is rejected: {} would read as no maps */
var callUpnp = rpc.declare({ object: 'luci.upnp', method: 'get_status', expect: { '': {} }, reject: true, nobatch: true });
/* LuCI's own (its switch page's): link and speed of a switch's ports, in
   result. The whole reply, and a failed call rejected: a default [] would
   read as every port down */
var callSwitchPorts = rpc.declare({ object: 'luci', method: 'getSwconfigPortState', params: [ 'switch' ], expect: { '': {} }, reject: true });
var callHints = rpc.declare({ object: 'luci-rpc', method: 'getHostHints', reject: true });
var callIwInfo = rpc.declare({ object: 'iwinfo', method: 'info', params: [ 'device' ], expect: { '': {} } });
var callAssoc = rpc.declare({ object: 'iwinfo', method: 'assoclist', params: [ 'device' ], reject: true, filter: listField('results') });
/* the channels' survey: the noise floor of the radio's own (model.js
   surveyNoise); null when the call fails. The plugin's, read through
   nl80211, not iwinfo's: rpcd's iwinfo survey crashes rpcd on every
   iwinfo backend but nl80211's (MediaTek's mtwifi in the mt798x builds,
   #124) */
var callSurvey = rpc.declare({ object: 'luci.vantage', method: 'survey', params: [ 'device' ], expect: { results: [] } });
/* the byte and packet counters of the stations named, by MAC, where
   iwinfo has none: the plugin's, one GET_STATION a station, for the
   interfaces of Qualcomm's qcawificfg80211 radios only (stationCounters) */
var callStations = rpc.declare({ object: 'luci.vantage', method: 'stations', params: [ 'device', 'macs' ], expect: { stations: {} } });
/* reject: a ubus status in the reply (not found, permission denied) is
   an error to read (resolveMore), not an answer without names */
var callRrdns = rpc.declare({ object: 'network.rrdns', method: 'lookup', params: [ 'addrs', 'timeout', 'limit' ], expect: { '': {} }, reject: true });
var callMdns = rpc.declare({ object: 'umdns', method: 'hosts' });
var callUciGet = rpc.declare({ object: 'uci', method: 'get', params: [ 'config' ], expect: { values: {} } });
var callSetAlias = rpc.declare({ object: 'luci.vantage', method: 'set_alias', params: [ 'mac', 'name', 'icon' ] });
/* a port's name (#196), stored as a station's is: checked and written by the plugin */
var callSetPort = rpc.declare({ object: 'luci.vantage', method: 'set_port', params: [ 'device', 'name', 'icon' ] });
var callSetQuiet = rpc.declare({ object: 'luci.vantage', method: 'set_quiet', params: [ 'mac', 'quiet' ] });
var callAccess = rpc.declare({ object: 'session', method: 'access', params: [ 'scope', 'object', 'function' ], expect: { access: false } });
/* the session's own ACL as rpcd keeps it: session access without an
   object and a function answers all of it, { scope: { object: [ method ]
   } } (the call LuCI's dispatcher makes for every request). Read once a
   page (again only after a read that failed), for the providers this
   login may ask (tileIds), and for nothing else */
var callAcls = rpc.declare({ object: 'session', method: 'access', expect: { '': {} } });

/* ubus / libubox serializes an empty table ({}) as [] over JSON-RPC (#265). */
function record(v) { return v && typeof v === 'object' && !Array.isArray(v); }
function table(v) { return record(v) ? v : (Array.isArray(v) && !v.length ? {} : null); }

var hostapdCalls = {};
function hostapd(ifname, method) {
	var obj = 'hostapd.' + ifname, key = obj + ' ' + method;
	if (!HOSTAPD_OBJ.test(obj)) return Promise.resolve(null);
	if (!hostapdCalls[key]) hostapdCalls[key] = rpc.declare({ object: obj, method: method, reject: true });
	return hostapdCalls[key]().then(function(v) {
		if (!record(v)) return null;
		if (method !== 'get_clients') return v;
		var cl = table(v.clients);
		return cl ? Object.assign({}, v, { clients: cl }) : null;
	}, function(e) {
		/* A driver without this method need not be asked every five seconds. */
		return method === 'get_clients' && WG_ABSENT.test(String(e && e.message)) ? { clients: {} } : null;
	});
}

/* Qualcomm's qcawificfg80211 (QSDK firmware such as QWRT) answers no
   station dump, so iwinfo's assoclist gives each of its stations 0
   bytes. Where every station of an interface reads so, the plugin asks
   the driver for each one (luci.vantage stations, which answers for that
   driver's interfaces only) and its counters stand in for iwinfo's. Its
   byte counters are 32 bits wide: one that goes back, wrapped or after
   the station joined again, starts that station's rate over
   (model.rates). Any other list, or no answer, stays as iwinfo gave it.
   Each station given the driver's counters says so (counters: 'driver',
   the client's bytesFrom): a station whose counters come from iwinfo one
   poll and from the driver the next (the call failed, or left it out)
   starts its rate over too, rather than rating the driver's bytes
   against iwinfo's 0. Its bytes only as a pair: a station the driver
   answers for without both (its packets alone, bytes one way) has no
   byte sample that poll (counters: 'none'), so no rate and no totals:
   iwinfo's 0 are not its traffic, nor a base for the bytes it has next */
function stationCounters(ifname, list) {
	var none = function(s) { return !!s && typeof s === 'object' && !(+(s.rx && s.rx.bytes) > 0) && !(+(s.tx && s.tx.bytes) > 0); };
	if (!Array.isArray(list) || !list.length || !list.every(none)) return Promise.resolve(list);
	var macs = list.map(function(s) { return names.normMac(s.mac); }).filter(function(m) { return !!m; });
	if (!macs.length) return Promise.resolve(list);
	return L.resolveDefault(callStations(ifname, macs), null).then(function(got) {
		if (!got || typeof got !== 'object' || Array.isArray(got)) return list;
		var count = function(v) { return typeof v === 'number' && isFinite(v) && v >= 0; };
		var dir = function(own, bytes, packets) {
			var o = Object.assign({}, own && typeof own === 'object' ? own : {});
			if (count(bytes)) o.bytes = bytes;
			if (count(packets)) o.packets = packets;
			return o;
		};
		return list.map(function(s) {
			var mac = names.normMac(s.mac), c = mac && Object.prototype.hasOwnProperty.call(got, mac) ? got[mac] : null;
			if (!c || typeof c !== 'object') return s;
			var bytes = count(c.rx_bytes) && count(c.tx_bytes);
			return Object.assign({}, s, { rx: dir(s.rx, bytes ? c.rx_bytes : null, c.rx_packets), tx: dir(s.tx, bytes ? c.tx_bytes : null, c.tx_packets), counters: bytes ? 'driver' : 'none' });
		});
	});
}

/* A provider's status call: its object made from an id of the session's
   ACL (tileIds) and checked again (TILE_OBJ.test(obj)), its one method, no
   parameters. A request of its own (nobatch): LuCI answers the calls of
   one request together, and a slow provider would hold back every other
   reply of the poll. A failed call is rejected: {} would be an answer */
var tileCalls = {};
function tileCall(id) {
	var obj = 'vantage.tile.' + id;
	if (!TILE_OBJ.test(obj)) return Promise.reject(new Error('not a provider'));
	if (!tileCalls[obj]) tileCalls[obj] = rpc.declare({ object: obj, method: 'status', expect: { '': {} }, reject: true, nobatch: true });
	return tileCalls[obj]();
}

/* The providers a session's ACL (session access without an object)
   lets it ask: the objects of its ubus part named vantage.tile.<id>
   exactly, granted status by name (an object glob names no provider),
   the first layout.EXTRA_MAX by id. Nothing else of the answer is read */
function tileIds(acl) {
	var ubus = acl && typeof acl === 'object' && !Array.isArray(acl) ? acl.ubus : null, out = [];
	if (!ubus || typeof ubus !== 'object' || Array.isArray(ubus)) return out;
	Object.keys(ubus).forEach(function(obj) {
		if (TILE_OBJ.test(obj) && Array.isArray(ubus[obj]) && ubus[obj].indexOf('status') >= 0) out.push(obj.slice(13));
	});
	return out.sort().slice(0, layout.EXTRA_MAX);
}

/* the wait after a call that took `took` ms, where over `slow` ms is
   slow: ten times as long, SLOW_WAIT_MAX_MS at most; none for one
   measured longer than a request can take (REQUEST_MAX_MS) */
function slowWait(took, slow) {
	return took > slow && took <= REQUEST_MAX_MS ? Math.min(10 * took, SLOW_WAIT_MAX_MS) : 0;
}

/* versioned as LuCI versions its scripts (LuCI's version and the time
   packages last changed, from its script tag): kept by the browser until
   a package changes, so the new view never meets a cached app.css */

var cssPromise = null;
function loadCss() {
	if (cssPromise) return cssPromise;
	cssPromise = Promise.resolve().then(function(text) {
		if (!text || !('adoptedStyleSheets' in document) || typeof CSSStyleSheet !== 'function') return;
		var sheet = new CSSStyleSheet();
		sheet.replaceSync(text);
		document.adoptedStyleSheets = document.adoptedStyleSheets.concat([ sheet ]);
		/* the Vantage theme's Text size scales the sheet's window widths (its text.js) */
		if (window.vantageText) window.vantageText.adopt(sheet);
	}).catch(function() {});
	return cssPromise;
}

/* a paused animation dt ms on. The time is kept here (x.at), never read
   back: reading a CSS animation's currentTime makes the browser bring
   the style up to date first, once per animation. An endless one is kept
   within one iteration (the same phase, so the numbers never grow) */
function stepAnim(x, dt) {
	var t = (x.at || 0) + dt;
	if (x.dur > 0 && t >= x.dur) t -= Math.floor(t / x.dur) * x.dur;
	x.at = t;
	x.a.currentTime = t;
}

/* Shared helpers from vantage.kit */
var CHECK_ICONS = kit.CHECK_ICONS;
var unitPx = kit.unitPx;
var reducedMotion = kit.reducedMotion;
var vantageTheme = kit.vantageTheme;
var icon = kit.icon;
var sparkline = kit.sparkline;
var fillBar = kit.fillBar;
var txt = kit.txt;
var setClass = kit.setClass;
var setTitle = kit.setTitle;
var lineAddr = kit.lineAddr;
var lineKey = kit.lineKey;
var histMax = kit.histMax;
var patch = kit.patch;
var setW = kit.setW;
var avatar = kit.avatar;
var bandBadge = kit.bandBadge;
var pill = kit.pill;
var rateLine = kit.rateLine;
var kv = kit.kv;
var tileHead = kit.tileHead;
var rateCeil = kit.rateCeil;
var bitsLabel = kit.bitsLabel;
var readFolds = kit.readFolds;
var readSorts = kit.readSorts;
var readLayouts = kit.readLayouts;
var readChartStyle = kit.readChartStyle;
var readPathForm = kit.readPathForm;
var BACKDROP_KEY = kit.BACKDROP_KEY;
var readBackdrop = kit.readBackdrop;
var lowPower = kit.lowPower;
var movesUnfocused = kit.movesUnfocused;
var speedUnits = kit.speedUnits;
var fastRates = kit.fastRates;

/* LuCI's menu tree (loaded with the view): a link to a page this device
   lacks (Mount Points without block-mount) would only reach a 404. LuCI
   keeps such pages in the tree with satisfied false and hides them, as
   ui.menu.getChildren does; so every step of the path must be satisfied */
var menuTree = null;
function hasPage(page) {
	if (!menuTree) return true;
	var n = menuTree;
	for (var i = 0; n && i < page.length; i++) {
		n = n.children ? n.children[page[i]] : null;
		if (n && !n.satisfied) return false;
	}
	return !!n;
}

function pageLink(page, label) {
	if (!hasPage(page)) return '';
	return E('a', { 'class': 'vt-link', 'href': L.url.apply(L, page) }, [ E('span', {}, [ label ]), icon('chevron') ]);
}

/* A provider tile's page (model.tile: its menu path, checked steps) where
   this login's menu has it: LuCI's title of it, translated as LuCI's
   menu translates it, to name the link with; null where the menu lacks
   it, does not let this login in or was not loaded */
function menuPage(page) {
	var n = menuTree;
	for (var i = 0; n && i < page.length; i++) {
		n = n.children && Object.prototype.hasOwnProperty.call(n.children, page[i]) ? n.children[page[i]] : null;
		if (n && !n.satisfied) return null;
	}
	return n && n !== menuTree && typeof n.title === 'string' && n.title ? _(n.title) : null;
}

/* A provider tile's value as the dashboard writes it (model.tile's
   units): a number in the dashboard's own formats, a counter as its rate
   (perSec: of the counter's unit, or null before two answers), a text as
   it came */
function tileNum(v) { return Math.abs(v) >= 100 || v % 1 === 0 ? fmt.count(v) : (v < 0 ? '−' : '') + String(+Math.abs(v).toPrecision(3)); }
function tileValue(x, perSec) {
	if (x.text != null) return x.text;
	if (x.rate) return perSec == null ? fmt.DASH : x.unit === 'B' ? fmt.bits(perSec * 8) : _('%s/s').format(tileNum(perSec));
	var v = x.value;
	switch (x.unit) {
	case '%': return fmt.pct(v, Math.abs(v) < 10 && v % 1 ? 1 : 0);
	case 'ms': return _('%s ms').format(tileNum(v));
	case 's': return fmt.duration(v);
	/* the forms of fmt.dbm and fmt.mhz, with 0 a value and a fraction cut
	   to three digits: these are another package's numbers */
	case 'dBm': return tileNum(v) + ' ' + _('dBm');
	case 'dB': return _('%s dB').format(tileNum(v));
	case 'MHz': return _('%s MHz').format(tileNum(v));
	case 'B': return fmt.bytes(v);
	case 'bit/s': return fmt.bits(v);
	}
	return tileNum(v);
}
/* the page's values of an item (trend) as a bare line between their
   lowest and their highest: a provider's numbers may all be below zero
   (a level in dBm), where a sparkline's scale starts at 0. One that
   holds still: a line across the middle */
function tileTrend(hist) {
	var lo = Infinity, hi = -Infinity;
	hist.forEach(function(p) { lo = Math.min(lo, p[1]); hi = Math.max(hi, p[1]); });
	var span = hi - lo;
	return sparkline(hist.map(function(p) { return [ p[0], span > 0 ? p[1] - lo : 1 ]; }), [ 1 ], span > 0 ? span : 2, 'vt-spark-ext', { quiet: true, bare: true });
}
/* value of max as a thin bar, in the level's colours */
function tileMeter(x) {
	var f = E('span', { 'class': 'vt-bar-fill' + (x.level === 'err' ? ' vt-bg-err' : x.level === 'warn' ? ' vt-bg-warn' : '') });
	setW(f, x.value / x.max * 100);
	return E('span', { 'class': 'vt-bar vt-ext-bar' }, [ f ]);
}
/* a list item (model.tile's rows, #188): its label over its rows, each
   row's first text over the others, all as they came; "+n more" for the
   rows it does not show */
function tileList(x) {
	return E('div', { 'class': 'vt-ext-item vt-ext-list' }, [
		E('span', { 'class': 'vt-label' }, [ _(x.label) ]),
		E('ul', { 'class': 'vt-ext-rows' }, x.rows.map(function(r) {
			return E('li', { 'class': 'vt-ext-row' }, r.map(function(s, i) { return E('span', { 'class': i ? 'vt-ext-row-sub' : 'vt-ext-row-main' }, [ s ]); }));
		})),
		x.more ? E('span', { 'class': 'vt-hint' }, [ _('+%d more').format(x.more) ]) : ''
	]);
}

/* luci-proto-wireguard's status page */
var LUCI_WIREGUARD = [ 'admin', 'status', 'wireguard' ];
/* luci-app-upnp's page: the maps, and the service's settings */
var LUCI_UPNP = [ 'admin', 'services', 'upnp' ];
/* Is that page in this login's menu (tree: ui.menu.load()'s), each step
   satisfied? The firewall overview looks for the same entry to say that
   UPnP is installed. Satisfied, LuCI lets this login open it: its menu.d
   entry asks for the package's ACL group, the one that grants luci.upnp
   get_status, and for its config */
function upnpPage(tree) {
	var n = tree;
	for (var i = 0; n && i < LUCI_UPNP.length; i++) {
		n = n.children && Object.prototype.hasOwnProperty.call(n.children, LUCI_UPNP[i]) ? n.children[LUCI_UPNP[i]] : null;
		if (n && !n.satisfied) return false;
	}
	return !!n;
}

/* the history belongs to one login: the next one in this tab starts empty,
   under any theme. Vantage's login page also deletes it (login.js). */
function storeOwner() {
	return String(L.env.sessionid || '').slice(-8);
}

function readStore() {
	try {
		var v = JSON.parse(window.sessionStorage.getItem(STORE_KEY) || 'null');
		return v && (v.sid || '') === storeOwner() ? v : null;
	} catch (e) { return null; }
}

/* the last CPU reading, { pct, cores, t } (t: when, by this browser's
   clock), kept in this browser for every tab of this router (the
   storage is the router's origin's), at most every CPU_SAVE_MS: shown
   for CPU_HOLD_MS while the dashboard's first measurement runs (#101),
   instead of a dash. heldCpu: null when it is malformed or older */
var CPU_KEY = 'vantage.cpu.v1';
var CPU_HOLD_MS = 10 * 60 * 1000;
var CPU_SAVE_MS = 10 * 1000;
/* the first reading takes two samples a second apart (model.cpuUsage):
   the second is asked this long after the first, not at the lane's
   next tick */
var CPU_FIRST_MS = 1100;
function readCpu() {
	try { return JSON.parse(window.localStorage.getItem(CPU_KEY) || 'null'); } catch (e) { return null; }
}
function writeCpu(v) {
	try { window.localStorage.setItem(CPU_KEY, JSON.stringify(v)); } catch (e) {}
}
function heldCpu(v, now) {
	var pct = function(x) { return typeof x === 'number' && isFinite(x) && x >= 0 && x <= 100; };
	if (!v || typeof v !== 'object' || !pct(v.pct) || !Array.isArray(v.cores) || v.cores.length > 256 ||
	    !v.cores.every(function(c) { return c === null || pct(c); }) || typeof v.t !== 'number' || !(now - v.t >= 0 && now - v.t < CPU_HOLD_MS)) return null;
	return { pct: v.pct, cores: v.cores.slice(), t: v.t };
}

function writeStore(v) {
	try { window.sessionStorage.setItem(STORE_KEY, JSON.stringify(v)); } catch (e) {}
}
/* the history is read only by the next page load (readStore), and is
   tens of KB of JSON: written at the first answered poll, then at most
   this often, and when the page is hidden or left (saveStore) */
var STORE_SAVE_MS = 30 * 1000;

/* "What's new", once after an upgrade: this browser keeps the dashboard's
   version as it last saw it (localStorage; a version number is nothing
   private). A first visit keeps it and shows nothing. A later one that
   finds another version kept shows one line above the head, "Vantage
   1.1.0: what's new", at every load until it is closed or its link is
   followed; either keeps this version. Nothing is asked of anyone for
   it: the link is a constant, to the changelog as tagged for this
   version, where its section is the first (the heading's own anchor has
   the release date in it). It is written out, as no URL is put together
   from parts here (check_dom_sinks.js), and so is bumped with VERSION:
   tests/view.test.js holds the two together. A version is two to four
   dotted numbers, this one and the kept one alike: anything else kept
   counts as nothing kept, and with a VERSION of another form there is
   no line. */
var NEWS_URL = 'https://github.com/anothaDev/luci-theme-vantage/blob/v1.3.7/CHANGELOG.md';
var SEEN_KEY = 'vantage.seen.v1';
var VERSION_FORM = /^\d{1,4}(\.\d{1,4}){1,3}$/;

function readSeen() {
	var v = null;
	try { v = window.localStorage.getItem(SEEN_KEY); } catch (e) { v = null; }
	return typeof v === 'string' && VERSION_FORM.test(v) ? v : null;
}

function writeSeen(v) {
	try { window.localStorage.setItem(SEEN_KEY, v); } catch (e) {}
}

/* is the line due? A first visit, or a browser that keeps nothing (no
   storage: it would be a first visit every time), only notes the version */
function newsDue() {
	if (!VERSION_FORM.test(VERSION)) return false;
	var seen = readSeen();
	if (seen === null) writeSeen(VERSION);
	return seen !== null && seen !== VERSION;
}

/* whose a station's byte counters are, and where they were read: the
   client lane's samples and rates go by it (refreshRates, overRates), so
   a rate is never of two associations (a station that went to another
   interface) nor of iwinfo's bytes against the driver's (stationCounters) */
function counterId(from, ifname) {
	return (from || 'iwinfo') + ' ' + ifname;
}

/* Search: under the Vantage theme its command palette (Ctrl+K or "/")
   also finds what the dashboard knows, while this page is open. The
   palette sends SEARCH_EVENT on window when it opens and each time its
   query changes, detail { query, add }; the dashboard hands add(), there
   and then, what fits the query (searchEntries), at most SEARCH_MAX a
   kind:
     kind    'client', 'radio', 'ssid' or 'interface': the header it goes under
     title   its name, matched as a page's title is
     detail  the row's second text (an address, a channel)
     words   what else finds it and is never shown (a MAC)
     run     a function: what a click on it does here
   The palette ranks and draws them, as text, and drops what is not of
   this form (menu-vantage.js, PALETTE_EVENT). Under another theme no one
   asks. */
var SEARCH_EVENT = 'vantage:palette';
var SEARCH_MAX = 8;

/* May the palette find it? Its own two rules, loosely, so that it has
   the last word: the query's letters in this order in the title, or each
   of its words somewhere in the rest. 2 where the title holds the query
   as typed (those first, when a kind has more than SEARCH_MAX), else 1,
   and 0 for no. q: the query's words, lower case */
function searchHit(q, title, rest) {
	var t = title.toLowerCase(), letters = q.join(''), at = 0, i;
	if (!q.length) return 1;
	if (t.indexOf(q.join(' ')) >= 0) return 2;
	for (i = 0; i < letters.length; i++) {
		at = t.indexOf(letters[i], at) + 1;
		if (!at) break;
	}
	if (i === letters.length) return 1;
	rest = rest.toLowerCase();
	return q.every(function(w) { return rest.indexOf(w) >= 0; }) ? 1 : 0;
}

/* ================================================================= view */

return view.extend(Object.assign({
	handleSave: null,
	handleSaveApply: null,
	handleReset: null,
	pageLink: function(page, label) { return pageLink(page, label); },

	/* ---------------------------------------------------------- loading */

	load: function() {
		var self = this;
		return Promise.all([
			loadCss(),
			L.resolveDefault(callBoard(), {}),
			L.resolveDefault(callAccess('access-group', 'luci-app-vantage-names', 'write'), false),
			self.loadAliases(),
			L.resolveDefault(callMdns(), null),
			self.fetch(),
			/* reverse DNS is an optional grant: without it, skip it quietly */
			L.resolveDefault(callAccess('access-group', 'luci-app-vantage-rdns', 'read'), false),
			L.resolveDefault(ui.menu.load(), null),
			/* per-device traffic is a package and a group of its own: without either, no call (takeTraffic) */
			L.resolveDefault(callAccess('access-group', 'luci-app-vantage-traffic', 'read'), false)
		]).then(function(r) {
			menuTree = r[7] || null;
			return { board: r[1] || {}, canWrite: r[2] === true, mdns: r[4], raw: r[5], canRdns: r[6] === true, canTraffic: r[8] === true };
		});
	},

	loadAliases: function() {
		var self = this;
		return L.resolveDefault(callUciGet('vantage'), {}).then(function(values) {
			var list = (values && typeof values === 'object') ? Object.keys(values).map(function(k) { return values[k]; }) : [];
			var of = function(t) { return list.filter(function(s) { return s && s['.type'] === t; }); };
			self.aliases = names.aliasMap(of('client').slice(0, names.ALIAS_MAX + 1));
			self.quiet = names.quietSet(of('quiet').slice(0, names.QUIET_MAX + 1));
			self.portNames = names.portMap(of('port').slice(0, names.PORT_MAX + 1));
			return self.aliases;
		});
	},

	/* the user's name for what the port on this device leads to (config
	   port: { name, icon }), or null */
	portName: function(dev) {
		return (this.portNames && typeof dev === 'string' && this.portNames[dev]) || null;
	},

	/* whether id is a port to show: one of the Ports tile's, or the device
	   a wired host of this device was learned on */
	portKnown: function(id) {
		var m = this.m || {};
		return (m.ports || []).some(function(p) { return p.id === id; }) || (m.wiredHosts || []).some(function(c) { return !c.ap && c.port === id; });
	},

	/* whether this poll reports the device dev: a port of the tile, a
	   device whose hosts are a port's (devs: a swconfig port's VLAN
	   devices), a VLAN device the switch map names whatever its ports, a
	   line's device, the device a wired host was learned on (all the
	   page shows a port's name for), or any other device netifd lists as
	   there (one the config names that is unplugged it lists as absent) */
	portHere: function(dev) {
		var m = this.m || {}, raw = this.lastRaw || {}, has = function(o, k) { return !!o && typeof o === 'object' && Object.prototype.hasOwnProperty.call(o, k); };
		var d = has(raw.devs, dev) ? raw.devs[dev] : null;
		return (m.ports || []).some(function(p) { return p.id === dev || (p.devs || []).indexOf(dev) >= 0; }) ||
			(m.uplinks || []).some(function(u) { return u.dev === dev || u.statsDev === dev || u.port === dev || u.l3dev === dev; }) ||
			(m.wiredHosts || []).some(function(c) { return !c.ap && c.port === dev; }) ||
			has(raw.switches, dev) || (!!d && typeof d === 'object' && d.present !== false);
	},

	/* whether dev is known to be away: the poll listed ports (one that
	   lists none tells nothing) and dev is none it reports (portHere).
	   The one check for a name to remove: of the tile's line
	   (portsGone), of such a port's details, and again of the removal
	   itself (dropPortName) */
	portAway: function(dev) {
		return ((this.m || {}).ports || []).length > 0 && !this.portHere(dev);
	},

	/* The saved port names (config port) whose device is away
	   (portAway), an Ethernet adapter that was unplugged say. Nothing
	   leads to such a port's details, and its name keeps one of the
	   names.PORT_MAX slots. From the names the page has and what the
	   poll reports. -> [ device ] in name order */
	portsGone: function() {
		var self = this;
		return Object.keys(this.portNames || {}).filter(function(d) { return self.portAway(d); }).sort();
	},

	/* The name kept for a port that is not here, removed: an empty name
	   to savePort, as the form's "Remove name" sends it, one attempt at
	   a time. What it said stays with the view (portDrop): the details
	   are built anew. Once the name is gone so is its control: the
	   keyboard goes to the details' Close. The control was built from an
	   earlier poll: the port is checked again now, and one that is
	   back keeps its name (the page is drawn anew, with its form) */
	dropPortName: function(dev) {
		var self = this;
		if (this.portDrop && this.portDrop.busy) return;
		if (!this.canWrite || !this.portAway(dev)) { this.rerender(); return; }
		this.portDrop = { dev: dev, busy: true, said: null };
		this.savePort(dev, '', null).then(function(ok) {
			self.portDrop = ok === true ? null : { dev: dev, busy: false,
				said: typeof ok === 'string' ? ok : _('Could not save the name (no permission or the device refused it).') };
			self.rerender();
			if (ok === true && self.ui.drawer && self.ui.drawer.kind === 'port' && self.ui.drawer.id === dev) self.el.drawerClose.focus();
		});
	},

	/* a port by its device, as the control that opens its details
	   (drawerPort): with its name before it where it has one */
	portRef: function(dev) {
		var self = this, named = this.portName(dev);
		return E('button', { 'type': 'button', 'class': 'vt-port-ref', 'click': function() { self.openDrawer('port', dev); } }, [ named ? named.name + ' · ' + dev : dev ]);
	},

	/* the named ports' icons, for heroKey: a port box gets its icon when
	   the path is built */
	portIconKey: function() {
		var p = this.portNames || {};
		var list = Object.keys(p).filter(function(d) { return p[d].icon; }).map(function(d) { return d + ':' + p[d].icon; });
		return list.length ? '\nporticons=' + list.join(',') : '';
	},

	/* The paired access points' report for a slow poll, kept in
	   this.collector with the time it came in: this call's answer only,
	   and a failed call (no such object: nothing paired; access denied; a
	   timeout) is none and shows nothing. Asked only by a login that may
	   see the access points: the add-on's own read group, looked up once
	   (collectorMay); without the add-on there is no such group, and the
	   dashboard makes no request for it at all. Where no collector
	   answers, the next call waits COLLECTOR_RETRY_MS. The call must not
	   hold up the dashboard: the promise settles when the call does or
	   after COLLECTOR_WAIT_MS, whichever is first, and the poll goes on
	   with the answer it had. The call stays out (LuCI gives it up after
	   its own timeout), no second one is made beside it and no later poll
	   waits for it; its answer, late, is the next poll's. */
	askCollector: function() {
		var self = this, now = Date.now();
		if (this.collectorCall) return Promise.resolve();
		if (this.collectorNone != null && now >= this.collectorNone && now - this.collectorNone < COLLECTOR_RETRY_MS) return Promise.resolve();
		if (!this.collectorMay) this.collectorMay = L.resolveDefault(callAccess('access-group', 'luci-app-vantage-aps-view', 'read'), false);
		var call = this.collectorCall = this.collectorMay.then(function(may) {
			if (may !== true) return { none: true };
			return callCollector().then(function(v) { return { v: v }; }, function(e) { return { none: /Object not found/.test(String(e && e.message)) }; });
		}).then(function(a) {
			self.collector = a.v && typeof a.v === 'object' && !Array.isArray(a.v) ? a.v : null;
			self.collectorAt = Date.now();
			self.collectorNone = a.none ? self.collectorAt : null;
			self.collectorCall = null;
		});
		return new Promise(function(resolve) {
			var timer = setTimeout(resolve, COLLECTOR_WAIT_MS);
			call.then(function() { clearTimeout(timer); resolve(); });
		});
	},

	/* the answer a poll shows: the last one while it is no older than two
	   slow polls. An older one (a call that stays out, a tab that was
	   hidden) says nothing of now: no access points rather than old ones
	   shown as current */
	collectorAnswer: function() {
		var limit = 2 * (lowPower() ? LOW_SLOW_MS : POLL_S * 1000) + COLLECTOR_WAIT_MS;
		return this.collector && !(Date.now() - this.collectorAt > limit) ? this.collector : null;
	},

	/* A switch chip's own byte counters for its ports (#156), checked
	   (model.switchCounters), or null. Asked every poll, in a request of
	   its own; the poll waits SWITCH_WAIT_MS for it at most, and while a
	   call is out no other is made (that poll has none). Where the first
	   answer says there is nothing to get (no DSA port, no ethtool, a
	   driver whose counters the plugin does not know), or the object is
	   not there (the answers WG_ABSENT names), the page asks no more: a
	   device without a switch starts no process for it every poll. Only
	   the first: once it has answered, any later answer is that poll's
	   and no more (rpcd's objects are gone for a moment while it reloads,
	   at every package install) */
	askSwitch: function() {
		var self = this;
		if (this.hwOff || this.hwCall) return Promise.resolve(null);
		var call = this.hwCall = callSwitchCounters().then(function(v) {
			var c = model.switchCounters(v);
			if (c && (Object.keys(c.counters).length || Object.keys(c.swports).length)) self.hwGot = true;
			/* v.switches: the plugin read a swconfig switch (SWITCH_DRY) */
			else if (c && !self.hwGot && v.switches && (self.hwDry = (self.hwDry || 0) + 1) >= SWITCH_DRY) self.hwOff = true;
			return c;
		}, function(e) {
			if (!self.hwAnswered && WG_ABSENT.test(String(e && e.message))) self.hwOff = true;
			return null;
		}).then(function(c) {
			self.hwCall = null;
			if (c && !self.hwAnswered) {
				self.hwAnswered = true;
				if (c.none) self.hwOff = true;
			}
			return c;
		});
		return new Promise(function(resolve) {
			var timer = setTimeout(function() { resolve(null); }, SWITCH_WAIT_MS);
			call.then(function(c) { clearTimeout(timer); resolve(c); });
		});
	},

	/* LuCI's WireGuard status for a slow poll: { reply, at } (at: when it
	   came in) or null, kept in this.wgLast. Asked only by a login that
	   holds LuCI's own group for it, looked up once (wgMay): without
	   luci-proto-wireguard there is no such group, and the dashboard
	   makes no request for it at all. Where the first answer says the
	   call is not there (WG_ABSENT) it is not asked again on this page
	   (wgOff); once it has answered, an object that went away is asked
	   for again after WG_RETRY_MS. Any other failed call is none, and
	   the next slow poll asks again, unless it took long (WG_SLOW_MS):
	   until the wait is over a poll gets the last answer */
	askWireguard: function() {
		var self = this, now = Date.now(), w = this.wgWait;
		if (this.wgAnswered && this.layoutHides('wg')) {
			this.wgLast = null;
			this.wgWait = null;
			return Promise.resolve(null);
		}
		if (this.wgCall) return Promise.resolve(this.wgLast || null);
		if (this.wgOff) return Promise.resolve(null);
		if (w && now >= w.from && now < w.until) return Promise.resolve(this.wgLast || null);
		/* Keep at most one call in flight. Its late answer belongs to
		   the next poll, even when rpcd is still resolving peer names. */
		var call = this.wgCall = this.readWireguard();
		return new Promise(function(resolve) {
			var timer = setTimeout(function() { resolve(self.wgLast || null); }, WG_WAIT_MS);
			call.then(function(v) {
				clearTimeout(timer);
				self.wgCall = null;
				resolve(v);
			}, function() {
				clearTimeout(timer);
				self.wgCall = null;
				resolve(null);
			});
		});
	},

	readWireguard: function() {
		var self = this;
		if (!this.wgMay) this.wgMay = L.resolveDefault(callAccess('access-group', 'luci-proto-wireguard', 'read'), false);
		return this.wgMay.then(function(may) {
			if (may !== true) { self.wgOff = true; return null; }
			var asked = Date.now();
			return callWireguard().then(function(v) {
				return { reply: v && typeof v === 'object' && !Array.isArray(v) ? v : null };
			}, function(e) {
				return { absent: WG_ABSENT.test(String(e && e.message)) };
			}).then(function(a) {
				var at = Date.now(), took = at - asked;
				if (a.absent && !self.wgAnswered) { self.wgOff = true; return null; }
				if (a.reply) self.wgAnswered = true;
				/* one call that failed (a timeout, a busy rpcd) is not "no
				   tunnel": the last answer stands while it is under
				   WG_RETRY_MS old */
				var last = self.wgLast;
				self.wgLast = a.reply ? { reply: a.reply, at: at } : !a.absent && last && at - last.at < WG_RETRY_MS ? last : null;
				var wait = a.absent ? WG_RETRY_MS : slowWait(took, WG_SLOW_MS);
				self.wgWait = wait ? { from: at, until: at + wait } : null;
				return self.wgLast;
			});
		});
	},

	/* LuCI's UPnP status for a slow poll, as askWireguard asks for its
	   WireGuard status: { reply, at } (reply null: the call failed, and
	   the tile cannot tell; at 0 too: asked and not yet answered, upnpHas)
	   or null, kept in this.upnpLast. Asked only
	   where LuCI's menu, as it was loaded for this page, has the UPnP
	   page for this login (upnpPage, looked up once: upnpMay): without
	   the package, or for a login without its group, the dashboard
	   makes no request for it at all, and none where the menu did not
	   load. Where the first answer says the call is not there
	   (WG_ABSENT) it is not asked again on this page (upnpOff); once it
	   has answered, an object that went away is asked for again after
	   WG_RETRY_MS. After an answer the next question waits UPNP_MS,
	   longer after a slow one; until then a poll gets the last answer.
	   A call that failed otherwise is asked again with the next slow
	   poll: the last answer stands while it is under WG_RETRY_MS old,
	   and after that the reply is none, which the tile says it cannot
	   read, never "no maps". The poll waits for the call UPNP_WAIT_MS at
	   most, with the last answer meanwhile; a call that stays out is not
	   made again beside itself, and its answer, late, is shown as it
	   comes in (#205) */
	askUpnp: function() {
		var self = this, now = Date.now(), w = this.upnpWait;
		if (this.upnpOff) return Promise.resolve(null);
		if (this.upnpAnswered && this.layoutHides('upnp')) {
			this.upnpLast = null;
			this.upnpWait = null;
			return Promise.resolve(null);
		}
		if (this.upnpCall || (w && now >= w.from && now < w.until)) return Promise.resolve(this.upnpHas());
		if (!this.upnpMay) this.upnpMay = L.resolveDefault(ui.menu.load(), null).then(upnpPage);
		return this.upnpMay.then(function(may) {
			if (may !== true) { self.upnpOff = true; return null; }
			var asked = Date.now();
			var call = self.upnpCall = callUpnp().then(function(v) {
				return { reply: v && typeof v === 'object' && !Array.isArray(v) ? v : null };
			}, function(e) {
				return { absent: WG_ABSENT.test(String(e && e.message)) };
			}).then(function(a) {
				var at = Date.now(), took = at - asked, last = self.upnpLast;
				self.upnpCall = null;
				if (a.absent && !self.upnpAnswered) { self.upnpOff = true; return null; }
				if (a.reply) self.upnpAnswered = true;
				self.upnpLast = a.reply ? { reply: a.reply, at: at } : !a.absent && last && last.reply && at - last.at < WG_RETRY_MS ? last : { reply: null, at: at };
				var wait = a.absent ? WG_RETRY_MS : Math.max(slowWait(took, UPNP_SLOW_MS), a.reply ? UPNP_MS : 0);
				self.upnpWait = wait ? { from: at, until: at + wait } : null;
				return self.upnpLast;
			});
			/* this page asks: until the first answer a poll has that none is in yet (upnpHas) */
			self.upnpAsks = true;
			return new Promise(function(resolve) {
				var late = false, timer = setTimeout(function() { late = true; resolve(self.upnpHas()); }, UPNP_WAIT_MS);
				call.then(function(v) {
					clearTimeout(timer);
					resolve(v);
					/* before the first poll is in there is no page to show it on: render() takes upnpHas() along */
					if (late && v && self.m && self.el && self.el.root) { self.noteUpnp(self.m, v); self.paintUpnp(); }
				});
			});
		});
	},

	/* what a poll has of it without asking: the last answer; before the
	   first one, on a page that asks, that none has come in yet (at 0:
	   the tile is there and says it is reading, #205); null where the
	   page does not ask, or no longer does */
	upnpHas: function() {
		if (this.upnpOff) return null;
		return this.upnpLast || (this.upnpAsks === true ? { reply: null, at: 0 } : null);
	},

	/* The provider tiles' answers for a slow poll: { id: { data, at,
	   failed } }, each model.tile's reading of the last answer (null for
	   one it cannot read; at: when it came in, 0 before one). The answer
	   itself is not kept: only what the reading holds, capped.
	   Which providers this login may ask comes from rpcd once a page
	   (session access without an object, read by tileIds): without a
	   provider package no group grants one, and none is asked. A read
	   that failed is made again at the next slow poll (a provider found
	   then gets its tile: addProvided); an answer, with providers or
	   without, is not read again. A
	   provider whose first answer says it is not there (WG_ABSENT's
	   answers: no such object, access denied) is not asked again on this
	   page and has no tile (tileState[id].off); one that went away
	   later, once a minute; one whose call failed otherwise, ever less
	   often (askTile). One whose tile the layout hides is not asked once
	   it has answered. The poll waits for them TILE_WAIT_MS at most; a
	   call that stays out is not made again beside itself and no later
	   poll waits for it: its answer, late, is the next poll's */
	askTiles: function() {
		var self = this;
		if (!this.tilesMay) this.tilesMay = callAcls().then(tileIds, function() { self.tilesMay = null; return []; });
		return this.tilesMay.then(function(ids) {
			self.tileIds = ids;
			var now = Date.now(), asks = ids.map(function(id) { return self.askTile(id, now); }).filter(Boolean);
			if (!asks.length) return null;
			return new Promise(function(resolve) {
				var timer = setTimeout(resolve, TILE_WAIT_MS);
				Promise.all(asks).then(function() { clearTimeout(timer); resolve(); });
			});
		}).then(function() { return self.tileAnswers(); });
	},

	/* one provider's call, unless it is off, out, waited for or hidden
	   (then null: nothing for the poll to wait for) */
	askTile: function(id, now) {
		var self = this, ts = this.tileState || (this.tileState = Object.create(null));
		var s = ts[id] || (ts[id] = { off: false, answered: false, last: null, failed: false, fails: 0, wait: null, call: null });
		if (s.off || s.call) return null;
		if (s.wait && now >= s.wait.from && now < s.wait.until) return null;
		if (s.answered && this.tileHidden(id)) return null;
		var asked = Date.now();
		s.call = tileCall(id).then(function(v) {
			return { reply: v && typeof v === 'object' && !Array.isArray(v) ? v : null };
		}, function(e) {
			return { absent: WG_ABSENT.test(String(e && e.message)) };
		}).then(function(a) {
			/* first: whatever follows, this provider can be asked again */
			s.call = null;
			var at = Date.now(), took = at - asked, d = a.reply ? model.tile(a.reply) : null;
			if (a.absent && !s.answered) { s.off = true; return; }
			if (a.reply) { s.answered = true; s.last = { data: d, at: at }; }
			s.failed = !a.reply;
			s.fails = a.reply || a.absent ? 0 : s.fails + 1;
			/* asked again: a minute on when it went away; ten times as late
			   as a slow answer took (slowWait); after a call that failed
			   otherwise, two polls on and twice as late after each further
			   one, SLOW_WAIT_MAX_MS at most; and never sooner than its data
			   changes (every) after this question */
			var back = s.fails ? Math.min(POLL_S * 1000 * Math.pow(2, s.fails), SLOW_WAIT_MAX_MS) : 0;
			var until = Math.max(at + (a.absent ? TILE_RETRY_MS : Math.max(slowWait(took, TILE_SLOW_MS), back)), d && d.every ? asked + d.every * 1000 : 0);
			s.wait = until > at ? { from: asked, until: until } : null;
		});
		return s.call;
	},

	/* a provider's tile hidden in the layout in use: nothing to show */
	tileHidden: function(id) {
		return this.layoutHides('x' + id);
	},

	layoutHides: function(id) {
		var l = this.lay, i = l && l.list ? layout.indexOf(l.list, id) : -1;
		return i >= 0 && l.list[i].hide === true;
	},

	tileAnswers: function() {
		var self = this, out = Object.create(null);
		(this.tileIds || []).forEach(function(id) {
			var s = self.tileState && self.tileState[id];
			if (s && !s.off) out[id] = { data: s.last ? s.last.data : null, at: s.last ? s.last.at : 0, failed: s.failed };
		});
		return out;
	},

	/* luci-app-vantage-traffic's answer for a poll: the one that came in
	   since the last poll (undefined: none; null: a failed call). With the
	   slow part, a login that may ask (canTraffic) asks again, one call at
	   a time, and no poll waits for it: its answer is the next poll's.
	   After a call that says the plugin is not there (trafficNext), not
	   before TRAFFIC_RETRY_MS: the package removed under the page, or
	   rpcd's objects gone for a moment while it reloads at a package
	   install. That never ends the asking, first answer or later: the
	   page found the package's group, so it was there when the page
	   loaded */
	takeTraffic: function(slow) {
		var self = this, got = this.trafficGot, now = Date.now();
		this.trafficGot = undefined;
		if (this.m && !(this.m.wiredHosts || []).some(this.trafficApplies, this)) {
			/* Don't average an idle interval into the first rate on return. */
			if (this.st) this.st.traffic = this.st.trafficRates = this.st.trafficPrev = this.st.trafficAt = null;
			return undefined;
		}
		if (slow && this.canTraffic && !this.trafficCall && !(now < this.trafficNext))
			this.trafficCall = callTraffic().then(null, function(e) { return self.trafficFailed(e); }).then(function(v) { self.trafficGot = v; self.trafficCall = null; self.trafficCame(); });
		return got;
	},

	/* an answer, where Client rates is every 2 s (and Low-power router
	   off): taken in and shown when it comes, not at the next poll, which
	   then has none to take (one call at a time keeps them in order) */
	trafficCame: function() {
		var v = this.trafficGot;
		if (v === undefined || !fastRates() || lowPower() || !this.m || !this.el || !this.el.root) return;
		this.trafficGot = undefined;
		this.noteTraffic(v);
		this.paintRates();
	},

	/* a failed call (takeTraffic): none, and the next a minute later
	   where it says the plugin is not there */
	trafficFailed: function(e) {
		if (WG_ABSENT.test(String(e && e.message))) this.trafficNext = Date.now() + TRAFFIC_RETRY_MS;
		return null;
	},

	/* one poll's worth of raw replies; missing pieces degrade to {}.
	   lost: the device's own status call was not answered, and the rest
	   is nothing to show (refresh) */
	fetch: function() {
		var started = Date.now(), self = this;
		/* Low-power router: the slow parts once every LOW_SLOW_MS */
		var age = started - this.slowAt;
		var slow = !lowPower() || !this.slowCache || !(age >= 0 && age < LOW_SLOW_MS);
		var kept = this.slowCache || {};
		/* the host hints: their last reply until they are due */
		var hintsAge = started - (this.hintsAt || 0);
		var hintsDue = !this.hintsCache || this.hintsHot > 0 || !(hintsAge >= 0 && hintsAge < HINTS_MS);
		/* the paired access points ride the slow part, beside the device's
		   own calls: these are made and stamped as always, and the poll's
		   end waits for that answer or its deadline (askCollector) */
		var collected = slow ? this.askCollector() : Promise.resolve();
		/* and so does LuCI's WireGuard status, for a login that may ask
		   (askWireguard): its last answer between slow polls */
		var tunnels = slow ? this.askWireguard() : Promise.resolve(this.wgLast || null);
		/* and LuCI's UPnP status (askUpnp), likewise */
		var mapped = slow ? this.askUpnp() : Promise.resolve(this.upnpHas());
		/* and so do the provider tiles (askTiles): their last answers between slow polls */
		var provided = slow ? this.askTiles() : Promise.resolve(this.tileAnswers());
		var traffic = this.takeTraffic(slow);
		/* and a switch chip's own counters, every poll (askSwitch) */
		var counted = this.askSwitch();
		return Promise.all([
			/* the device's own status: the poll counts as answered only
			   when this call was (lost, below) */
			L.resolveDefault(callInfo(), null),
			L.resolveDefault(callRead('/proc/stat'), ''),
			L.resolveDefault(callIfDump(), null),
			L.resolveDefault(callDevs(), null),
			/* null when the call fails: no answer is not "no radios" (nor
			   no sensors or no wired hosts, which then read as none) */
			slow ? L.resolveDefault(callWifi(), null) : Promise.resolve(kept.wifi),
			hintsDue ? L.resolveDefault(callHints(), null) : Promise.resolve(this.hintsCache),
			slow ? L.resolveDefault(callThermal(), null) : Promise.resolve(kept.thermal),
			slow ? L.resolveDefault(callWired(), null) : Promise.resolve(kept.wired),
			/* null when the call fails (an older plugin): netifd's metrics decide */
			L.resolveDefault(callRoutes(), null)
		]).then(function(r) {
			/* no answer, ubus' error code in its place (a number), or a
			   reply without the uptime every answer carries */
			var info = (r[0] && typeof r[0] === 'object' && !Array.isArray(r[0])) ? r[0] : {};
			var lost = !(typeof info.uptime === 'number' && isFinite(info.uptime));
			var wifiRaw = table(r[4]);
			var wifiDevs = wifiRaw && Object.keys(wifiRaw).every(function(k) { return record(wifiRaw[k]); }) ? wifiRaw : null;
			var wiredReply = record(r[7]) ? r[7] : {};
			var wiredRead = Array.isArray(wiredReply.hosts) && !wiredReply.unavailable;
			var devsRec = record(r[3]) ? r[3] : null;
			var ifnames = [], radioFirst = Object.create(null), surveyFor = Object.create(null), fromConfig = Object.create(null), assocWant = Object.create(null);
			Object.keys(wifiDevs || {}).forEach(function(rn) {
				var rd = wifiDevs[rn] || {}, rc = record(rd.config) ? rd.config : {};
				var ifs = Array.isArray(rd.interfaces) ? rd.interfaces : [], first = true;
				/* a radio read from the config has no run state: each of
				   its interfaces' iwinfo says whether it is up (model.js) */
				var cfg = rd.source === 'config';
				var rOff = rd.disabled === true || rc.disabled === true || rc.disabled === '1';
				ifs.forEach(function(i) {
					if (i && typeof i.ifname === 'string' && HOSTAPD_OBJ.test(i.ifname) && ifnames.indexOf(i.ifname) < 0) {
						var ic = record(i.config) ? i.config : {};
						var iOff = ic.disabled === true || ic.disabled === '1' || ic.mode === 'monitor';
						var d = devsRec && record(devsRec[i.ifname]) ? devsRec[i.ifname] : null;
						ifnames.push(i.ifname);
						if (first || cfg) radioFirst[i.ifname] = true;
						if (first) surveyFor[i.ifname] = true;
						if (cfg) fromConfig[i.ifname] = true;
						if (!rOff && !iOff && (cfg || rd.up === true) && (!d || d.up !== false)) assocWant[i.ifname] = true;
						first = false;
					}
				});
			});
			/* iwinfo info (luci.vantage wireless carries configuration only):
			   a radio's first interface gives its channel, power and noise;
			   another network's BSSID and SSID come from hostapd's get_status,
			   asked anyway, once it answered with them. An interface hostapd
			   did not answer for (a client or mesh, a vendor driver) keeps
			   its own iwinfo info. Each costs the router ~15 ms. */
			var hapdKnown = self.hapdBss || {}, hapdLast = self.hapdLast || {};
			var per = [];
			/* a failed call keeps the last reply, is asked again next poll
			   and spends none of the extra tries after a new device */
			var hintsReply = hintsDue ? table(r[5]) : null;
			if (hintsReply) {
				self.hintsCache = hintsReply;
				self.hintsAt = started;
				if (self.hintsHot > 0) self.hintsHot--;
			}
			/* the state an interface's iwinfo reading belongs to: asked
			   again when this moves, else after IWINFO_MS */
			var iwc = self.iwCache || (self.iwCache = Object.create(null)), radioOf = Object.create(null);
			Object.keys(wifiDevs || {}).forEach(function(rn) {
				((wifiDevs[rn] && wifiDevs[rn].interfaces) || []).forEach(function(i) { if (i && typeof i.ifname === 'string') radioOf[i.ifname] = rn; });
			});
			function iwKey(ifn) {
				var rd = (wifiDevs && wifiDevs[radioOf[ifn]]) || {}, c = rd.config || {}, h = hapdLast[ifn];
				var st = h && typeof h === 'object' ? [ h.channel, h.freq, h.bssid, h.ssid ].map(String).join('|') : '';
				return [ rd.up, rd.pending, rd.disabled, c.channel, c.htmode, c.txpower, c.country ].map(String).join('|') + '\n' + st;
			}
			function iwDue(ifn) {
				var e = iwc[ifn], iwAge = e ? started - e.at : -1, key = iwKey(ifn);
				/* hostapd's first status for the interface, asked after
				   the reading was taken: the reading's state, not a move */
				if (e && e.key !== key && e.key.indexOf('\n') === e.key.length - 1 && e.key === key.slice(0, e.key.length)) e.key = key;
				return !e || e.key !== key || !(iwAge >= 0 && iwAge < IWINFO_MS);
			}
			/* the link state of a switch with hosts behind it, every
			   SWITCH_MS: each answer runs swconfig on the device. Asked
			   on the side, so a slow switch holds up no poll; the answer
			   shows from the next one */
			var switches = (wiredReply.switches && typeof wiredReply.switches === 'object' && !Array.isArray(wiredReply.switches)) ? wiredReply.switches : {};
			var swState = self.swState || (self.swState = Object.create(null));
			/* the neighbours, and those the last model took for wired hosts
			   (mine): only they ask for a switch's state or a name, not
			   what answers upstream */
			var neigh = Array.isArray(wiredReply.neighbours) ? wiredReply.neighbours : [], own = (self.m && self.m.routedDevs) || [];
			var mine = neigh.filter(function(h) { return h && own.indexOf(h.dev) >= 0; });
			var hostPorts = (Array.isArray(wiredReply.hosts) ? wiredReply.hosts : []).map(function(h) { return h && h.port; }).concat(mine.map(function(h) { return h.dev; }));
			var due = [], asked = Date.now();
			Object.keys(switches).forEach(function(dev) {
				var n = switches[dev] && switches[dev].name;
				if (typeof n === 'string' && /^[A-Za-z0-9_.-]{1,32}$/.test(n) && hostPorts.indexOf(dev) >= 0 && due.indexOf(n) < 0 &&
				    !(swState[n] && asked - swState[n].at < SWITCH_MS)) due.push(n);
			});
			due.slice(0, 4).forEach(function(n) {
				swState[n] = { at: asked, ports: swState[n] ? swState[n].ports : null };
				L.resolveDefault(callSwitchPorts(n), null).then(function(v) {
					/* no ports (an error, an unknown switch): not known, not down */
					swState[n] = { at: asked, ports: v && Array.isArray(v.result) && v.result.length ? v.result : null };
				});
			});
			/* the interfaces hostapd made for a network's VLANs (#164): iwinfo
			   lists the stations on one under it alone. Its station list
			   every poll, as the network's own, and nothing else of it
			   (1.2 ms each on a four-core access point) */
			var vlans = model.wifiVlans(wifiDevs);
			/* an interface's stations and its VLANs' (whose capabilities
			   come from its answer), as the last poll listed them */
			var hc = self.hapdAsk || (self.hapdAsk = Object.create(null)), staLast = self.staKeys || {};
			function hapdDue(ifn) {
				var e = hc[ifn], age = e ? started - e.at : -1;
				return !e || e.key !== staLast[ifn] || !(age >= 0 && age < HAPD_MS);
			}
			var vlanOf = Object.create(null);
			Object.keys(vlans).forEach(function(of) {
				vlans[of].forEach(function(ifn) {
					vlanOf[ifn] = of;
					per.push(L.resolveDefault(callAssoc(ifn), null).then(function(v) { return [ 'assoc', ifn, v ]; }));
				});
			});
			ifnames.forEach(function(ifn) {
				/* a radio read from the config may be Qualcomm's, whose
				   stations iwinfo gives no traffic (stationCounters) */
				per.push(L.resolveDefault(callAssoc(ifn), null).then(function(v) { return fromConfig[ifn] ? stationCounters(ifn, v) : v; })
					.then(function(v) { return [ 'assoc', ifn, v ]; }));
				if (slow && hapdDue(ifn)) per.push(hostapd(ifn, 'get_clients').then(function(v) { return [ 'hapd', ifn, v ]; }));
				per.push(hostapd(ifn, 'get_status').then(function(v) { return [ 'hapdStatus', ifn, v ]; }));
				if (slow && (radioFirst[ifn] || !hapdKnown[ifn]) && iwDue(ifn))
					per.push(L.resolveDefault(callIwInfo(ifn), {}).then(function(v) { return [ 'iwinfo', ifn, v ]; }));
				if (slow && surveyFor[ifn])
					per.push(L.resolveDefault(callSurvey(ifn), null).then(function(v) { return [ 'survey', ifn, v ]; }));
			});
			return Promise.all(per).then(function(parts) {
				var assoc = Object.create(null), assocFailed = [], hapdStatus = Object.create(null), wifiMissing = !wifiDevs;
				var hapd = slow ? Object.create(null) : kept.hapd, iwinfo = slow ? Object.create(null) : kept.iwinfo;
				var survey = slow ? Object.create(null) : (kept.survey || Object.create(null));
				parts.forEach(function(p) {
					if (p[0] === 'assoc') {
						if (!Array.isArray(p[2])) assocFailed.push(p[1]);
						assoc[p[1]] = Array.isArray(p[2]) ? p[2] : [];
					}
					else if (p[0] === 'hapd') hapd[p[1]] = p[2];
					else if (p[0] === 'hapdStatus') hapdStatus[p[1]] = p[2];
					else if (p[0] === 'survey') { if (Array.isArray(p[2])) survey[p[1]] = p[2]; }
					else {
						iwinfo[p[1]] = p[2];
						/* a failed call ({}) is asked again at the next poll */
						if (p[2] && typeof p[2] === 'object' && Object.keys(p[2]).length) iwc[p[1]] = { at: started, key: iwKey(p[1]), reply: p[2] };
						else delete iwc[p[1]];
					}
				});
				/* the readings kept for the interfaces not asked this poll;
				   one no longer asked at all (another network hostapd now
				   answers for: its BSSID and SSID are hostapd's) is dropped,
				   not shown from its first poll on */
				var wantIw = function(ifn) {
					var h = hapdStatus[ifn];
					return ifnames.indexOf(ifn) >= 0 && (radioFirst[ifn] || !(h && typeof h.bssid === 'string' && h.bssid));
				};
				Object.keys(iwc).forEach(function(ifn) { if (!wantIw(ifn)) delete iwc[ifn]; });
				/* get_clients: an answer kept with the stations it was asked
				   beside (a failed one, null, is asked again at the next
				   poll), the last answer for one not asked; an interface
				   gone is forgotten */
				var staKeys = Object.create(null);
				ifnames.forEach(function(ifn) {
					var macs = [];
					[ ifn ].concat(vlans[ifn] || []).forEach(function(n) {
						(Array.isArray(assoc[n]) ? assoc[n] : []).forEach(function(s) { if (s && typeof s.mac === 'string') macs.push(s.mac.toLowerCase()); });
					});
					staKeys[ifn] = macs.sort().join(' ');
					if (!slow) return;
					if (ifn in hapd) {
						if (hapd[ifn] != null) hc[ifn] = { at: started, key: staKeys[ifn], reply: hapd[ifn] };
						else delete hc[ifn];
					}
					else if (hc[ifn]) hapd[ifn] = hc[ifn].reply;
				});
				Object.keys(hc).forEach(function(ifn) { if (ifnames.indexOf(ifn) < 0) delete hc[ifn]; });
				self.staKeys = staKeys;
				if (slow) Object.keys(iwc).forEach(function(ifn) { if (!(ifn in iwinfo)) iwinfo[ifn] = iwc[ifn].reply; });
				assocFailed.forEach(function(ifn) {
					var parent = vlanOf[ifn];
					if (parent) {
						/* a dynamic VLAN interface removed by hostapd when its
						   last station left is no longer in network.device status */
						if (assocWant[parent] && (!devsRec || (record(devsRec[ifn]) && devsRec[ifn].up !== false))) wifiMissing = true;
						return;
					}
					if (!assocWant[ifn]) return;
					/* a config-only radio has no netifd up flag: an interface
					   missing from network.device status (or down there) with no
					   active iwinfo channel is not running, not a failed read */
					if (fromConfig[ifn] && devsRec && !(record(devsRec[ifn]) && devsRec[ifn].up !== false) && !(iwinfo[ifn] && +iwinfo[ifn].channel > 0)) return;
					wifiMissing = true;
				});
				self.hapdLast = hapdStatus;
				/* kept only when all three answered: a failure is asked again
				   at the next poll, not shown for LOW_SLOW_MS */
				if (slow && wifiDevs && Array.isArray(r[6]) && wiredRead) {
					self.slowAt = started;
					self.slowCache = { wifi: wifiDevs, thermal: r[6], wired: r[7], hapd: hapd, iwinfo: iwinfo, survey: survey };
				}
				/* a station or wired host seen for the first time: its name
				   may be in the next host hints */
				var known = self.knownMacs || (self.knownMacs = new Set()), fresh = false, first = !self.macsSeen;
				var note = function(s) { if (s && typeof s.mac === 'string' && !known.has(s.mac)) { known.add(s.mac); fresh = true; } };
				Object.keys(assoc).forEach(function(ifn) { (Array.isArray(assoc[ifn]) ? assoc[ifn] : []).forEach(note); });
				(Array.isArray(wiredReply.hosts) ? wiredReply.hosts : []).concat(mine).forEach(note);
				/* bounded: a flood of made-up addresses starts the set over */
				if (known.size > 4096) self.knownMacs = null;
				self.macsSeen = true;
				if (fresh && !first) self.hintsHot = HINTS_HOT;
				self.hapdBss = Object.create(null);
				Object.keys(hapdStatus).forEach(function(ifn) {
					var h = hapdStatus[ifn];
					if (h && typeof h.bssid === 'string' && h.bssid) self.hapdBss[ifn] = true;
				});
				var switchState = Object.create(null);
				Object.keys(swState).forEach(function(n) { switchState[n] = swState[n].ports; });
				var wiredPartial = !wiredRead || wiredReply.truncated === true || !Array.isArray(r[2]) || !record(r[3]);
				var raw = { info: info, lost: lost, stat: r[1] || '', ifaces: r[2] || [], devs: r[3] || {}, wifi: wifiDevs, hints: self.hintsCache || {},
					wifiMissing: wifiMissing, wiredPartial: wiredPartial, clientsPartial: wifiMissing || wiredPartial, thermal: r[6] || [],
					fdb: Array.isArray(wiredReply.hosts) ? wiredReply.hosts : [], neigh: neigh, fdbCrowded: wiredReply.crowded === true, wiredOk: switches === wiredReply.switches, switches: switches, switchState: switchState,
					/* no answer (an older plugin, a lookup not sent, a failed call)
					   keeps the last one: no tunnel blinking off */
					routes: r[8] && Array.isArray(r[8].routes) ? (self.kernelRoutes = r[8].routes) : (self.kernelRoutes || null),
					collector: null, wg: null, upnp: null, provided: null, traffic: traffic,
					assoc: assoc, hapd: hapd, hapdStatus: hapdStatus, iwinfo: iwinfo, survey: survey, at: Date.now(), started: started };
				return Promise.all([ collected, tunnels, provided, counted, mapped ]).then(function(x) { raw.collector = self.collectorAnswer(); raw.wg = x[1]; raw.provided = x[2]; raw.hw = x[3]; raw.upnp = self.upnpHas(); return raw; });
			});
		});
	},

	/* ------------------------------------------------------------ state */

	initState: function(data) {
		var stored = readStore() || {}, now = Date.now();
		/* keys come from sessionStorage: no prototype to overwrite */
		var net = Object.create(null);
		if (stored.net && typeof stored.net === 'object')
			Object.keys(stored.net).forEach(function(k) {
				/* 'uplink' (before #88) belongs to an interface nobody noted */
				if (/^[A-Za-z0-9_.:-]{1,40}$/.test(k) && k !== 'uplink') net[k] = series.valid(stored.net[k], 3, histMax(k), now, model.MAX_BPS);
			});
		var clientHist = Object.create(null);
		if (stored.clients && typeof stored.clients === 'object')
			Object.keys(stored.clients).slice(0, 64).forEach(function(k) {
				var mac = names.normMac(k);
				if (mac) clientHist[mac] = series.valid(stored.clients[k], 4, 150, now, model.MAX_BPS);
			});
		this.board = data.board || {};
		this.canWrite = data.canWrite;
		this.canTraffic = data.canTraffic === true;
		var held = heldCpu(readCpu(), now);
		this.st = {
			clock: null, stat: null, cpu: held, cores: held ? held.cores.length : null, cpuMeasured: false,
			devPrev: null, staPrev: null, devRates: Object.create(null), staRates: Object.create(null), radioRates: Object.create(null), ssidRates: Object.create(null),
			/* the interfaces whose stations' bytes the driver gave a poll on this page (ratesWant) */
			driverIfs: Object.create(null),
			hist: { net: net, cpu: series.valid(stored.cpu, 2, HIST_FAST, now), mem: series.valid(stored.mem, 2, HIST_MAX, now) },
			clientHist: clientHist, bestStd: Object.create(null),
			presence: null, isNew: Object.create(null), gone: [], named: Object.create(null),
			rdns: Object.create(null), rdnsBusy: false, rdnsOff: !data.canRdns,
			mdns: Object.create(null), mdnsOff: true, mdnsAt: 0,
			oui: null, ouiLoading: false,
			wireless: null,
			wg: [], wgSeen: false, wgPrev: null, wgRates: Object.create(null),
			upnp: null, upnpSeen: false,
			portsSeen: false,
			traffic: null, trafficRates: null, trafficPrev: null, trafficSeen: 0, trafficNew: 0, trafficAt: null,
			ext: Object.create(null),
			/* the main line counted by its switch port's chip (ingest): { key, sw, num, dev, rate, since, map } */
			chip: null,
			lastOk: 0, lastErr: null, paused: false
		};
		this.ui = { sorts: readSorts(), kind: 'wifi', filter: '', chip: 'all', drawer: null, editing: null, hover: null, wgOpen: Object.create(null), upnpOpen: false };
		this.folds = readFolds();
		this.foldEls = {};
		this.foldBtns = {};
		this.layouts = readLayouts();
		this.chartStyle = readChartStyle();
		this.pathForm = readPathForm();
		this.backdropStyle = readBackdrop();
		/* picked under the theme's Appearance (menu-vantage.js), here or
		   in another tab */
		var self = this, follow = function() { self.showBackdrop(readBackdrop()); };
		if (window.addEventListener) {
			window.addEventListener('vantage:backdrop', follow);
			window.addEventListener('storage', function(ev) { if (ev.key === BACKDROP_KEY) follow(); });
		}
		this.editing = false;
		this.drag = null;
		this.applyMdns(data.mdns);
		this.aliases = this.aliases || {};
	},

	applyMdns: function(reply) {
		/* umdns missing (NOT_FOUND / no permission) answers a number */
		if (reply && typeof reply === 'object') { this.st.mdns = names.mdnsMap(reply); this.st.mdnsOff = false; }
		else this.st.mdnsOff = true;
		this.st.mdnsAt = Date.now();
	},

	/* what model.build takes of a poll's replies, with the names kept
	   beside them: one list for the poll (ingest) and for a rebuild
	   (rerender), so neither leaves a reply behind */
	modelInput: function(raw) {
		var st = this.st;
		return {
			board: this.board, info: raw.info, ifaces: raw.ifaces, devs: raw.devs, wifi: raw.wifi, iwinfo: raw.iwinfo,
			assoc: raw.assoc, hapd: raw.hapd, hapdStatus: raw.hapdStatus, survey: raw.survey, hints: raw.hints, fdb: raw.fdb, neigh: raw.neigh,
			switches: raw.switches, switchState: raw.switchState, routes: raw.routes, collector: raw.collector,
			aliases: this.aliases, rdns: st.rdns, mdns: st.mdns,
			vendor: st.oui ? function(k) { return k ? st.oui.lookup(k) : null; } : null
		};
	},

	/* raw replies -> model + rates + histories */
	ingest: function(raw) {
		var st = this.st, self = this;
		var now = raw.at || Date.now();
		st.clock = model.sampleClock(st.clock, now, raw.info && raw.info.localtime);
		var at = st.clock.at;
		/* how far the device's timeline runs from the browser's: the fast
		   lane stamps its samples on the same timeline (a clock step on
		   the device moves every row of the chart together) */
		st.skew = at - Date.now();

		/* CPU, unless the fast lane samples it (refreshFast); the times
		   are kept either way, so a reading after the lane stops covers
		   the last poll, not the time since the page opened */
		var fast = this.fastLive();
		var stat = model.parseStat(raw.stat);
		if (stat) {
			var cpu = fast ? null : model.cpuUsage(st.stat, stat);
			if (cpu) { this.keepCpu(cpu, Date.now()); series.push(st.hist.cpu, [ at, cpu.pct ], WINDOW_MS, HIST_FAST); }
			st.cores = stat.cores.length || st.cores;
			if (!st.stat || stat.all.total !== st.stat.all.total) st.stat = stat;
		}
		st.temps = model.temps(raw.thermal);

		var m = model.build(this.modelInput(raw));
		this.markWired(m, raw);
		this.noteTunnels(m, raw.wg, now);
		this.notePorts(m);
		this.noteUpnp(m, raw.upnp);
		this.noteTiles(m, raw.provided, now);
		if (m.device.memory) series.push(st.hist.mem, [ at, m.device.memory.usedPct ], WINDOW_MS, HIST_MAX);

		/* interface counters; a DSA port's from its switch chip where this
		   poll has them (askSwitch, #156): the kernel's count only what
		   passes the CPU. Not a line's own device, whose rate the line, the
		   chart and the fast lane take from the kernel's. A port whose
		   chip's counters stayed out has no rate for that step (model.rates):
		   none rather than one of the kernel's against the chip's. The
		   chip's are rated by when the device read them (at), not by this
		   poll's clock: they come in a request of their own, up to
		   SWITCH_WAIT_MS later, and when says nothing of when ethtool ran */
		var hw = raw.hw && raw.hw.counters, lineDevs = m.uplinks.map(function(x) { return x.statsDev; });
		var devCounters = Object.create(null);
		Object.keys(raw.devs || {}).forEach(function(n) {
			var s = raw.devs[n] && raw.devs[n].statistics, c = hw && hw[n] && lineDevs.indexOf(n) < 0 ? hw[n] : null;
			if (c) devCounters[n] = { rx: c.rx, tx: c.tx, src: 'switch', at: c.at };
			else if (s) devCounters[n] = { rx: s.rx_bytes, tx: s.tx_bytes };
		});
		/* the main line to the internet, where it is one port of a
		   swconfig switch that the port has to itself (model.lineChip,
		   #166), is counted by that port's chip, under the port's own
		   name among the devices'. It keeps its port while the switch
		   map is out (no answer says nothing of the port), for
		   CHIP_HOLD_MS since the map last named it */
		var sp = raw.hw && raw.hw.swports, up = m.uplink, own = st.chip;
		var kept = own && up && !up.chip && !raw.wiredOk && own.dev === up.statsDev && now - own.map < CHIP_HOLD_MS ? own : null;
		var chip = up ? up.chip || kept : null;
		var read = chip && sp && sp[chip.sw] ? sp[chip.sw][chip.num] || null : null;
		if (read) devCounters[chip.key] = { rx: read.rx, tx: read.tx, src: 'switch', at: read.at };
		var dr = model.rates(st.devPrev, devCounters, at);
		/* a poll without its reading keeps the last one, so that the
		   next rate is across both polls and not a start over */
		if (chip && !read && st.devPrev && st.devPrev[chip.key]) dr.next[chip.key] = st.devPrev[chip.key];
		st.devPrev = dr.next;
		if (Object.keys(dr.rates).length || !Object.keys(devCounters).length) st.devRates = dr.rates;

		/* station counters */
		var staCounters = Object.create(null), local = m.clients.filter(function(c) { return !c.ap; });
		/* a paired access point's stations have no counters here */
		/* src: whose counters (stationCounters), of which interface: never
		   iwinfo's bytes against the driver's, nor two associations' */
		/* 'none': the driver answered for it without its bytes: no sample
		   this poll, so no rate, and the next one it has starts over */
		local.forEach(function(c) {
			if (c.bytesFrom !== 'none') staCounters[c.mac] = { rx: c.rxBytes, tx: c.txBytes, src: counterId(c.bytesFrom, c.vlanIf || c.ifname) };
			if (c.bytesFrom) st.driverIfs[c.vlanIf || c.ifname] = true;
		});
		var was = st.staPrev, sr = model.rates(was, staCounters, at);
		st.staPrev = sr.next;
		if (Object.keys(sr.rates).length || !local.length) st.staRates = sr.rates;
		/* a poll that rates no one keeps the last rates, but never a
		   station's from another association (a lone client that moved
		   here, from another interface or from a paired access point),
		   nor one's without a sample */
		else local.forEach(function(c) { if (was && (!was[c.mac] || !sr.next[c.mac] || was[c.mac].src !== sr.next[c.mac].src)) delete st.staRates[c.mac]; });
		/* theirs: this poll's rates as the access point counts them */
		m.clients.forEach(function(c) { if (c.ap) { if (c.ap.rate) st.staRates[c.mac] = c.ap.rate; else delete st.staRates[c.mac]; } });

		/* A radio's and a network's traffic: their interfaces' counters,
		   and for the stations on the interface of a VLAN (#164) each
		   station's own: netifd lists such an interface, and so its
		   counters, only where netifd made it */
		var viaVlan = Object.create(null);
		local.forEach(function(c) {
			var r = c.vlanIf ? st.staRates[c.mac] : null, v = r ? viaVlan[c.ssidId] || (viaVlan[c.ssidId] = { rx: 0, tx: 0 }) : null;
			if (v) { v.rx += r.rx; v.tx += r.tx; }
		});
		function sum(list, ssids) {
			var rx = 0, tx = 0, ok = false;
			list.map(function(n) { return st.devRates[n]; }).concat(ssids.map(function(id) { return viaVlan[id]; })).forEach(function(r) {
				if (r) { rx += r.rx; tx += r.tx; ok = true; }
			});
			return ok ? { rx: rx, tx: tx } : null;
		}
		st.radioRates = Object.create(null);
		m.radios.forEach(function(r) { var v = sum(r.ifnames, r.ssids); if (v) st.radioRates[r.id] = v; });
		st.ssidRates = Object.create(null);
		m.ssids.forEach(function(s) { var v = s.ifname ? sum([ s.ifname ], [ s.id ]) : null; if (v) st.ssidRates[s.id] = v; });
		/* the uplink: the fast lane's own while it samples this uplink's
		   device; else (no uplink, a new device, the lane stopped) this poll's */
		/* by its switch port's chip (st.chip) from the port's first
		   reading: the kernel's rate of the line's device is not the
		   line's then (model.lineChip), so neither the fast lane's nor
		   this poll's is taken. A poll that brings no rate of the chip's
		   (no reading, the first one, a counter that went back) shows the
		   last one measured for this port, none before the first, never
		   another line's, for CHIP_HOLD_MS; then the line is the
		   kernel's again */
		var fresh = chip ? dr.rates[chip.key] || null : null, same = !!(own && chip && own.key === chip.key && own.dev === up.statsDev);
		/* since: when its rate was measured (the port taken, before the first); map: when the switch map last named the port */
		var held = !fresh && same && now - own.since < CHIP_HOLD_MS, named = kept ? own.map : now;
		if (fresh) st.chip = { key: chip.key, sw: chip.sw, num: chip.num, dev: up.statsDev, rate: fresh, since: now, map: named };
		else if (held) st.chip = { key: own.key, sw: own.sw, num: own.num, dev: own.dev, rate: own.rate, since: own.since, map: named };
		else if (read && !same) st.chip = { key: chip.key, sw: chip.sw, num: chip.num, dev: up.statsDev, rate: null, since: now, map: named };
		else st.chip = null;
		var upFast = !st.chip && fast && !!up && st.fastDev === up.statsDev;
		var upRate = st.chip ? st.chip.rate : upFast ? st.uplinkRate : model.lineRate(up, st.devRates);
		st.uplinkRate = upRate || null;

		/* throughput history (only for ticks that produced a rate: one
		   held over from an earlier poll is no new point) */
		if (upRate && !upFast && !held) this.pushNet(lineKey(up), at, upRate);
		/* the other lines to the internet: this poll's (the fast lane
		   samples the main one only) */
		this.extraLines(m).forEach(function(x) { var r = model.lineRate(x, st.devRates); if (r) self.pushNet(lineKey(x), at, r); });
		m.radios.forEach(function(r) { if (st.radioRates[r.id]) self.pushNet(r.id, at, st.radioRates[r.id]); });

		/* per-station history */
		m.clients.forEach(function(c) {
			var h = st.clientHist[c.mac] || (st.clientHist[c.mac] = []);
			var r = st.staRates[c.mac];
			series.push(h, [ at, c.signal != null ? -c.signal : NaN, r ? r.tx : NaN, r ? r.rx : NaN ], 10 * 60 * 1000, 150);
		});
		/* shown from here on: the client lane's rates where it rates (the
		   sums and histories above keep this poll's) */
		this.overRates(m);

		this.noteTraffic(raw.traffic);

		/* presence: new since the page opened, recently gone */
		var p = insight.presence(st.presence, m.clients, now, GONE_KEEP_MS,
			m.accessPoints.filter(function(a) { return a.state === 'ok'; }).map(function(a) { return a.id; }));
		/* A missing station list cannot establish departures or the initial baseline. */
		if (raw.wifiMissing) p.gone = st.gone.filter(function(g) {
			return now - g.at < GONE_KEEP_MS && !p.state.present[g.client.mac];
		});
		st.isNew = p.isNew;
		st.gone = p.gone;
		this.markOffline(m, raw, now);
		/* What is kept beyond this poll: who was there, so that later
		   ones are new, and the history, less what is gone, saved for
		   the next page load. Nothing of it from a first poll the device
		   did not answer (render; refresh takes in no such poll): that
		   one lists nobody, which would drop every saved history, write
		   that back, and make every client new at the first answer */
		if (!raw.lost) this.keepSeen(m, p.state, at, raw.wifiMissing);

		this.stickyGen(m);
		m.clients.forEach(function(c) { c.exp = insight.experience(c); c.firstSeen = p.state.firstSeen[c.mac]; c.isNew = !!p.isNew[c.mac]; });
		st.health = insight.health(m, { cpu: this.cpuShown(), uplinkRate: st.uplinkRate, temps: st.temps, quiet: this.quiet });
		st.summary = insight.summary(st.health);
		st.radioInsights = insight.radioInsights(m.radios, st.radioRates);
		st.talkers = this.talkers(m);
		this.m = m;
		this.lastRaw = raw;
		this.resolveMore(m);
		return m;
	},

	/* the part of a poll that lasts (ingest): who is there, and the
	   history as the next page load reads it, without a line gone for
	   longer than the chart shows or a station neither here nor lately
	   gone; per station 60 points, for 32 of them */
	keepSeen: function(m, seen, at, partial) {
		var st = this.st, lineKeys = m.uplinks.map(lineKey);
		/* Keep the last complete baseline, but prune transient clients even
		   when one interface stays unavailable for many polls. */
		if (!partial) st.presence = seen;
		var keep = function(mac) { return seen.firstSeen[mac] || (partial && st.presence && st.presence.firstSeen[mac]); };
		Object.keys(st.hist.net).forEach(function(k) {
			var h = st.hist.net[k];
			if (/^up:/.test(k) && lineKeys.indexOf(k) < 0 && !(h.length && h[h.length - 1][0] > at - WINDOW_MS)) delete st.hist.net[k];
		});
		Object.keys(st.clientHist).forEach(function(mac) {
			if (!keep(mac)) delete st.clientHist[mac];
		});
		Object.keys(st.bestStd).forEach(function(mac) {
			if (!keep(mac)) delete st.bestStd[mac];
		});
		if (partial && !st.presence) return;
		this.storeDirty = true;
		this.saveStore(false);
	},

	/* the history kept for the next page load, with what came since its
	   last write: when the page is hidden or left */
	watchStore: function() {
		var self = this;
		window.addEventListener('pagehide', function() { self.saveStore(true); });
		document.addEventListener('visibilitychange', function() { if (document.hidden) self.saveStore(true); });
	},

	saveStore: function(force) {
		var st = this.st, now = Date.now(), d = now - (this.storeAt || 0);
		if (!this.storeDirty || (!force && this.storeAt != null && d >= 0 && d < STORE_SAVE_MS)) return;
		var keepClients = {};
		Object.keys(st.clientHist).slice(0, 32).forEach(function(mac) {
			keepClients[mac] = st.clientHist[mac].slice(-60).filter(function(p) { return p.every(function(v) { return isFinite(v); }); });
		});
		writeStore({ sid: storeOwner(), net: st.hist.net, cpu: st.hist.cpu, mem: st.hist.mem, clients: keepClients });
		this.storeDirty = false;
		this.storeAt = now;
	},

	/* Wired-only: the wireless status answered and lists no radios. A
	   failed call proves nothing, and radios seen once keep the Wi-Fi
	   layout for the session, so one bad poll cannot reshuffle the page. */
	markWired: function(m, raw) {
		var st = this.st;
		if (raw && raw.wifi) {
			if (m.radios.length) st.wireless = true;
			else if (st.wireless !== true) st.wireless = false;
		}
		m.wired = st.wireless === false;
	},

	/* WireGuard: the tunnels of the poll's answer (wg: { reply, at } or
	   null), each handshake's age as of now by this browser's clock (as
	   LuCI's own page counts it), and each peer's rates between two
	   answers: the same answer again, between slow polls, is no sample.
	   A tunnel seen once keeps the tile for the session (m.wg), as radios
	   keep the Wi-Fi layout: an interface restarted is gone for a poll,
	   and the page is not rearranged for that */
	noteTunnels: function(m, wg, now) {
		var st = this.st, counters = Object.create(null);
		st.wg = model.wireguard(wg ? wg.reply : null, now / 1000);
		if (st.wg.length) st.wgSeen = true;
		m.wg = st.wgSeen === true;
		st.wg.forEach(function(t) {
			t.peers.forEach(function(p) { if (p.rx != null && p.tx != null) counters[t.name + ' ' + p.id] = { rx: p.rx, tx: p.tx }; });
		});
		var r = model.rates(st.wgPrev, counters, wg ? wg.at : now);
		st.wgPrev = r.next;
		if (Object.keys(r.rates).length || !Object.keys(counters).length) st.wgRates = r.rates;
	},

	/* UPnP: the maps of the poll's answer (upnp: { reply, at } or null),
	   whether the reply had more than were looked at, and when it came
	   in; or null where there is none to read (a failed call, a reply
	   not in the plugin's form, rules of which none can be read, the
	   plugin's own error in their place): not "no maps". The tile is
	   there from the page's first question (#205: a slow first answer
	   left the page without it, on every reload), reading until an
	   answer has come in (upnpReading), and then stays for the session
	   (m.upnp), as a tunnel keeps the WireGuard tile; it goes again only
	   where the first answer says the call is not there (upnpOff) */
	noteUpnp: function(m, u) {
		var st = this.st, r = u && u.reply ? model.upnp(u.reply) : null;
		st.upnp = r && !r.failed ? { maps: r.maps, more: r.more, at: u.at } : null;
		st.upnpReading = !!u && !u.reply && !u.at;
		if (u) st.upnpSeen = true;
		else if (this.upnpOff === true) st.upnpSeen = false;
		m.upnp = st.upnpSeen === true;
	},

	/* The named devices in neither list (the model's offline), with what
	   this page still knows of each: when it was last listed since the
	   page opened (a wired host: when its bridge last heard it), and the
	   address it had then where the host hints give none now. A poll
	   (now) notes the named devices it lists; kept for the names there
	   are, so never more than those. While a bridge holds too many
	   entries to list, who is on its ports is not known, and nobody is
	   said to be offline. */
	markOffline: function(m, raw, now) {
		var aliases = this.aliases || {}, seen = this.st.named;
		if (now != null) {
			m.clients.concat(m.wiredHosts).forEach(function(c) {
				if (aliases[c.mac]) seen[c.mac] = { at: now - (typeof c.port === 'string' && c.seen > 0 ? c.seen * 1000 : 0), ip: (c.ips && c.ips[0]) || null };
			});
			Object.keys(seen).forEach(function(mac) { if (!aliases[mac]) delete seen[mac]; });
		}
		m.wifiMissing = !!(raw && raw.wifiMissing);
		m.wiredPartial = !!((raw && (raw.wiredPartial || raw.fdbCrowded)) || m.neighFull);
		m.clientsPartial = !!(m.wifiMissing || m.wiredPartial || (raw && raw.clientsPartial));
		if (m.clientsPartial) m.offline = [];
		m.offline.forEach(function(c) {
			var s = seen[c.mac];
			c.lastSeen = s ? s.at : null;
			if (s && s.ip && !c.ips.length) c.ips = [ s.ip ];
		});
	},

	/* The Ports tile exists on a device with two Ethernet ports or more
	   (model.ports; one port is on the path already, as the uplink's).
	   Two seen once keep the tile for the session (m.portsTile), as
	   radios keep the Wi-Fi layout: a poll whose device status failed
	   lists none, and the page is not rearranged for that */
	notePorts: function(m) {
		if (m.ports.length > 1) this.st.portsSeen = true;
		m.portsTile = this.st.portsSeen === true;
	},

	/* Provider tiles: the poll's answers (tiles: tileAnswers') -> the
	   tiles this page has (m.extra: their layout ids, 'x' and the
	   provider's id; not one whose first answer said it is not there)
	   and what each shows (st.ext[id]: { data, readable, state, at,
	   rates, hist }). data is model.tile's reading of the last answer,
	   readable that of the last one it could read (the tile's name, icon
	   and page stay while a later answer cannot be read); state 'wait'
	   before an answer, 'bad' for one it cannot read, 'gone' when the
	   last call failed and the last answer is TILE_RETRY_MS old (or there
	   is none), else 'ok'. A counter's rate between two answers, and a
	   trend item's values for the page: the same answer again (between
	   slow polls, or a model built again: rerender) is no sample */
	noteTiles: function(m, tiles, now) {
		var byTile = this.st.ext, ts = this.tileState;
		m.extra = [];
		Object.keys(tiles || {}).forEach(function(id) {
			/* its first answer came after the poll's (which waits 2 s at
			   most) and said it is not there: no tile (buildProvided) */
			if (ts && ts[id] && ts[id].off) return;
			var a = tiles[id], t = byTile[id] || (byTile[id] = { data: null, readable: null, state: 'wait', at: 0, prev: null, rates: Object.create(null), hist: Object.create(null) });
			m.extra.push('x' + id);
			if (a.at && a.at !== t.at) {
				t.at = a.at;
				t.data = a.data || null;
				if (t.data) t.readable = t.data;
				var counters = Object.create(null), labels = Object.create(null);
				(t.data ? t.data.items : []).forEach(function(x) {
					labels[x.label] = true;
					if (x.rate) counters[x.label] = { rx: x.value, tx: 0 };
				});
				var r = model.rates(t.prev, counters, a.at);
				t.prev = r.next;
				t.rates = r.rates;
				(t.data ? t.data.items : []).forEach(function(x) {
					var v = x.rate ? (r.rates[x.label] ? r.rates[x.label].rx / 8 : null) : x.value;
					if (x.trend && v != null) series.push(t.hist[x.label] || (t.hist[x.label] = []), [ a.at, v ], WINDOW_MS, HIST_MAX);
				});
				Object.keys(t.hist).forEach(function(k) { if (!labels[k]) delete t.hist[k]; });
			}
			t.state = !a.at ? (a.failed ? 'gone' : 'wait') : !t.data ? 'bad' : a.failed && !(now - a.at < TILE_RETRY_MS) ? 'gone' : 'ok';
		});
	},

	/* The generation shown is the best standard a station used this
	   session: single frames (management, retries) go out at legacy
	   rates and would make the badge flicker. */
	stickyGen: function(m) {
		var best = this.st.bestStd, order = [ 'legacy', 'HT', 'VHT', 'HE', 'EHT' ];
		m.clients.forEach(function(c) {
			var cur = order.indexOf(c.std), prev = order.indexOf(best[c.mac]);
			if (prev > cur) { c.std = best[c.mac]; c.gen = wifi.genName(c.std, c.band); }
			else if (cur >= 0) best[c.mac] = c.std;
		});
	},

	pushNet: function(key, at, r) {
		var h = this.st.hist.net[key] || (this.st.hist.net[key] = []);
		series.push(h, [ at, r.rx, r.tx ], WINDOW_MS, histMax(key));
	},

	/* ------------------------------------------------------- fast lane */

	/* the fast lane answered within the last three of its periods: until
	   then (or if it stops) the full poll samples CPU and the uplink */
	fastLive: function() {
		return !!(this.st.fastAt && Date.now() - this.st.fastAt < FAST_S * 3000);
	},

	/* every FAST_S: CPU from /proc/stat and the uplink device's counters,
	   with their own previous samples, so the two lanes never mix */
	/* one fast sample at a time: the lane's tick and the first reading's
	   early second sample (cpuSoon) share a call in flight, so no older
	   reply lands after a newer one */
	refreshFast: function() {
		var self = this;
		if (this.fastBusy) return this.fastBusy;
		var p = this.fastSample(), done = function() { if (self.fastBusy === p) self.fastBusy = null; };
		this.fastBusy = p;
		p.then(done, done);
		return p;
	},

	fastSample: function() {
		var self = this, st = this.st, up = this.m && this.m.uplink;
		/* the line counted by its switch port's chip is the full poll's
		   (ingest, st.chip): this lane reads the kernel's counters */
		var dev = (up && !st.chip && up.statsDev) || null;
		/* the line's device, then the VLANs that come off it (model.lineVlans) */
		var devs = dev ? [ dev ].concat(up.minus || []) : [];
		if (document.hidden || !this.el || this.idle()) return Promise.resolve();
		return Promise.all([ L.resolveDefault(callRead('/proc/stat'), '') ].concat(devs.map(function(n) {
			return L.resolveDefault(callDev(n), null);
		}))).then(function(r) {
			/* rates from the browser's clock, samples on the device's timeline */
			var now = Date.now(), at = now + (st.skew || 0), changed = false;
			/* as it is now: a full poll may have given the line to the
			   chip, or made another device the line, while this lane's
			   answer was out: its rate is not the line's then */
			var cur = self.m && self.m.uplink, byChip = !!st.chip, mine = !byChip && !!dev && !!cur && cur.statsDev === dev;
			/* back after a pause (a hidden tab) or on another device: start
			   over, so the first reading isn't an average over the gap */
			if (!self.fastLive() || st.fastDev !== dev) { st.fastStat = null; st.fastPrev = null; }
			/* no uplink, or another device: no rate until this one has two samples */
			if (!byChip && st.fastDev !== (dev || null) && st.uplinkRate) { st.uplinkRate = null; changed = true; }
			st.fastDev = dev || null;
			var stat = model.parseStat(r[0]);
			if (stat) {
				var cpu = model.cpuUsage(st.fastStat, stat);
				if (cpu) { self.keepCpu(cpu, now); series.push(st.hist.cpu, [ at, cpu.pct ], WINDOW_MS, HIST_FAST); changed = true; }
				/* no reading yet on this page: the second sample a second
				   after this one, not at the lane's next tick */
				else if (!st.cpuMeasured && !self.cpuSoon)
					self.cpuSoon = window.setTimeout(function() { self.cpuSoon = 0; self.refreshFast(); }, CPU_FIRST_MS);
				if (!st.fastStat || stat.all.total !== st.fastStat.all.total) st.fastStat = stat;
				st.cores = stat.cores.length || st.cores;
			}
			var s = r[1] && r[1].statistics, counters = Object.create(null);
			devs.forEach(function(n, i) { var c = r[1 + i] && r[1 + i].statistics; if (c) counters[n] = { rx: c.rx_bytes, tx: c.tx_bytes }; });
			var dr = model.rates(st.fastPrev, counters, now), rate = model.lineRate(up, dr.rates);
			st.fastPrev = dr.next;
			if (rate && mine) { st.uplinkRate = rate; self.pushNet(lineKey(up), at, st.uplinkRate); changed = true; }
			/* both answered: the full poll leaves CPU and the uplink to this lane */
			if (stat && (!dev || s)) st.fastAt = now;
			if (changed) self.paintFast();
		});
	},

	/* the CPU reading to show: the last one; before the first, once the
	   first sample is in (the second follows within CPU_FIRST_MS), 0 % on
	   every core rather than a dash; null while the router has given no
	   sample at all */
	cpuShown: function() {
		var st = this.st, zero = [];
		if (st.cpu) return st.cpu;
		if (!(st.cores > 0)) return null;
		for (var i = 0; i < st.cores; i++) zero.push(0);
		return { pct: 0, cores: zero };
	},

	/* a CPU reading: shown, and kept for the next page (heldCpu) */
	keepCpu: function(cpu, now) {
		var d = now - (this.cpuSavedAt || 0);
		this.st.cpu = cpu;
		this.st.cpuMeasured = true;
		if (!(d >= 0 && d < CPU_SAVE_MS)) { this.cpuSavedAt = now; writeCpu({ pct: cpu.pct, cores: cpu.cores, t: now }); }
	},

	/* what a fast sample moves: the cards, the verdict, the path's uplink
	   wire and backdrop, the System tile's CPU, the throughput chart */
	paintFast: function() {
		var st = this.st;
		if (!this.m || !this.el || !this.el.root) return;
		st.health = insight.health(this.m, { cpu: this.cpuShown(), uplinkRate: st.uplinkRate, temps: st.temps, quiet: this.quiet });
		st.summary = insight.summary(st.health);
		this.paintHead();
		this.paintHealth();
		if (this.hero) this.updateHero();
		this.paintSystem();
		this.paintChart();
	},

	/* ----------------------------------------------------- client lane */

	/* Client rates every 2 s (fastRates), Low-power router off, and the
	   lane answered within the last three of its periods: until then (or
	   when it stops) the full poll's rates are shown */
	ratesLive: function() {
		return fastRates() && !lowPower() && !!(this.st.ratesAt && Date.now() - this.st.ratesAt < FAST_S * 3000);
	},

	/* every FAST_S where picked: the counters of what ratesWant names,
	   rated by the browser's clock over the lane's own previous samples
	   (st.ratesPrev), never mixed with the poll's. One call at a time;
	   nothing in a hidden tab, under Low-power router or during the wait
	   after a slow answer */
	refreshRates: function() {
		var self = this, st = this.st, m = this.m, asked = Date.now(), w = this.ratesWait;
		if (this.ratesCall) return this.ratesCall;
		if (!fastRates() || lowPower() || document.hidden || !this.el || !m || (w && asked >= w.from && asked < w.until)) return Promise.resolve();
		/* the traffic add-on too, where its last answer (one left from
		   before taken in first) says it reads faster than the poll asks
		   (every: the window it really reads by, 2 s with this pick saved
		   for every browser, longer where a read is slow); never waited
		   for, its answer shown when it comes (trafficCame) */
		this.trafficCame();
		this.takeTraffic(!!st.traffic && st.traffic.every < POLL_S * 1000);
		var want = this.ratesWant(m);
		if (!want.ifs.length && !want.ports.length) return Promise.resolve();
		var p = this.ratesCall = Promise.all(want.ifs.map(function(n) { return L.resolveDefault(callAssoc(n), null); }).concat(want.ports.map(function(n) {
			return L.resolveDefault(callDev(n), null);
		}))).then(function(r) {
			var at = Date.now(), wait = slowWait(at - asked, RATES_SLOW_MS), counters = Object.create(null);
			self.ratesWait = wait ? { from: at, until: at + wait } : null;
			/* a station's counters from the interface the poll listed it on,
			   iwinfo's, by that (src): another starts it over (model.rates) */
			want.ifs.forEach(function(n, i) {
				(Array.isArray(r[i]) ? r[i] : []).forEach(function(s) {
					var mac = s && names.normMac(s.mac), rx = s && s.rx ? s.rx.bytes : null, tx = s && s.tx ? s.tx.bytes : null;
					if (mac && want.on[mac] === n && typeof rx === 'number' && typeof tx === 'number') counters[mac] = { rx: rx, tx: tx, src: counterId(null, n) };
				});
			});
			want.ports.forEach(function(n, i) {
				var s = r[want.ifs.length + i] && r[want.ifs.length + i].statistics;
				if (s) counters['dev ' + n] = { rx: s.rx_bytes, tx: s.tx_bytes };
			});
			/* back after a pause or a wait: start over, so the first rate is
			   no average over the gap */
			if (!self.ratesLive()) st.ratesPrev = null;
			var rr = model.rates(st.ratesPrev, counters, at);
			st.ratesPrev = rr.next;
			if (Object.keys(counters).length) st.ratesAt = at;
			st.laneRates = rr.rates;
			if (!Object.keys(rr.rates).length) return;
			self.overRates(self.m);
			self.paintRates();
		});
		var done = function() { if (self.ratesCall === p) self.ratesCall = null; };
		p.then(done, done);
		return p;
	},

	/* What the lane reads: the interface each of this router's Wi-Fi
	   clients is listed on (on: MAC -> that interface), and the ports of
	   the wired hosts alone on one (portRate's), which the kernel counts:
	   none on a page that has had a switch chip's counters (askSwitch, the
	   poll's alone), nor a line's port. No station of an interface where a
	   poll on this page had one the driver answered for (st.driverIfs,
	   noted before any lane step reads that poll's list; stationCounters:
	   iwinfo has 0 for them): those are the poll's, also after a poll
	   whose call for them failed and handed over iwinfo's 0, which are not
	   their traffic. RATES_MAX calls at most */
	ratesWant: function(m) {
		var self = this, st = this.st, on = Object.create(null), ifs = [], ports = [];
		m.clients.forEach(function(c) {
			var n = c.ap ? null : c.vlanIf || c.ifname;
			if (!n || st.driverIfs[n]) return;
			on[c.mac] = n;
			if (ifs.indexOf(n) < 0) ifs.push(n);
		});
		if (!this.hwGot) (m.wiredHosts || []).forEach(function(c) {
			var p = c.port, prev = typeof p === 'string' && st.devPrev ? st.devPrev[p] : null;
			if (prev && !prev.src && !c.ap && !c.shared && !c.mixed && !self.linePort(p, m) && ports.indexOf(p) < 0) ports.push(p);
		});
		ifs = ifs.slice(0, RATES_MAX);
		return { on: on, ifs: ifs, ports: ports.slice(0, RATES_MAX - ifs.length) };
	},

	/* the client lane's last rates in place of the poll's while it rates
	   (ratesLive): the same counters over a shorter step. A station's only
	   where the poll lists it as the lane read it (counterId: the same
	   interface, iwinfo's counters); a port's only while no switch chip
	   has counted on this page */
	overRates: function(m) {
		var st = this.st, r = st.laneRates, prev = st.ratesPrev, chip = this.hwGot;
		if (!r || !m || !this.ratesLive()) return;
		m.clients.forEach(function(c) {
			if (!c.ap && r[c.mac] && prev && prev[c.mac] && prev[c.mac].src === counterId(c.bytesFrom, c.vlanIf || c.ifname)) st.staRates[c.mac] = r[c.mac];
		});
		if (!chip) Object.keys(r).forEach(function(k) { if (k.indexOf('dev ') === 0) st.devRates[k.slice(4)] = r[k]; });
	},

	/* what a lane sample moves: the Clients list, Top talkers and a
	   client's details */
	paintRates: function() {
		var d = this.ui && this.ui.drawer;
		if (!this.m || !this.el || !this.el.root) return;
		this.st.talkers = this.talkers(this.m);
		this.paintClients();
		this.paintTalkers();
		if (d && d.kind === 'client') this.paintDrawer();
	},

	/* names beyond what one poll carries: reverse DNS once per new
	   address, mDNS every minute when present, the vendor table once;
	   for Wi-Fi clients and wired hosts alike */
	resolveMore: function(m) {
		var st = this.st, self = this, now = Date.now();
		var ips = [], all = m.clients.concat(m.wiredHosts || []);
		/* who holds each address now (the first to list it) */
		var held = st.rdnsHeld = Object.create(null);
		all.forEach(function(c) { c.ips.forEach(function(ip) { if (!(ip in held)) held[ip] = c.mac; }); });
		/* answers are kept, but only for addresses still in use once
		   there are many */
		if (Object.keys(st.rdns).length > 1024) {
			var keep = Object.create(null);
			Object.keys(held).forEach(function(ip) { if (ip in st.rdns) keep[ip] = st.rdns[ip]; });
			st.rdns = keep;
		}
		/* an answer { name, mac, at } (a name or '') is the client's that
		   held the address when it was asked (names.resolve gives it to
		   no other), for RDNS_MS: an address is asked again after that,
		   and at once when another client has it */
		Object.keys(held).forEach(function(ip) {
			var e = st.rdns[ip], age = e ? now - e.at : -1;
			if (!(e && e.mac === held[ip] && age >= 0 && age < RDNS_MS) && ips.length < 64) ips.push(ip);
		});
		if (ips.length && !st.rdnsBusy && !st.rdnsOff) {
			st.rdnsBusy = true;
			/* its holder's last name stays while an address is asked
			   again, and no longer: the answer, or none, replaces it */
			ips.forEach(function(ip) {
				var e = st.rdns[ip];
				st.rdns[ip] = { name: e && e.mac === held[ip] ? e.name : '', mac: held[ip], at: now };
			});
			/* rpcd-mod-rrdns is optional: when the object or the grant is
			   missing the first call says so and reverse DNS stays off:
			   ubus' "not found" (4) or "permission denied" (6) in the
			   reply, or uhttpd's own -32000 (no object) or -32002 (access
			   denied). Anything else, a timeout (-32003) or a network
			   error among them, only skips this batch */
			callRrdns(ips, 1500, 1000).catch(function(e) {
				if (/ubus code [46]\b|error -3200[02]\b/.test(String(e && e.message))) st.rdnsOff = true;
				return null;
			}).then(function(res) {
				var hit = false;
				/* lookups are off from here on (no object, no grant):
				   nothing is asked again, so no answer is kept, of this
				   batch or of the ones before it */
				if (st.rdnsOff) {
					hit = Object.keys(st.rdns).some(function(ip) { return !!st.rdns[ip].name; });
					st.rdns = Object.create(null);
				}
				ips.forEach(function(ip) {
					var e = st.rdns[ip];
					if (!e || e.mac !== held[ip]) return;
					/* the address changed hands while this was asked: the
					   answer is the last holder's, and the next poll asks */
					if (st.rdnsHeld[ip] !== e.mac) { delete st.rdns[ip]; return; }
					/* a call that failed is no name either: the last one
					   was shown while this was asked, not beyond it */
					var name = (res && typeof res === 'object' && Object.prototype.hasOwnProperty.call(res, ip) && typeof res[ip] === 'string') ? res[ip] : '';
					if (name !== e.name) hit = true;
					e.name = name;
					e.at = Date.now();
				});
				if (hit) self.rerender();
			}).finally(function() { st.rdnsBusy = false; });
		}
		if (!st.mdnsOff && Date.now() - st.mdnsAt > 60000) {
			st.mdnsAt = Date.now();
			L.resolveDefault(callMdns(), null).then(function(r) { self.applyMdns(r); });
		}
		var wantVendor = all.some(function(c) { return c.nameSource === 'mac'; });
		if (wantVendor) this.loadOui();
	},

	/* the vendor table, once */
	loadOui: function() {
		var st = this.st, self = this;
		if (st.oui || st.ouiLoading) return;
		st.ouiLoading = true;
		L.require('vantage.oui').then(function(mod) { st.oui = mod; self.rerender(); }).catch(function() {});
	},

	/* rebuild the model from the last replies (names changed) */
	rerender: function() {
		if (!this.lastRaw) return;
		var st = this.st, raw = this.lastRaw;
		var m = model.build(this.modelInput(raw));
		this.markWired(m, null);
		m.wg = st.wgSeen === true;
		this.markOffline(m, raw, null);
		this.notePorts(m);
		m.upnp = st.upnpSeen === true;
		/* the provider tiles from the poll's answers again: no new sample */
		this.noteTiles(m, raw.provided, Date.now());
		this.stickyGen(m);
		m.clients.forEach(function(c) { c.exp = insight.experience(c); c.firstSeen = st.presence && st.presence.firstSeen[c.mac]; c.isNew = !!st.isNew[c.mac]; });
		st.talkers = this.talkers(m);
		st.health = insight.health(m, { cpu: this.cpuShown(), uplinkRate: st.uplinkRate, temps: st.temps, quiet: this.quiet });
		st.summary = insight.summary(st.health);
		this.m = m;
		this.paint();
	},

	refresh: function() {
		var self = this;
		if (document.hidden) { this.st.paused = true; this.paintLive(); return Promise.resolve(); }
		/* back from a hidden tab: CPU starts over, rather than read as the
		   average over the time nobody was looking */
		if (this.st.paused) { this.st.stat = null; this.st.paused = false; this.paintLive(); }
		/* one at a time; and none within 2 s of the last one's start (load()
		   has just asked for all of it, and a poll loop that starts runs what
		   it holds at once), or, idle (Low-power router), within
		   LOW_IDLE_POLL_MS; a clock stepped back counts as time gone */
		var since = Date.now() - (this.fullAt || 0);
		if (this.fetching || (since >= 0 && since < (this.idle() ? LOW_IDLE_POLL_MS : 2000))) return Promise.resolve();
		this.fullAt = Date.now();
		this.fetching = true;
		return this.fetch().then(function(raw) {
			/* the device did not answer: what is shown stays, as old as
			   it is (paintLive), instead of the defaults of a poll that
			   read nothing */
			if (raw.lost) throw new Error('no answer');
			self.ingest(raw);
			self.st.lastOk = Date.now();
			self.st.lastErr = null;
			self.paint();
		}).catch(function(err) {
			self.st.lastErr = err;
			self.paintLive();
		}).then(function() { self.fetching = false; });
	},

	/* Low-power router, and nobody has touched the page for LOW_IDLE_MS */
	idle: function() {
		return lowPower() && Date.now() - (this.inputAt || 0) > LOW_IDLE_MS;
	},

	/* input: the page is watched; back from idle, live at once (unless
	   LuCI's refresh is paused: its resume asks) */
	noteInput: function() {
		var was = this.idle();
		this.inputAt = Date.now();
		if (was && (typeof poll.active !== 'function' || poll.active())) this.refresh();
	},

	/* Low-power router switched (the theme's Appearance): the still
	   picture reduced motion has (app.css .vt-low: busy wires as a still
	   dotted line, no flow dots) and no backdrop; the pick stays for when
	   it is off */
	applyPower: function() {
		var low = lowPower();
		if (this.el && this.el.root) this.el.root.classList.toggle('vt-low', low);
		if (this.backdrop) { this.backdrop.style(low ? 'none' : this.backdropStyle); this.kickMotion(); }
		this.paintWireState();
		this.paintLive();
	},

	/* Speed units (the theme's Appearance): fmt reads them, and a page
	   that is built paints again in the unit picked (UNITS_EVENT), the
	   health cards with it: their texts are made when the data comes in */
	applyUnits: function() {
		fmt.setSpeedUnits(speedUnits());
		if (this.el && this.el.root) this.rehealth();
	},

	/* ----------------------------------------------------------- render */

	render: function(data) {
		var self = this;
		this.initState(data);
		/* a late UPnP answer that came in while load() waited on its other calls */
		if (data.raw && data.raw.upnp && !data.raw.upnp.reply && !data.raw.upnp.at && this.upnpAsks === true) data.raw.upnp = this.upnpHas();
		/* before the first texts are made and the first build: the rates
		   read in the picked unit */
		this.applyUnits();
		this.ingest(data.raw);
		/* a first poll the device did not answer is no live page */
		if (data.raw && data.raw.lost) this.st.lastErr = new Error('no answer');
		else this.st.lastOk = Date.now();

		this.el = {};
		/* .vt-body is the size container for the layout; the drawer stays
		   outside it (a size container would trap position: fixed) */
		var root = E('div', { 'class': 'vt-app', 'id': 'vt-app' }, [
			E('div', { 'class': 'vt-body' }, [
				this.buildNews(),
				this.buildHead(),
				this.el.health = E('div', { 'class': 'vt-health', 'role': 'group', 'aria-label': _('Health checks', 'vantage') }),
				this.buildEditBar(),
				this.el.grid = E('div', { 'class': 'vt-grid vt-grid-wait' }, [].concat(this.buildTiles()))
			]),
			this.buildDrawer()
		]);
		this.el.root = root;
		root.classList.toggle('vt-low', lowPower());
		this.clock = { raf: 0, timer: 0, last: 0 };
		/* wires follow the nodes' geometry: redrawn when the path or a
		   node changes size (observer callbacks run after layout, so the
		   reads there force nothing), never on a poll that moves nothing */
		if (window.ResizeObserver) this.wireRo = new ResizeObserver(function() { self.drawWires(); });
		this.watchPath();

		this.paint();

		/* the fast lane first: a poll loop that starts here runs what it
		   holds at once, and load() has just asked for everything the full
		   poll would; the fast lane's first run only takes CPU's baseline,
		   after the page's own requests, so its first reading (at FAST_S)
		   is not the router building this page (#101) */
		this.inputAt = this.fullAt = Date.now();
		poll.add(L.bind(this.refreshFast, this), FAST_S);
		/* the client rates' lane, which asks nothing unless picked (its
		   calls go out with the fast lane's) */
		poll.add(L.bind(this.refreshRates, this), FAST_S);
		poll.add(L.bind(this.refresh, this), POLL_S);
		window.addEventListener('vantage:power', function() { self.applyPower(); });
		/* the theme's palette asks what fits its query */
		window.addEventListener(SEARCH_EVENT, function(ev) {
			var d = ev.detail;
			if (d && typeof d.add === 'function') d.add(self.searchEntries(d.query));
		});
		window.addEventListener('vantage:units', function() { self.applyUnits(); });
		window.addEventListener('vantage:unfocused', function() { self.paintLive(); });
		[ 'pointerdown', 'pointermove', 'keydown', 'wheel', 'touchstart', 'focus' ].forEach(function(t) {
			window.addEventListener(t, function() { self.noteInput(); }, { passive: true });
		});
		this.focused = typeof document.hasFocus !== 'function' || document.hasFocus();
		window.addEventListener('blur', function() { self.focused = false; self.paintLive(); });
		window.addEventListener('focus', function() { self.focused = true; self.paintLive(); });
		this.watchStore();
		document.addEventListener('visibilitychange', function() {
			/* the tab shown again: someone is looking */
			if (!document.hidden) self.inputAt = Date.now();
			if (!document.hidden && self.st.paused && poll.active()) self.refresh();
			else self.paintLive();
		});
		/* LuCI's refresh paused or resumed from its indicator; on resume
		   CPU starts over, rather than read as the average over the pause */
		document.addEventListener('poll-stop', function() { window.setTimeout(function() { self.paintLive(); }, 0); });
		document.addEventListener('poll-start', function() { self.st.stat = null; self.paintLive(); });
		document.addEventListener('keydown', L.bind(this.handleKey, this));
		window.setInterval(function() { self.paintLive(); }, 1000);
		if (window.ResizeObserver) {
			var ro = new ResizeObserver(function() { self.scheduleLayout(); });
			ro.observe(this.el.grid);
			/* and a provider's tile made later (addProvided) */
			this.tileRo = ro;
			this.tileList.forEach(function(id) {
				ro.observe(self.tiles[id]);
				/* a held min-height keeps the tile's box still while its
				   content changes: watch the content as well */
				Array.prototype.forEach.call(self.tiles[id].children, function(c) { if (!c.classList.contains('vt-ov')) ro.observe(c); });
			});
		}
		if (window.matchMedia) {
			var motion = window.matchMedia('(prefers-reduced-motion: reduce)');
			if (motion.addEventListener) motion.addEventListener('change', function() { self.paintWireState(); });
		}
		window.addEventListener('resize', function() { self.scheduleLayout(); });
		/* a font that arrives after the first layout can widen axis labels
		   without changing tile heights */
		if (document.fonts && document.fonts.ready && typeof document.fonts.ready.then === 'function')
			document.fonts.ready.then(function() { self.fitAxis(); });
		window.addEventListener('hashchange', function() { self.openFromHash(); });
		window.requestAnimationFrame(function() { if (!self.wireRo) self.drawWires(); self.openFromHash(); });
		return root;
	},

	paint: function() {
		this.addProvided();
		this.el.root.classList.toggle('vt-wired', !!this.m.wired);
		this.paintHead();
		this.paintHealth();
		this.paintHero();
		this.paintSystem();
		this.paintChart();
		this.paintRadios();
		this.paintClients();
		this.paintTalkers();
		this.paintSsids();
		this.paintWireguard();
		this.paintPorts();
		this.paintUpnp();
		this.paintTiles();
		this.paintDrawer();
		this.paintLive();
		if (!this.wireRo) this.scheduleWires();
		/* the tiles' ResizeObserver lays out again when a tile changes
		   size, so a poll lays out only when the tile set may change (the
		   first one, wired or not, a WireGuard tunnel or none, ports or
		   none, the provider tiles, UPnP's status or none); one that
		   changes nothing measures nothing */
		var extra = (this.m.extra || []).join(' ');
		if (this.laidWired !== !!this.m.wired || this.laidWg !== !!this.m.wg || this.laidPorts !== !!this.m.portsTile || this.laidExtra !== extra || this.laidUpnp !== !!this.m.upnp) {
			this.laidWired = !!this.m.wired; this.laidWg = !!this.m.wg; this.laidPorts = !!this.m.portsTile; this.laidExtra = extra; this.laidUpnp = !!this.m.upnp;
			this.scheduleLayout();
		}
	},

	/* ------------------------------------------------------------- head */

	/* "Vantage 1.1.0: what's new" (newsDue), in the look of the details'
	   notes. Above the head, so outside the grid: the layout measures the
	   grid's width and its tiles, and closing the line moves the page up
	   as a whole. Followed counts a middle click too (a new tab). */
	buildNews: function() {
		var el = this.el;
		if (!newsDue()) return '';
		function seen() { writeSeen(VERSION); el.news.hidden = true; }
		function followed(ev) { if (ev.type === 'click' || ev.button === 1) seen(); }
		el.news = E('div', { 'class': 'vt-banner vt-banner-muted vt-news' }, [
			icon('info'),
			E('a', { 'class': 'vt-link', 'href': NEWS_URL, 'target': '_blank', 'rel': 'noopener noreferrer', 'click': followed, 'auxclick': followed }, [
				_('Vantage %s: what\'s new').format(VERSION) ]),
			E('button', { 'type': 'button', 'class': 'vt-icon-action', 'aria-label': _('Close'), 'title': _('Close'),
				'click': function() { seen(); el.layoutBtn.focus(); } }, [ icon('close') ])
		]);
		return el.news;
	},

	buildHead: function() {
		var el = this.el;
		return E('header', { 'class': 'vt-head' }, [
			el.orb = E('span', { 'class': 'vt-orb' }, [ E('span', { 'class': 'vt-orb-core' }) ]),
			E('div', { 'class': 'vt-head-text' }, [
				el.headline = E('h2', { 'class': 'vt-headline' }),
				el.subline = E('p', { 'class': 'vt-subline' })
			]),
			el.live = E('div', { 'class': 'vt-livepill', 'role': 'status', 'aria-live': 'off' }, [
				E('span', { 'class': 'vt-live-beat' }),
				el.liveText = E('span', { 'class': 'vt-live-text' })
			]),
			el.layoutBtn = E('button', { 'type': 'button', 'class': 'vt-btn vt-btn-ghost vt-layout-btn', 'aria-pressed': 'false',
				'title': _('Customize the dashboard'), 'click': L.bind(function() { this.setEditing(!this.editing, this.viewFailed); }, this) }, [
				icon('layout'), E('span', {}, [ _('Customize') ])
			])
		]);
	},

	/* the device and its clients; the firmware is in the System tile */
	paintHead: function() {
		/* this device's own: a paired access point's stations are on its branch */
		var s = this.st.summary, clients = this.m.clients.filter(function(c) { return !c.ap && !c.peer; }).length;
		this.el.orb.className = 'vt-orb vt-orb-' + s.level;
		/* the Vantage theme's refresh dot pulses fast in the same colour
		   while something needs attention (vantage.css), and its tab
		   title says how many things do (menu-vantage.js alertMark) */
		var needs = s.level === 'warn' || s.level === 'err';
		document.documentElement.setAttribute('data-vt-alert', needs ? s.level : '');
		document.documentElement.setAttribute('data-vt-alert-count', needs && s.count > 0 ? String(s.count) : '');
		var headline = s.headline;
		if (!needs && this.m.clientsPartial) headline = _('Client list incomplete');
		else if (!needs && this.m.accessPoints && this.m.accessPoints.length) headline = _('This device looks healthy');
		txt(this.el.headline, headline);
		txt(this.el.subline, this.identity(this.m.device).concat(
			this.m.clientsPartial ? [ _('Some devices may be missing') ] :
			this.m.wired ? [] : [ clients === 1 ? _('1 local Wi-Fi client') : _('%d local Wi-Fi clients').format(clients) ]).join('  ·  '));
	},

	/* model and hostname, or the one of them that holds the other
	   ("Example AX3000", "example-ax3000"), compared in lower case on
	   letters and digits only */
	identity: function(d) {
		/* letters and digits of any script, as the theme's host chip compares them */
		var key = function(v) { return String(v || '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ''); };
		var a = key(d.model), b = key(d.hostname);
		if (a && b && a.indexOf(b) >= 0) return [ d.model ];
		if (a && b && b.indexOf(a) >= 0) return [ d.hostname ];
		return [ d.model, d.hostname ].filter(Boolean);
	},

	paintLive: function() {
		if (!this.el || !this.el.live) return;
		var st = this.st, state, label;
		/* LuCI's own refresh can be paused (its indicator in the header) */
		var stopped = typeof poll.active === 'function' && !poll.active();
		if (st.paused || document.hidden || stopped) { state = 'paused'; label = stopped && !document.hidden ? _('Paused') : _('Paused while hidden'); }
		/* with the age of what is shown: the last poll the device answered */
		else if (st.lastErr) { state = 'err'; label = _('Reconnecting…', 'vantage') + (st.lastOk ? ' · ' + fmt.ago(Date.now() - st.lastOk) : ''); }
		else { state = 'ok'; label = _('Live') + ' · ' + fmt.ago(Date.now() - st.lastOk); }
		this.el.live.className = 'vt-livepill vt-live-' + state;
		/* the Vantage theme's refresh dot pulses fast and amber while this
		   reconnects (vantage.css) */
		document.documentElement.setAttribute('data-vt-live', state);
		/* the Vantage theme's poll indicator already says the page is
		   live, or that its refresh is paused: then this pill shows only
		   when neither */
		this.el.live.hidden = (state === 'ok' || stopped) && vantageTheme();
		this.el.live.setAttribute('title', label);
		txt(this.el.liveText, label);
		this.setMotion(state !== 'paused' && (this.focused !== false || movesUnfocused()) && !lowPower());
	},

	/* Nothing moves while the page is paused or another window has the
	   focus (the numbers still update; with Motion when not in focus on,
	   the focus stops nothing): the status circle's ring and the
	   live beat (app.css, .vt-still), the flow dots stay where they are
	   and the backdrop keeps its last frame. A moving part keeps the
	   browser drawing every frame. */
	setMotion: function(on) {
		if (this.motionOn === on) return;
		this.motionOn = on;
		if (this.el && this.el.root) this.el.root.classList.toggle('vt-still', !on);
		if (this.backdrop) this.backdrop.pause(!on);
		this.syncDots();
		/* the clock stops (or starts) with what it moves: the backdrop, stepped dots */
		this.kickMotion();
	},

	/* ----------------------------------------------------- motion clock */

	/* is there anything for the clock to move? */
	motionBusy: function() {
		var c = this.clock, map = this.wireMap || {};
		if (!c || !this.motionOn) return false;
		if (this.backdrop && this.backdrop.wants()) return true;
		return STEP_DOTS && Object.keys(map).some(function(k) { return map[k].steps.length > 0; });
	},

	/* start the clock when it has work and is not running; it stops by
	   itself when the work is gone */
	kickMotion: function() {
		var self = this, c = this.clock;
		if (!c || c.raf || c.timer || !this.motionBusy()) return;
		c.last = 0;
		c.raf = window.requestAnimationFrame(function(t) { self.tickMotion(t); });
	},

	tickMotion: function(t) {
		var self = this, c = this.clock;
		c.raf = 0;
		if (!this.motionBusy()) { c.last = 0; return; }
		/* the first tick after a rest, or a frame the browser held back
		   (a hidden tab), moves nothing far */
		var dt = c.last ? Math.min(t - c.last, 4 * MOTION_MS) : 0;
		c.last = t;
		this.stepMotion(dt, t);
		var period = this.backdrop && this.backdrop.wants() ? this.backdrop.period() : MOTION_MS;
		/* the wait ends a little early, the browser's next frame is the one */
		c.timer = window.setTimeout(function() {
			c.timer = 0;
			if (!c.raf) c.raf = window.requestAnimationFrame(function(t) { self.tickMotion(t); });
		}, Math.max(0, period - 12));
	},

	/* dt ms on: the dots at their wires' speeds (STEP_DOTS), the
	   backdrop's frame; then the theme's clock (vantage:tick) */
	stepMotion: function(dt, t) {
		var map = this.wireMap || {};
		if (STEP_DOTS) Object.keys(map).forEach(function(k) {
			var g = map[k], rate = wires.rate(g.speed);
			g.steps.forEach(function(x) { stepAnim(x, dt * rate); });
		});
		if (this.backdrop) this.backdrop.frame(t);
		var ev = null;
		try { ev = new CustomEvent(MOTION_EVENT, { detail: { dt: dt, t: t } }); } catch (e) { ev = null; }
		if (ev && typeof window.dispatchEvent === 'function') window.dispatchEvent(ev);
	},

	/* ----------------------------------------------------------- health */

	/* The health cards: each check with its own icon, tinted only when it
	   needs attention, its value and reason, and a small picture of the
	   last minutes or of how full it is. A change of shape (which checks,
	   a level, where one leads) rebuilds them; otherwise the text and the
	   pictures update in place, so a focused card keeps its focus. */
	paintHealth: function() {
		var self = this, checks = this.st.health;
		var shape = JSON.stringify(checks.map(function(c) { return [ c.id, c.level, !!(c.client || c.list), c.page ]; }));
		if (shape !== this.healthShape) {
			this.healthShape = shape;
			this.healthCells = checks.map(function(c) {
				var cell = {
					title: E('span', { 'class': 'vt-chip-title' }),
					value: E('span', { 'class': 'vt-chip-value vt-tn' }),
					reason: E('span', { 'class': 'vt-chip-reason' }),
					viz: E('span', { 'class': 'vt-chip-viz', 'aria-hidden': 'true' })
				};
				var body = [
					E('span', { 'class': 'vt-chip-ico' }, [ icon(CHECK_ICONS[c.id] || 'info') ]),
					/* the level in words too, for screen readers (the card says it in colour) */
					E('span', { 'class': 'vt-chip-main' }, [ E('span', { 'class': 'vt-chip-top' }, [
						c.level === 'err' || c.level === 'warn' ? E('span', { 'class': 'vt-sr' }, [ c.level === 'err' ? _('Error') : _('Warning') ]) : '',
						cell.title, cell.value ]), cell.reason, cell.viz ])
				];
				if (c.client || c.list)
					cell.el = E('button', { 'type': 'button', 'class': 'vt-chip vt-chip-' + c.level + ' vt-chip-k-' + c.id,
						'click': function() { self.openCheck(cell.check); } }, body);
				else {
					/* without its page (no block-mount), a check links to the status overview */
					var to = hasPage(c.page) ? c.page : [ 'admin', 'status', 'overview' ];
					cell.el = E('a', { 'class': 'vt-chip vt-chip-' + c.level + ' vt-chip-k-' + c.id, 'href': L.url.apply(L, to) }, body);
				}
				return cell;
			});
			dom.content(this.el.health, this.healthCells.map(function(cell) { return cell.el; }));
		}
		this.healthCells.forEach(function(cell, i) {
			var c = checks[i];
			cell.check = c;
			txt(cell.title, c.title);
			txt(cell.value, c.value);
			/* the reason in its " · " parts: a part that does not fit goes
			   whole to the next line, without its dot (app.css), so "1 Gbit/s
			   link" never breaks after its "/" or inside a word (#122) */
			var reason = c.reason == null ? '' : String(c.reason);
			if (cell.reasonText !== reason) {
				cell.reasonText = reason;
				dom.content(cell.reason, reason === '' ? [] : E('span', { 'class': 'vt-parts' },
					reason.split(' · ').map(function(p) { return E('span', { 'class': 'vt-part' }, [ p ]); })));
			}
			setTitle(cell.el, c.detail || c.reason);
			patch(cell.viz, self.checkPicture(c));
		});
	},

	/* the small picture under a health card: the last five minutes for
	   what moves (uplink traffic, CPU), how full for what fills (memory,
	   storage), each radio's airtime, and how the clients' signals spread */
	checkPicture: function(c) {
		var st = this.st, d = (this.m && this.m.device) || {};
		switch (c.id) {
		/* the download (the card says the upload) and CPU as an area along
		   the card's bottom edge; CPU scaled to at least 20 % so a quiet
		   device still shows its shape */
		case 'uplink':
			return [ sparkline((this.m && this.m.uplink && st.hist.net[lineKey(this.m.uplink)]) || [], [ 1 ], 0, 'vt-spark-up', { min: 1000, quiet: true, bare: true }) ];
		case 'cpu':
			return [ sparkline(st.hist.cpu || [], [ 1 ], 0, 'vt-spark-cpu', { min: 20, quiet: true, bare: true }) ];
		case 'memory':
			/* in use, then the reclaimable cache (part of what is available), as in the System tile */
			if (!d.memory || !d.memory.segments) return [];
			return [ E('span', { 'class': 'vt-chip-bar vt-chip-mem' + (c.level === 'ok' ? '' : ' vt-chip-mem-' + c.level) }, d.memory.segments.filter(function(g) { return g.key !== 'free'; }).map(function(g) {
				var x = E('span', { 'class': 'vt-chip-mem-' + g.key });
				setW(x, g.pct);
				return x;
			})) ];
		case 'storage':
			return (d.storage || [])[0] ? [ fillBar(d.storage[0].usedPct, c.level) ] : [];
		case 'radios':
			return this.radioPicture();
		case 'signal':
			return this.signalPicture();
		}
		return [];
	},

	/* each radio's airtime (how busy its channel is) as a short bar under
	   its band; nothing where the driver doesn't report airtime */
	radioPicture: function() {
		var radios = ((this.m && this.m.radios) || []).filter(function(r) { return !r.disabled && r.airtime != null; });
		if (!radios.length) return this.bandPicture();
		/* two radios on one band: each by its channel too */
		var perBand = {};
		radios.forEach(function(r) { perBand[r.band] = (perBand[r.band] || 0) + 1; });
		return [ E('span', { 'class': 'vt-chip-radios' }, radios.map(function(r) {
			var name = (r.bandLabel || r.id) + (perBand[r.band] > 1 && r.channel ? ' · ' + r.channel : '');
			return E('span', { 'class': 'vt-chip-radio vt-band-' + (r.band || 'x') }, [
				E('span', { 'class': 'vt-chip-radio-top' }, [ E('span', {}, [ name ]), E('b', { 'class': 'vt-tn' }, [ fmt.pct(r.airtime) ]) ]),
				/* in its band's colour; the figure says how busy */
				fillBar(r.airtime, 'ok')
			]);
		})) ];
	},

	/* without airtime: the Wi-Fi clients by band along the card's bottom
	   edge, in the bands' colours (as the other cards' lines) */
	bandPicture: function() {
		/* this device's clients: a paired access point's are on its branch,
		   and a mesh peer is no client */
		var clients = ((this.m && this.m.clients) || []).filter(function(c) { return !c.ap && !c.peer; }), by = {};
		clients.forEach(function(c) { if (c.band) by[c.band] = (by[c.band] || 0) + 1; });
		var bands = Object.keys(by).sort();
		if (!bands.length) return [];
		return [ E('span', { 'class': 'vt-chip-dist vt-chip-bands' }, bands.map(function(b) {
			var x = E('span', { 'class': 'vt-chip-band vt-band-' + b });
			setW(x, by[b] / clients.length * 100);
			return x;
		})) ];
	},

	/* the clients by signal class (wifi.signal), weakest on the right */
	signalPicture: function() {
		/* this device's clients only, as bandPicture's */
		var clients = ((this.m && this.m.clients) || []).filter(function(c) { return c.signal != null && !c.ap; });
		if (!clients.length) return [];
		var by = { 4: 0, 3: 0, 2: 0, 1: 0 };
		clients.forEach(function(c) { var b = wifi.signal(c.signal).bars; if (by[b] != null) by[b]++; });
		return [ E('span', { 'class': 'vt-chip-dist' }, [ 4, 3, 2, 1 ].filter(function(b) { return by[b]; }).map(function(b) {
			var s = E('span', { 'class': 'vt-dist-' + b });
			setW(s, by[b] / clients.length * 100);
			return s;
		})) ];
	},

	/* a wired host Top talkers may rank: downstream of this device, as
	   on the path (wiredPorts; the gateway and whoever else is on a
	   line's port carry the line's traffic, not their own), or a paired
	   access point's, heard here or not (theirs: the port that counts
	   it is that access point's, no line's of this device). Not a
	   paired access point itself: its clients are ranked as their own,
	   and the traffic on its port is theirs */
	talkHost: function(c, m) {
		return !this.pairedAp(c, m) && !c.gateway && (!!c.ap || !!this.theirs(c) || !this.linePort(c.port, m));
	},

	/* Top talkers: the clients of this device and of its paired access
	   points alike (#204), each by the rate the Clients list shows for
	   it: a station's, and a wired host's where it has a port to itself
	   (ownRate). Not a paired access point that is a station here: what
	   it moves is its clients' */
	talkers: function(m) {
		var self = this, rates = Object.create(null);
		var hosts = (m.wiredHosts || []).filter(function(c) {
			var r = self.talkHost(c, m) ? self.ownRate(c) : null;
			if (r) rates[c.mac] = r;
			return !!r;
		});
		var stations = (m.clients || []).filter(function(c) { return !self.pairedAp(c, m); });
		return insight.topTalkers(stations, this.st.staRates, TALKERS_MAX, hosts, rates);
	},

	/* a health check about clients: several open their list, unless the
	   layout hides the Clients tile; one (or a hidden list) its details */
	openCheck: function(c) {
		var tile = this.el.clients;
		if (c.list && tile && tile.getClientRects().length) this.showClients(c.list);
		else if (c.client) this.openDrawer('client', c.client);
	},

	/* ----------------------------------------------------------- system */

	buildSystem: function() {
		var el = this.el;
		el.sysUptime = E('span', { 'class': 'vt-hint vt-tn' });
		el.cpuVal = E('span', { 'class': 'vt-big vt-tn' });
		el.cpuCores = E('div', { 'class': 'vt-cores' });
		el.cpuSpark = E('div', { 'class': 'vt-spark-slot' });
		el.cpuLoad = E('span', { 'class': 'vt-hint vt-tn', 'title': _('Load average over 1, 5 and 15 minutes') });
		el.cpuTemp = E('span', { 'class': 'vt-hint vt-tn' });
		el.memHead = E('div', { 'class': 'vt-mem-head' });
		el.memBar = E('div', { 'class': 'vt-seg', 'role': 'img' });
		el.memLegend = E('div', { 'class': 'vt-legend' });
		el.swap = E('div', { 'class': 'vt-swap' });
		el.storage = E('div', { 'class': 'vt-storage' });
		el.fw = E('div', { 'class': 'vt-fw' });
		return this.foldable('sys', E('section', { 'class': 'vt-tile vt-sys', 'aria-label': _('System') }, [
			tileHead('cpu', _('System'), [ el.sysUptime, this.foldButton('sys', _('Show or hide system details')) ]),
			E('div', { 'class': 'vt-sys-cpu' }, [
				E('div', { 'class': 'vt-sys-cpu-l' }, [
					E('span', { 'class': 'vt-label' }, [ _('CPU', 'vantage') ]),
					el.cpuVal,
					el.cpuLoad,
					el.cpuTemp
				]),
				E('div', { 'class': 'vt-sys-cpu-r' }, [
					E('div', { 'class': 'vt-spark-box' }, [ el.cpuSpark, E('span', { 'class': 'vt-cap' }, [ _('last 5 min') ]) ]),
					E('div', { 'class': 'vt-cores-box', 'title': _('Busy share of each CPU core') }, [ el.cpuCores, E('span', { 'class': 'vt-cap' }, [ _('per core') ]) ])
				])
			]),
			E('div', { 'class': 'vt-sys-mem' }, [
				E('span', { 'class': 'vt-label' }, [ _('Memory') ]),
				el.memHead, el.memBar, el.memLegend, el.swap
			]),
			E('div', { 'class': 'vt-sys-store' }, [ E('span', { 'class': 'vt-label' }, [ _('Storage') ]), el.storage ]),
			el.fw
		]));
	},

	paintSystem: function() {
		var el = this.el, d = this.m.device, cpu = this.cpuShown();
		txt(el.sysUptime, d.uptime != null ? _('Up %s').format(fmt.duration(d.uptime)) : '');
		txt(el.cpuVal, cpu ? Math.round(cpu.pct) + '%' : fmt.DASH);
		el.cpuVal.className = 'vt-big vt-tn' + (cpu && cpu.pct >= 90 ? ' vt-t-err' : cpu && cpu.pct >= 70 ? ' vt-t-warn' : '');
		txt(el.cpuLoad, _('Load avg %s').format(d.load.map(fmt.load).join(' · ')));
		/* the hottest sensor; each one in the tooltip */
		var temps = this.st.temps || [];
		el.cpuTemp.hidden = !temps.length;
		txt(el.cpuTemp, temps.length ? _('Temperature %s').format(fmt.celsius(temps[0].celsius)) : '');
		setTitle(el.cpuTemp, temps.map(function(t) { return t.name + ' ' + fmt.celsius(t.celsius); }).join('\n'));
		patch(el.cpuSpark, [ sparkline(this.st.hist.cpu, [ 1 ], 100, 'vt-spark-cpu', { scale: function() { return '100%'; } }) ]);
		patch(el.cpuCores, (cpu ? cpu.cores : []).map(function(p, i) {
			var fill = E('span', { 'class': 'vt-core-fill' });
			fill.style.height = Math.max(4, Math.min(100, p || 0)).toFixed(1) + '%';
			return E('span', { 'class': 'vt-core', 'title': _('Core %d: %s').format(i, fmt.pct(p)) }, [ fill ]);
		}));

		/* memory: one bar, three named segments */
		var mem = d.memory;
		el.memBar.hidden = !mem;
		if (mem) {
			patch(el.memHead, [
				E('span', { 'class': 'vt-mem-avail vt-tn' }, [ _('%s available', 'vantage').format(fmt.pct(mem.availPct)) ]),
				E('span', { 'class': 'vt-mem-of vt-tn' }, [ _('%s of %s').format(fmt.bytes(mem.available), fmt.bytes(mem.total)) ])
			]);
			if (!el.memSegs) {
				el.memSegs = mem.segments.map(function(s) { var x = E('span', { 'class': 'vt-seg-part vt-seg-' + s.key }); el.memBar.appendChild(x); return x; });
			}
			/* animate a visible change only (app.css): a width transition
			   lays out every frame for most of a second */
			var was = el.memPct || [];
			el.memBar.classList.toggle('vt-seg-move', mem.segments.some(function(s, i) { return was[i] != null && Math.abs(s.pct - was[i]) >= 2; }));
			el.memPct = mem.segments.map(function(s) { return s.pct; });
			mem.segments.forEach(function(s, i) { setW(el.memSegs[i], s.pct); setTitle(el.memSegs[i], s.label + ': ' + fmt.bytes(s.bytes)); });
			el.memBar.setAttribute('aria-label', mem.segments.map(function(s) { return s.label + ' ' + fmt.bytes(s.bytes); }).join(', '));
			patch(el.memLegend, mem.segments.map(function(s) {
				return E('span', { 'class': 'vt-legend-item' }, [ E('span', { 'class': 'vt-key vt-seg-' + s.key }), E('span', {}, [ s.label ]), E('b', { 'class': 'vt-tn' }, [ fmt.bytes(s.bytes) ]) ]);
			}));
		}
		else {
			/* nothing left of the last reading, so the next one starts afresh */
			patch(el.memHead, [ E('span', { 'class': 'vt-muted' }, [ _('Not reported') ]) ]);
			dom.content(el.memBar, []);
			el.memBar.removeAttribute('aria-label');
			el.memSegs = null;
			el.memPct = null;
			patch(el.memLegend, []);
		}
		if (d.swap) {
			var sb = E('span', { 'class': 'vt-thin-fill' });
			setW(sb, d.swap.usedPct);
			patch(el.swap, [ E('span', { 'class': 'vt-swap-label' }, [ _('Swap', 'vantage') ]), E('span', { 'class': 'vt-thin' }, [ sb ]),
				E('span', { 'class': 'vt-tn vt-hint' }, [ _('%s of %s').format(fmt.bytes(d.swap.used), fmt.bytes(d.swap.total)) ]) ]);
		}
		else patch(el.swap, []);

		patch(el.storage, d.storage.map(function(s) {
			var f = E('span', { 'class': 'vt-bar-fill' + (s.usedPct >= 95 ? ' vt-bg-err' : s.usedPct >= 85 ? ' vt-bg-warn' : '') });
			setW(f, Math.max(s.usedPct, 0.8));
			return E('div', { 'class': 'vt-mount' }, [
				E('div', { 'class': 'vt-mount-top' }, [ E('span', {}, [ s.label ]), E('span', { 'class': 'vt-tn vt-hint' }, [ _('%s used of %s').format(fmt.bytes(s.used), fmt.bytes(s.total)) ]) ]),
				E('div', { 'class': 'vt-bar' }, [ f ])
			]);
		}));
		patch(el.fw, [
			E('span', {}, [ d.firmware || '' ]),
			d.kernel ? E('span', { 'class': 'vt-hint' }, [ _('Kernel %s').format(d.kernel) ]) : '',
			E('span', { 'class': 'vt-hint' }, [ 'Vantage ' + VERSION ])
		]);
	},

	/* ----------------------------------------------------------- radios */

	buildRadios: function() {
		var el = this.el;
		el.radioCount = E('span', { 'class': 'vt-hint vt-tn' });
		el.radioSum = E('div', { 'class': 'vt-radio-sum vt-fold-keep' });
		el.radioList = E('div', { 'class': 'vt-radio-list' });
		el.radios = E('section', { 'class': 'vt-radios', 'aria-label': _('Radios') }, [
			E('header', { 'class': 'vt-tile-head vt-sec-head' }, [
				E('h3', { 'class': 'vt-tile-title' }, [ icon('radio'), E('span', {}, [ _('Radios') ]) ]),
				E('div', { 'class': 'vt-tile-extra' }, [ el.radioCount, this.foldButton('radios', _('Show or hide the radio details')) ])
			]),
			el.radioSum,
			el.radioList
		]);
		return this.foldable('radios', el.radios);
	},

	paintRadios: function() {
		var self = this, m = this.m, st = this.st;
		txt(this.el.radioCount, m.radios.length === 1 ? _('1 radio') : _('%d radios').format(m.radios.length));
		/* condensed rows, shown when the section is folded on a phone */
		dom.content(this.el.radioSum, m.radios.map(function(r) {
			var rr = st.radioRates[r.id];
			return E('button', { 'type': 'button', 'class': 'vt-rsum', 'click': function() { self.openDrawer('radio', r.id); } }, [
				E('span', { 'class': 'vt-status vt-status-' + (r.disabled ? 'off' : r.up ? 'ok' : 'err'), 'aria-hidden': 'true' }),
				bandBadge(r.band),
				E('span', { 'class': 'vt-rsum-main vt-tn' }, [ r.channel ? (r.width ? _('Ch %d · %d MHz').format(r.channel, r.width) : _('Ch %d').format(r.channel)) : fmt.DASH ]),
				E('span', { 'class': 'vt-rsum-sub vt-tn' }, [ r.clients === 1 ? _('1 client') : _('%d clients').format(r.clients) ]),
				E('span', { 'class': 'vt-rsum-rate vt-tn' }, [ r.disabled ? _('Disabled') : !r.up ? _('Down', 'vantage') : rr ? '↓ ' + fmt.bits(rr.tx) : fmt.DASH ]),
				icon('chevron', 'vt-ico-sm')
			]);
		}));
		if (!m.radios.length) {
			dom.content(this.el.radioList, [ E('div', { 'class': 'vt-tile vt-empty' }, [ icon('radio'), E('p', {}, [ _('No wireless radios are reported by this device.') ]) ]) ]);
			return;
		}
		patch(this.el.radioList, m.radios.map(function(r) {
			var rr = st.radioRates[r.id], ins = st.radioInsights[r.id] || { notes: [] };
			var sp = r.spectrum, spec = '';
			if (sp) {
				spec = E('div', { 'class': 'vt-spectrum', 'title': _('%d–%d MHz of the %d–%d MHz band').format(sp.lo, sp.hi, sp.bandLo, sp.bandHi) });
				var blk = E('span', { 'class': 'vt-spectrum-blk' });
				blk.style.left = (sp.from * 100).toFixed(2) + '%';
				blk.style.width = Math.max(1.2, (sp.to - sp.from) * 100).toFixed(2) + '%';
				spec.appendChild(blk);
				spec.appendChild(E('span', { 'class': 'vt-spectrum-lo vt-tn' }, [ String(sp.bandLo) ]));
				spec.appendChild(E('span', { 'class': 'vt-spectrum-hi vt-tn' }, [ _('%s MHz').format(sp.bandHi) ]));
			}
			var hist = st.hist.net[r.id] || [];
			var clients = m.clients.filter(function(c) { return c.radio === r.id && !c.peer; });
			return E('article', { 'class': 'vt-tile vt-radio vt-radio-' + (r.band || 'x') + (r.up ? '' : ' vt-radio-off'), 'data-radio': r.id }, [
				E('header', { 'class': 'vt-radio-head' }, [
					bandBadge(r.band),
					E('span', { 'class': 'vt-radio-name' }, [ r.gen || r.id ]),
					E('span', { 'class': 'vt-status vt-status-' + (r.disabled ? 'off' : r.up ? 'ok' : 'err') }, [ r.disabled ? _('Disabled') : r.up ? _('Up', 'vantage') : _('Down', 'vantage') ]),
					E('button', { 'type': 'button', 'class': 'vt-icon-action', 'title': _('Radio details'), 'aria-label': _('Radio details'),
						'click': function() { self.openDrawer('radio', r.id); } }, [ icon('chevron') ])
				]),
				E('div', { 'class': 'vt-radio-chan' }, [
					E('span', { 'class': 'vt-big vt-tn' }, [ r.channel ? _('Ch %d').format(r.channel) : fmt.DASH ]),
					E('span', { 'class': 'vt-radio-width vt-tn' }, [ r.width ? _('%s MHz').format(r.width) : '', r.auto ? ' · ' + _('auto') : '' ])
				]),
				spec,
				/* noise and airtime only where the driver reports them */
				E('dl', { 'class': 'vt-stats' }, [
					kv(_('Clients'), E('span', { 'class': 'vt-tn' }, [ String(r.clients) ])),
					kv(_('Tx power'), E('span', { 'class': 'vt-tn' }, [ r.txpower != null ? _('%s dBm').format(r.txpower) : fmt.DASH ])),
					r.noise != null ? kv(_('Noise'), E('span', { 'class': 'vt-tn' }, [ fmt.dbm(r.noise) ])) : '',
					r.airtime != null ? kv(_('Airtime'), E('span', { 'class': 'vt-tn' }, [ fmt.pct(r.airtime) ])) : ''
				]),
				E('div', { 'class': 'vt-radio-live' }, [
					rateLine(rr ? rr.tx : null, rr ? rr.rx : null),
					sparkline(hist, [ 2, 1 ], 0, 'vt-spark-' + (r.band || 'x'), { min: 1000, scale: bitsLabel, ceil: rateCeil })
				]),
				E('ul', { 'class': 'vt-notes' }, ins.notes.map(function(n) {
					return E('li', { 'class': 'vt-note vt-note-' + n.level }, [ icon(n.level === 'warn' ? 'warn' : n.level === 'err' ? 'err' : 'info', 'vt-ico-sm'), E('span', {}, [ n.text ]) ]);
				})),
				E('footer', { 'class': 'vt-radio-foot' }, [
					E('span', { 'class': 'vt-avs' }, clients.slice(0, 6).map(function(c) { return avatar(c, true); })),
					pageLink(insight.PAGES.wireless, _('Radio settings'))
				])
			]);
		}));
	},

	/* a wired host's traffic: its port's, when it has the port to itself
	   (not where the port's counters hold other networks' traffic: mixed) */
	portRate: function(c) {
		/* behind a paired access point: its port's, as it reports it */
		if (c.ap) return c.ap.rate || null;
		return c.shared || c.mixed ? null : this.st.devRates[c.port] || null;
	},

	/* the paired access point that counts a wired host: it has the host
	   alone on a port of its own, while the host's port here holds
	   others' traffic too (shared, or mixed). Else null */
	theirs: function(c) {
		return (c.shared || c.mixed) && c.behind && c.behind.rate ? c.behind : null;
	},

	/* a wired host's traffic as a port to itself counts it: portRate's,
	   or the rate a paired access point reports for it (theirs). What
	   Top talkers ranks a wired host by */
	ownRate: function(c) {
		var b = this.theirs(c);
		return b ? b.rate : this.portRate(c);
	},

	/* what the Clients list shows for a wired host: ownRate's, else, for
	   one sharing its port, the rate through this router (trafficRate;
	   null without luci-app-vantage-traffic), which Top talkers does not
	   rank by */
	listRate: function(c) {
		return c.shared && !this.theirs(c) ? this.trafficRate(c) : this.ownRate(c);
	},

	/* luci-app-vantage-traffic's answer for a poll (takeTraffic; undefined:
	   none came; null: a failed call): the rates between its last two reads,
	   by MAC, in st.trafficRates, and the answer in st.traffic. They stand
	   while answers come (st.trafficSeen) at least every two slow polls
	   and a new read (st.trafficNew, its at in st.trafficAt) at least
	   every twice its every or twice the slow poll, whichever is longer:
	   the plugin answers its last read while one runs or within its
	   every, but no longer than that. Else none, whatever the poll (no
	   call made: the plugin not there is asked a minute later), until two
	   new reads: no rate rather than an old one shown as current, nor
	   one taken over the gap */
	noteTraffic: function(reply) {
		var st = this.st, now = Date.now(), slowMs = lowPower() ? LOW_SLOW_MS : POLL_S * 1000;
		var t = reply === undefined ? null : model.trafficHosts(reply);
		/* first by the times before this answer: one after a gap (a hidden
		   tab, a poll that ran late) finds the last out of date and is a base,
		   not a rate over the gap */
		if (st.traffic && !(now - st.trafficSeen <= 2 * slowMs && now - st.trafficNew <= 2 * Math.max(st.traffic.every, slowMs)))
			st.traffic = st.trafficRates = st.trafficPrev = null;
		if (t) {
			st.trafficSeen = now;
			/* a read the plugin already gave: its rates stand, a while */
			if (t.at !== st.trafficAt) {
				var r = model.rates(st.trafficPrev, t.counters, t.at);
				st.trafficPrev = r.next;
				st.trafficRates = r.rates;
				st.trafficAt = t.at;
				st.trafficNew = now;
			}
			st.traffic = t;
		}
	},

	/* a wired host's rate as this router's connection tracking counts it:
	   only for one that shares its port (a port to itself counts all of
	   its traffic, also with the devices beside it) and whose traffic this
	   device routes: not the gateway, nor a host on a line's port or on a
	   line's own network (a dumb access point's hosts reach the gateway
	   past it, bridged, uncounted). null otherwise and without the package */
	trafficRate: function(c) {
		var t = this.st && this.st.trafficRates;
		return t && this.trafficApplies(c) ? t[c.mac] || null : null;
	},

	trafficApplies: function(c) {
		var m = this.m;
		if (!c.shared || this.theirs(c) || c.ap || c.gateway || this.linePort(c.port, m)) return false;
		var onLine = ((m && m.uplinks) || []).some(function(x) {
			var l3 = x && x.l3dev;
			return !!l3 && !!c.bridge && (c.bridge === l3 || (c.vlan != null && c.bridge + '.' + c.vlan === l3));
		});
		return !onLine;
	},

	/* what may make the rate through this router too low: lines for a
	   host's details */
	trafficNotes: function() {
		var t = this.st.traffic, out = [];
		if (!t) return out;
		if (t.partial) out.push(_('From part of the connection table: reading all of it took too long'));
		if (t.hw) out.push(fmt.N_(t.hw, '%d connection offloaded to hardware may be missing', '%d connections offloaded to hardware may be missing').format(t.hw));
		if (t.zeroed) out.push(_('Another program resets the connection counters (nlbwmon?): too low'));
		return out;
	},

	/* where the rate through this router comes from, and how often the
	   plugin reads its table */
	trafficEvery: function() {
		var t = this.st.traffic;
		return _('Through this router, from its connection tracking (read every %d s)').format(Math.max(1, Math.round((t ? t.every : 5000) / 1000)));
	},

	/* how many are on a network's interface: a mesh interface's are the
	   mesh's other nodes, no clients */
	ssidCount: function(s) {
		return s.mode === 'mesh' ? fmt.N_(s.clients, '%s peer', '%s peers').format(fmt.count(s.clients))
			: s.clients === 1 ? _('1 client') : _('%d clients').format(s.clients);
	},

	/* ----------------------------------------------------- top talkers */

	buildTalkers: function() {
		this.el.talkers = E('div', { 'class': 'vt-talkers' });
		return E('section', { 'class': 'vt-tile vt-talk', 'aria-label': _('Top talkers', 'vantage') }, [
			tileHead('pulse', _('Top talkers', 'vantage')),
			this.el.talkers
		]);
	},

	/* always TALKERS rows tall: unused rows stay as hidden slots, so the
	   tile keeps its height as talkers come and go; the rows after them
	   take none (app.css) */
	paintTalkers: function() {
		var self = this, m = this.m, t = this.st.talkers || [];
		this.moreTalkers = [];
		var byMac = {}, hostBy = {}, slots = [];
		m.clients.forEach(function(c) { byMac[c.mac] = c; });
		(m.wiredHosts || []).forEach(function(c) { hostBy[c.mac] = c; });
		for (var k = t.length; k < TALKERS; k++)
			slots.push(E('div', { 'class': 'vt-talk-row vt-talk-slot', 'aria-hidden': 'true' }, [
				E('span', { 'class': 'vt-talk-rank vt-tn' }, [ ' ' ]),
				avatar({}, true),
				E('span', { 'class': 'vt-talk-main' }, [
					E('span', { 'class': 'vt-talk-top' }, [ E('span', { 'class': 'vt-talk-name' }, [ ' ' ]) ]),
					E('span', { 'class': 'vt-talk-bar' }),
					E('span', { 'class': 'vt-talk-sub vt-tn' }, [ E('b', {}, [ ' ' ]), E('span', { 'class': 'vt-talk-share' }, [ ' ' ]) ])
				])
			]));
		if (!t.length) {
			/* who may be ranked (talkers): a station but a paired access
			   point itself, whose busy link is its clients' traffic.
			   "Nobody is moving data" is said of rates that were measured
			   (all of them zero, or there would be a row): a station's
			   (staRates: none before its second sample, nor where its
			   counters cannot be read, here or on its access point), a
			   wired host's own (ownRate) */
			var stations = m.clients.filter(function(c) { return !self.pairedAp(c); });
			var hosts = (m.wiredHosts || []).filter(function(c) { return self.talkHost(c); });
			var measured = stations.some(function(c) { return !!self.st.staRates[c.mac]; }) || hosts.some(function(c) { return !!self.ownRate(c); });
			/* wired hosts that all share their ports here are connected,
			   and none of them can be measured. Not one a paired access
			   point lists: its report has no rate for a host that shares
			   its port there, and none before its second counter sample;
			   which it is, the report does not say */
			var shared = !stations.length && hosts.every(function(c) { return !c.ap && (c.shared || c.mixed) && !c.behind; });
			dom.content(this.el.talkers, [ E('p', { 'class': 'vt-empty-inline' }, [ measured ? _('Nobody is moving data right now.')
				: !stations.length && !hosts.length ? _('No clients connected.')
				: shared ? _('No device has a port to itself; traffic on a shared port is not counted per device.')
				: _('No traffic rates for the connected devices right now.') ]) ].concat(slots));
			return;
		}
		var rows = t.map(function(x, i) {
			var c = (x.wired ? hostBy : byMac)[x.mac] || { mac: x.mac, name: x.name, icon: 'device' };
			/* a paired access point's client says whose */
			var at = c.ap || (x.wired && self.theirs(c)) || null;
			var fill = E('span', { 'class': 'vt-talk-fill' });
			setW(fill, x.share * 100);
			/* built anew by every poll: data-mac says whose row it is (closeDrawer, and the focus below) */
			return E('button', { 'type': 'button', 'class': 'vt-talk-row', 'data-mac': x.mac, 'click': function() { self.openDrawer('client', x.mac); } }, [
				E('span', { 'class': 'vt-talk-rank vt-tn' }, [ String(i + 1) ]),
				avatar(c, true),
				E('span', { 'class': 'vt-talk-main' }, [
					E('span', { 'class': 'vt-talk-top' }, [ E('span', { 'class': 'vt-talk-name', 'title': c.name }, [ c.name ]),
						at ? E('span', { 'class': 'vt-talk-via' }, [ _('via %s').format(at.name) ]) : '' ]),
					E('span', { 'class': 'vt-talk-bar' }, [ fill ]),
					E('span', { 'class': 'vt-talk-sub vt-tn', 'title': _('To device %s, from device %s').format(fmt.bits(x.down), fmt.bits(x.up)) }, [
						E('b', {}, [ fmt.bits(x.total) ]), E('span', { 'class': 'vt-talk-share' }, [ fmt.pct(x.pct) ]), fmt.rates(x.down, x.up) ])
				])
			]);
		});
		this.moreTalkers = rows.slice(TALKERS);
		/* keep the last fitted count until the frame re-measures, so nothing
		   flashes past the tile's bottom between paint and layout */
		var shown = this.talkShown || 0;
		this.moreTalkers.forEach(function(r, i) { r.hidden = i >= shown; });
		/* a device's row that has the focus keeps it, as in the details (paintDrawer) */
		var at = document.activeElement, mac = at && this.el.talkers.contains(at) ? at.getAttribute('data-mac') : null;
		dom.content(this.el.talkers, rows.slice(0, TALKERS).concat(slots, this.moreTalkers.length ? E('div', { 'class': 'vt-talk-more' }, this.moreTalkers) : []));
		this.talkFocus = mac;
		if (mac) rows.forEach(function(r) {
			if (!r.hidden && r.getAttribute('data-mac') === mac) { r.focus({ preventScroll: true }); self.talkFocus = null; }
		});
		if (this.moreTalkers.length) this.scheduleTalkers();
		else { this.talkShown = 0; this.talkFocus = null; }
	},

	/* fit overflow talker rows once after paint's DOM writes so paint() and
	   paintRates() force no mid-paint reflow; detached or without rAF: fit now */
	scheduleTalkers: function() {
		var tile = this.tiles && this.tiles.talk;
		if (!tile || !tile.isConnected || typeof window.requestAnimationFrame !== 'function') {
			this.fitTalkers();
			return;
		}
		if (this.talkRaf || this.layoutRaf) return;
		var self = this;
		this.talkRaf = window.requestAnimationFrame(function() { self.talkRaf = null; self.fitTalkers(); });
	},

	/* of the rows after the first TALKERS, those that end inside the
	   tile: it has room for them where the layout stretched it down to
	   the tile under it (layout.pack) */
	fitTalkers: function() {
		var rows = this.moreTalkers || [], tile = this.tiles && this.tiles.talk;
		if (!rows.length || !tile) { this.talkFocus = null; return; }
		var self = this;
		function hideAll() {
			rows.forEach(function(r) { r.hidden = true; });
			self.talkShown = 0;
			self.talkFocus = null;
		}
		/* detached, hidden or folded: no room to show overflow rows */
		if (tile.isConnected === false || (this.el && this.el.talkers && this.el.talkers.offsetHeight === 0)) { hideAll(); return; }
		rows.forEach(function(r) { r.hidden = false; });
		var cs = window.getComputedStyle(tile);
		var pad = parseFloat(cs.paddingBottom), bdr = parseFloat(cs.borderBottomWidth) || 0;
		if (!(pad >= 0)) { hideAll(); return; }
		var end = tile.getBoundingClientRect().bottom - pad - bdr;
		var over = rows.map(function(r) {
			var b = r.getBoundingClientRect();
			return b.height === 0 || b.bottom > end;
		});
		var shown = 0;
		rows.forEach(function(r, i) { r.hidden = over[i]; if (!over[i]) shown++; });
		this.talkShown = shown;
		if (this.talkFocus) {
			var mac = this.talkFocus, cur = document.activeElement;
			this.talkFocus = null;
			if (!cur || cur === document.body || (this.el && this.el.talkers && this.el.talkers.contains(cur)))
				rows.forEach(function(r) { if (!r.hidden && r.getAttribute('data-mac') === mac) r.focus({ preventScroll: true }); });
		}
	},

	/* ------------------------------------------------------------ SSIDs */

	buildSsids: function() {
		this.el.ssids = E('div', { 'class': 'vt-ssids' });
		return this.foldable('ssids', E('section', { 'class': 'vt-tile vt-ssid-tile', 'aria-label': _('Wireless networks', 'vantage') }, [
			tileHead('wifi', _('Wireless networks', 'vantage'), [ pageLink(insight.PAGES.wireless, _('Edit')), this.foldButton('ssids', _('Show or hide the wireless networks')) ]),
			this.el.ssids
		]));
	},

	paintSsids: function() {
		var self = this, m = this.m, st = this.st;
		var groups = model.groupSsids(m.ssids);
		if (!groups.length) {
			dom.content(this.el.ssids, [ E('p', { 'class': 'vt-empty-inline' }, [ _('No wireless networks configured.', 'vantage') ]) ]);
			return;
		}
		patch(this.el.ssids, groups.map(function(g) {
			var rx = 0, tx = 0, has = false;
			g.ids.forEach(function(id) { var r = st.ssidRates[id]; if (r) { rx += r.rx; tx += r.tx; has = true; } });
			var bands = g.bands.map(function(b) { return bandBadge(b); });
			/* a lock, in amber, only where the security is open or weak */
			var tone = g.security.tone === 'open' ? 'unlock' : g.security.tone === 'weak' ? 'lock' : null;
			return E('button', { 'type': 'button', 'class': 'vt-ssid' + (g.clients ? '' : ' vt-ssid-idle'), 'title': _('Show the clients of %s').format(g.ssid),
				'click': function() { self.filterSsid(g.ssid); } }, [
				E('span', { 'class': 'vt-ssid-main' }, [
					E('span', { 'class': 'vt-ssid-top' }, [ E('span', { 'class': 'vt-ssid-name' }, [ g.ssid || _('(hidden)') ]), g.hidden ? pill(_('Hidden', 'vantage'), 'muted') : '' ]),
					E('span', { 'class': 'vt-ssid-meta' }, bands.concat([ E('span', { 'class': 'vt-sec' + (tone ? ' vt-t-warn' : ''), 'title': g.security.long }, [ tone ? icon(tone, 'vt-ico-sm') : '', g.security.short ]) ]))
				]),
				E('span', { 'class': 'vt-ssid-side' }, [
					E('span', { 'class': 'vt-ssid-n vt-tn' }, [ String(g.clients) ]),
					E('span', { 'class': 'vt-hint vt-tn' }, [ g.clients ? (has ? '↓ ' + fmt.bits(tx) : fmt.DASH) : _('idle') ])
				])
			]);
		}));
	},

	/* -------------------------------------------------------- WireGuard */

	/* a tile only with a tunnel (vantage.layout); its link is LuCI's own
	   status page, for a login that has it in its menu */
	buildWireguard: function() {
		this.el.wg = E('div', { 'class': 'vt-wg' });
		return E('section', { 'class': 'vt-tile vt-wg-tile', 'aria-label': _('WireGuard') }, [
			tileHead('lock', _('WireGuard'), [ pageLink(LUCI_WIREGUARD, _('Status')) ]),
			this.el.wg
		]);
	},

	/* each tunnel with its peers, those with a session first (the
	   model's order), WG_PEERS of them until its "+n more" is opened. The
	   dot is a session now, by the handshake's age, and never a warning:
	   a peer that is away is no fault. ↓ is what this device received
	   from the peer and ↑ what it sent to it, as the tunnel's own
	   counters run and the path shows a tunnel. The peer's key only as
	   the model shortened it */
	paintWireguard: function() {
		var self = this, st = this.st, rates = st.wgRates || {};
		if (!this.m.wg) return;
		if (!st.wg.length) {
			patch(this.el.wg, [ E('p', { 'class': 'vt-empty-inline' }, [ _('No WireGuard tunnel is reported right now.') ]) ]);
			return;
		}
		function when(p) {
			if (p.state === 'never' || p.age == null) return _('No handshake yet');
			return _('Handshake %s').format(p.age < 86400 ? fmt.ago(p.age * 1000) : _('%s ago').format(fmt.duration(p.age)));
		}
		patch(this.el.wg, st.wg.map(function(t) {
			var all = self.ui.wgOpen[t.name] === true, shown = all ? t.peers : t.peers.slice(0, WG_PEERS);
			return E('div', { 'class': 'vt-wg-tun' }, [
				E('div', { 'class': 'vt-wg-head' }, [
					E('span', { 'class': 'vt-wg-name' }, [ t.name ]),
					E('span', { 'class': 'vt-hint vt-tn' }, [ (t.port ? [ _('UDP port %d').format(t.port) ] : []).concat(
						[ t.peers.length === 1 ? _('1 peer') : _('%d peers').format(t.peers.length) ]).join(' · ') ])
				]),
				E('div', { 'class': 'vt-wg-peers' }, shown.map(function(p) {
					var r = rates[t.name + ' ' + p.id], here = p.state === 'recent';
					return E('div', { 'class': 'vt-wg-peer' + (here ? '' : ' vt-wg-away'),
						'title': [ p.label, p.name ? _('Public key %s').format(p.key) : null, p.endpoint,
							p.allowed.length ? _('Allowed IPs: %s').format(p.allowed.join(', ')) : null ].filter(Boolean).join('\n') }, [
						E('span', { 'class': 'vt-status vt-status-' + (here ? 'ok' : 'off'), 'aria-hidden': 'true' }),
						E('span', { 'class': 'vt-wg-main' }, [
							E('span', { 'class': 'vt-wg-peer-name' }, [ p.label ]),
							E('span', { 'class': 'vt-wg-ep vt-mono' }, [ p.endpoint || fmt.DASH ])
						]),
						E('span', { 'class': 'vt-wg-side' }, [
							E('span', { 'class': 'vt-wg-rate vt-tn', 'title': r ? _('Received %s, sent %s').format(fmt.bits(r.rx), fmt.bits(r.tx)) : '' }, [ r ? fmt.rates(r.rx, r.tx) : fmt.DASH ]),
							E('span', { 'class': 'vt-hint vt-tn' }, [ when(p) ])
						])
					]);
				}).concat(t.peers.length ? [] : [ E('p', { 'class': 'vt-empty-inline' }, [ _('No peers configured.') ]) ])),
				/* which tunnel: read from the button, which a poll keeps (patch) */
				t.peers.length > WG_PEERS ? E('button', { 'type': 'button', 'class': 'vt-wg-more', 'data-tunnel': t.name, 'aria-expanded': String(all),
					'click': function(ev) { self.toggleTunnel(ev.currentTarget.getAttribute('data-tunnel')); } },
					[ all ? _('Show fewer') : _('+%d more').format(t.peers.length - shown.length) ]) : ''
			]);
		}));
	},

	/* all of a tunnel's peers, or the first WG_PEERS again; the new
	   height at once, as a fold's. The button says which it is in an
	   attribute, so it was built anew: the keyboard stays on it */
	toggleTunnel: function(name) {
		this.ui.wgOpen[name] = this.ui.wgOpen[name] !== true;
		if (this.held) delete this.held.wg;
		this.paintWireguard();
		var btn = Array.prototype.filter.call(this.el.wg.querySelectorAll('.vt-wg-more'), function(b) { return b.getAttribute('data-tunnel') === name; })[0];
		if (btn) btn.focus();
	},

	/* ------------------------------------------------------------- UPnP */

	/* a tile only where LuCI's UPnP status answered this login
	   (vantage.layout); its link is luci-app-upnp's page, for a login
	   that has it in its menu */
	buildUpnp: function() {
		var el = this.el;
		el.upnpSum = E('span', { 'class': 'vt-hint vt-tn' });
		el.upnp = E('div', { 'class': 'vt-upnp' });
		return E('section', { 'class': 'vt-tile vt-upnp-tile', 'aria-label': _('UPnP') }, [
			tileHead('enter', _('UPnP'), [ el.upnpSum, pageLink(LUCI_UPNP, _('Status')) ]),
			el.upnp
		]);
	},

	/* the port maps clients on the network asked this router for, as
	   LuCI's status lists them, by external port: the device the map
	   leads to, by the name the dashboard gives its address (the
	   clients, the wired hosts, the named devices), else by the name
	   LuCI's plugin found in the host hints, else by the address; the
	   client's description of it, or the address and port; the
	   protocol and the port opened outside, with the device's port
	   where it is another; the time left by this browser's clock, where
	   the map has an end. UPNP_ROWS of them until "+n more" is opened.
	   Only read, and neutral: each map passed the router's own rules
	   for them, and a port says nothing certain of what listens there.
	   A reply that cannot be read, or none, says so in words, never
	   that there are no maps; before the first answer, that the maps
	   are being read. LuCI's plugin lists the IPv4 maps only:
	   the count and the empty tile say IPv4, and a footnote that
	   openings for IPv6 addresses are not listed. A reply cut at the
	   model's cap counts "or more" */
	paintUpnp: function() {
		if (!this.m.upnp) return;
		var self = this, u = this.st.upnp, el = this.el, n = u ? u.maps.length : 0;
		txt(el.upnpSum, !n ? '' : (u.more ? fmt.N_(n, '%d or more IPv4 port map', '%d or more IPv4 port maps') : fmt.N_(n, '%d IPv4 port map', '%d IPv4 port maps')).format(n));
		var foot = E('p', { 'class': 'vt-hint vt-upnp-foot' }, [ _('Ports opened for IPv6 addresses are not listed here.') ]);
		if (!n) {
			patch(el.upnp, [ E('p', { 'class': 'vt-empty-inline' }, [ u ? _('No IPv4 port maps right now.') : this.st.upnpReading ? _('Reading the port maps…') : _('Can\'t tell right now: the port maps could not be read.') ]), u ? foot : '' ]);
			return;
		}
		var who = Object.create(null), age = (Date.now() - u.at) / 1000, all = this.ui.upnpOpen === true;
		[ this.m.clients, this.m.wiredHosts, this.m.offline ].forEach(function(l) {
			(l || []).forEach(function(c) { (c.ips || []).forEach(function(ip) { if (!who[ip]) who[ip] = c; }); });
		});
		patch(el.upnp, [
			E('div', { 'class': 'vt-upnp-maps' }, (all ? u.maps : u.maps.slice(0, UPNP_ROWS)).map(function(x) {
				var c = who[x.addr] || null, name = c ? c.name : x.hint || x.addr, at = x.addr + ':' + x.intport;
				var left = x.expires != null ? Math.max(0, x.expires - age) : null;
				return E('div', { 'class': 'vt-upnp-map', 'title': [ name, at, x.descr, _('External port %s').format(x.proto + ' ' + x.extport) ].filter(Boolean).join('\n') }, [
					avatar(c || { icon: 'device', mac: x.addr }, true),
					E('span', { 'class': 'vt-upnp-main' }, [
						E('span', { 'class': 'vt-upnp-host' }, [ name ]),
						E('span', { 'class': 'vt-upnp-desc' + (x.descr ? '' : ' vt-mono') }, [ x.descr || at ])
					]),
					E('span', { 'class': 'vt-upnp-side' }, [
						E('span', { 'class': 'vt-upnp-port vt-tn' }, [ x.proto + ' ' + x.extport + (x.intport !== x.extport ? ' → ' + x.intport : '') ]),
						E('span', { 'class': 'vt-hint vt-tn' }, [ left != null ? _('Expires in %s').format(fmt.duration(left)) : '' ])
					])
				]);
			})),
			u.maps.length > UPNP_ROWS ? E('button', { 'type': 'button', 'class': 'vt-upnp-more', 'aria-expanded': String(all), 'click': function() { self.toggleUpnp(); } },
				[ all ? _('Show fewer') : _('+%d more').format(u.maps.length - UPNP_ROWS) ]) : '',
			foot
		]);
	},

	/* all the maps, or the first UPNP_ROWS again; the new height at once,
	   as a fold's. The button is built anew: the keyboard stays on it */
	toggleUpnp: function() {
		this.ui.upnpOpen = this.ui.upnpOpen !== true;
		if (this.held) delete this.held.upnp;
		this.paintUpnp();
		var btn = this.el.upnp.querySelectorAll('.vt-upnp-more')[0];
		if (btn) btn.focus();
	},

	/* ------------------------------------------------------------ ports */

	/* a tile only on a device with two Ethernet ports or more
	   (vantage.layout); which devices are ports: model.ports */
	buildPorts: function() {
		var el = this.el;
		el.portsSum = E('span', { 'class': 'vt-hint vt-tn' });
		el.ports = E('div', { 'class': 'vt-ports' });
		return E('section', { 'class': 'vt-tile vt-ports-tile', 'aria-label': _('Ports') }, [
			tileHead('port', _('Ports'), [ el.portsSum, pageLink(insight.PAGES.network, _('Interfaces')) ]),
			el.ports
		]);
	},

	/* a cell per port: its name, its link (a dot, and the negotiated
	   speed; half duplex said), its traffic, the wired hosts learned on
	   it, and a mark where a line to the internet leaves through it (the
	   line's name where there are several). ↓ is what goes to the
	   devices on the port and ↑ what comes from them, as the path's port
	   nodes and the wired list count; on a line's port ↓ is what comes
	   from the internet, as the line itself shows it. A port without a
	   link is quieter, never a warning: an empty socket is no fault. A
	   swconfig switch's port has a link and no counters here. Errors,
	   drops and collisions since boot only where there are any: a line
	   each in the cell, and the same words in its tooltip, so they are
	   there without a pointer too. A port opens its details (drawerPort:
	   its hosts, and its name to set).
	   The cells are built when the ports change and written to in place
	   by every poll, tooltip and all: a cell under the keyboard or the
	   pointer stays the same element */
	paintPorts: function() {
		var self = this, m = this.m, st = this.st, ports = m.ports || [];
		if (!m.portsTile) return;
		var known = ports.length > 0 && ports.every(function(p) { return p.link !== null; });
		txt(this.el.portsSum, known ? _('%d of %d connected').format(ports.filter(function(p) { return p.link; }).length, ports.length) : '');
		/* the names kept for ports that are not here (portsGone): a quiet
		   last line, each leading to that port's details, where a login
		   that may name things removes the name */
		var gone = this.canWrite ? this.portsGone() : [];
		var shape = JSON.stringify([ ports.map(function(p) { return p.id; }), gone.map(function(d) { return [ d, self.portName(d).name ]; }) ]);
		if (shape !== this.portsShape) {
			this.portsShape = shape;
			this.portCells = ports.map(function(p) {
				return E('button', { 'type': 'button', 'click': function() { self.openDrawer('port', p.id); } });
			});
			dom.content(this.el.ports, ports.length ? this.portCells.concat(gone.length ? [ E('p', { 'class': 'vt-hint vt-ports-foot' },
				[ E('span', {}, [ _('Named ports not reported right now:') ]) ].concat(gone.map(function(d) { return self.portRef(d); }))) ] : [])
				: [ E('p', { 'class': 'vt-empty-inline' }, [ _('No Ethernet ports are reported right now.') ]) ]);
		}
		var several = (m.uplinks || []).length > 1;
		/* a note as its label and its counts, so a narrow cell breaks
		   between the two and not before the last word (#168) */
		function note(t) {
			var x = fmt.labelled(t);
			return E('span', { 'class': 'vt-port-note vt-tn' }, x.length > 1 ? x.map(function(p) { return E('span', {}, [ p ]); }) : x);
		}
		ports.forEach(function(p, i) {
			var r = p.link && !p.sw ? st.devRates[p.id] || null : null, line = p.lines.length > 0, c = p.counters, counted = [];
			var rate = r && !(r.rx === 0 && r.tx === 0) ? (line ? fmt.rateParts(r.rx, r.tx) : fmt.rateParts(r.tx, r.rx)) : null;
			if (c && (c.rxErrors || c.txErrors)) counted.push(_('Errors: %s in · %s out').format(fmt.count(c.rxErrors), fmt.count(c.txErrors)));
			if (c && (c.rxDropped || c.txDropped)) counted.push(_('Dropped: %s in · %s out').format(fmt.count(c.rxDropped), fmt.count(c.txDropped)));
			if (c && c.collisions) counted.push(_('Collisions: %s').format(fmt.count(c.collisions)));
			/* a named port (config port, by its device; not a switch chip's) shows that name */
			var named = p.sw ? null : self.portName(p.id), label = named ? named.name : p.name;
			var el = self.portCells[i];
			setClass(el, 'vt-port' + (p.link ? '' : ' vt-port-off'));
			setTitle(el, [
				p.sw ? p.name + ' · ' + _('Port %s of %s').format(p.sw.num, p.sw.name) : named ? label + ' · ' + p.name : p.name,
				p.link === null ? null : !p.link ? _('No link') : p.speed ? model.speedLabel(p.speed) : _('link up'),
				line ? _('Uplink · %s').format(p.lines.join(', ')) : null,
				r ? _('Received %s, sent %s').format(fmt.bits(r.rx), fmt.bits(r.tx)) : null
			].concat(counted).filter(Boolean).join('\n'));
			patch(el, [
				E('span', { 'class': 'vt-port-top' }, [
					E('span', { 'class': 'vt-status vt-status-' + (p.link ? 'ok' : 'off'), 'aria-hidden': 'true' }),
					E('span', { 'class': 'vt-port-name' }, [ label ]),
					line ? pill(several ? p.lines.join(', ') : _('Uplink', 'vantage'), 'accent') : ''
				]),
				E('span', { 'class': 'vt-port-link vt-tn' }, [ p.link === null ? fmt.DASH : !p.link ? _('No link')
					: p.speed ? fmt.phyRate(p.speed.mbps * 1000) + (p.speed.duplex === 'half' ? ' · ' + _('half duplex') : '') : _('link up') ]),
				/* its rates as two items, so a narrow cell wraps them rather than cut them */
				p.link && !p.sw ? E('span', { 'class': 'vt-port-rates vt-tn' }, rate ? [ E('span', {}, [ '↓ ' + rate.dn ]), E('span', {}, [ '↑ ' + rate.up + (rate.unit ? ' ' + rate.unit : '') ]) ]
					: [ E('span', {}, [ r ? _('idle') : fmt.DASH ]) ]) : '',
				p.hosts ? E('span', { 'class': 'vt-port-hosts vt-tn' }, [ p.hosts === 1 ? _('1 device') : _('%d devices').format(p.hosts) ]) : ''
			].concat(counted.map(note)));
		});
	},

	/* --------------------------------------------------- provider tiles */

	/* A tile for each provider this login may ask (tileIds; not one whose
	   first answer said it is not there) that has none yet: its layout
	   id ('x' and the provider's id) in a list. Its name, icon and dot
	   come with its answers (paintTile); before one it goes by the
	   provider's id */
	buildProvided: function() {
		var self = this, ts = this.tileState || {}, out = [], els = this.extEls || (this.extEls = Object.create(null));
		(this.tileIds || []).forEach(function(id) {
			if (els[id] || (ts[id] && ts[id].off)) return;
			var e = els[id] = { head: E('h3', { 'class': 'vt-tile-title' }), extra: E('div', { 'class': 'vt-tile-extra' }), body: E('div', { 'class': 'vt-ext' }) };
			e.tile = self.tiles['x' + id] = E('section', { 'class': 'vt-tile vt-ext-tile' }, [
				E('header', { 'class': 'vt-tile-head' }, [ e.head, e.extra ]),
				e.body
			]);
			self.nameTile(id);
			out.push('x' + id);
		});
		return out;
	},

	/* the tiles of providers the page learnt of after it was built (its
	   first read of the ACL failed: askTiles), made as buildTiles makes
	   tiles and watched as render watches them */
	addProvided: function() {
		var self = this, ro = this.tileRo;
		this.buildProvided().forEach(function(lid) {
			var t = self.tiles[lid];
			t.classList.add('vt-cell');
			t.appendChild(self.buildOverlay(lid));
			self.tileList.push(lid);
			self.el.grid.appendChild(t);
			if (ro) [ t ].concat(Array.prototype.slice.call(t.children)).forEach(function(c) { if (!c.classList.contains('vt-ov')) ro.observe(c); });
		});
	},

	/* Provenance: whose tile it is, so that no provider passes for a tile
	   of the dashboard's own. The head carries the provider's id in a
	   source tag after its name (the look of a client's name source),
	   which its tooltip explains; only provider tiles have one.
	   Customize, the hidden tiles' list and the screen reader name it
	   "name (id)". The id is the object's, from the session's ACL, never
	   from what the provider answered. Its name is that of the last
	   answer that could be read, the id before one */
	tileName: function(id) {
		var t = this.st.ext[id], d = t && t.readable;
		return d ? _('%s (%s)').format(_(d.title), id) : id;
	},

	nameTile: function(id) {
		var e = this.extEls[id], t = this.st.ext[id], d = t && t.readable, lid = 'x' + id, name = this.tileName(id);
		patch(e.head, [
			icon(d ? d.icon : model.TILE_ICONS[0]),
			d ? E('span', { 'class': 'vt-ext-name' }, [ _(d.title) ]) : '',
			E('span', { 'class': 'vt-src vt-ext-src', 'title': _('From another package: %s').format(id) }, [ id ])
		]);
		/* Customize names it too: its controls made again under the name,
		   but not while it is open, which would take a control from under
		   the pointer or the keyboard */
		var ov = this.ov && this.ov[lid];
		if (this.tileNames[lid] === name || (ov && this.editing)) return;
		this.tileNames[lid] = name;
		e.tile.setAttribute('aria-label', name);
		if (ov && ov.root.parentNode === e.tile) e.tile.replaceChild(this.buildOverlay(lid), ov.root);
	},

	paintTiles: function() {
		var self = this;
		Object.keys(this.extEls || {}).forEach(function(id) { self.paintTile(id); });
	},

	/* What a provider handed over, drawn by the dashboard as text: its
	   name and icon (the dashboard's own), its dot (never a health check
	   and never the page title's mark), the link to its LuCI page where
	   this login's menu has it, under LuCI's name for that page, a note
	   and its items. Its words (name, note, labels) are looked up in
	   LuCI's catalogues, as the dashboard's own are; a text value is a
	   value (an operator's name) and is shown as it came, as are a list's
	   rows (tileList), across the tile. A value is
	   written out by its unit, a counter as its rate between two
	   answers, with a meter or the page's values of it where it asks
	   for one. Before an answer, after one that cannot be read and when
	   it does not answer, it says so in words */
	paintTile: function(id) {
		var e = this.extEls[id], t = this.st.ext[id], lid = 'x' + id;
		if (!e || !t || (this.m.extra || []).indexOf(lid) < 0) return;
		var last = t.readable, d = t.state === 'ok' ? t.data : null;
		this.nameTile(id);
		var page = last && last.page ? menuPage(last.page) : null;
		patch(e.extra, [
			d && d.state ? E('span', { 'class': 'vt-status vt-status-' + d.state }, d.state === 'err' || d.state === 'warn' ? [ E('span', { 'class': 'vt-sr' }, [ d.state === 'err' ? _('Error') : _('Warning') ]) ] : []) : '',
			page ? pageLink(last.page, page) : ''
		]);
		if (!d) {
			patch(e.body, [ E('p', { 'class': 'vt-empty-inline' }, [ t.state === 'wait' ? _('Waiting for its first report') : t.state === 'bad' ? _('Sent a report that could not be read') : _('Did not answer in time') ]) ]);
			return;
		}
		patch(e.body, [
			d.note ? E('p', { 'class': 'vt-hint vt-ext-note' }, [ _(d.note) ]) : '',
			d.items.length ? E('div', { 'class': 'vt-ext-items' }, d.items.map(function(x) {
				if (x.rows) return tileList(x);
				var r = x.rate ? t.rates[x.label] : null, level = x.level === 'err' ? ' vt-t-err' : x.level === 'warn' ? ' vt-t-warn' : x.level === 'off' ? ' vt-muted' : '';
				return E('div', { 'class': 'vt-ext-item' }, [
					E('span', { 'class': 'vt-label' }, [ _(x.label) ]),
					E('span', { 'class': 'vt-ext-val vt-tn' + level }, [ tileValue(x, r ? r.rx / 8 : null) ].concat(x.level === 'err' || x.level === 'warn' ? [ E('span', { 'class': 'vt-sr' }, [ ' ' + (x.level === 'err' ? _('Error') : _('Warning')) ]) ] : [])),
					x.max != null ? tileMeter(x) : '',
					x.trend ? tileTrend(t.hist[x.label] || []) : ''
				]);
			})) : ''
		]);
	},

	/* Checked here for a quick answer, then sent to luci.vantage
	   set_alias, which checks again, keeps one section per MAC and commits
	   /etc/config/vantage at once, outside LuCI's Save & Apply (so LuCI's
	   apply/rollback lock does not block it; changes to that config
	   still pending in LuCI stay pending, the plugin loads the file by
	   its path). The names are reloaded after
	   every attempt, failed or not, so the next one starts from what the
	   device holds.
	   -> Promise<true | false | string (error text)> */
	saveAlias: function(mac, name, iconName) {
		var self = this, key = names.normMac(mac);
		var op = names.aliasOp(key ? this.aliases[key] || null : null, mac, name, iconName);
		if (!op.ok) return Promise.resolve(op.error);
		var value = op.op === 'add' || op.op === 'set' ? op.values.name : '';
		var icon = value ? (names.validIcon(iconName) || '') : '';
		return Promise.resolve(callSetAlias(key, value, icon)).then(function(r) {
			return (r && typeof r === 'object' && r.ok === true) ? true : self.aliasError(r);
		}, function() { return false; }).then(function(res) {
			return self.loadAliases().then(function() { return res; }, function() { return res; });
		});
	},

	/* A port's name to luci.vantage set_port, checked here first as the
	   plugin checks it again; a port section a device, committed at once
	   as a station's name is. The names are read again after every
	   attempt. -> Promise<true | false | string (error text)> */
	savePort: function(dev, name, iconName) {
		var self = this, v = names.validateAlias(name);
		if (!names.validPortDev(dev)) return Promise.resolve(false);
		if (!v.ok) return Promise.resolve(v.error);
		var ic = v.value ? (names.validPortIcon(iconName) || '') : '';
		return Promise.resolve(callSetPort(dev, v.value, ic)).then(function(r) {
			return (r && typeof r === 'object' && r.ok === true) ? true : self.aliasError(r, names.PORT_MAX);
		}, function() { return false; }).then(function(res) {
			return self.loadAliases().then(function() { return res; }, function() { return res; });
		});
	},

	/* a weak signal the warnings count: not a station set quiet (#110) */
	isWeak: function(c) {
		/* a paired access point's station: this device cannot help it */
		return !c.ap && c.signal != null && c.signal < insight.WEAK_DBM && !(this.quiet && this.quiet[c.mac]);
	},

	/* sent to luci.vantage set_quiet, which keeps one quiet section per
	   MAC in /etc/config/vantage and commits it at once (as set_alias);
	   reloaded after every attempt, and the health checks with it.
	   -> Promise<true | false | string (error text)> */
	saveQuiet: function(mac, on) {
		var self = this, key = names.normMac(mac);
		this.quietBusy = this.quietBusy || {};
		this.quietSaid = this.quietSaid || {};
		if (!key || this.quietBusy[key]) return Promise.resolve(false);
		this.quietBusy[key] = true;
		delete this.quietSaid[key];
		return Promise.resolve(callSetQuiet(key, on === true)).then(function(r) {
			if (r && typeof r === 'object' && r.ok === true) return true;
			switch (r && typeof r === 'object' ? r.error : null) {
			case 'too-many': return _('This device already keeps %d of these; turn some off first.').format(names.QUIET_MAX);
			case 'failed': return _('The device could not write /etc/config/vantage.');
			}
			return false;
		}, function() { return false; }).then(function(res) {
			delete self.quietBusy[key];
			if (res !== true) self.quietSaid[key] = typeof res === 'string' ? res : _('Could not save this.');
			var done = function() { self.rehealth(); return res; };
			return self.loadAliases().then(done, done);
		});
	},

	/* the health checks again, after a station was set quiet or not */
	rehealth: function() {
		var st = this.st;
		if (!this.m || !st) return;
		st.health = insight.health(this.m, { cpu: this.cpuShown(), uplinkRate: st.uplinkRate, temps: st.temps, quiet: this.quiet });
		st.summary = insight.summary(st.health);
		this.paint();
	},

	/* set_alias refusal -> message; false for anything else (no grant, no
	   plugin, transport error) */
	aliasError: function(r, max) {
		switch (r && typeof r === 'object' ? r.error : null) {
		case 'invalid-mac': return _('Not a station MAC address');
		case 'invalid-name': return _('Name contains invisible or control characters');
		case 'name-too-long': return _('Name is longer than %d characters').format(names.NAME_MAX);
		case 'invalid-icon': return _('Unknown device type');
		case 'too-many': return _('This device already stores %d names; remove some first.').format(max || names.ALIAS_MAX);
		case 'failed': return _('The device could not write /etc/config/vantage.');
		}
		return false;
	},

	/* ------------------------------------------------------------ search */

	/* What the theme's palette may list for a query (see SEARCH_EVENT):
	   the clients (stations and wired hosts, a paired access point's with
	   its name), the radios, the Wi-Fi networks by name and the
	   interfaces. Each does what a click on it does on this page: a
	   client's or a radio's details, the Clients list on a network, the
	   Interfaces page. A kind's entries are those the query may find, in
	   name order, cut to SEARCH_MAX: a network of hundreds of clients hands
	   over eight. */
	searchEntries: function(query) {
		var self = this, m = this.m, out = [];
		var q = String(query == null ? '' : query).slice(0, 128).toLowerCase().split(/\s+/).filter(Boolean);
		if (!m) return out;
		function give(kind, list) {
			list.forEach(function(e) { e.hit = searchHit(q, e.title, e.detail + ' ' + e.words); e.key = e.title.toLowerCase(); });
			list.filter(function(e) { return e.hit; }).sort(function(a, b) {
				return (b.hit - a.hit) || (a.key < b.key ? -1 : a.key > b.key ? 1 : 0);
			}).slice(0, SEARCH_MAX).forEach(function(e) {
				out.push({ kind: kind, title: e.title, detail: e.detail, words: e.words, run: e.run });
			});
		}
		function cut(parts, sep, max) { return fmt.safeText(parts.filter(Boolean).join(sep), max); }

		give('client', m.clients.concat(m.wiredHosts || [], m.offline || []).map(function(c) {
			return {
				title: cut([ c.name ], '', 64),
				detail: cut([ c.secondary, c.offline ? _('Offline') : typeof c.port === 'string' ? c.network || c.bridge : c.ssid, c.ap ? _('via %s').format(c.ap.name) : null ], ' · ', 64),
				words: cut([ c.mac ].concat(c.ips || [], !c.ap && self.portName(c.port) ? [ self.portName(c.port).name ] : []), ' ', 256),
				run: function() { self.openDrawer('client', c.mac); }
			};
		}));

		give('radio', m.radios.map(function(r) {
			return {
				title: cut([ r.bandLabel, r.gen || r.id ], ' · ', 64),
				detail: r.channel ? (r.width ? _('Ch %d · %d MHz').format(r.channel, r.width) : _('Ch %d').format(r.channel)) : '',
				words: cut([ r.id, r.htmode, r.channel ? _('Channel') + ' ' + r.channel : null ], ' ', 256),
				run: function() { self.openDrawer('radio', r.id); }
			};
		}));

		/* a network by its name, once: this device's and the paired access
		   points', as the Clients list filters by the name. Not where the
		   layout hides that list, and not one without a name */
		var nets = [], named = Object.create(null);
		function net(ssid, band, clients, mode) {
			if (!ssid) return;
			var n = named[ssid];
			if (!n) nets.push(n = named[ssid] = { ssid: ssid, bands: [], clients: 0, mode: mode });
			else if (n.mode !== mode) n.mode = null;
			if (band && n.bands.indexOf(band) < 0) n.bands.push(band);
			n.clients += clients;
		}
		if (this.el.clients.getClientRects().length) {
			m.ssids.forEach(function(s) { net(s.ssid, s.band, s.clients, s.mode); });
			this.aps().forEach(function(a) { a.nodes.forEach(function(n) { net(n.ssid, n.band, n.clients); }); });
		}
		give('ssid', nets.map(function(n) {
			return {
				title: cut([ n.ssid ], '', 64),
				detail: cut(n.bands.sort().map(wifi.bandLabel).concat(self.ssidCount(n)), ' · ', 64),
				words: '',
				/* open details would cover the list */
				run: function() { self.closeDrawer(); self.filterSsid(n.ssid); }
			};
		}));

		/* the lines to the internet and the other networks, where LuCI
		   has the page the dashboard's own links to them go to */
		var page = insight.PAGES.network;
		function go() { window.location.href = L.url.apply(L, page); }
		give('interface', !hasPage(page) ? [] : (m.uplinks || []).map(function(x) {
			return {
				title: cut([ x.iface ], '', 64),
				detail: cut([ lineAddr(x), x.proto ], ' · ', 64),
				words: cut((x.ifaces || []).concat(x.l3dev, x.dev), ' ', 256),
				run: go
			};
		}).concat((m.networks || []).map(function(n) {
			return {
				title: cut([ n.name ], '', 64),
				detail: cut([ n.ipv4 ? String(n.ipv4).split('/')[0] : null, n.proto ], ' · ', 64),
				words: cut([ n.dev ], '', 256),
				run: go
			};
		})));
		return out;
	},

	/* The firmware's build date (model.buildDate: seconds, or null where
	   system board gives no date) as a row: the day, in UTC as the build
	   stamped it, and how long ago that is; no age for a date ahead of
	   this browser's clock. Nothing without a date. */
	builtRow: function(built) {
		if (built == null) return '';
		var days = Math.floor((Date.now() - built * 1000) / 864e5);
		return kv(_('Firmware built'), [ new Date(built * 1000).toISOString().slice(0, 10), days >= 0 ? E('small', {}, [ fmt.daysAgo(days) ]) : '' ]);
	},

	/* ---------------------------------------------------------- keyboard */

	/* The details drawer is modal (aria-modal): Tab and Shift+Tab go
	   round its controls, as they are now (a poll repaints its body), and
	   from the page behind they come back to it (the control that had
	   the focus is gone). Another dialog over it keeps its own keys. */
	holdTab: function(ev) {
		var box = this.el.drawer, at = document.activeElement, inside = !!at && box.contains(at);
		if (!inside && at && typeof at.closest === 'function' && at.closest('[role="dialog"]')) return;
		var stops = Array.prototype.filter.call(box.querySelectorAll(TAB_STOPS), function(n) {
			return !n.disabled && n.getAttribute('tabindex') !== '-1' && (typeof n.getClientRects !== 'function' || n.getClientRects().length > 0);
		});
		var first = stops[0], last = stops[stops.length - 1];
		if (inside && at !== (ev.shiftKey ? first : last)) return;
		ev.preventDefault();
		if (first) (ev.shiftKey ? last : first).focus();
	},

	handleKey: function(ev) {
		var t = ev.target, typing = t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName));
		/* Escape in an open chart style list (a select whose list the page
		   draws, focus on an option) closes the list, not Customize */
		if (ev.key === 'Escape' && t && t.tagName === 'OPTION') return;
		if (ev.key === 'Escape' && this.ui.drawer && !document.body.classList.contains('modal-overlay-active')) {
			this.closeDrawer();
			return;
		}
		if (ev.key === 'Escape' && this.editing && !this.drag) {
			this.setEditing(false, this.viewFailed);
			return;
		}
		if (ev.key === 'Tab' && this.ui.drawer && !ev.ctrlKey && !ev.metaKey && !ev.altKey && !document.body.classList.contains('modal-overlay-active')) {
			this.holdTab(ev);
			return;
		}
		/* 'f' focuses the client filter; '/' and Ctrl+K belong to the theme */
		if ((ev.key === 'f' || ev.key === 'F') && !typing && !ev.ctrlKey && !ev.metaKey && !ev.altKey && !this.ui.drawer) {
			ev.preventDefault();
			this.el.filter.focus();
			this.el.filter.select();
		}
		if (ev.key === 'Escape' && t === this.el.filter && this.ui.filter) this.setFilter('');
	}
}, grid.methods, hero.methods, chart.methods, clients.methods, drawer.methods));

},
"vantage.model": function(){
const baseclass=load("baseclass");
const fmt=load("vantage.fmt");
const wifi=load("vantage.wifi");
const names=load("vantage.names");
'use strict';
'require baseclass';
'require vantage.fmt as fmt';
'require vantage.wifi as wifi';
'require vantage.names as names';

/* Turns raw ubus replies into one normalised model of the device, its
   uplink, radios, SSIDs and stations, plus the counter/rate arithmetic.
   Pure functions: the view owns all state and passes it in. */

/* interface names that are wireless even when netifd reports no devtype
   (it does not on ipq53xx/ath12k: phy2g-ap0, phy6g-ap0, ...) */
var WIRELESS_NAME = /^(wlan\d|phy[0-9a-z]*-|ath\d|wl\d|ra\d|rai\d|rax\d|mld\d)/;

/* above any real link: a rate this high means a bad sample, not traffic */
var MAX_BPS = 400e9;
/* netifd protocols that tunnel IPv4 over an IPv6 uplink */
var SOFTWIRE = /^(dslite|map|464xlat)$/;

function num(v) { v = +v; return isFinite(v) ? v : 0; }
function finite(v) { return typeof v === 'number' && isFinite(v); }
function own(o, k) { return o != null && Object.prototype.hasOwnProperty.call(o, k); }
function obj(v) { return (v && typeof v === 'object' && !Array.isArray(v)) ? v : {}; }
function arr(v) { return Array.isArray(v) ? v : []; }

/* ------------------------------------------------------ default routes */

/* lines to the internet the path and the chart show beside the main one;
   any further one stays a network */
var MAX_LINES = 4;

/* the paired access points (vantage.collector report), cut to the
   collector's own caps: the page never trusts a reply to be smaller */
var MAX_APS = 16, MAX_AP_SSIDS = 16, MAX_AP_STATIONS = 256, MAX_REMOTE_STATIONS = 1024, MAX_AP_WIRED = 128, MAX_AP_OWN = 64;
var AP_ID = /^[0-9a-f]{16}$/;
/* luci.vantage.pair's rule for the name given at pairing */
var AP_NAME = /^[A-Za-z0-9][A-Za-z0-9._-]{0,62}$/;
var AP_STATES = [ 'ok', 'waiting', 'offline', 'error' ];
/* why the last fetch failed: an offline one could not be reached, the
   others answered something that is no report */
var AP_OFFLINE = [ 'unreachable', 'timeout' ];
var AP_ERRORS = [ 'hostkey', 'denied', 'invalid', 'missing' ].concat(AP_OFFLINE);
var AP_BANDS = [ '2g', '5g', '6g', '60g' ];
/* an interface or port name, as the collector takes one (a netdev's) */
var AP_IFNAME = /^[A-Za-z0-9_.-]{1,15}$/;

/* per-device traffic (luci.vantage.traffic hosts): the plugin's own cap */
var MAX_TRAFFIC_HOSTS = 512;

/* a switch chip's own counters (luci.vantage.ports counters): the
   plugin's own cap, and what its answer says */
var MAX_SWITCH_PORTS = 32;
var SWITCH_STATES = [ 'ok', 'none', 'no-ethtool' ];

/* WireGuard (luci.wireguard getWgInstances, LuCI's own), cut to what a
   tile can hold: the page never trusts a reply to be smaller */
var MAX_WG_IFACES = 8, MAX_WG_PEERS = 128, MAX_WG_ALLOWED = 8;
/* a public key: 32 bytes in base64 */
var WG_KEY = /^[A-Za-z0-9+/]{43}=$/;
/* a peer's endpoint as wg prints it, 192.0.2.1:51820 or [2001:db8::1]:51820 */
var WG_ENDPOINT = /^[0-9A-Za-z.:%\[\]_-]{3,80}$/;
var WG_CIDR = /^[0-9A-Fa-f.:]{2,45}[/]\d{1,3}$/;
/* WireGuard makes a new handshake two minutes after the last while
   traffic flows (Rekey-After-Time, 120 s) and uses no session key older
   than three (Reject-After-Time, 180 s): up to that age a peer is there
   now, past it nothing has passed since */
var WG_RECENT_S = 180;

/* UPnP IGD and PCP/NAT-PMP port maps (luci.upnp get_status, LuCI's
   own), cut to what a tile can hold: the page never trusts a reply to
   be smaller. A protocol as the plugin writes it, upper case */
var MAX_UPNP_MAPS = 256;
var UPNP_PROTO = /^[A-Z]{2,8}$/;

/* Provider tiles (#129): what another package's provider may hand the
   dashboard (model.tile), version 1 of the contract. Caps and forms the
   page holds every answer to, whatever the provider did */
var TILE_V = 1, MAX_TILE_ITEMS = 8;
/* a list item (#188): two a tile (#194; one before 1.3.1), its rows of
   1-3 texts, 8 shown; a total it claims is believed up to TILE_TOTAL_MAX */
var MAX_TILE_LISTS = 2, MAX_TILE_ROWS = 8, TILE_ROW_TEXTS = 3, TILE_TOTAL_MAX = 1e6;
var TILE_LEVELS = [ 'ok', 'warn', 'err', 'off' ];
var TILE_UNITS = [ '', '%', 'ms', 's', 'dBm', 'dB', 'MHz', 'B', 'bit/s' ];
/* the dashboard's own icons a provider may name; any other is the first */
var TILE_ICONS = [ 'pulse', 'globe', 'signal', 'port', 'lock', 'cpu', 'memory', 'disk', 'router', 'wifi', 'users' ];
/* a LuCI page as its menu path: admin and one to four more steps */
var TILE_PAGE = /^admin(\/[A-Za-z0-9_-]{1,32}){1,4}$/;
var TILE_EVERY_MIN = 5, TILE_EVERY_MAX = 300;
/* |value| below this: a counter of bytes or events, never a float's noise */
var TILE_NUM_MAX = 1e15;
/* a text with something to see, after fmt.safeText (whose U+FFFD
   counts): a letter, digit, punctuation mark or symbol, but not the
   Braille blank (U+2800, a symbol that shows nothing). Spaces (Z),
   control, format and private-use characters (C) and combining marks (M)
   alone do not count */
var TILE_VISIBLE = /[^\p{Z}\p{C}\p{M}\u2800]/u;

/* the interfaces of the networks' VLANs asked for their stations at most (wifiVlans) */
var MAX_VLAN_IFS = 32;
/* the Ethernet ports the Ports tile lists at most: a 48-port switch with
   its uplinks fits */
var MAX_PORTS = 64;
/* a VLAN on a device, as netifd names one: eth1.10 */
var VLAN_DEV = /^(.+)\.\d{1,4}$/;
/* the device under a VLAN (eth1 under eth1.10), or the name itself */
function under(n) { for (var m = VLAN_DEV.exec(n); m; m = VLAN_DEV.exec(n)) n = m[1]; return n; }

/* netifd protocols, and kernel device types, of tunnels that ride over
   another line: a full-tunnel VPN is not a second way out. PPTP and L2TP
   are left out: some ISPs give their access through them. */
var TUNNEL = /^(wireguard|openvpn|openconnect|openfortivpn|vpnc|sstp|gre|gretap|grev6|grev6tap|vti|vtiv6|xfrm|ipip|6in4|6to4|6rd|vxlan|vxlan6)$/;
var TUNNEL_DEV = /^(wireguard|tun|tap|ipip|ip6tnl|sit|gre|gretap|ip6gre|ip6gretap|vti|vti6|xfrm|vxlan)$/;
/* IPv6 carried over the IPv4 line: part of that line, not a way out or a VPN */
var IPV6_OVER = /^(6in4|6rd|6to4)$/;

/* netifd lists a route's metric only when the route sets one; the
   interface's metric applies otherwise. The kernel stores an IPv6
   metric of 0 as 1024. */
function metric(i, r) {
	var m = r.metric != null ? +r.metric : +i.metric;
	m = isFinite(m) ? m : 0;
	return r.target === '::' && m === 0 ? 1024 : m;
}
/* a default in another table (policy routing: a VPN's own table) is
   not the one ordinary traffic takes */
function mainTable(i, r) {
	var t = r.table != null ? r.table : i[r.target === '::' ? 'ip6table' : 'ip4table'];
	return t == null || t === '' || t === 'main' || +t === 254;
}
/* the interface's best default route in the main table, IPv4 first */
function defRoute(i) {
	return arr(i.route).filter(function(r) {
		return r && +r.mask === 0 && (r.target === '0.0.0.0' || r.target === '::') && mainTable(i, r);
	}).sort(function(a, b) {
		return (a.target === '::') - (b.target === '::') || metric(i, a) - metric(i, b);
	})[0] || null;
}
function wanRank(i) {
	return /^wan$/.test(i.interface) ? 0 : /^wan6$/.test(i.interface) ? 1 : /wan/i.test(i.interface) ? 2 : 3;
}
function upIfaces(ifaces) {
	return arr(ifaces).filter(function(i) {
		return i && i.up && i.interface !== 'loopback' && (i.l3_device || i.device);
	});
}
function isTunnel(i, devs) {
	var d = devs[i.l3_device || i.device];
	return TUNNEL.test(i.proto || '') || !!(d && (TUNNEL_DEV.test(d.devtype || '') || d.type === 'tunnel'));
}
/* the interfaces with a default route, the line first: real lines
   before tunnels (a full-tunnel VPN rides over a line, see ridingTunnel),
   IPv4 before IPv6 (a softwire's IPv4 route among the IPv4 ones), then
   the lowest metric, on a tie the one the kernel says it takes (`kernel`,
   as ridingTunnel's; netifd replaces routes of equal metric, so that is
   the last one added), then wan/wan6/*wan*, then the order netifd lists
   them */
function rankRouted(up, devs, kernel) {
	var taken = {};
	arr(kernel).forEach(function(x) { if (x && typeof x.dev === 'string') taken[x.family === 6 ? 1 : 0] = x.dev; });
	return up.map(function(i, n) {
		var r = defRoute(i);
		/* a softwire's device is a tunnel's (ip6tnl), but it carries the line's IPv4, not a VPN */
		var sw = SOFTWIRE.test(i.proto || '');
		var family = r && r.target === '::' ? 1 : 0;
		return r ? { i: i, tunnel: !sw && isTunnel(i, devs), softwire: sw, family: family,
			metric: metric(i, r), taken: taken[family] === (i.l3_device || i.device) ? 0 : 1, wan: wanRank(i), n: n } : null;
	}).filter(Boolean).sort(function(a, b) {
		return a.tunnel - b.tunnel || a.family - b.family || a.metric - b.metric || a.taken - b.taken || a.wan - b.wan || a.n - b.n;
	});
}
/* A full-tunnel VPN over the line: the tunnel holding the default route
   that ordinary traffic takes, IPv4's whenever there is one, else IPv6's
   (an IPv4 VPN over an IPv6-only line rides it too). `kernel` is the
   kernel's own answer (luci.vantage routes: [ { family, dev, metric } ],
   the route it takes to the internet, at most one a family), which
   decides: of two routes with the same metric the kernel keeps the one
   added last, which netifd's list cannot tell, and a VPN daemon may add
   its own (OpenVPN's tun0) that netifd never lists. Over several next
   hops (dev null), no tunnel. Without it, only a tunnel whose metric is
   below that family's best line's, or the family's only default.
   -> { i, metric } of the tunnel, or null */
function ridingTunnel(ifaces, ranked, devs, kernel) {
	if (Array.isArray(kernel)) {
		var pick = function(fam) { return kernel.filter(function(x) { return x && x.family === fam && finite(x.metric); })[0]; };
		var k = pick(4) || pick(6);
		if (!k || typeof k.dev !== 'string') return null;
		var i = upIfaces(ifaces).filter(function(x) {
			return (x.l3_device || x.device) === k.dev && !SOFTWIRE.test(x.proto || '') && isTunnel(x, devs);
		})[0];
		return i ? { i: i, metric: k.metric } : null;
	}
	var fam = ranked.some(function(r) { return r.family === 0; }) ? 0 : 1;
	var of = ranked.filter(function(r) { return r.family === fam; });
	var t = of.filter(function(r) { return r.tunnel; })[0], line = of.filter(function(r) { return !r.tunnel; })[0];
	return t && (!line || t.metric < line.metric) ? { i: t.i, metric: t.metric } : null;
}

/* The lines to the internet, the main one first: { r, members, metric }
   with the interfaces each is made of. A softwire (DS-Lite, MAP-E,
   464XLAT) that wins carries IPv4 over the IPv6 line, so that line is
   the main one, at the softwire's metric; it is never a line of its own,
   nor a tunnel unless nothing else has a default. One line per L3
   device: wan6 on wan's device (or an @wan alias) is part of wan's, and
   so is an IPv6 interface on the device a PPPoE line runs over (its
   counters hold the PPP session's). Two IPv4 lines that only share a
   parent device (two PPPoE sessions on eth0) stay two. The main line
   carries the full-tunnel VPN over it, if any (tunnel; ridingTunnel). */
function groupLines(ifaces, devs, kernel) {
	var ranked = rankRouted(upIfaces(ifaces), devs, kernel), main = ranked[0], groups = [];
	if (!main) return groups;
	var at = main.metric, rider = main.tunnel ? null : ridingTunnel(ifaces, ranked, devs, kernel);
	if (main.softwire)
		main = ranked.filter(function(r) { return !r.tunnel && !r.softwire && r.family === 1; })[0] || main;
	/* l3: the members' L3 devices; dev4: the devices their IPv4 runs over */
	function add(g, r) {
		g.members.push(r.i);
		g.l3.push(r.i.l3_device || r.i.device);
		if (r.family === 0 && typeof r.i.device === 'string') g.dev4.push(r.i.device);
	}
	function start(r, m) {
		var g = { r: r, members: [], metric: m, l3: [], dev4: [] };
		add(g, r);
		groups.push(g);
	}
	start(main, at);
	groups[0].tunnel = rider;
	ranked.forEach(function(r) {
		if (r === main || r.softwire || r.tunnel) return;
		var l3 = r.i.l3_device || r.i.device;
		var g = groups.filter(function(x) { return x.l3.indexOf(l3) >= 0 || (r.family === 1 && x.dev4.indexOf(l3) >= 0); })[0];
		if (g) add(g, r);
		else start(r, r.metric);
	});
	/* with several lines there's no telling which one it rides */
	if (groups.length === 1)
		ranked.forEach(function(r) { if (r !== main && r.tunnel && r.family === 1 && IPV6_OVER.test(r.i.proto || '')) add(groups[0], r); });
	return groups;
}
function cidrs(list) {
	return arr(list).map(function(a) { return a && a.address ? a.address + '/' + a.mask : null; }).filter(Boolean);
}
/* the speeds (Mbit/s) in one of netifd's lists of link modes
   ("1000baseT-F", "2500baseX-F") */
function modeSpeeds(list) {
	var out = [];
	arr(list).forEach(function(m) {
		var x = typeof m === 'string' ? /^(\d{1,7})base/.exec(m) : null;
		if (x && +x[1] > 0 && out.indexOf(+x[1]) < 0) out.push(+x[1]);
	});
	return out;
}
/* the fastest link a port and the port at the other end both offer
   (network.device status: link-supported, link-partner-advertising), in
   Mbit/s. null where either list is missing or empty, which is netifd's
   "not known" (no autonegotiation, a driver without ethtool), or where
   they share no speed */
function bestLink(d) {
	var ours = modeSpeeds(obj(d)['link-supported']), theirs = modeSpeeds(obj(d)['link-partner-advertising']);
	var both = ours.filter(function(s) { return theirs.indexOf(s) >= 0; });
	return both.length ? Math.max.apply(null, both) : null;
}
/* a line's other interfaces add their addresses and DNS to it (wan6's
   IPv6 on wan's line) */
function absorb(x, g) {
	function more(list, add) { add.forEach(function(v) { if (list.indexOf(v) < 0) list.push(v); }); }
	g.members.slice(1).forEach(function(i) {
		more(x.ipv4, cidrs(i['ipv4-address']));
		more(x.ipv6, cidrs(i['ipv6-address']));
		more(x.prefix6, prefixes(i['ipv6-prefix']));
		more(x.dns, arr(i['dns-server']).filter(function(v) { return typeof v === 'string'; }));
	});
	x.metric = g.metric;
	x.ifaces = g.members.map(function(i) { return i.interface; });
	return x;
}
/* the IPv6 prefixes delegated to an interface (netifd's ipv6-prefix), as
   text, each once; only what reads as one: hex groups and colons, a
   whole prefix length. A line has its own and its other interfaces'
   (wan6's on wan's line: absorb) */
function prefixes(list) {
	var out = [];
	arr(list).forEach(function(p) {
		p = obj(p);
		if (typeof p.address !== 'string' || p.address.length > 39 || p.address.indexOf(':') < 0 || !/^[0-9a-f:]+$/i.test(p.address)) return;
		if (!finite(p.mask) || p.mask % 1 || p.mask < 1 || p.mask > 128) return;
		if (out.indexOf(p.address + '/' + p.mask) < 0) out.push(p.address + '/' + p.mask);
	});
	return out;
}
/* Two lines on DSA ports of one switch: the conduit carries both (and
   the other ports), so each keeps its own port's counters. */
function ownConduits(lines) {
	var shared = lines.map(function(x, k) {
		return x.statsDev !== x.dev && lines.some(function(y, j) { return j !== k && (y.statsDev === x.statsDev || y.dev === x.statsDev); });
	});
	lines.forEach(function(x, k) { if (shared[k]) { x.statsDev = x.dev; x.stats = x.ownStats; } });
	return lines;
}

return baseclass.extend({
	/* the highest rate a sample may carry; above it a counter was reset */
	MAX_BPS: MAX_BPS,

	/* ------------------------------------------------------------- CPU */

	/* /proc/stat -> { all: { idle, total }, cores: [ { idle, total } ] } */
	parseStat: function(text) {
		var out = { all: null, cores: [] };
		String(text || '').split('\n').forEach(function(line) {
			var m = line.match(/^cpu(\d*)\s+([\d\s]+)$/);
			if (!m) return;
			var f = m[2].trim().split(/\s+/).map(num);
			/* user nice system idle iowait irq softirq steal */
			var idle = f[3] + (f[4] || 0), total = 0;
			for (var i = 0; i < Math.min(f.length, 8); i++) total += f[i];
			if (m[1] === '') out.all = { idle: idle, total: total };
			else out.cores[+m[1]] = { idle: idle, total: total };
		});
		out.cores = out.cores.filter(Boolean);
		return out.all ? out : null;
	},

	cpuPercent: function(prev, cur) {
		if (!prev || !cur) return null;
		var dt = cur.total - prev.total, di = cur.idle - prev.idle;
		if (!(dt > 0)) return null;
		return Math.max(0, Math.min(100, (1 - di / dt) * 100));
	},

	/* { pct, cores: [ pct, ... ] } between two parseStat() results; null
	   for samples under a second apart (100 ticks a core), which would read
	   a burst, such as the router building the page, as the load */
	cpuUsage: function(prev, cur) {
		if (!prev || !cur) return null;
		if (cur.all.total - prev.all.total < 100 * Math.max(1, cur.cores.length)) return null;
		var self = this, pct = this.cpuPercent(prev.all, cur.all);
		if (pct == null) return null;
		return { pct: pct, cores: cur.cores.map(function(c, i) { return self.cpuPercent(prev.cores[i], c); }) };
	},

	/* luci.vantage thermal zones [ { zone, type, temp } ] (temp in
	   millidegrees) -> [ { name, celsius } ], the hottest first; an
	   implausible reading is left out */
	temps: function(zones) {
		return arr(zones).map(function(z) {
			var c = z && typeof z.temp === 'number' && isFinite(z.temp) ? z.temp / 1000 : NaN;
			if (!(c >= -40 && c <= 150)) return null;
			var name = typeof z.type === 'string' && z.type ? z.type : typeof z.zone === 'string' ? z.zone : '';
			return { name: fmt.safeText(name, 32), celsius: c };
		}).filter(Boolean).sort(function(a, b) { return b.celsius - a.celsius; });
	},

	/* ---------------------------------------------------------- memory */

	/* One bar, three segments that add up to total:
	     In use               total - available
	     Cache (reclaimable)  available - free   (page cache, buffers)
	     Free                 free
	   'available' is the kernel's estimate (MemAvailable); without it
	   free + buffered + cached stands in. */
	memory: function(m) {
		m = obj(m);
		var total = num(m.total);
		if (!(total > 0)) return null;
		var free = Math.min(Math.max(num(m.free), 0), total);
		var avail = finite(m.available) ? m.available : free + num(m.buffered) + num(m.cached);
		avail = Math.min(Math.max(avail, free), total);
		var used = total - avail, cache = avail - free;
		return {
			total: total, available: avail, used: used, cache: cache, free: free,
			availPct: avail / total * 100, usedPct: used / total * 100,
			segments: [
				{ key: 'used', label: _('In use', 'vantage'), bytes: used, pct: used / total * 100 },
				{ key: 'cache', label: _('Cache (reclaimable)'), bytes: cache, pct: cache / total * 100 },
				{ key: 'free', label: _('Free', 'vantage'), bytes: free, pct: free / total * 100 }
			]
		};
	},

	/* system.info swap -> { total, used, free, usedPct } or null when none */
	swap: function(s) {
		s = obj(s);
		var total = num(s.total), free = Math.min(Math.max(num(s.free), 0), total);
		if (!(total > 0)) return null;
		return { total: total, free: free, used: total - free, usedPct: (total - free) / total * 100 };
	},

	/* system.info root/tmp (KiB) -> bytes { key, label, total, used, free,
	   usedPct }; key says which of the two it is ('root', 'tmp'), for a
	   reader that wants one of them: the list has no fixed first entry */
	mount: function(s, label, key) {
		s = obj(s);
		var total = num(s.total) * 1024;
		if (!(total > 0)) return null;
		var used = Math.min(Math.max(num(s.used) * 1024, 0), total);
		var free = finite(s.avail) ? Math.min(num(s.avail) * 1024, total - used) : total - used;
		return { key: key || null, label: label, total: total, used: used, free: free, usedPct: used / total * 100 };
	},

	/* ---------------------------------------------------------- counters */

	/* Rate between two byte-counter samples { at: ms, rx, tx }.
	   'first': no previous sample; 'skip': under 1 s apart (keep prev as
	   the base); 'reset': a counter went backwards or the rate is not
	   physical (restart from cur); 'ok': rx/tx in bit/s. */
	counterRate: function(prev, cur) {
		if (!prev || !cur || !finite(prev.at) || !finite(cur.at)) return { state: 'first' };
		var dt = (cur.at - prev.at) / 1000;
		if (!(dt >= 1)) return { state: 'skip' };
		var rx = (num(cur.rx) - num(prev.rx)) * 8 / dt, tx = (num(cur.tx) - num(prev.tx)) * 8 / dt;
		if (!(rx >= 0 && tx >= 0 && rx <= MAX_BPS && tx <= MAX_BPS)) return { state: 'reset' };
		return { state: 'ok', rx: rx, tx: tx, dt: dt };
	},

	/* Capture time for one poll's counters. The browser clock is precise
	   but only says when the reply arrived; system.info localtime (whole
	   seconds) says which sample the device served. Same localtime as
	   last poll: the same snapshot again (-> dt 0, the rate is skipped).
	   The two clocks disagree by more than 2 s (a delayed reply, a
	   replayed or skipped sample): trust the device's spacing.
	   prev/next: { at: ms, local: s } */
	sampleClock: function(prev, now, local) {
		if (!finite(local)) return { at: now, local: null };
		if (!prev || !finite(prev.at) || !finite(prev.local)) return { at: now, local: local };
		var dLocal = (local - prev.local) * 1000, dClient = now - prev.at;
		if (dLocal === 0) return { at: prev.at, local: local };
		if (dLocal < 0 || Math.abs(dLocal - dClient) > 2000) return { at: prev.at + Math.max(dLocal, 0) || now, local: local };
		return { at: now, local: local };
	},

	/* Rates for a set of counters { key: { rx, tx, src, at } } captured at
	   `at`. Returns { next, rates }; next holds only keys present now, so
	   the state cannot grow with every station that ever associated. src
	   names where a key's counters come from (a switch port's: its chip,
	   'switch', or the kernel, none): a rate is only ever of two readings
	   of one source, so a key whose source changed starts over. A key with
	   its own at was read then, on its source's clock (a switch port's:
	   the device's monotonic clock), and is rated by it, never by when
	   the reply came in; that clock going back (the device started again)
	   starts the key over */
	rates: function(prevMap, counters, at) {
		var next = Object.create(null), rates = Object.create(null), self = this;
		Object.keys(obj(counters)).forEach(function(k) {
			var c = counters[k];
			if (!c) return;
			var p = own(prevMap, k) ? prevMap[k] : null;
			var cur = { at: finite(c.at) ? c.at : at, rx: num(c.rx), tx: num(c.tx), src: c.src || null };
			var r = p && (p.src !== cur.src || (finite(c.at) && cur.at < p.at)) ? { state: 'first' } : self.counterRate(p, cur);
			if (r.state === 'ok') rates[k] = { rx: r.rx, tx: r.tx };
			next[k] = r.state === 'skip' ? p : cur;
		});
		return { next: next, rates: rates };
	},

	/* luci.vantage.traffic hosts (luci-app-vantage-traffic, #110), checked
	   and cut to the plugin's own cap: { at, every, acct, partial, hw,
	   zeroed, counters: { mac: { rx, tx, at } } }, bytes from and to each
	   host since the plugin began counting it, or null. at is when the
	   plugin read its table (ms on the router's monotonic clock): the
	   rates come from two reads, whoever asked for them. Each counter
	   carries it, so that rates() starts a host over where that clock
	   went back (the router started again) */
	trafficHosts: function(reply) {
		var r = obj(reply), counters = Object.create(null);
		if (!finite(r.at) || !Array.isArray(r.hosts)) return null;
		r.hosts.slice(0, MAX_TRAFFIC_HOSTS).forEach(function(h) {
			h = obj(h);
			var mac = typeof h.mac === 'string' ? names.normMac(h.mac) : null;
			if (mac && !own(counters, mac) && finite(h.rx) && finite(h.tx) && h.rx >= 0 && h.tx >= 0) counters[mac] = { rx: h.rx, tx: h.tx, at: r.at };
		});
		var n = function(v) { return finite(v) && v > 0 ? Math.floor(v) : 0; };
		return {
			at: r.at, every: finite(r.every) && r.every >= 1000 ? r.every : 5000,
			acct: r.acct === true ? true : r.acct === false ? false : null,
			partial: r.partial === 'entries' || r.partial === 'time' ? r.partial : false,
			hw: n(r.hw), zeroed: n(r.zeroed), counters: counters
		};
	},

	/* luci.vantage.ports counters (#156): the byte counters a DSA switch
	   chip keeps for its ports, which count what it forwards from one
	   port to another too (the kernel's count what passes the CPU), as
	   the plugin read them with ethtool. Checked and cut to the plugin's
	   own cap: { state, counters: { port: { rx, tx, at } }, none } or
	   null; at: when the port was read, ms on the device's monotonic
	   clock, which its rate goes by (a port without it is not counted).
	   none: the answer says there is nothing to ask for (no DSA port, no
	   ethtool, or every port read with names the plugin does not know:
	   one driver, which says the same at every call). 'busy' (another
	   call was reading) is null too: no answer this time, never none.
	   swports: the same for the ports of a swconfig switch (#166), which
	   are no devices: { switch: { number: { rx, tx, at } } }, by the
	   switch's name and the port's number as swconfig has it */
	switchCounters: function(reply) {
		var r = obj(reply), ports = obj(r.ports), switches = obj(r.switches), counters = Object.create(null), swports = Object.create(null), read = 0, unknown = 0, left = MAX_SWITCH_PORTS;
		if (r.v !== 1 || SWITCH_STATES.indexOf(r.state) < 0) return null;
		function counted(p) {
			p = obj(p);
			if (p.error === 'unknown' || p.error === 'failed') { read++; if (p.error === 'unknown') unknown++; return null; }
			if (!(finite(p.rx_bytes) && finite(p.tx_bytes) && p.rx_bytes >= 0 && p.tx_bytes >= 0 && finite(p.at) && p.at >= 0)) return null;
			read++;
			return { rx: p.rx_bytes, tx: p.tx_bytes, at: p.at };
		}
		Object.keys(ports).slice(0, MAX_SWITCH_PORTS).forEach(function(n) {
			var c = AP_IFNAME.test(n) ? counted(ports[n]) : null;
			if (c) counters[n] = c;
		});
		Object.keys(switches).slice(0, MAX_SWITCH_PORTS).forEach(function(sw) {
			var nums = Object.create(null), any = false;
			if (!AP_IFNAME.test(sw)) return;
			Object.keys(obj(switches[sw])).forEach(function(num) {
				var c = /^(?:0|[1-9][0-9]?)$/.test(num) && +num < 64 && left-- > 0 ? counted(switches[sw][num]) : null;
				if (c) { nums[+num] = c; any = true; }
			});
			if (any) swports[sw] = nums;
		});
		return { state: r.state, counters: counters, swports: swports, none: r.state !== 'ok' || (read > 0 && unknown === read) };
	},

	/* ------------------------------------------------------------ uplink */

	isWireless: function(name, dev, known) {
		if (known && known.indexOf(name) >= 0) return true;
		if (dev && (dev.devtype === 'wlan' || dev.wireless === true)) return true;
		return WIRELESS_NAME.test(String(name || ''));
	},

	parseSpeed: function(s) {
		var m = String(s == null ? '' : s).match(/^(\d+)([FH])?/);
		if (!m || +m[1] <= 0) return null;
		return { mbps: +m[1], duplex: m[2] === 'H' ? 'half' : (m[2] === 'F' ? 'full' : null) };
	},

	/* The switch ports behind a port that is a VLAN on a swconfig switch
	   (eth1.1): `map` is luci.vantage wired's switches, `states` LuCI's
	   getSwconfigPortState replies by switch name. { name, vlan, ports:
	   [ { num, label, link, speed, alone } ], up } or null; link and speed
	   stay null while the switch has not answered; alone: the port is in
	   this one VLAN of its switch (the plugin's vlans: 1), so what it
	   carries is this VLAN's and nothing else. */
	switchOf: function(map, states, port) {
		var sw = typeof port === 'string' && own(map, port) ? obj(map[port]) : null;
		if (!sw || typeof sw.name !== 'string' || !/^[A-Za-z0-9_.-]{1,32}$/.test(sw.name) || !finite(sw.vlan)) return null;
		var state = own(states, sw.name) ? states[sw.name] : null, byNum = Object.create(null);
		arr(state).slice(0, 64).forEach(function(p) { p = obj(p); if (finite(p.port)) byNum[p.port] = p; });
		var known = Array.isArray(state) && state.length > 0, up = 0;
		var ports = arr(sw.ports).slice(0, 64).map(obj).filter(function(p) { return finite(p.num) && p.num >= 0 && p.num < 64; }).map(function(p) {
			var s = byNum[p.num], role = typeof p.role === 'string' && /^[a-z0-9]{1,16}$/.test(p.role) ? p.role.toUpperCase() : null;
			var link = known ? !!(s && s.link === true) : null;
			if (link) up++;
			return {
				num: p.num,
				alone: p.vlans === 1,
				/* "LAN 2" where board.json numbers the ports by role, else
				   swconfig's own number: four "LAN" would tell them apart */
				label: role && finite(p.index) ? role + ' ' + p.index : _('Port %d').format(p.num),
				link: link,
				speed: link && finite(s.speed) && s.speed > 0 ? { mbps: s.speed, duplex: s.duplex === true ? 'full' : s.duplex === false ? 'half' : null } : null
			};
		});
		return { name: sw.name, vlan: sw.vlan, ports: ports, up: known ? up : null };
	},

	speedLabel: function(sp) {
		if (!sp) return fmt.DASH;
		var v = sp.mbps >= 1000 ? _('%s Gbit/s').format(sp.mbps / 1000) : _('%s Mbit/s').format(sp.mbps);
		return v + (sp.duplex === 'full' ? ' · ' + _('full duplex') : sp.duplex === 'half' ? ' · ' + _('half duplex') : '');
	},

	/* lines beside the main one that the model lists (m.uplinks) */
	MAX_LINES: MAX_LINES,

	/* Pick the interface carrying traffic in/out of this device, and the
	   physical device its counters live on. Prefer interfaces with a default
	   route in the main table, as the kernel picks among them (groupLines):
	   real lines before tunnels, IPv4 before IPv6, then the lowest metric
	   (multi-WAN: the backup uplink has the higher one), with
	   wan/wan6/*wan* priority only on a tie. A softwire (DS-Lite, MAP-E,
	   464XLAT) carries IPv4 over the IPv6 uplink: the uplink shown is
	   the line, not the tunnel. Fall back to WAN names, then
	   the first up interface. A bridge, or a VLAN on one (br-lan.10), is
	   followed to its wired member (wireless members skipped): the port
	   given as `via` (where the bridge learned the gateway), else one with
	   a link, netifd 'ethernet' preferred. `port` is the member known to lead to the
	   gateway: `via`, or the bridge's only wired member; null when it has
	   several and the gateway's port is unknown. DSA with hardware
	   offload uses the conduit's counters. `kernel`: the kernel's
	   default routes (luci.vantage routes), or null; with a full-tunnel
	   VPN over the line, `tunnel` names it (ridingTunnel). */
	resolveUplink: function(ifaces, devs, wirelessNames, via, kernel) {
		devs = obj(devs);
		var g = groupLines(ifaces, devs, kernel)[0], up = upIfaces(ifaces);
		if (g) {
			var x = absorb(this.line(g.r.i, devs, wirelessNames, via), g), t = g.tunnel && g.tunnel.i;
			x.tunnel = t ? { iface: t.interface, proto: t.proto && t.proto !== 'none' ? t.proto : null, dev: t.l3_device || t.device, metric: g.tunnel.metric } : null;
			return x;
		}
		function named(re) { return up.filter(function(i) { return re.test(i.interface); })[0]; }
		/* An AP may retain an up, unmanaged WAN port without any routes. */
		var pick = named(/^wan$/) || named(/^wan6$/) || named(/wan/i) || up[0];
		return pick ? this.line(pick, devs, wirelessNames, via) : null;
	},

	/* The other lines to the internet beside `main` (resolveUplink's):
	   every other up interface with a default route in the main table
	   (failover by metric, mwan3), in the kernel's order, as groupLines
	   makes them: a softwire or a tunnel (WireGuard, OpenVPN, GRE, ...)
	   rides over another line and is not one of its own; 6rd, 6in4 or
	   6to4 IPv6 is part of the line when there is only one; a
	   default in another table (policy routing) is not ordinary
	   traffic's. A WAN that is down has no route: it stays a network
	   until it comes up. On a bridge, `viaOf(next hop, the line's
	   device)` names the port the bridge learned that gateway on; without
	   it a bridge with several wired ports keeps its own counters.
	   -> [ line, ... ] as resolveUplink's, without main */
	extraUplinks: function(ifaces, devs, wirelessNames, main, viaOf, kernel) {
		var self = this;
		if (!main) return [];
		devs = obj(devs);
		return groupLines(ifaces, devs, kernel).filter(function(g) {
			return g.l3.indexOf(main.l3dev) < 0 && !g.members.some(function(i) { return i.interface === main.iface; });
		}).map(function(g) {
			var r = defRoute(g.r.i), hop = r && r.nexthop;
			return absorb(self.line(g.r.i, devs, wirelessNames, hop && typeof viaOf === 'function' ? viaOf(hop, g.r.i.l3_device || g.r.i.device) : null, true), g);
		});
	},

	/* one line: the interface, the device its counters live on (see
	   resolveUplink), its addresses and its default route. `own`: on a
	   bridge with several wired ports and the gateway's port unknown,
	   the bridge's (or its VLAN's) own counters, not a guessed port's. */
	line: function(pick, devs, wirelessNames, via, own) {
		var self = this;
		devs = obj(devs);
		var l3 = pick.l3_device || pick.device, dev = l3, d = devs[dev], port = dev;
		var isBridge = function(x) { return !!x && (x.type === 'bridge' || x.devtype === 'bridge') && Array.isArray(x['bridge-members']); };
		var vlanOf = /^(.+)\.\d{1,4}$/.exec(dev);
		var br = isBridge(d) ? d : (vlanOf && isBridge(devs[vlanOf[1]])) ? devs[vlanOf[1]] : null;
		if (br) {
			var members = br['bridge-members'];
			var wired = members.filter(function(m) { return !self.isWireless(m, devs[m], wirelessNames); });
			var eth = wired.filter(function(m) { return devs[m] && devs[m].devtype === 'ethernet'; });
			var lit = function(m) { return devs[m] && devs[m].carrier === true; };
			/* a Wi-Fi member only as build() passes it: this device's own
			   client, mesh or WDS link that the gateway is heard on */
			var known = typeof via === 'string' && members.indexOf(via) >= 0 ? via : null;
			if (!known && own && wired.length > 1) port = null;
			else {
				var next = known || eth.filter(lit)[0] || wired.filter(lit)[0] || eth[0] || wired[0] || members[0];
				if (next) { dev = next; d = devs[dev] || null; }
				port = known || (wired.length === 1 ? wired[0] : null);
			}
		}

		/* PPPoE: flow offloading takes downloads past the session's own
		   counters, and the port under it counts everything (#92). Lines
		   that share the port go back to their own (ownConduits). */
		var under = pick.proto === 'pppoe' && typeof pick.device === 'string' && pick.device !== l3 && devs[pick.device] ? pick.device : null;
		var counted = under ? devs[under] : d, statsDev = under || dev;
		/* DSA with hardware flow offload usually counts offloaded traffic on
		   its conduit, not the port itself; keep the port when the conduit is
		   blind in a direction the port is actively counting (e.g. IPQ60xx, #266). */
		if (!under && d && d.devtype === 'dsa' && d['hw-tc-offload'] && d.conduit && devs[d.conduit]) {
			var cs = devs[d.conduit].statistics, ws = d.statistics;
			var blind = !!(cs && ws && ((num(cs.rx_bytes) === 0 && num(ws.rx_bytes) > 0) || (num(cs.tx_bytes) === 0 && num(ws.tx_bytes) > 0)));
			if (!blind) statsDev = d.conduit;
		}

		var route = defRoute(pick), hop = route && route.nexthop;
		return {
			iface: pick.interface,
			l3dev: l3,
			dev: dev,
			port: port,
			statsDev: statsDev,
			isWan: /wan/i.test(pick.interface),
			proto: pick.proto || null,
			uptime: finite(pick.uptime) ? pick.uptime : null,
			up: !!pick.up,
			carrier: d ? d.carrier !== false : null,
			speed: d ? this.parseSpeed(d.speed) : null,
			/* what the link could be at best (bestLink), or null */
			linkMax: bestLink(d),
			ipv4: cidrs(pick['ipv4-address']),
			ipv6: cidrs(pick['ipv6-address']),
			prefix6: prefixes(pick['ipv6-prefix']),
			gateway: hop && hop !== '0.0.0.0' && hop !== '::' ? hop : null,
			/* a tunnel's default route has no next hop: routed, without a gateway address */
			defaultRoute: !!route,
			metric: route ? metric(pick, route) : null,
			dns: arr(pick['dns-server']).filter(function(s) { return typeof s === 'string'; }),
			/* the interfaces the line is made of (wan, wan6) */
			ifaces: [ pick.interface ],
			stats: counted && counted.statistics ? counted.statistics : null,
			ownStats: d && d.statistics ? d.statistics : null
		};
	},

	/* The VLAN devices on the device a line is counted on that carry
	   another network of this device: eth0.3 for a LAN, on the eth0 an
	   untagged WAN is on (a switch's CPU port, or one port for
	   everything). The kernel counts their traffic on that device too,
	   so the line read download plus upload in both directions (#166);
	   lineRate takes them off. Only a VLAN with an interface of its own
	   up on it (a protocol, not unmanaged), itself or through its
	   bridge. Never for a line on a bridge, counted on the bridge or on
	   its port: what an access point's trunk carries for another of its
	   networks is bridged on, whatever protocol that network has here,
	   and counted once. With software flow offloading the kernel counts
	   on a VLAN's device only what goes out on it: the upload is right
	   then, the download still has the upload in it. -> [ device ] */
	lineVlans: function(line, devs, ifaces) {
		var on = line && line.statsDev, routed = Object.create(null);
		devs = obj(devs);
		if (typeof on !== 'string' || line.dev !== line.l3dev || obj(devs[on]).type === 'bridge' || obj(devs[on]).devtype === 'bridge') return [];
		upIfaces(ifaces).forEach(function(i) {
			if (!i.proto || i.proto === 'none') return;
			[ i.device, i.l3_device ].forEach(function(n) {
				if (typeof n !== 'string' || !devs[n]) return;
				routed[n] = true;
				arr(devs[n]['bridge-members']).forEach(function(m) { routed[m] = true; });
			});
		});
		return Object.keys(devs).filter(function(n) {
			var d = obj(devs[n]), m = VLAN_DEV.exec(n);
			return routed[n] === true && n !== line.dev && n !== line.l3dev && !!d.statistics && (d.devtype === 'vlan' || d.type === 'VLAN') &&
				(typeof d.parent === 'string' ? d.parent : m && m[1]) === on;
		});
	},

	/* The one port of a swconfig switch a line is (#166): the WAN port,
	   whose VLAN reaches this device as the line's device, tagged
	   (eth0.2) or untagged on the CPU's (eth0). Where that VLAN has this
	   one port and the port is in no other VLAN (alone: an IPTV VLAN on
	   the same port would be counted with it), its chip counts the line
	   and nothing else, which the kernel's counters of that device do
	   not: an untagged one carries the other VLANs too, and with flow
	   offloading the kernel sees only part of either. -> { sw, num, key }
	   (key: the name its counters go by among the devices'), or null:
	   which port is the line, or what else the port carries, is not
	   known then */
	lineChip: function(line, switches) {
		var sw = null, self = this;
		[ line && line.dev, line && line.statsDev ].some(function(n) { return !!(sw = self.switchOf(switches, null, n)); });
		var p = sw && sw.ports.length === 1 ? sw.ports[0] : null;
		return p && p.alone ? { sw: sw.name, num: p.num, key: sw.name + ':' + p.num } : null;
	},

	/* a line's rate from the devices' (rates): its device's, less the
	   VLANs lineVlans found on it; none while one of them has none */
	lineRate: function(line, rates) {
		var r = line && rates ? rates[line.statsDev] : null, minus = line ? arr(line.minus) : [];
		if (!r || !minus.length) return r || null;
		var rx = r.rx, tx = r.tx;
		if (minus.some(function(n) { var v = rates[n]; if (!v) return true; rx -= v.rx; tx -= v.tx; return false; })) return null;
		return { rx: Math.max(0, rx), tx: Math.max(0, tx) };
	},

	/* A router's line to the internet whose address is not its own on
	   the internet: 'private' (RFC 1918: a router in front of this one,
	   or the provider, translates too: double NAT) or 'shared' (RFC
	   6598, 100.64/10: the provider's own NAT), else null. Only a line
	   through a WAN interface: an access point's uplink is its LAN,
	   private as it should be. And only when every IPv4 address of the
	   line is one of the two: a modem's management address beside a
	   public one is no NAT. Any other block (documentation addresses
	   too) is none. */
	lineNat: function(x) {
		var self = this;
		var kinds = x && x.isWan ? arr(x.ipv4).map(function(a) {
			var o = self.parseIPv4(String(a).split('/')[0]);
			if (!o) return null;
			if (o[0] === 10 || (o[0] === 172 && o[1] >= 16 && o[1] <= 31) || (o[0] === 192 && o[1] === 168)) return 'private';
			return o[0] === 100 && o[1] >= 64 && o[1] <= 127 ? 'shared' : null;
		}) : [];
		return kinds.length && kinds.every(Boolean) ? kinds[0] : null;
	},

	/* The device's other networks (lan, guest, a VPN, ...): every
	   interface except loopback and the uplinks shown (a line or a list
	   of them, with the interfaces each is made of; wan6 shares wan's
	   device) and the full-tunnel VPN drawn on the main one. One entry
	   per device, by interface name; `addrs` is every IPv4 address the
	   device has there, those of another network on it too (#213).
	   -> [ { name, proto, dev, up, ipv4, addrs } ] */
	networks: function(ifaces, uplinks) {
		var seen = Object.create(null);
		uplinks = arr(Array.isArray(uplinks) ? uplinks : [ uplinks ]).filter(Boolean);
		return arr(ifaces).filter(function(i) {
			return i && typeof i.interface === 'string' && i.interface !== 'loopback';
		}).sort(function(a, b) {
			return a.interface < b.interface ? -1 : a.interface > b.interface ? 1 : 0;
		}).map(function(i) {
			var dev = i.l3_device || i.device;
			var a4 = arr(i['ipv4-address']).filter(function(a) { return a && a.address; })[0];
			return {
				name: fmt.safeText(i.interface, 32),
				proto: typeof i.proto === 'string' ? fmt.safeText(i.proto, 24) : null,
				dev: typeof dev === 'string' && dev ? dev : null,
				up: !!i.up,
				ipv4: a4 ? a4.address + '/' + a4.mask : null,
				addrs: cidrs(i['ipv4-address']).slice(0, 8)
			};
		}).filter(function(n) {
			if (uplinks.some(function(u) {
				return n.name === u.iface || arr(u.ifaces).indexOf(n.name) >= 0 || (n.dev && n.dev === u.l3dev) ||
					!!(u.tunnel && (n.name === u.tunnel.iface || (n.dev && n.dev === u.tunnel.dev)));
			})) return false;
			if (n.dev && seen[n.dev]) {
				n.addrs.forEach(function(a) { if (seen[n.dev].addrs.length < 8 && seen[n.dev].addrs.indexOf(a) < 0) seen[n.dev].addrs.push(a); });
				return false;
			}
			if (n.dev) seen[n.dev] = n;
			return true;
		});
	},

	/* The networks this device has an address on, for its own node on
	   the path and for its details (#213): every interface but loopback,
	   a line to the internet too (an access point's LAN is its line;
	   networks() leaves the lines out). One entry per device, by
	   interface name, as networks() has them: up where any network on
	   the device is, with every IPv4 address the device has there, eight
	   at most, each with the network it is of and that network's own
	   state (an alias that is up under a first network that is down).
	   -> [ { name, dev, up, addrs: [ { addr, name, up } ] } ] */
	addrNets: function(ifaces) {
		var seen = Object.create(null), out = [];
		arr(ifaces).filter(function(i) {
			return i && typeof i.interface === 'string' && i.interface !== 'loopback';
		}).sort(function(a, b) {
			return a.interface < b.interface ? -1 : a.interface > b.interface ? 1 : 0;
		}).forEach(function(i) {
			var dev = i.l3_device || i.device, name = fmt.safeText(i.interface, 32), up = !!i.up;
			dev = typeof dev === 'string' && dev ? dev : null;
			var n = dev ? seen[dev] : null;
			if (!n) { out.push(n = { name: name, dev: dev, up: false, addrs: [] }); if (dev) seen[dev] = n; }
			if (up) n.up = true;
			cidrs(i['ipv4-address']).forEach(function(a) {
				var had = n.addrs.filter(function(x) { return x.addr === a; })[0];
				if (had) had.up = had.up || up;
				else if (n.addrs.length < 8) n.addrs.push({ addr: a, name: name, up: up });
			});
		});
		return out;
	},

	/* The device tree model is sometimes the SoC reference design
	   ("Qualcomm Technologies, Inc. IPQ5332/RDP442/..."); board_name
	   ("zyxel,nwa50be") names the actual product then. */
	deviceModel: function(board) {
		board = obj(board);
		var model = String(board.model || ''), m = String(board.board_name || '').match(/^([^,]+),(.+)$/);
		if (m && (!model || /Qualcomm Technologies|\bRDP\d|reference board|\bEVB\b|\bRFB\b/i.test(model)))
			return m[1].charAt(0).toUpperCase() + m[1].slice(1) + ' ' + m[2].toUpperCase();
		return model || board.board_name || null;
	},

	/* system board's release.builddate -> seconds since 1970, or null.
	   procd passes on the image's OPENWRT_BUILD_DATE, the build's
	   SOURCE_DATE_EPOCH as text; a custom build may put anything there
	   (a revision, a date in words), which is no date here. Plausible:
	   whole seconds from 2020 (no firmware this runs on is older) to
	   2100 */
	buildDate: function(v) {
		var n = typeof v === 'number' ? v : typeof v === 'string' && /^\d{9,10}$/.test(v) ? +v : NaN;
		return n >= 1577836800 && n < 4102444800 && n % 1 === 0 ? n : null;
	},

	/* ------------------------------------------------ address filtering */

	parseIPv4: function(s) {
		var m = typeof s === 'string' ? s.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/) : null;
		if (!m) return null;
		var out = [];
		for (var i = 1; i <= 4; i++) {
			if (m[i].length > 1 && m[i].charAt(0) === '0') return null;
			if (+m[i] > 255) return null;
			out.push(+m[i]);
		}
		return out;
	},

	/* an IPv6 address -> its eight groups, the same for every spelling
	   of it (::, leading zeros, case), or null; one with an IPv4 tail
	   or a zone is none here */
	parseIPv6: function(s) {
		var parts = typeof s === 'string' ? s.split('::') : [];
		if (parts.length < 1 || parts.length > 2) return null;
		var head = parts[0] ? parts[0].split(':') : [], tail = parts[1] ? parts[1].split(':') : [];
		var gap = 8 - head.length - tail.length, out = [];
		if (parts.length > 1 ? gap < 1 : gap !== 0) return null;
		for (; gap > 0; gap--) head.push('0');
		head = head.concat(tail);
		for (var i = 0; i < 8; i++) {
			if (!/^[0-9a-f]{1,4}$/i.test(head[i])) return null;
			out.push(parseInt(head[i], 16));
		}
		return out;
	},

	ipv4InSubnet: function(ip, net, mask) {
		var a = this.parseIPv4(ip), b = this.parseIPv4(net);
		mask = +mask;
		if (!a || !b || !(mask >= 0 && mask <= 32)) return false;
		for (var i = 0; i < 4; i++) {
			var bits = Math.max(0, Math.min(8, mask - i * 8));
			if (!bits) break;
			var m = (0xff << (8 - bits)) & 0xff;
			if ((a[i] & m) !== (b[i] & m)) return false;
		}
		return true;
	},

	/* host-hint IPv4 addresses inside one of the given subnets
	   ([ 'a.b.c.d/nn', ... ]); hints are keyed by MAC only, so a hint may
	   name any address. IPv6 link-local and global addresses are kept, at
	   most 8 addresses in all: a device cannot fill the page or the
	   reverse DNS queue with addresses. */
	hintAddrs: function(hint, subnets) {
		var self = this, out = [], MAX = 8;
		hint = obj(hint);
		arr(hint.ipaddrs).forEach(function(ip) {
			if (typeof ip !== 'string' || out.indexOf(ip) >= 0 || out.length >= MAX) return;
			if (!subnets.length || subnets.some(function(s) { var p = s.split('/'); return +p[1] >= 8 && self.ipv4InSubnet(ip, p[0], p[1]); }))
				out.push(ip);
		});
		arr(hint.ip6addrs).forEach(function(ip) {
			if (typeof ip === 'string' && /^[0-9a-f:]+$/i.test(ip) && ip.length <= 45 && out.indexOf(ip) < 0 && out.length < MAX) out.push(ip);
		});
		return out;
	},

	/* luci.vantage survey [ { mhz, noise } ] -> the noise floor (dBm) on
	   the channel at mhz, or null. A signed byte, as nl80211 carries it;
	   rpcd's iwinfo survey (1.0.19) gave some drivers' as an unsigned one
	   (ath12k: 146 for -110 dBm); 0 when the driver has none */
	surveyNoise: function(entries, mhz) {
		if (!mhz) return null;
		var e = arr(entries).filter(function(x) { return x && num(x.mhz) === mhz; })[0];
		var v = e ? num(e.noise) : 0;
		if (!v || v % 1) return null;
		if (v > 127 && v < 256) v -= 256;
		return v < 0 && v >= -128 ? v : null;
	},

	/* --------------------------------------------- paired access points */

	/* vantage.collector report -> the paired access points, checked again
	   here (types, ranges, MACs, caps), whatever the collector did:
	   [ { id, name, addr, state, error, age, info: { name, model, uptime }
	   or null, mac, macs: [ mac ], nodes: [ { id, ifname, ssid, bssid,
	   freq, channel, band, clients } ], sta: [ { mac, node, signal,
	   rxRate, txRate, rx, tx, connected } ], hosts: [ { mac, port, speed,
	   rx, tx } ], clients, wired, rate } ]. `name` and `mac` are the
	   pairing's; what the access point calls itself is in info, and
	   macs are the addresses it says are its own (#167). Only one in
	   state ok has macs, nodes,
	   stations (sta) and hosts: what it reports, which build() gives or
	   refuses it, counting what it gave in clients, wired and rate (0 and
	   null here); build() adds parent ({ id, name, port } of the access
	   point it is plugged into, or null) and depth, and lists each under
	   its parent; and port, the device of this one it is heard on where
	   it is reporting and has no parent, or null (not heard on a wired
	   port, or through a line to the internet). No reply (a failed call, nothing paired): [] */
	collectorAps: function(reply) {
		var self = this, out = [], ids = Object.create(null), total = 0;
		function unicast(v) {
			var m = names.normMac(v);
			return m && !names.isMulticastMac(m) && m !== '00:00:00:00:00:00' ? m : null;
		}
		function bps(v) { return finite(v) && v >= 0 && v <= MAX_BPS ? v : null; }
		function kbit(v) { return finite(v) && v > 0 && v <= MAX_BPS / 1000 ? v : null; }
		function addr(v) {
			if (typeof v !== 'string') return null;
			if (self.parseIPv4(v)) return v;
			return v.length <= 39 && v.indexOf(':') >= 0 && /^[0-9a-f:]+$/i.test(v) ? v : null;
		}
		/* a station's link as its access point saw it */
		function phyOf(p) {
			if (!p || typeof p !== 'object' || Array.isArray(p)) return null;
			function int(v, lo, hi) { return finite(v) && v % 1 === 0 && v >= lo && v <= hi ? v : null; }
			return { mhz: int(p.mhz, 1, 640), mcs: int(p.mcs, 0, 31), nss: int(p.nss, 1, 16),
				ht: p.ht === true, vht: p.vht === true, he: p.he === true, eht: p.eht === true, short_gi: p.sgi === true };
		}
		arr(obj(reply).aps).slice(0, MAX_APS).forEach(function(x) {
			x = obj(x);
			if (typeof x.id !== 'string' || !AP_ID.test(x.id) || ids[x.id]) return;
			ids[x.id] = true;
			var state = AP_STATES.indexOf(x.state) >= 0 ? x.state : 'error';
			var rep = x.report && typeof x.report === 'object' && !Array.isArray(x.report) ? x.report : null;
			/* ok without a report says nothing: as the collector's 'invalid' */
			if (state === 'ok' && !rep) state = 'error';
			var a = {
				id: x.id,
				name: typeof x.name === 'string' && AP_NAME.test(x.name) ? x.name : x.id,
				addr: addr(x.addr),
				state: state,
				/* ok may carry the last fetch's error: its report still stands */
				error: state === 'error' ? (AP_ERRORS.indexOf(x.error) >= 0 ? x.error : 'invalid')
					: state === 'offline' && AP_OFFLINE.indexOf(x.error) >= 0 ? x.error : null,
				age: finite(x.age) && x.age >= 0 ? x.age : null,
				info: rep ? {
					name: fmt.safeText(typeof rep.name === 'string' ? rep.name : '', 63) || null,
					model: fmt.safeText(typeof rep.model === 'string' ? rep.model : '', 64) || null,
					uptime: finite(rep.uptime) && rep.uptime >= 0 ? rep.uptime : null
				} : null,
				mac: rep ? unicast(rep.mac) : null,
				macs: [], nodes: [], sta: [], hosts: [], clients: 0, wired: 0, rate: null
			};
			if (state === 'ok') {
				var nodeOf = Object.create(null), seen = Object.create(null);
				arr(rep.macs).slice(0, MAX_AP_OWN).forEach(function(v) { var o = unicast(v); if (o && a.macs.indexOf(o) < 0) a.macs.push(o); });
				arr(rep.ssids).slice(0, MAX_AP_SSIDS).forEach(function(s) {
					s = obj(s);
					if (typeof s.ifname !== 'string' || !AP_IFNAME.test(s.ifname) || nodeOf[s.ifname]) return;
					var freq = finite(s.freq) && s.freq > 0 && s.freq < 100000 ? s.freq : null;
					var n = {
						id: s.ifname, ifname: s.ifname,
						ssid: fmt.safeText(typeof s.ssid === 'string' ? s.ssid : '', 32),
						bssid: unicast(s.bssid), freq: freq,
						channel: finite(s.channel) && s.channel > 0 && s.channel < 256 && s.channel % 1 === 0 ? s.channel : null,
						band: AP_BANDS.indexOf(s.band) >= 0 ? s.band : wifi.bandKey(null, freq),
						clients: 0
					};
					nodeOf[n.id] = n;
					a.nodes.push(n);
				});
				arr(rep.stations).slice(0, MAX_AP_STATIONS).forEach(function(s) {
					s = obj(s);
					var mac = unicast(s.mac), n = typeof s.ifname === 'string' && own(nodeOf, s.ifname) ? nodeOf[s.ifname] : null;
					if (!mac || !n || seen[mac] || total >= MAX_REMOTE_STATIONS) return;
					seen[mac] = true;
					total++;
					a.sta.push({
						mac: mac, node: n.id,
						signal: finite(s.signal) && s.signal >= -120 && s.signal <= -1 ? s.signal : null,
						rxRate: kbit(s.rxRate), txRate: kbit(s.txRate),
						rx: bps(s.rx), tx: bps(s.tx),
						connected: finite(s.connected) && s.connected >= 0 ? s.connected : null,
						rxPhy: phyOf(s.rxPhy), txPhy: phyOf(s.txPhy)
					});
				});
				seen = Object.create(null);
				arr(rep.wired).slice(0, MAX_AP_WIRED).forEach(function(w) {
					w = obj(w);
					var mac = unicast(w.mac);
					if (!mac || seen[mac] || typeof w.port !== 'string' || !AP_IFNAME.test(w.port)) return;
					seen[mac] = true;
					a.hosts.push({ mac: mac, port: w.port, speed: finite(w.speed) && w.speed > 0 && w.speed <= 4e6 ? w.speed : null, rx: bps(w.rx), tx: bps(w.tx) });
				});
			}
			out.push(a);
		});
		return out;
	},

	/* -------------------------------------------------------- WireGuard */

	/* luci.wireguard getWgInstances ({ wg0: { name, listen_port, peers:
	   [ { name, public_key, endpoint, allowed_ips, latest_handshake,
	   transfer_rx, transfer_tx, persistent_keepalive } ] } }, as `wg show
	   all dump` prints them: numbers as text, "(none)" and "off" for
	   nothing; no private or preshared key) -> the tunnels by name, at
	   most 8 with 128 peers each, checked here (types, ranges, caps)
	   whatever the plugin did: [ { name, port, peers: [ { id, key, name,
	   label, endpoint, allowed: [ cidr ], handshake, age, state, rx, tx,
	   keepalive } ] } ]. id is the peer's public key, to tell peers apart
	   and never to show; key is the one to show, shortened as LuCI
	   shortens it; name is its description in the configuration ('' for
	   none) and label that or the key. handshake is the time of the last
	   one (epoch seconds, 0 for none) and age the whole seconds since, by
	   `now` (epoch seconds; a handshake ahead of it is 0 old): state is
	   'never', 'recent' up to WG_RECENT_S and 'stale' past it. rx and tx
	   are the bytes received from the peer and sent to it (null when not
	   a count). The peers of a tunnel: those with a recent handshake
	   first, by label (not by its second: each makes a new one every two
	   minutes, and the rows would change places as they do), then the
	   others by their last one, the latest first, then those without, by
	   label. No reply: [] */
	WG_RECENT_S: WG_RECENT_S,
	wireguard: function(reply, now) {
		var out = [];
		function count(v, max) {
			if (typeof v === 'string' && /^\d{1,16}$/.test(v)) v = +v;
			return finite(v) && v >= 0 && v <= max && v % 1 === 0 ? v : null;
		}
		reply = obj(reply);
		/* a handshake cannot lie ahead: where this browser's clock is
		   behind the router's, the newest one is now */
		Object.keys(reply).forEach(function(ifname) {
			arr(obj(reply[ifname]).peers).forEach(function(p) {
				var hs = count(obj(p).latest_handshake, 0xffffffff);
				if (hs && finite(now) && hs > now) now = hs;
			});
		});
		Object.keys(reply).sort().forEach(function(ifname) {
			var x = obj(reply[ifname]), seen = Object.create(null), peers = [];
			/* a tunnel is an interface's name with its list of peers */
			if (!AP_IFNAME.test(ifname) || !Array.isArray(x.peers) || out.length >= MAX_WG_IFACES) return;
			x.peers.slice(0, MAX_WG_PEERS).forEach(function(p) {
				p = obj(p);
				var id = typeof p.public_key === 'string' && WG_KEY.test(p.public_key) ? p.public_key : null;
				if (!id || seen[id]) return;
				seen[id] = true;
				var key = id.slice(0, 5) + '…' + id.slice(-6);
				var name = fmt.safeText(typeof p.name === 'string' ? p.name.trim() : '', 48);
				var hs = count(p.latest_handshake, 0xffffffff) || 0;
				var age = hs && finite(now) ? Math.max(0, Math.floor(now - hs)) : null;
				peers.push({
					id: id, key: key, name: name, label: name || key,
					endpoint: typeof p.endpoint === 'string' && WG_ENDPOINT.test(p.endpoint) ? p.endpoint : null,
					allowed: arr(p.allowed_ips).filter(function(a) { return typeof a === 'string' && WG_CIDR.test(a); }).slice(0, MAX_WG_ALLOWED),
					handshake: hs, age: age,
					state: !hs ? 'never' : age != null && age <= WG_RECENT_S ? 'recent' : 'stale',
					rx: count(p.transfer_rx, Number.MAX_SAFE_INTEGER), tx: count(p.transfer_tx, Number.MAX_SAFE_INTEGER),
					keepalive: count(p.persistent_keepalive, 65535) || null
				});
			});
			peers.sort(function(a, b) {
				var ra = a.state === 'recent', rb = b.state === 'recent', la = a.label.toLowerCase(), lb = b.label.toLowerCase();
				return rb - ra || (ra ? 0 : b.handshake - a.handshake) || (la < lb ? -1 : la > lb ? 1 : 0) || (a.id < b.id ? -1 : 1);
			});
			out.push({ name: ifname, port: count(x.listen_port, 65535) || null, peers: peers });
		});
		return out;
	},

	/* ------------------------------------------------------------- UPnP */

	/* luci.upnp get_status ({ rules: [ { num, proto, extport, intaddr,
	   intport, descr, expires, host_hint } ] }, as luci-app-upnp's plugin
	   reads miniupnpd's maps from nft (or iptables) and their lease
	   file: descr is the client's own text, '' without a lease; expires
	   the seconds from the answer to the lease's end, which for a map
	   without one (its end 0) is below zero; host_hint the name the
	   host hints give the address; null where none does) -> the maps,
	   checked here whatever the plugin did, the first MAX_UPNP_MAPS
	   looked at: { maps: [ { proto, extport, addr, intport, descr, hint,
	   expires } ] by external port, then protocol, an external port and
	   protocol once; more: true where the reply had more rules than
	   were looked at }. expires null where the reply gives no end (none,
	   or a plugin without the field). No reply in that form (no rules
	   list) or rules of which none can be read: null, which is not "no
	   maps". No rules and an error text in their place (a build of the
	   plugin that answers so when it could not read the firewall, #205):
	   { failed: true }, the plugin's own word that it could not tell.
	   The plugin lists the IPv4 maps only (its nat chain): IPv6 pinholes
	   are in no reply */
	upnp: function(reply) {
		var self = this, out = [], seen = Object.create(null);
		if (!reply || typeof reply !== 'object' || Array.isArray(reply) || !Array.isArray(reply.rules)) return null;
		function port(v) {
			if (typeof v === 'string' && /^\d{1,5}$/.test(v)) v = +v;
			return finite(v) && v % 1 === 0 && v > 0 && v <= 65535 ? v : null;
		}
		reply.rules.slice(0, MAX_UPNP_MAPS).forEach(function(r) {
			r = obj(r);
			var proto = typeof r.proto === 'string' ? r.proto.toUpperCase() : '', ext = port(r.extport), to = port(r.intport);
			var addr = typeof r.intaddr === 'string' && self.parseIPv4(r.intaddr) ? r.intaddr : null;
			if (!UPNP_PROTO.test(proto) || !ext || !to || !addr || seen[proto + ' ' + ext]) return;
			seen[proto + ' ' + ext] = true;
			out.push({
				proto: proto, extport: ext, addr: addr, intport: to,
				descr: fmt.safeText(typeof r.descr === 'string' ? r.descr.trim() : '', 64),
				hint: names.cleanHostname(r.host_hint),
				expires: finite(r.expires) && r.expires > 0 && r.expires <= 0xffffffff ? Math.floor(r.expires) : null
			});
		});
		if (!out.length && reply.rules.length) return null;
		if (!out.length && typeof reply.error === 'string' && reply.error) return { failed: true };
		return {
			maps: out.sort(function(a, b) { return a.extport - b.extport || (a.proto < b.proto ? -1 : a.proto > b.proto ? 1 : 0); }),
			more: reply.rules.length > MAX_UPNP_MAPS
		};
	},

	/* --------------------------------------------------- provider tiles */

	/* A provider's answer (vantage.tile.<id> status, another package's)
	   in the form of contract version 1, or null. The answer:
	     { v: 1, title, icon?, state?, note?, every?, page?, items: [ item ] }
	     title  its name, 1-32 characters: an English text, looked up in
	            LuCI's catalogues as the dashboard's own are
	     icon   one of TILE_ICONS, the dashboard's own drawings
	     state  'ok', 'warn', 'err' or 'off': the dot by its name. Never a
	            health check, never the page title's mark
	     note   one line under the name, up to 64 characters, looked up
	            as the title is
	     every  how often its data changes, 5-300 s: it is asked no more
	            often than that (default: with every slow poll)
	     page   a LuCI page by its menu path ('admin/network/dhcp'),
	            linked where this login's menu has it
	     items  at most 8 (more are left out), each
	            { label, value | text | rows, unit?, rate?, max?, level?, trend?, total? }:
	            label  1-32 characters, looked up as the title is; one
	                   item a label (a second one is left out)
	            value  a number the dashboard writes out by its unit:
	                   '' (a count), '%', 'ms', 's' (a duration), 'dBm',
	                   'dB', 'MHz', 'B' (bytes) or 'bit/s'
	            rate   true: value is a counter, shown as its rate between
	                   two answers ('' a second; 'B' as traffic, in the
	                   speed unit picked)
	            max    above 0: a meter, value of max (not with rate)
	            text   instead of a value: up to 48 characters, as it is
	            rows   instead of either (#188): a list, two a tile (a
	                   third is left out), of rows of 1-3 texts of up
	                   to 48 characters, as they are: the first 8 rows
	                   with a first text, of the first 32 looked at. A
	                   list without one is left out
	            total  with rows: how many rows there are in all when it
	                   sends fewer, a whole number from those it sent up
	                   to 10^6; else the rows sent count, those past the
	                   32nd unread
	            level  'ok', 'warn', 'err' or 'off': the value's colour
	            trend  true: the page keeps its values and draws them
	   A key it does not know is left out, so a later version can add
	   one; an item not of this form is left out, and an answer without
	   v 1 and a title is none. Text is made safe and cut to its length
	   (fmt.safeText), and one with nothing to see is none (TILE_VISIBLE).
	   -> { title, icon, state, note, every, page: [ step ] | null, items:
	   [ { label, value, text, unit, rate, max, level, trend } ] }; value
	   is null for a text, text null for a value. A list's item has
	   value and text null, unit '', no rate, max, level or trend, and
	   rows: [ [ text ] ] and more: the rows not shown */
	TILE_ICONS: TILE_ICONS,
	tile: function(reply) {
		function str(v, max) {
			if (typeof v !== 'string') return null;
			v = fmt.safeText(v.trim(), max);
			return v && TILE_VISIBLE.test(v) ? v : null;
		}
		function level(v) { return TILE_LEVELS.indexOf(v) >= 0 ? v : null; }
		function value(v) { return finite(v) && Math.abs(v) < TILE_NUM_MAX ? v : null; }
		/* a list's rows, each a first text to see and up to two more (one
		   with nothing to see dropped), and how many it does not show */
		function list(l, total) {
			var rows = [], found = 0;
			l.slice(0, MAX_TILE_ROWS * 4).forEach(function(r) {
				var first = Array.isArray(r) ? str(r[0], 48) : null;
				if (!first || ++found > MAX_TILE_ROWS) return;
				rows.push([ first ].concat(r.slice(1, TILE_ROW_TEXTS).map(function(s) { return str(s, 48); }).filter(Boolean)));
			});
			var sent = found + Math.max(0, l.length - MAX_TILE_ROWS * 4);
			var all = finite(total) && total % 1 === 0 && total >= sent && total <= TILE_TOTAL_MAX ? total : sent;
			return { rows: rows, more: all - rows.length };
		}
		if (!reply || typeof reply !== 'object' || Array.isArray(reply) || reply.v !== TILE_V) return null;
		var title = str(reply.title, 32);
		if (!title) return null;
		var every = finite(reply.every) && reply.every % 1 === 0 && reply.every >= TILE_EVERY_MIN && reply.every <= TILE_EVERY_MAX ? reply.every : null;
		var page = typeof reply.page === 'string' && TILE_PAGE.test(reply.page) ? reply.page.split('/') : null;
		var seen = Object.create(null), items = [], lists = 0;
		arr(reply.items).slice(0, MAX_TILE_ITEMS * 4).forEach(function(x) {
			if (items.length >= MAX_TILE_ITEMS || !x || typeof x !== 'object' || Array.isArray(x)) return;
			var label = str(x.label, 32), unit = x.unit == null ? '' : x.unit, rate = x.rate === true;
			if (!label || seen[label.toLowerCase()] || TILE_UNITS.indexOf(unit) < 0) return;
			/* a list instead of a value: two a tile, with a row to show, no rate */
			if (x.rows != null) {
				var l = lists >= MAX_TILE_LISTS || rate || !Array.isArray(x.rows) ? null : list(x.rows, x.total);
				if (!l || !l.rows.length) return;
				lists++;
				seen[label.toLowerCase()] = true;
				items.push({ label: label, value: null, text: null, unit: '', rate: false, max: null, level: null, trend: false, rows: l.rows, more: l.more });
				return;
			}
			var v = value(x.value), t = v == null ? str(x.text, 48) : null;
			if (v == null && t == null) return;
			/* a counter's rate is of a count or of bytes, and never below zero */
			if (rate && (v == null || v < 0 || (unit !== '' && unit !== 'B'))) return;
			seen[label.toLowerCase()] = true;
			var max = !rate && v != null && finite(x.max) && x.max > 0 && x.max < TILE_NUM_MAX ? x.max : null;
			items.push({ label: label, value: v, text: t, unit: v == null ? '' : unit, rate: rate, max: max, level: level(x.level), trend: v != null && x.trend === true });
		});
		return {
			title: title, icon: TILE_ICONS.indexOf(reply.icon) >= 0 ? reply.icon : TILE_ICONS[0], state: level(reply.state),
			note: str(reply.note, 64), every: every, page: page, items: items
		};
	},

	/* ------------------------------------------------------------ ports */

	/* The device's Ethernet ports, for the Ports tile, from what the
	   dashboard reads anyway: no call and no grant of their own. `devs`
	   is network.device status. A port is
	   - a switch's port under DSA (devtype dsa);
	   - an Ethernet adapter of its own (devtype ethernet: netifd's word
	     for an Ethernet device the kernel gives no other type, so never
	     a bridge, a VLAN, a bond, a tunnel or a WireGuard device) whose
	     driver names a link mode it supports: a veth pair, a tap and a
	     virtual machine's paravirtual adapter name none, and nothing
	     else here tells those from a port. Never a wireless one
	     (isWireless), a conduit (the CPU's side of a DSA switch, which
	     its ports name) or the CPU's side of a swconfig switch;
	   - a swconfig switch's port, as luci.vantage wired maps them by
	     VLAN device (`switches`) with the links LuCI reports (`states`,
	     see switchOf): each once, whatever VLANs it is in.
	   netifd lists the devices the configuration uses: a port that no
	   interface and no bridge names is not among them.
	   `hosts` are the wired hosts (build's), counted on the port they
	   were learned on; `lines` the lines to the internet (build's
	   uplinks), each marking the port it leaves through: its known port,
	   or the port under its VLAN or its PPPoE session, never a bridge
	   member that was only guessed. A swconfig VLAN's hosts and line are
	   one switch port's only where the VLAN has one port, or one with a
	   link.
	   -> [ { id, name, kind: 'dsa' | 'eth' | 'switch', dev, devs, link,
	          speed, counters, hosts, lines: [ interface ], sw } ] in name
	   order, the swconfig ports last, MAX_PORTS at most. id: the device's
	   name, or '<switch> <number>' (no device has a space in its name);
	   devs: the devices whose hosts are this port's (a swconfig port's:
	   the device of every VLAN it is the one port of), dev the first of
	   them, or null; link: true, false
	   or null (a switch that has not answered); counters: { rxErrors,
	   txErrors, rxDropped, txDropped, collisions } since boot, null for
	   a swconfig port (it has none here); hosts: null where they cannot
	   be told apart by port; sw: { name, num } of a swconfig port */
	MAX_PORTS: MAX_PORTS,
	ports: function(devs, switches, states, wirelessNames, hosts, lines) {
		var self = this, out = [], byDev = Object.create(null), byVlan = Object.create(null), bySw = Object.create(null);
		var conduit = Object.create(null), cpu = Object.create(null), only = Object.create(null);
		devs = obj(devs);
		switches = obj(switches);
		function count(v) { return finite(v) && v > 0 ? v : 0; }
		function parts(n) { return String(n).match(/\d+|\D+/g) || []; }
		/* lan2 before lan10 */
		function natural(a, b) {
			var x = parts(a), y = parts(b);
			for (var i = 0; i < x.length && i < y.length; i++) {
				if (x[i] === y[i]) continue;
				if (/^\d/.test(x[i]) && /^\d/.test(y[i]) && +x[i] !== +y[i]) return +x[i] - +y[i];
				return x[i] < y[i] ? -1 : 1;
			}
			return x.length - y.length;
		}
		Object.keys(devs).forEach(function(n) { var c = obj(devs[n]).conduit; if (typeof c === 'string') conduit[c] = true; });
		Object.keys(switches).forEach(function(n) { cpu[n] = cpu[under(n)] = true; });

		Object.keys(devs).forEach(function(n) {
			var d = obj(devs[n]);
			/* a device on another (a macvlan, which the kernel gives no
			   type of its own and its parent's link modes) is no port */
			if (typeof d.parent === 'string') return;
			if (d.devtype !== 'dsa' && !(d.devtype === 'ethernet' && arr(d['link-supported']).length && !conduit[n] && !cpu[n])) return;
			if (self.isWireless(n, d, wirelessNames)) return;
			var s = obj(d.statistics), link = d.carrier === true ? true : d.carrier === false ? false : null;
			out.push(byDev[n] = {
				id: n, name: fmt.safeText(n, 32), kind: d.devtype === 'dsa' ? 'dsa' : 'eth', dev: n, devs: [ n ],
				link: link, speed: link ? self.parseSpeed(d.speed) : null,
				counters: { rxErrors: count(s.rx_errors), txErrors: count(s.tx_errors), rxDropped: count(s.rx_dropped), txDropped: count(s.tx_dropped), collisions: count(s.collisions) },
				hosts: 0, lines: [], sw: null
			});
		});

		Object.keys(switches).sort().forEach(function(dev) {
			var sw = self.switchOf(switches, states, dev);
			if (!sw) return;
			var lit = sw.ports.filter(function(p) { return p.link; });
			var one = sw.ports.length === 1 ? sw.ports[0] : lit.length === 1 ? lit[0] : null;
			sw.ports.forEach(function(p) {
				var id = sw.name + ' ' + p.num, e = bySw[id];
				if (!e) out.push(e = bySw[id] = { id: id, name: p.label, kind: 'switch', dev: null, devs: [], link: p.link, speed: p.speed, counters: null, hosts: null, lines: [], sw: { name: sw.name, num: p.num } });
				/* a port tagged in several VLANs is the one port of each:
				   its hosts are those of each one's device (devs; dev is
				   the first), a line on any leaves through it */
				if (p !== one) return;
				only[dev] = byVlan[dev] = e;
				if (!e.dev) { e.dev = dev; e.hosts = 0; }
				e.devs.push(dev);
			});
		});

		arr(hosts).forEach(function(h) {
			var e = h && !h.ap && typeof h.port === 'string' ? byDev[h.port] || byVlan[h.port] : null;
			if (e) e.hosts++;
		});
		arr(lines).forEach(function(x) {
			/* without a default route it is no line out: the network the
			   uplink falls back to while every line is down */
			if (!x || typeof x.iface !== 'string' || x.defaultRoute === false) return;
			/* a line that is not on a bridge: the device under its PPPoE session too */
			var names = [ x.port ].concat(x.port && x.port === x.l3dev ? [ x.statsDev ] : []), e = null, name = fmt.safeText(x.iface, 32);
			function at(n) { return typeof n === 'string' ? byDev[n] || only[n] || byDev[under(n)] || null : null; }
			/* the device itself, or the one a macvlan or a named VLAN is on */
			names.forEach(function(n) { if (!e && typeof n === 'string') e = at(n) || at(obj(devs[n]).parent); });
			if (e && e.lines.indexOf(name) < 0) e.lines.push(name);
		});

		return out.sort(function(a, b) {
			return (a.sw ? 1 : 0) - (b.sw ? 1 : 0) || (a.sw ? natural(a.sw.name, b.sw.name) || natural(a.name, b.name) || a.sw.num - b.sw.num : natural(a.id, b.id));
		}).slice(0, MAX_PORTS);
	},

	/* The interfaces hostapd made for the VLANs of an access point
	   interface, where a password or RADIUS gives a station its VLAN
	   (#164): luci.vantage wireless names them (vlans), since iwinfo
	   lists the stations on one under it alone. Checked: names of
	   devices, none an interface of a radio's own list, each once,
	   MAX_VLAN_IFS in all. -> { ifname: [ name ] } */
	wifiVlans: function(wifi) {
		var out = Object.create(null), taken = Object.create(null), n = 0;
		wifi = obj(wifi);
		function each(f) {
			Object.keys(wifi).sort().forEach(function(rn) {
				arr(obj(wifi[rn]).interfaces).forEach(function(i) { if (i && typeof i === 'object' && typeof i.ifname === 'string') f(i); });
			});
		}
		each(function(i) { taken[i.ifname] = true; });
		each(function(i) {
			arr(i.vlans).forEach(function(v) {
				if (typeof v !== 'string' || !AP_IFNAME.test(v) || taken[v] || n >= MAX_VLAN_IFS) return;
				taken[v] = true;
				n++;
				(out[i.ifname] || (out[i.ifname] = [])).push(v);
			});
		});
		return out;
	},

	/* ------------------------------------------------------------ model */

	/* raw: { board, info, ifaces, devs, wifi, iwinfo: { ifname: info },
	          assoc: { ifname: [ station ] }, hapd: { ifname: { clients } },
	          hapdStatus: { ifname: status }, hints, aliases, rdns, mdns,
	          fdb: [ luci.vantage wired host ] (-> wiredHosts),
	          neigh: [ luci.vantage wired neighbour ] (-> wiredHosts too),
	          routes: [ luci.vantage routes route ] or null,
	          collector: vantage.collector report or null,
	          vendor: fn(mac) -> name|null } */
	build: function(raw) {
		raw = raw || {};
		var self = this, board = obj(raw.board), info = obj(raw.info), devs = obj(raw.devs), hints = obj(raw.hints);
		var wifiDevs = obj(raw.wifi), iw = obj(raw.iwinfo), assoc = obj(raw.assoc), hapd = obj(raw.hapd), hstat = obj(raw.hapdStatus);

		var radios = [], ssids = [], clients = [], wlNames = [], vlansOf = this.wifiVlans(wifiDevs);

		Object.keys(wifiDevs).sort().forEach(function(rname) {
			var r = obj(wifiDevs[rname]), cfg = obj(r.config), rIw = obj(r.iwinfo);
			var ifs = arr(r.interfaces).filter(function(i) { return i && typeof i === 'object'; });
			var firstIf = ifs.filter(function(i) { return i.ifname && own(iw, i.ifname); })[0];
			var info0 = firstIf ? obj(iw[firstIf.ifname]) : {};
			var band = wifi.bandKey(cfg.band, info0.frequency || rIw.frequency);
			/* a radio read from the config (luci.vantage wireless without
			   netifd: vendor drivers such as mtkwifi) has no run state, and
			   its driver may report less than it runs: mtkwifi's iwinfo
			   stops at HE with EHT configured. On 802.11be MLO links iwinfo
			   has no MLO_LINKS support and returns htmode 'NOHT' (and an
			   out-of-band frequency), so a configured HT/VHT/HE/EHT mode
			   wins over NOHT or absent runtime htmode (#250). Elsewhere
			   iwinfo wins. */
			var fromCfg = r.source === 'config', cfgHt = wifi.htmode(cfg.htmode), iwHt = wifi.htmode(info0.htmode);
			var htmode = cfgHt.std && (!iwHt.std || (fromCfg && cfgHt.std === 'EHT')) ? cfg.htmode : (info0.htmode || cfg.htmode || null);
			var ht = wifi.htmode(htmode);
			var chan = num(info0.channel || rIw.channel || cfg.channel) || null;
			var live = ifs.some(function(i) { return typeof i.ifname === 'string' && own(iw, i.ifname) && num(obj(iw[i.ifname]).channel) > 0; });
			/* the noise floor every poll from the survey, on the channel
			   hostapd says the radio is on (iwinfo info's may be 30 s old);
			   on MLO links iwinfo can report an out-of-band frequency (#250) */
			var svIf = ifs.filter(function(i) { return i.ifname && raw.survey && own(raw.survey, i.ifname); })[0];
			var stIf = ifs.filter(function(i) { return i.ifname && own(hstat, i.ifname) && num(obj(hstat[i.ifname]).freq) > 0; })[0];
			var stFreq = stIf ? num(obj(hstat[stIf.ifname]).freq) : 0;
			var iwFreq = num(info0.frequency || rIw.frequency) || 0;
			var limits = wifi.BANDS[band];
			var inBand = function(f) { return limits && f >= limits.lo && f <= limits.hi; };
			var fromChannel = wifi.chanFreq(band, chan);
			var freq = inBand(iwFreq) ? iwFreq : inBand(stFreq) ? stFreq : inBand(fromChannel) ? fromChannel : null;
			var svNoise = svIf ? self.surveyNoise(raw.survey[svIf.ifname], (inBand(stFreq) ? stFreq : 0) || freq || 0) : null;
			var noiseRaw = svNoise != null ? svNoise : (finite(info0.noise) ? info0.noise : (finite(rIw.noise) ? rIw.noise : null));
			var radio = {
				id: rname,
				band: band,
				bandLabel: wifi.bandLabel(band),
				up: r.up === true || (fromCfg && live),
				disabled: r.disabled === true || cfg.disabled === true || cfg.disabled === '1',
				pending: r.pending === true,
				channel: chan,
				auto: cfg.channel === 'auto',
				centre: num(info0.center_chan1 || rIw.center_chan1) || null,
				freq: freq,
				width: ht.width,
				std: ht.std,
				gen: wifi.genName(ht.std, band),
				htmode: htmode,
				txpower: finite(info0.txpower) ? info0.txpower : (finite(rIw.txpower) ? rIw.txpower : null),
				txpowerCfg: cfg.txpower != null && isFinite(+cfg.txpower) ? +cfg.txpower : null,
				noise: wifi.noise(noiseRaw),
				noiseRaw: noiseRaw,
				country: cfg.country || rIw.country || null,
				hwmodes: arr(rIw.hwmodes || info0.hwmodes).join('/'),
				airtime: null,
				ifnames: [],
				ssids: [],
				clients: 0,
				legacy: 0
			};
			radio.spectrum = wifi.spectrum(band, chan, radio.centre, radio.width, radio.htmode);

			ifs.forEach(function(i) {
				var ic = obj(i.config), ifname = typeof i.ifname === 'string' ? i.ifname : null;
				/* luci.vantage wireless has no iwinfo part: the view's
				   iwinfo info replies stand in for it, and for a network
				   without one (the view asks once a radio), hostapd's
				   get_status gives the same BSSID and SSID */
				var iiw = obj(i.iwinfo || (ifname && own(iw, ifname) ? iw[ifname] : null));
				if (ifname) { radio.ifnames.push(ifname); wlNames.push(ifname); }
				var st = ifname ? obj(hstat[ifname]) : {};
				var stText = function(v) { return typeof v === 'string' ? v : ''; };
				var air = obj(st.airtime);
				if (num(air.time) > 0 || num(air.utilization) > 0)
					radio.airtime = Math.max(radio.airtime || 0, Math.min(100, num(air.utilization) / 2.55));
				var ss = {
					id: ifname || (rname + ':' + (i.section || ssids.length)),
					ifname: ifname,
					section: typeof i.section === 'string' ? i.section : null,
					radio: rname,
					band: band,
					ssid: fmt.safeText(ic.ssid || iiw.ssid || stText(st.ssid) || '', 32),
					mode: ic.mode || 'ap',
					hidden: ic.hidden === true || ic.hidden === '1',
					security: wifi.security(ic.encryption),
					pmf: +ic.ieee80211w || 0,
					networks: arr(ic.network),
					bssid: fmt.mac(iiw.bssid || stText(st.bssid) || ic.macaddr || ''),
					up: radio.up && !!ifname && (!devs[ifname] || devs[ifname].up !== false),
					/* the interfaces of its VLANs (wifiVlans): Wi-Fi ports too */
					vlans: (ifname && vlansOf[ifname]) || [],
					clients: 0
				};
				ss.vlans.forEach(function(v) { wlNames.push(v); });
				radio.ssids.push(ss.id);
				ssids.push(ss);
			});
			radios.push(radio);
		});

		var kernel = Array.isArray(raw.routes) ? raw.routes : null;
		var uplink = this.resolveUplink(raw.ifaces, devs, wlNames, null, kernel);
		var subnets = uplink ? uplink.ipv4 : [];
		/* a station's addresses are in its network's subnets (the SSID's
		   network, 'lan'), not the uplink's: on a router the uplink is the
		   WAN, and its subnet would leave a station only its IPv6 ones */
		var netSubnets = Object.create(null);
		arr(raw.ifaces).forEach(function(i) {
			if (i && typeof i.interface === 'string' && !netSubnets[i.interface])
				netSubnets[i.interface] = arr(i['ipv4-address']).map(function(a) { return a && a.address ? a.address + '/' + a.mask : null; }).filter(Boolean);
		});
		function ssidSubnets(ss) {
			var out = [];
			arr(ss.networks).forEach(function(n) { arr(netSubnets[n]).forEach(function(s) { if (out.indexOf(s) < 0) out.push(s); }); });
			return out.length ? out : subnets;
		}
		/* a station on the interface of a VLAN is on another network
		   than its SSID's: any of this device's but a routed line's own
		   (the provider's subnet), since the bridge that interface is in
		   is not netifd's to know everywhere */
		var anySubnets = [], routed = uplink && uplink.dev === uplink.l3dev ? uplink.iface : null;
		Object.keys(netSubnets).forEach(function(n) {
			if (n !== 'loopback' && n !== routed) netSubnets[n].forEach(function(s) { if (anySubnets.indexOf(s) < 0) anySubnets.push(s); });
		});
		function staSubnets(ss, via) { return via && anySubnets.length ? anySubnets : ssidSubnets(ss); }
		/* the network a client's address is in (#178), for one whose own
		   entry names none (a paired access point's, a station on a
		   VLAN's interface): of the networks that are up, the one with
		   the longest prefix that holds its first IPv4 address in any,
		   whatever the dump's order; where two hold it as closely, not
		   known (null). A guess for the list's groups only (groupNet):
		   no row, detail or count shows it */
		var upNets = [];
		upIfaces(raw.ifaces).forEach(function(i) {
			arr(i['ipv4-address']).forEach(function(a) {
				if (a && self.parseIPv4(a.address) && finite(a.mask)) upNets.push({ name: fmt.safeText(i.interface, 32), addr: a.address, mask: a.mask });
			});
		});
		function netOf(ips) {
			var hit = null;
			arr(ips).some(function(ip) {
				var best = -1, on = [];
				if (self.parseIPv4(ip)) upNets.forEach(function(n) {
					if (!self.ipv4InSubnet(ip, n.addr, n.mask) || n.mask < best) return;
					if (n.mask > best) { best = n.mask; on = []; }
					if (on.indexOf(n.name) < 0) on.push(n.name);
				});
				hit = on.length === 1 ? on[0] : null;
				return on.length > 0;
			});
			return hit;
		}

		function hintOf(mac) { return obj(hints[mac.toUpperCase()] || hints[mac]); }
		/* a network's stations: its interface's, then those on the
		   interfaces of its VLANs, each with that interface (via) */
		function stationsOf(ss) {
			var out = arr(assoc[ss.ifname]).map(function(s) { return { s: s, via: null }; });
			ss.vlans.forEach(function(v) { arr(assoc[v]).forEach(function(s) { out.push({ s: s, via: v }); }); });
			return out;
		}

		/* mDNS names only where they are unambiguous across all stations */
		var everyone = [], apSta = Object.create(null);
		ssids.forEach(function(ss) {
			if (ss.ifname) stationsOf(ss).forEach(function(e) {
				var s = e.s, mac = s && names.normMac(s.mac);
				if (!mac) return;
				everyone.push({ mac: mac, ips: self.hintAddrs(hintOf(mac), staSubnets(ss, e.via)) });
				/* a station of an access point interface: one host using
				   this device. The far end of a client or mesh interface
				   is no such station */
				if (ss.mode !== 'sta' && ss.mode !== 'mesh') apSta[mac] = true;
			});
		});
		/* wired hosts: what the bridges learned on ports that are not
		   Wi-Fi, once per MAC (the entry heard last, a learned one before
		   a static one), stations left out */
		var staMacs = Object.create(null), fdb = Object.create(null), wiredMacs = [];
		everyone.forEach(function(e) { staMacs[e.mac] = true; });
		arr(raw.fdb).forEach(function(h) {
			var mac = h && names.normMac(h.mac);
			if (!mac || staMacs[mac] || typeof h.port !== 'string' || self.isWireless(h.port, devs[h.port], wlNames)) return;
			var seen = finite(h.seen) && h.seen >= 0 ? h.seen : null, prev = fdb[mac];
			if (prev && (seen == null || (prev.seen != null && prev.seen <= seen))) return;
			if (!prev) wiredMacs.push(mac);
			fdb[mac] = { port: h.port, bridge: typeof h.bridge === 'string' ? h.bridge : null, vlan: finite(h.vlan) ? h.vlan : null, seen: seen };
		});
		/* the MACs the host hints give an address, each once. An IPv6
		   address by its value: it has many spellings (a pairing keeps the
		   one it was given, the hints have their own). Text with a colon
		   that is no IPv6 address equals nothing. One index a build, for
		   every access point and line that asks */
		function addrKey(x) {
			var g = self.parseIPv6(x);
			return g ? g.join(':') : typeof x === 'string' && x.indexOf(':') < 0 ? x.toLowerCase() : null;
		}
		var heldBy = Object.create(null);
		Object.keys(hints).forEach(function(k) {
			var h = obj(hints[k]), m = names.normMac(k);
			if (m) arr(h.ipaddrs).concat(arr(h.ip6addrs)).forEach(function(x) {
				var key = addrKey(x);
				if (key == null) return;
				if (!heldBy[key]) heldBy[key] = [];
				if (heldBy[key].indexOf(m) < 0) heldBy[key].push(m);
			});
		});
		function holders(addr) {
			var key = addrKey(addr);
			return key != null && heldBy[key] ? heldBy[key].slice() : [];
		}
		/* a gateway, by the address the host hints give it; on a bridge
		   with several ports a line is the port it was learned on. Any
		   device can have the hints list an address under its MAC (one ARP
		   request does it), so among several holders of a line's next hop
		   the bridges' entries decide: every one luci.vantage wired gave
		   for a host, not the one kept (fdb), since a router's MAC is on
		   every bridge of a wire that carries its VLANs. A holder heard on
		   the line (l3: its device) goes before one heard on no bridge,
		   and that one before one heard only elsewhere. Two of one kind:
		   none, unknown rather than the wrong one. A station of an access
		   point interface is never the gateway unless it is heard over a
		   link of its own (wifiLink, below), nor is a host heard only in
		   other VLANs of the line's own bridge, nor one heard only
		   elsewhere where the far end has no MAC (PPP, a modem, a tunnel).
		   A lone holder heard elsewhere is believed otherwise, as before:
		   the bridges of a wire's other VLANs hear the real gateway like
		   that */
		var l3devs = Object.create(null);
		arr(raw.ifaces).forEach(function(i) { var d = i && (i.l3_device || i.device); if (typeof d === 'string') l3devs[d] = true; });
		function rowsOf(mac) {
			return arr(raw.fdb).filter(function(h) { return h && names.normMac(h.mac) === mac && typeof h.port === 'string' && typeof h.bridge === 'string'; });
		}
		/* the bridge of a line, and its VLAN there: br-lan.10 is VLAN 10
		   of br-lan, br-lan the bridge itself */
		function lineOf(l3) {
			var v = /^(.+)\.(\d{1,4})$/.exec(l3 || '');
			return v ? { bridge: v[1], vid: +v[2] } : { bridge: l3, vid: null };
		}
		/* an entry is on a line that is its bridge, unless its VLAN is
		   another network's device there (br-lan.20); and on a line that
		   is a VLAN of its bridge when it is in that VLAN or names none */
		function onLine(h, l3) {
			var at = lineOf(l3);
			if (h.bridge === l3) return !(finite(h.vlan) && l3devs[l3 + '.' + h.vlan]);
			return at.vid != null && h.bridge === at.bridge && (!finite(h.vlan) || h.vlan === at.vid);
		}
		function noMac(l3) {
			var d = obj(devs[l3]);
			return /^(ppp|pppoe-|pppoa-|pptp-|l2tp-|wwan)/.test(l3 || '') || /^(ppp|wwan)$/.test(d.devtype || '') || TUNNEL_DEV.test(d.devtype || '') || d.type === 'tunnel';
		}
		function macOf(addr, l3) {
			var here = [], quiet = [], off = [], bridge = lineOf(l3).bridge;
			holders(addr).forEach(function(mac) {
				var rows = rowsOf(mac);
				if (apSta[mac] && !rows.some(function(h) { return wifiLink(h.port); })) return;
				if (!l3 || !rows.length) quiet.push(mac);
				else if (rows.some(function(h) { return onLine(h, l3); })) here.push(mac);
				else if (!rows.every(function(h) { return h.bridge === bridge && finite(h.vlan); })) off.push(mac);
			});
			var of = here.length ? here : quiet.length ? quiet : noMac(l3) ? [] : off;
			return of.length === 1 ? of[0] : null;
		}
		/* the wired port a line's gateway is on: of its entry on the line
		   heard last, not of the one kept, which another bridge of the
		   wire may have heard later; of the kept one when none is on the
		   line */
		function linePort(mac, l3) {
			var best = null;
			rowsOf(mac).forEach(function(h) {
				if (!l3 || !onLine(h, l3) || self.isWireless(h.port, devs[h.port], wlNames)) return;
				var seen = finite(h.seen) && h.seen >= 0 ? h.seen : null;
				if (!best || (seen != null && (best.seen == null || seen < best.seen))) best = { port: h.port, seen: seen };
			});
			return best ? best.port : fdb[mac] ? fdb[mac].port : null;
		}
		var gwMac = uplink ? macOf(uplink.gateway, uplink.l3dev) : null;
		/* a gateway heard on no wired port but over a Wi-Fi link this
		   device bridges other hosts through: its own client or mesh
		   interface, or a WDS station's of one of its access point
		   interfaces (<ifname>.staN, which hostapd makes only for a
		   4-address station where WDS is enabled). That link is the way
		   out. Never a plain access point interface: a station there is
		   one host, so a gateway's MAC on it is a station using it, not
		   the way to the gateway. The entry heard last */
		function wifiLink(port) {
			var wds = typeof port === 'string' ? /^(.+)\.sta\d+$/.exec(port) : null;
			if (wds) return wlNames.indexOf(wds[1]) >= 0;
			return ssids.some(function(s) { return s.ifname === port && (s.mode === 'sta' || s.mode === 'mesh'); });
		}
		var gwPort = gwMac ? linePort(gwMac, uplink.l3dev) : null, gwLink = null;
		if (gwMac && !gwPort) arr(raw.fdb).forEach(function(h) {
			if (!h || names.normMac(h.mac) !== gwMac || !wifiLink(h.port)) return;
			var seen = finite(h.seen) && h.seen >= 0 ? h.seen : null;
			if (!gwLink || (seen != null && (gwLink.seen == null || seen < gwLink.seen))) gwLink = { port: h.port, seen: seen };
		});
		if (gwLink) gwPort = gwLink.port;
		if (uplink && gwPort && uplink.port !== gwPort) {
			var via = this.resolveUplink(raw.ifaces, devs, wlNames, gwPort, kernel);
			if (via && via.port === gwPort) uplink = via;
		}
		var uplinks = uplink ? ownConduits([ uplink ].concat(this.extraUplinks(raw.ifaces, devs, wlNames, uplink, function(hop, l3) {
			var mac = macOf(hop, l3);
			return mac ? linePort(mac, l3) : null;
		}, kernel).slice(0, MAX_LINES))) : [];
		uplinks.forEach(function(u) { u.minus = self.lineVlans(u, devs, raw.ifaces); u.chip = self.lineChip(u, raw.switches); });
		/* hosts on a network without a bridge (#178: `lan` set on eth0
		   itself): the neighbours the kernel had confirmed on its device
		   (luci.vantage wired's `neighbours`), wired hosts on that device,
		   heard when they were last confirmed. Only on the device of a
		   network of this device's own (ownNets): one that is up with a
		   fixed address (static), on a device that
		   - no line to the internet leaves by (the network the uplink
		     falls back to while every line is down is no line), nor a
		     default route of the kernel's;
		   - carries no interface, up or down, of another protocol than
		     static or none (a PPPoE session that is down, a DHCP client:
		     a modem's own network on the WAN's port is upstream), nor one
		     with a default route in any table, set or waiting;
		   - is no bridge, no Wi-Fi interface and no VLAN on one, however
		     many devices lie between (br-lan.20: the bridge's table has
		     those hosts).
		   What answers anywhere else is upstream of this device or not
		   its to list. And only a host that no bridge has heard, on any of
		   its ports, and that is no station. ownNets[device]: that
		   network, as lans has them below (the first that qualifies, not
		   one that is down) */
		var outDevs = Object.create(null), ownNets = Object.create(null), bridged = Object.create(null);
		function out(n) { if (typeof n === 'string') outDevs[n] = true; }
		uplinks.forEach(function(u) { if (u.defaultRoute !== false) [ u.port, u.dev, u.l3dev, u.statsDev ].forEach(out); });
		arr(raw.routes).forEach(function(r) { out(r && r.dev); });
		arr(raw.ifaces).forEach(function(i) {
			var routes = i ? arr(i.route).concat(arr(obj(i.inactive).route)) : [];
			if (i && ((i.proto !== 'static' && i.proto !== 'none') || routes.some(function(r) { return r && +r.mask === 0; }))) [ i.device, i.l3_device ].forEach(out);
		});
		/* a bridge or a Wi-Fi interface, or on one: by the parents netifd
		   names, else by the name (eth0.3 is on eth0); eight steps at most */
		function layered(n) {
			for (var i = 0; typeof n === 'string' && i < 8; i++) {
				var d = obj(devs[n]);
				if (d.devtype === 'bridge' || d.type === 'bridge' || self.isWireless(n, devs[n], wlNames)) return true;
				n = typeof d.parent === 'string' ? d.parent : under(n) !== n ? under(n) : null;
			}
			return false;
		}
		upIfaces(raw.ifaces).forEach(function(i) {
			var d = i.l3_device || i.device;
			if (i.proto === 'static' && typeof d === 'string' && !outDevs[d] && !ownNets[d] && !layered(d))
				ownNets[d] = { name: String(i.interface), ipv4: arr(i['ipv4-address']).map(function(a) { return a && a.address ? a.address + '/' + a.mask : null; }).filter(Boolean) };
		});
		arr(raw.fdb).forEach(function(h) { var m = h && typeof h.bridge === 'string' ? names.normMac(h.mac) : null; if (m) bridged[m] = true; });
		arr(raw.neigh).forEach(function(h) {
			var mac = h && names.normMac(h.mac), dev = h && h.dev, prev = mac && fdb[mac];
			if (!mac || staMacs[mac] || bridged[mac] || typeof dev !== 'string' || !ownNets[dev] || !finite(h.seen) || h.seen < 0) return;
			if (prev && !(prev.seen > h.seen)) return;
			if (!prev) wiredMacs.push(mac);
			fdb[mac] = { port: dev, bridge: null, vlan: null, seen: h.seen, routed: true };
		});
		/* the list may be cut where luci.vantage wired's caps are reached
		   (128 a device, 512 in all): then nobody is said to be offline */
		var perNeigh = Object.create(null), neighFull = Object.keys(ownNets).length > 0 && arr(raw.neigh).length >= 512;
		arr(raw.neigh).forEach(function(h) {
			if (h && typeof h.dev === 'string' && ownNets[h.dev] && (perNeigh[h.dev] = (perNeigh[h.dev] || 0) + 1) >= 128) neighFull = true;
		});
		/* the network on each bridge (or bridge VLAN: br-lan.10), and its
		   IPv4 subnets for the hosts' addresses */
		var lans = Object.create(null);
		arr(raw.ifaces).forEach(function(i) {
			var d = i && (i.l3_device || i.device);
			if (typeof d === 'string' && i.interface && !lans[d])
				lans[d] = { name: String(i.interface), ipv4: arr(i['ipv4-address']).map(function(a) { return a && a.address ? a.address + '/' + a.mask : null; }).filter(Boolean) };
		});
		/* of a host on a network without a bridge: the network that made its device one */
		function lanOf(h) { return h.bridge ? (h.vlan != null && lans[h.bridge + '.' + h.vlan]) || lans[h.bridge] || null : h.routed ? ownNets[h.port] || null : null; }
		function wiredSubnets(mac) { var l = lanOf(fdb[mac]); return l && l.ipv4.length ? l.ipv4 : subnets; }
		wiredMacs.forEach(function(mac) { everyone.push({ mac: mac, ips: self.hintAddrs(hintOf(mac), wiredSubnets(mac)) }); });
		/* The entries the paired access points' reports add (below) are
		   parties to the mDNS names too: every MAC they list that this
		   device does not list itself, with the addresses who() gives
		   it. Left out, an address the hints give one of them and one
		   entry here would name both. */
		var aps = this.collectorAps(raw.collector), ownMacs = Object.create(null);
		Object.keys(devs).forEach(function(n) { var m = names.normMac(obj(devs[n]).macaddr); if (m) ownMacs[m] = true; });
		ssids.forEach(function(s) { var m = names.normMac(s.bssid); if (m) ownMacs[m] = true; });
		/* Their addresses are this device's host hints on its own networks:
		   every one but the lines to the internet; a line's too where its
		   clients are on it (an access point's uplink: a bridge) or one
		   of the access points itself is */
		var lineNames = Object.create(null), localSubnets = [];
		function local(list) { list.forEach(function(x) { if (localSubnets.indexOf(x) < 0) localSubnets.push(x); }); }
		uplinks.forEach(function(u) {
			[ u.iface ].concat(arr(u.ifaces), u.tunnel ? [ u.tunnel.iface ] : []).forEach(function(n) { lineNames[n] = true; });
		});
		Object.keys(netSubnets).forEach(function(n) {
			if (n === 'loopback') return;
			if (!lineNames[n]) local(netSubnets[n]);
			else local(netSubnets[n].filter(function(x) {
				var p = x.split('/');
				return aps.some(function(a) { return self.ipv4InSubnet(a.addr, p[0], p[1]); });
			}));
		});
		if (uplink && uplink.dev !== uplink.l3dev) local(subnets);
		if (!localSubnets.length) localSubnets = subnets;
		aps.forEach(function(a) {
			a.sta.concat(a.hosts).forEach(function(x) {
				if (!staMacs[x.mac] && !fdb[x.mac] && !ownMacs[x.mac] && x.mac !== gwMac) everyone.push({ mac: x.mac, ips: self.hintAddrs(hintOf(x.mac), localSubnets) });
			});
		});
		var mdns = names.mdnsForStations(raw.mdns, everyone);

		ssids.forEach(function(ss) {
			if (!ss.ifname) return;
			var hc = obj(obj(hapd[ss.ifname]).clients);
			var hmap = Object.create(null);
			Object.keys(hc).forEach(function(k) { var m = names.normMac(k); if (m) hmap[m] = obj(hc[k]); });
			stationsOf(ss).forEach(function(e) {
				var s = e.s, mac = s && names.normMac(s.mac);
				if (!mac) return;
				var h = hmap[mac] || {}, rx = obj(s.rx), tx = obj(s.tx);
				var hint = hintOf(mac);
				var ips = self.hintAddrs(hint, staSubnets(ss, e.via));
				var std = wifi.clientStd(rx, tx, h);
				var alias = raw.aliases && raw.aliases[mac];
				var nm = names.resolve({
					mac: mac, alias: alias, ips: ips, rdns: raw.rdns, mdns: mdns,
					hint: hint, wps: names.wpsName(h.signature),
					vendor: typeof raw.vendor === 'function' ? raw.vendor(names.ouiKey(mac)) : null
				});
				var radio = radios.filter(function(r) { return r.id === ss.radio; })[0];
				var ssNet = !e.via && typeof ss.networks[0] === 'string' && ss.networks[0] ? fmt.safeText(ss.networks[0], 32) : null;
				var c = {
					mac: mac,
					macLabel: fmt.mac(mac),
					name: nm.name,
					plainName: nm.plain,
					nameSource: nm.source,
					nameSourceLabel: nm.sourceLabel,
					icon: nm.icon,
					secondary: nm.secondary,
					isPrivate: nm.isPrivate,
					alias: alias ? alias.name : null,
					aliasSid: alias ? alias.sid : null,
					vendor: nm.source === 'vendor' ? (typeof raw.vendor === 'function' ? raw.vendor(names.ouiKey(mac)) : null) : null,
					wps: names.wpsName(h.signature),
					ips: ips,
					ifname: ss.ifname,
					/* the interface of a VLAN it is on, or null (#164) */
					vlanIf: e.via,
					/* its SSID's network, as a wired host has one (#178);
					   none on a VLAN's interface, whose network
					   luci.vantage wireless does not name: there only the
					   list's groups guess it from its address (groupNet) */
					network: ssNet,
					groupNet: ssNet ? null : netOf(ips),
					/* the far end of a mesh interface: another node of the
					   mesh, listed with the stations and no client (#167) */
					peer: ss.mode === 'mesh',
					ssid: ss.ssid,
					ssidId: ss.id,
					radio: ss.radio,
					band: ss.band,
					bandLabel: wifi.bandLabel(ss.band),
					signal: finite(s.signal) && s.signal < 0 ? s.signal : null,
					signalAvg: finite(s.signal_avg) && s.signal_avg < 0 ? s.signal_avg : null,
					noise: wifi.noise(s.noise),
					std: std,
					gen: wifi.genName(std, ss.band),
					rx: wifi.phy(rx),
					tx: wifi.phy(tx),
					/* whose byte counters: 'driver' where the view put
					   the driver's in for iwinfo's 0 (qcawificfg80211,
					   luci.vantage stations), 'none' where that driver
					   answered for the station without them (no bytes
					   then, not iwinfo's 0), else null (iwinfo's) */
					rxBytes: s.counters === 'none' ? null : num(rx.bytes), txBytes: s.counters === 'none' ? null : num(tx.bytes),
					bytesFrom: s.counters === 'driver' || s.counters === 'none' ? s.counters : null,
					rxPackets: num(rx.packets), txPackets: num(tx.packets),
					txRetries: num(tx.retries), txFailed: num(tx.failed),
					connected: finite(s.connected_time) ? s.connected_time : null,
					inactive: finite(s.inactive) ? s.inactive : null,
					authorized: s.authorized !== false,
					mfp: !!(s.mfp || h.mfp),
					wmm: !!(s.wme || h.wmm),
					caps: { ht: !!h.ht, vht: !!h.vht, he: !!h.he, eht: !!h.eht, mbo: !!h.mbo, rrm: arr(h.rrm).some(function(v) { return +v > 0; }) }
				};
				c.level = wifi.signal(c.signal);
				c.legacyOnRadio = !!(radio && radio.std && wifi.genRank(c.gen) >= 0 && wifi.genRank(c.gen) < wifi.genRank(wifi.genName(radio.std, radio.band)) &&
					wifi.genRank(c.gen) <= 4 && wifi.genRank(wifi.genName(radio.std, radio.band)) >= 6);
				if (radio) { if (!c.peer) radio.clients++; if (c.legacyOnRadio) radio.legacy++; }
				ss.clients++;
				clients.push(c);
			});
		});

		/* A host alone on its port has the port's link and traffic to
		   itself; hosts sharing one (behind a switch or another access
		   point) only share the port's. The gateway is found by the
		   address the host hints give it (above). */
		var perPort = Object.create(null);
		wiredMacs.forEach(function(mac) { var p = fdb[mac].port; perPort[p] = (perPort[p] || 0) + 1; });
		/* the devices that others are on (eth0 under eth0.20): the kernel
		   counts those others' traffic on them too */
		var carrier = Object.create(null);
		Object.keys(devs).forEach(function(n) {
			var p = obj(devs[n]).parent, u = under(n);
			if (typeof p === 'string') carrier[p] = true;
			if (u !== n) carrier[u] = true;
		});
		var wired = wiredMacs.map(function(mac) {
			var h = fdb[mac], d = devs[h.port], hint = hintOf(mac), ips = self.hintAddrs(hint, wiredSubnets(mac));
			/* behind a switch VLAN the port's own link is the CPU's: the
			   host's is a switch port's, known when only one has a link */
			var sw = self.switchOf(raw.switches, raw.switchState, h.port);
			var lit = sw && sw.up === 1 ? sw.ports.filter(function(p) { return p.link; })[0] : null;
			var alias = raw.aliases && raw.aliases[mac];
			var vendor = typeof raw.vendor === 'function' ? raw.vendor(names.ouiKey(mac)) : null;
			var nm = names.resolve({ mac: mac, alias: alias, ips: ips, rdns: raw.rdns, mdns: mdns, hint: hint, wps: null, vendor: vendor });
			return {
				mac: mac,
				macLabel: fmt.mac(mac),
				name: nm.name,
				plainName: nm.plain,
				nameSource: nm.source,
				nameSourceLabel: nm.sourceLabel,
				icon: nm.icon,
				secondary: nm.secondary,
				isPrivate: nm.isPrivate,
				alias: alias ? alias.name : null,
				aliasSid: alias ? alias.sid : null,
				vendor: nm.source === 'vendor' ? vendor : null,
				ips: ips,
				port: h.port,
				bridge: h.bridge,
				/* a neighbour on an adapter that carries other devices (the WAN's
				   VLAN on eth0, #178): the port's traffic is not its own, though
				   it is alone there */
				mixed: !!h.routed && !!carrier[h.port],
				network: lanOf(h) ? lanOf(h).name : null,
				vlan: h.vlan,
				seen: h.seen,
				peers: perPort[h.port],
				shared: perPort[h.port] > 1,
				speed: sw ? (lit ? lit.speed : null) : d ? self.parseSpeed(d.speed) : null,
				carrier: sw && sw.up != null ? sw.up > 0 : d ? d.carrier !== false : null,
				switch: sw,
				switchPort: lit ? lit.label : null,
				gateway: mac === gwMac
			};
		});

		/* The paired access points. What they report adds entries, marked
		   `ap`; a MAC this device lists itself (a station, a wired host,
		   one of its own, the gateway's) keeps this device's entry, and a
		   remote entry is never the gateway. Three exceptions, all only for
		   a wired host this device hears on the wire it hears an access
		   point's own MAC on (that port, or another VLAN of the port's
		   device: eth0.3 beside eth0.1, where each VLAN is a device of its
		   own here; sameWire), and never the gateway or this device:
		   - one the access point reports as its station becomes that
		     station, out of the wired hosts (a router's view of the Wi-Fi
		     clients of its wired access points);
		   - one it reports as its wired host gets a note (`behind`);
		   - one it reports as an address of its own (the bridge of
		     another of its networks, #167) is that access point once
		     more, not one more host: out of the wired hosts, and named
		     on the access point's own entry there.
		   A station of this device is never moved. portOf, the port of an
		   access point: its MAC (the pairing's) unique among them, not the
		   gateway's, not one of this device's, learned on a wired port,
		   and the one this device's host hints give its address, where
		   they give that address at all. */
		var listed = Object.create(null), localHost = Object.create(null);
		[ clients, wired ].forEach(function(l) { l.forEach(function(c) { listed[c.mac] = true; }); });
		Object.keys(ownMacs).forEach(function(m) { listed[m] = true; });
		if (gwMac) listed[gwMac] = true;
		/* nor any other holder of the gateway's address: while two hold
		   it, either may be the gateway */
		if (uplink && uplink.gateway) holders(uplink.gateway).forEach(function(m) { listed[m] = true; });
		var macCount = Object.create(null), portOf = Object.create(null), heardAt = Object.create(null);
		aps.forEach(function(a) { if (a.mac) macCount[a.mac] = (macCount[a.mac] || 0) + 1; });
		/* an address held by another MAC, as far as this device knows */
		function elsewhere(addr, mac) {
			var at = holders(addr);
			return at.length > 0 && at.indexOf(mac) < 0;
		}
		aps.forEach(function(a) {
			if (a.mac && macCount[a.mac] === 1 && !ownMacs[a.mac] && a.mac !== gwMac && fdb[a.mac] && !elsewhere(a.addr, a.mac)) portOf[a.id] = fdb[a.mac].port;
		});
		/* the wired hosts an access point may claim: not the gateway or this
		   device. While the uplink has a next hop whose MAC is unknown (no
		   host hint gives it one, or two that may both be it: macOf), any
		   MAC the bridge the uplink leaves through has learned may be the
		   gateway's: no host with one is an access point's to claim,
		   whichever of its entries is the one listed (a router's MAC is on
		   every bridge of a wire that carries its VLANs, and the entry heard
		   last is the one kept). That bridge is the uplink's device itself
		   or, for a VLAN on one (br-lan.10), the name before the suffix, as
		   line() reads it */
		var gwL3 = uplink && uplink.gateway && !gwMac ? String(uplink.l3dev || '') : null, gwBridge = gwL3 ? gwL3.replace(/\.\d{1,4}$/, '') : null;
		var maybeGw = Object.create(null);
		if (gwL3) arr(raw.fdb).forEach(function(h) {
			var mac = h && names.normMac(h.mac);
			if (mac && (h.bridge === gwL3 || h.bridge === gwBridge)) maybeGw[mac] = true;
		});
		wired.forEach(function(h) {
			localHost[h.mac] = h;
			if (!h.gateway && !ownMacs[h.mac] && !maybeGw[h.mac]) heardAt[h.mac] = h.port;
		});
		/* the wire an access point is heard on: its port, or another VLAN
		   of the port's device; not across to a port a line to the
		   internet leaves by, or from one: what is heard there is
		   upstream of this device (a bridged WAN on eth0.2 beside the
		   LAN's eth0.1) */
		var linePorts = Object.create(null);
		uplinks.forEach(function(u) { [ u.port, u.dev, u.l3dev, u.statsDev ].forEach(function(n) { if (typeof n === 'string') linePorts[n] = true; }); });
		function sameWire(p, q) { return p === q || (!linePorts[p] && !linePorts[q] && under(p) === under(q)); }
		function behind(a, mac) { return !!portOf[a.id] && heardAt[mac] != null && sameWire(heardAt[mac], portOf[a.id]) && mac !== a.mac; }
		/* ips: the addresses a host moved from the wired list had there */
		function who(mac, ips) {
			var alias = raw.aliases && raw.aliases[mac], hint = hintOf(mac);
			var vendor = typeof raw.vendor === 'function' ? raw.vendor(names.ouiKey(mac)) : null;
			ips = ips || self.hintAddrs(hint, localSubnets);
			var nm = names.resolve({ mac: mac, alias: alias, ips: ips, rdns: raw.rdns, mdns: mdns, hint: hint, wps: null, vendor: vendor });
			return { mac: mac, macLabel: fmt.mac(mac), name: nm.name, plainName: nm.plain, nameSource: nm.source, nameSourceLabel: nm.sourceLabel,
				icon: nm.icon, secondary: nm.secondary, isPrivate: nm.isPrivate, alias: alias ? alias.name : null, aliasSid: alias ? alias.sid : null,
				vendor: nm.source === 'vendor' ? vendor : null, ips: ips };
		}
		function link(kbit) {
			return kbit ? { rate: kbit, mhz: null, std: null, mcs: null, nss: null, label: fmt.phyRate(kbit), detail: '' } : null;
		}
		/* bit/s as the access point counts them, rx from the device */
		function traffic(x) { return x.rx != null && x.tx != null ? { rx: x.rx, tx: x.tx } : null; }
		/* a station two of them list: the one that hears it best, of those
		   it may belong to (a wired host here: behind them). The others
		   stay named on the entry (ap.also), so none is taken unseen */
		var remote = Object.create(null), remoteMacs = [], rivals = Object.create(null);
		function rival(mac, a) {
			var l = rivals[mac] || (rivals[mac] = []);
			if (!l.some(function(x) { return x.id === a.id; })) l.push({ id: a.id, name: a.name });
			return l;
		}
		aps.forEach(function(a) {
			a.sta.forEach(function(s) {
				var prev = remote[s.mac];
				if (listed[s.mac] && !behind(a, s.mac)) return;
				if (prev && !(s.signal != null && (prev.s.signal == null || s.signal > prev.s.signal))) { rival(s.mac, a); return; }
				if (prev) rival(s.mac, prev.a); else remoteMacs.push(s.mac);
				remote[s.mac] = { a: a, s: s };
			});
		});
		/* The addresses an access point reports as its own (#167): out of
		   the wired hosts, and named on its own entry there (own), so that
		   none is taken unseen. Not the MAC of a paired access point, nor
		   one that another of them reports too, as its own or its
		   station: a contested claim takes nothing. Another's wired host
		   it may be: an access point hears the others' addresses on its
		   ports as it hears any host's. And only while its own entry is a
		   wired host here to carry them */
		var claims = Object.create(null), apOwn = Object.create(null);
		aps.forEach(function(a) {
			var once = Object.create(null);
			a.macs.concat(a.sta.map(function(x) { return x.mac; })).forEach(function(m) {
				if (!once[m]) { once[m] = true; claims[m] = (claims[m] || 0) + 1; }
			});
		});
		aps.forEach(function(a) {
			var me = a.mac && !remote[a.mac] ? localHost[a.mac] : null;
			if (me) a.macs.forEach(function(m) {
				if (!behind(a, m) || macCount[m] || claims[m] !== 1 || remote[m] || apOwn[m]) return;
				apOwn[m] = a;
				(me.own || (me.own = { id: a.id, name: a.name, macs: [] })).macs.push(fmt.mac(m));
			});
		});
		/* away: by port, the MAC of the access point whose stations and
		   addresses were heard there, '' for those of more than one */
		var heard = wired.length, away = Object.create(null);
		wired = wired.filter(function(h) {
			var a = remote[h.mac] ? remote[h.mac].a : apOwn[h.mac];
			if (a) away[h.port] = h.port in away && away[h.port] !== a.mac ? '' : a.mac || '';
			return !a;
		});
		/* a port a host moved away from: who is left on it. One left
		   alone there still has the others' traffic in its port's
		   counters (mixed), unless it is the access point they all are
		   of: stations bridged to a VLAN of the wire where their access
		   point's own address is not heard are no wired host's traffic */
		if (wired.length !== heard) {
			var left = Object.create(null);
			wired.forEach(function(h) { left[h.port] = (left[h.port] || 0) + 1; });
			wired.forEach(function(h) {
				h.peers = left[h.port];
				h.shared = left[h.port] > 1;
				if (h.port in away && !h.shared && away[h.port] !== h.mac) h.mixed = true;
			});
		}
		remoteMacs.forEach(function(mac) {
			var a = remote[mac].a, s = remote[mac].s, n = a.nodes.filter(function(x) { return x.id === s.node; })[0];
			var c = who(mac, localHost[mac] ? localHost[mac].ips : null);
			c.wps = null;
			c.ap = { id: a.id, name: a.name, addr: a.addr, node: n.id, bssid: n.bssid, freq: n.freq, channel: n.channel, rate: traffic(s) };
			if (rivals[mac]) c.ap.also = rivals[mac];
			remote[mac].c = c;
			c.ifname = null; c.ssid = n.ssid; c.ssidId = null; c.radio = null;
			/* for the list's groups only (#178): the network this device
			   heard it on, else its address's; what network it is on
			   there, the report does not say */
			c.groupNet = (localHost[mac] && localHost[mac].network) || netOf(c.ips);
			c.band = n.band; c.bandLabel = wifi.bandLabel(n.band);
			c.signal = s.signal; c.signalAvg = null; c.noise = null; c.std = null; c.gen = null;
			c.rx = link(s.rxRate); c.tx = link(s.txRate);
			/* the standard and width where the access point says them */
			if (s.rxPhy || s.txPhy) {
				var rp = s.rxPhy ? Object.assign({ rate: s.rxRate }, s.rxPhy) : null, tp = s.txPhy ? Object.assign({ rate: s.txRate }, s.txPhy) : null;
				c.std = wifi.clientStd(rp, tp, null);
				c.gen = wifi.genName(c.std, n.band);
				if (rp && s.rxRate) c.rx = wifi.phy(rp);
				if (tp && s.txRate) c.tx = wifi.phy(tp);
			}
			c.rxBytes = null; c.txBytes = null; c.rxPackets = 0; c.txPackets = 0; c.txRetries = 0; c.txFailed = 0;
			c.connected = s.connected; c.inactive = null; c.authorized = true; c.mfp = false; c.wmm = false; c.caps = {};
			c.level = wifi.signal(c.signal);
			c.legacyOnRadio = false;
			clients.push(c);
		});
		/* wired hosts: the first access point to list one has it; another
		   that lists it, or lists a station as its wired host, stays named
		   too, unless this device hears the MAC elsewhere */
		var taken = Object.create(null);
		aps.forEach(function(a) {
			a.hosts.forEach(function(w) {
				var won = remote[w.mac] ? remote[w.mac].c : taken[w.mac];
				if (won) { if (won.ap.id !== a.id && (!listed[w.mac] || behind(a, w.mac))) won.ap.also = rival(w.mac, a); return; }
				if (listed[w.mac]) return;
				var h = who(w.mac), speed = w.speed ? { mbps: w.speed, duplex: null } : null;
				/* on no port of this device, on no network of its own; the
				   list's groups put it under its address's (#178) */
				h.port = ''; h.bridge = null; h.network = null; h.groupNet = netOf(h.ips); h.vlan = null; h.seen = null; h.peers = 1; h.shared = false;
				h.speed = speed; h.carrier = null; h.switch = null; h.switchPort = null; h.gateway = false;
				h.ap = { id: a.id, name: a.name, addr: a.addr, port: w.port, speed: speed, rate: traffic(w) };
				taken[w.mac] = h;
				wired.push(h);
			});
		});
		/* a host behind one, as its wired host: a note, nothing else. Of
		   those it is heard behind, the first to list it has the note and
		   the others stay named (behind.also) */
		wired.forEach(function(h) {
			if (h.ap) return;
			aps.forEach(function(a) {
				var w = behind(a, h.mac) ? a.hosts.filter(function(x) { return x.mac === h.mac; })[0] : null;
				if (!w) return;
				if (h.behind) { h.behind.also = rival(h.mac, a); return; }
				h.behind = { id: a.id, name: a.name, addr: a.addr, port: w.port, speed: w.speed ? { mbps: w.speed, duplex: null } : null, rate: traffic(w) };
			});
		});
		/* the access points themselves, by MAC, where this device hears
		   them (portOf): the path names the port's host by its pairing
		   name; the host's entry is unchanged */
		var apHosts = Object.create(null);
		aps.forEach(function(a) {
			if (portOf[a.id] && a.mac) apHosts[a.mac] = { id: a.id, name: a.name, port: portOf[a.id] };
		});
		/* An access point plugged into another paired one is listed under
		   it (parent, depth). This device must hear both MACs on one port
		   of its own, and the other must list this one's among its wired
		   hosts: a claim alone moves no access point of another port. Of
		   several that list it (a chain), the nearest: the one all the
		   others list too. None for two that list each other, where no
		   one is nearest, or in a ring: a branch of this device, as
		   before. Then in that order, each under its parent */
		var lists = Object.create(null), apOf = Object.create(null);
		aps.forEach(function(a) {
			var l = lists[a.id] = Object.create(null);
			apOf[a.id] = a;
			a.hosts.forEach(function(w) { l[w.mac] = w; });
		});
		function over(a, b) {
			return a !== b && !!portOf[a.id] && portOf[a.id] === portOf[b.id] && !!lists[a.id][b.mac] && !lists[b.id][a.mac];
		}
		aps.forEach(function(b) {
			var by = aps.filter(function(a) { return over(a, b); });
			var near = by.filter(function(a) { return by.every(function(x) { return x === a || over(x, a); }); });
			b.parent = near.length === 1 ? { id: near[0].id, name: near[0].name, port: lists[near[0].id][b.mac].port } : null;
			b.depth = 0;
		});
		aps.filter(function(a) {
			for (var p = a.parent && apOf[a.parent.id], n = 0; p && n < aps.length; p = p.parent && apOf[p.parent.id], n++) if (p === a) return true;
			return false;
		}).forEach(function(a) { a.parent = null; });
		/* where the path says it is reached. Under a parent that place is
		   the parent's; through a line's port, or maybe the gateway's own
		   wire, it is upstream of this device. Not linePorts: the network
		   the uplink falls back to while every line is down is no line */
		var outPorts = Object.create(null);
		uplinks.forEach(function(u) {
			if (u.defaultRoute !== false) [ u.port, u.dev, u.l3dev, u.statsDev ].forEach(function(n) { if (typeof n === 'string') outPorts[n] = true; });
		});
		aps.forEach(function(a) {
			var p = portOf[a.id];
			a.port = p && !a.parent && !outPorts[p] && !maybeGw[a.mac] ? p : null;
		});
		var tree = [];
		(function under(id, depth) {
			aps.forEach(function(a) {
				if ((a.parent ? a.parent.id : null) !== id) return;
				a.depth = depth;
				tree.push(a);
				under(a.id, depth + 1);
			});
		})(null, 0);
		aps.length = 0;
		tree.forEach(function(a) { aps.push(a); });

		/* Each access point's counts and traffic are what it was given
		   above, as the lists show it, never what it reports: a MAC it
		   claims that stayed this device's, or went to another, is none
		   of its own. Its report goes no further. */
		var given = Object.create(null);
		aps.forEach(function(a) {
			given[a.id] = { a: a, nodes: Object.create(null) };
			a.nodes.forEach(function(n) { given[a.id].nodes[n.id] = n; });
			delete a.sta;
			delete a.hosts;
		});
		function give(x, sta) {
			var g = given[x.id], a = g.a;
			if (sta) { a.clients++; g.nodes[x.node].clients++; } else a.wired++;
			if (x.rate) a.rate = { rx: (a.rate ? a.rate.rx : 0) + x.rate.rx, tx: (a.rate ? a.rate.tx : 0) + x.rate.tx };
		}
		clients.forEach(function(c) { if (c.ap) give(c.ap, true); });
		wired.forEach(function(h) { if (h.ap || h.behind) give(h.ap || h.behind, false); });

		/* The named devices (raw.aliases) in neither list: not connected
		   now, as far as this device can tell (a wired host is listed
		   while a bridge remembers it). As many as there may be names at
		   most, by name. Each shows its MAC under the name; its address
		   is what the host hints still give (a lease that has not run
		   out), and its vendor is looked up whatever the name, for its
		   details */
		var here = Object.create(null);
		[ clients, wired ].forEach(function(l) { l.forEach(function(c) { here[c.mac] = true; }); });
		/* nor an address left out as an access point's own: it is there, on that entry */
		Object.keys(apOwn).forEach(function(m) { here[m] = true; });
		var offline = Object.keys(obj(raw.aliases)).filter(function(mac) {
			return names.normMac(mac) === mac && !here[mac] && !ownMacs[mac];
		}).slice(0, names.ALIAS_MAX).map(function(mac) {
			var c = who(mac);
			c.offline = true;
			c.secondary = c.macLabel;
			c.vendor = typeof raw.vendor === 'function' ? raw.vendor(names.ouiKey(mac)) : null;
			return c;
		}).filter(function(c) { return c.nameSource === 'alias'; }).sort(function(a, b) {
			var x = a.name.toLowerCase(), y = b.name.toLowerCase();
			return x < y ? -1 : x > y ? 1 : a.mac < b.mac ? -1 : 1;
		});

		var mem = this.memory(info.memory);
		var release = obj(board.release);
		return {
			device: {
				model: this.deviceModel(board) || _('OpenWrt device'),
				hostname: fmt.safeText(board.hostname || '', 64) || null,
				firmware: release.description || [ release.distribution, release.version ].filter(Boolean).join(' ') || null,
				built: this.buildDate(release.builddate),
				version: release.version || null,
				target: release.target || null,
				kernel: board.kernel || null,
				system: board.system || null,
				uptime: finite(info.uptime) ? info.uptime : null,
				localtime: finite(info.localtime) ? info.localtime : null,
				load: arr(info.load).slice(0, 3).map(num),
				memory: mem,
				swap: this.swap(info.swap),
				storage: [ this.mount(info.root, _('Root (overlay)'), 'root'), this.mount(info.tmp, _('Temporary (RAM)'), 'tmp') ].filter(Boolean)
			},
			uplink: uplink,
			/* the main line first, then up to MAX_LINES others to the
			   internet; networks leaves out only these */
			uplinks: uplinks,
			networks: this.networks(raw.ifaces, uplinks),
			/* every network with the device's addresses on it, the lines' too (#213) */
			addrNets: this.addrNets(raw.ifaces),
			radios: radios,
			ssids: ssids,
			clients: clients,
			wiredHosts: wired,
			/* the devices whose neighbours are wired hosts (networks
			   without a bridge, #178), and whether their list may be cut */
			routedDevs: Object.keys(ownNets),
			neighFull: neighFull,
			/* the named devices in neither list */
			offline: offline,
			/* its Ethernet ports (ports): the Ports tile's */
			ports: this.ports(devs, raw.switches, raw.switchState, wlNames, wired, uplinks),
			/* the paired access points (collectorAps), [] without any */
			accessPoints: aps,
			apHosts: apHosts
		};
	},

	/* SSIDs with the same name and security across radios -> one entry
	   { key, ssid, security, bands: [..], ids: [..], clients }. The same
	   security is the same protocol at the same rating: WPA2 that lets
	   TKIP in is not shown as the WPA2 beside it that does not */
	groupSsids: function(ssids) {
		var out = [], idx = Object.create(null);
		arr(ssids).forEach(function(s) {
			var k = s.ssid + '\u0000' + s.security.short + '\u0000' + (s.security.tone || '');
			if (!idx[k]) { idx[k] = { key: k, ssid: s.ssid, security: s.security, pmf: s.pmf, hidden: s.hidden, bands: [], ids: [], radios: [], clients: 0, up: false }; out.push(idx[k]); }
			var g = idx[k];
			if (s.band && g.bands.indexOf(s.band) < 0) g.bands.push(s.band);
			if (g.radios.indexOf(s.radio) < 0) g.radios.push(s.radio);
			g.ids.push(s.id);
			g.clients += s.clients;
			g.up = g.up || s.up;
		});
		return out;
	}
});

},
"vantage.names": function(){
const baseclass=load("baseclass");
const fmt=load("vantage.fmt");
'use strict';
'require baseclass';
'require vantage.fmt as fmt';

/* Client naming. An access point that is not the DHCP server knows almost
   nothing about its stations: no hostnames, often not even an address, and
   most phones use randomised ("private") MAC addresses. This module turns
   whatever is available into one human label plus the source it came
   from, in a fixed order of trust:

     alias   the user's own name (uci vantage, section type client)
     dns     reverse DNS of the station's address (network.rrdns)
     dhcp    a hostname in LuCI's host hints (DHCP lease on routers);
             keyed by the station's own MAC
     mdns    mDNS host announcement (umdns hosts). Unauthenticated, and
             umdns does not say who sent it, so any host on the LAN can
             claim any address: used only below DNS and DHCP, and only
             when uncontested (one name for the address, one station for
             the name; see mdnsMap and mdnsForStations)
     wps     the device name the station sends in its WPS element
     vendor  manufacturer from the OUI of a globally unique MAC
     private "Private device" for a locally administered MAC
     mac     "Unknown device" as the last resort

   Pure functions; names are untrusted and only ever rendered as text. */

var NAME_MAX = 48;
/* client sections read from /etc/config/vantage; the rpcd plugin refuses
   to store more */
var ALIAS_MAX = 512;
/* quiet sections (#110: a station whose weak signal stays out of the
   warnings), likewise */
var QUIET_MAX = 512;
/* port sections (a name for what a port leads to); a board has far
   fewer ports, and the rpcd plugin refuses to store more */
var PORT_MAX = 64;
/* a network device's name, of the kernel's length, as the plugin takes one */
var PORT_DEV = /^[A-Za-z0-9_.-]{1,15}$/;

/* C0 (incl. tab, CR, LF), DEL and C1 controls */
var CONTROL = /[\u0000-\u001f\u007f-\u009f]/;
/* a high surrogate not followed by a low one, or a low one not preceded
   by a high one */
var LONE_SURROGATE = /[\ud800-\udbff](?![\udc00-\udfff])|(^|[^\ud800-\udbff])[\udc00-\udfff]/;
/* space characters that collapse to one U+0020 (controls are rejected
   before this applies) */
var SPACES = /[\u0020\u00a0\u1680\u2000-\u200a\u202f\u205f\u3000]+/g;

var SOURCES = {
	alias: _('Alias', 'vantage'), dns: _('DNS'), mdns: _('mDNS'), dhcp: _('DHCP'), wps: _('WPS'),
	vendor: _('Vendor'), 'private': _('Private'), mac: _('MAC')
};

/* device icons the user can pick; also guessed from names */
var ICONS = [ 'phone', 'laptop', 'tablet', 'desktop', 'tv', 'speaker', 'printer', 'camera', 'console', 'watch', 'iot', 'router', 'device' ];

/* a port's: an access point's, which draws its box as a paired one's, or a station's */
var PORT_ICONS = [ 'ap' ].concat(ICONS);

var GUESS = [
	[ /\b(print|printer|envy|officejet|deskjet|laserjet|pixma|ecotank|mfc-|hl-|brother|epson|canon)/i, 'printer' ],
	[ /\b(iphone|pixel|galaxy|android|phone|redmi|oneplus|xperia|moto)/i, 'phone' ],
	[ /\b(ipad|tablet|tab\b|kindle|fire hd)/i, 'tablet' ],
	[ /\b(macbook|laptop|notebook|thinkpad|surface|chromebook|xps|zenbook|ideapad)/i, 'laptop' ],
	[ /\b(imac|desktop|workstation|\bpc\b|mac mini|nuc)/i, 'desktop' ],
	[ /\b(tv|bravia|roku|chromecast|fire ?tv|shield|apple ?tv|webos|tizen)/i, 'tv' ],
	[ /\b(echo|sonos|homepod|speaker|nest mini|google home)/i, 'speaker' ],
	[ /\b(cam|camera|doorbell|ring|arlo|wyze|eufy)/i, 'camera' ],
	[ /\b(playstation|ps[345]|xbox|nintendo|switch|steam ?deck)/i, 'console' ],
	[ /\b(watch)/i, 'watch' ],
	[ /\b(esp[-_]?\d|shelly|tasmota|sonoff|tuya|hue|plug|bulb|thermostat|sensor)/i, 'iot' ],
	[ /\b(router|access point|\bap\b|openwrt|fritz|repeater|mesh)/i, 'router' ]
];

function str(v) { return typeof v === 'string' ? v : ''; }

return baseclass.extend({
	NAME_MAX: NAME_MAX,
	ALIAS_MAX: ALIAS_MAX,
	QUIET_MAX: QUIET_MAX,
	PORT_MAX: PORT_MAX,
	SOURCES: SOURCES,
	ICONS: ICONS,
	PORT_ICONS: PORT_ICONS,

	/* '02-00-5E-00-53-0F' / '0200.5e00.530f' / '02005e00530f' ->
	   '02:00:5e:00:53:0f' (one separator throughout), else null */
	normMac: function(mac) {
		var hex = str(mac).trim().toLowerCase();
		if (/^[0-9a-f]{2}([:-])(?:[0-9a-f]{2}\1){4}[0-9a-f]{2}$/.test(hex)) return hex.replace(/-/g, ':');
		if (/^[0-9a-f]{4}\.[0-9a-f]{4}\.[0-9a-f]{4}$/.test(hex) || /^[0-9a-f]{12}$/.test(hex)) {
			hex = hex.replace(/\./g, '');
			return hex.match(/../g).join(':');
		}
		return null;
	},

	/* locally administered (U/L bit set): randomised / private address */
	isPrivateMac: function(mac) {
		var m = this.normMac(mac);
		return !!m && (parseInt(m.slice(0, 2), 16) & 2) === 2;
	},

	/* group bit set: not a station address */
	isMulticastMac: function(mac) {
		var m = this.normMac(mac);
		return !!m && (parseInt(m.slice(0, 2), 16) & 1) === 1;
	},

	/* 'AA:BB:CC' key for the vendor table, or null for private/multicast */
	ouiKey: function(mac) {
		var m = this.normMac(mac);
		if (!m || this.isPrivateMac(m) || this.isMulticastMac(m)) return null;
		return m.slice(0, 8).toUpperCase();
	},

	/* hostapd client signature "wifi4|probe:...,wps:Model_Name|assoc:..."
	   -> 'Model Name' (hostapd replaces spaces with '_') */
	wpsName: function(signature) {
		var m = str(signature).match(/(?:^|[|,:])wps:([^|,]{1,64})/);
		if (!m) return null;
		var name = m[1].replace(/_/g, ' ').replace(/\s+/g, ' ').trim();
		return /[A-Za-z0-9]/.test(name) ? fmt.safeText(name, NAME_MAX) : null;
	},

	/* 'phone.lan.' -> 'phone'; keeps names that are not below a local
	   search domain as they are */
	cleanHostname: function(name) {
		var n = str(name).trim().replace(/\.$/, '');
		if (!n || /^[\d.]+$/.test(n) || /:/.test(n)) return null;   /* an address, not a name */
		n = n.replace(/\.(lan|local|home|localdomain|home\.arpa|internal|fritz\.box|station)$/i, '');
		return n ? fmt.safeText(n, NAME_MAX) : null;
	},

	/* User alias from the inspector. Rejected: anything that is not a
	   string, control characters (C0 including tab and newline, DEL, C1),
	   invisible/bidi/format characters (fmt.safeText's set) and unpaired
	   surrogates; these are checked before any normalisation so nothing
	   is silently turned into a space. Then runs of spaces (U+0020 and the
	   Unicode space separators) collapse to one space, the ends are
	   trimmed, and at most NAME_MAX code points are allowed.
	   -> { ok, value } or { ok: false, error } ; '' clears. */
	validateAlias: function(name) {
		if (name == null) name = '';
		if (typeof name !== 'string') return { ok: false, error: _('Name must be text') };
		if (name.length > NAME_MAX * 8) return { ok: false, error: _('Name is longer than %d characters').format(NAME_MAX) };
		if (CONTROL.test(name) || LONE_SURROGATE.test(name) || fmt.safeText(name, name.length + 2) !== name)
			return { ok: false, error: _('Name contains invisible or control characters') };
		var s = name.replace(SPACES, ' ').trim();
		if (!s) return { ok: true, value: '' };
		if (Array.from(s).length > NAME_MAX) return { ok: false, error: _('Name is longer than %d characters').format(NAME_MAX) };
		return { ok: true, value: s };
	},

	/* The uci change that saves a station name, re-validating everything
	   whatever the form did: the MAC must normalise to a unicast station
	   address, the name must pass validateAlias, an icon outside ICONS is
	   dropped, and an existing section id must be a plain uci identifier.
	   existing: the aliasMap entry for this MAC, or null.
	   -> { ok: true, op: 'none' | 'add' | 'set' | 'delete', sid, values }
	    | { ok: false, error } */
	aliasOp: function(existing, mac, name, icon) {
		var m = this.normMac(mac);
		if (!m || this.isMulticastMac(m)) return { ok: false, error: _('Not a station MAC address') };
		var v = this.validateAlias(name);
		if (!v.ok) return v;
		var sid = null;
		if (existing) {
			sid = typeof existing.sid === 'string' && /^[A-Za-z0-9_]{1,64}$/.test(existing.sid) ? existing.sid : null;
			if (!sid) return { ok: false, error: _('The stored name has an invalid section id') };
		}
		var ic = this.validIcon(icon);
		if (!v.value) return sid ? { ok: true, op: 'delete', sid: sid } : { ok: true, op: 'none' };
		if (sid) return { ok: true, op: 'set', sid: sid, values: { name: v.value, icon: ic || '' } };
		var values = { mac: m, name: v.value };
		if (ic) values.icon = ic;
		return { ok: true, op: 'add', values: values };
	},

	validIcon: function(icon) { return ICONS.indexOf(icon) >= 0 ? icon : null; },

	validPortIcon: function(icon) { return PORT_ICONS.indexOf(icon) >= 0 ? icon : null; },

	/* whether dev can be a port section's device */
	validPortDev: function(dev) { return typeof dev === 'string' && PORT_DEV.test(dev); },

	guessIcon: function(name) {
		var n = str(name);
		for (var i = 0; i < GUESS.length; i++) if (GUESS[i][0].test(n)) return GUESS[i][1];
		return null;
	},

	/* uci vantage -> { 'aa:bb:..': { sid, name, icon } }; invalid MACs and
	   empty names are skipped, the first section for a MAC wins, sections
	   past ALIAS_MAX are ignored */
	aliasMap: function(sections) {
		var out = Object.create(null), self = this, n = 0;
		(Array.isArray(sections) ? sections : []).forEach(function(s) {
			if (!s || s['.type'] !== 'client' || ++n > ALIAS_MAX) return;
			var mac = self.normMac(s.mac), v = self.validateAlias(s.name);
			if (!mac || out[mac] || !v.ok || !v.value) return;
			out[mac] = { sid: str(s['.name']), name: v.value, icon: self.validIcon(s.icon) };
		});
		return out;
	},

	/* port sections of /etc/config/vantage -> { dev: { name, icon } }: the
	   user's name for what a port leads to (an access point that can't be
	   paired, a switch), checked as a station's name is, and an icon of a
	   station's or 'ap'; the first section for a device wins, past
	   PORT_MAX are ignored */
	portMap: function(sections) {
		var out = Object.create(null), self = this, n = 0;
		(Array.isArray(sections) ? sections : []).forEach(function(s) {
			if (!s || s['.type'] !== 'port' || ++n > PORT_MAX) return;
			var dev = str(s.device), v = self.validateAlias(s.name);
			if (!PORT_DEV.test(dev) || out[dev] || !v.ok || !v.value) return;
			out[dev] = { name: v.value, icon: self.validPortIcon(s.icon) };
		});
		return out;
	},

	/* quiet sections of /etc/config/vantage -> { mac: true }, the stations
	   whose weak signal the dashboard leaves out of its warnings; past
	   QUIET_MAX are ignored */
	quietSet: function(sections) {
		var out = Object.create(null), self = this, n = 0;
		(Array.isArray(sections) ? sections : []).forEach(function(s) {
			if (!s || s['.type'] !== 'quiet' || ++n > QUIET_MAX) return;
			var mac = self.normMac(s.mac);
			if (mac) out[mac] = true;
		});
		return out;
	},

	/* umdns hosts reply { 'name.local': { ipv4: '...', ipv6: '...' } }
	   -> { ip: name }. An address claimed by two different names is left
	   out: umdns caches unsolicited answers from anyone, so a second claim
	   is either a conflict or a spoof, and neither names the station. */
	mdnsMap: function(hosts) {
		var out = Object.create(null), bad = Object.create(null), self = this;
		if (!hosts || typeof hosts !== 'object') return out;
		Object.keys(hosts).forEach(function(host) {
			var h = hosts[host], name = self.cleanHostname(host);
			if (!name || !h || typeof h !== 'object') return;
			[ 'ipv4', 'ipv6' ].forEach(function(k) {
				var v = h[k];
				(Array.isArray(v) ? v : [ v ]).forEach(function(ip) {
					if (typeof ip !== 'string' || !ip || bad[ip]) return;
					if (!out[ip]) out[ip] = name;
					else if (out[ip] !== name) { delete out[ip]; bad[ip] = true; }
				});
			});
		});
		return out;
	},

	/* The part of an mdnsMap that may name these stations
	   ([ { mac, ips } ]): an address that belongs to more than one station
	   names none of them, and a name that would land on more than one
	   station is dropped for all of them, so one announcement cannot label
	   a second device. -> { ip: name } */
	mdnsForStations: function(map, stations) {
		var owners = Object.create(null), byName = Object.create(null), out = Object.create(null), self = this;
		if (!map) return out;
		(Array.isArray(stations) ? stations : []).forEach(function(s) {
			var mac = s && self.normMac(s.mac);
			if (!mac) return;
			(Array.isArray(s.ips) ? s.ips : []).forEach(function(ip) {
				if (typeof ip !== 'string') return;
				var o = owners[ip] || (owners[ip] = []);
				if (o.indexOf(mac) < 0) o.push(mac);
			});
		});
		Object.keys(owners).forEach(function(ip) {
			if (owners[ip].length !== 1 || !Object.prototype.hasOwnProperty.call(map, ip)) return;
			var name = map[ip], macs = byName[name] || (byName[name] = []);
			if (macs.indexOf(owners[ip][0]) < 0) macs.push(owners[ip][0]);
		});
		Object.keys(owners).forEach(function(ip) {
			if (owners[ip].length === 1 && Object.prototype.hasOwnProperty.call(map, ip) && byName[map[ip]].length === 1) out[ip] = map[ip];
		});
		return out;
	},

	/* Resolve the display name of one station.
	   s: { mac, alias: { name, icon }, ips: [..],
	        rdns: { ip: { name, mac } }, mdns: { ip: name }, hint: { name },
	        wps, vendor }
	   -> { name, plain, source, sourceLabel, icon, secondary, isPrivate }
	   Without a name (vendor, private, mac) name is the one-line label,
	   which carries the MAC's last two octets ("Private device 53:0F"),
	   and plain the same without them, for where the MAC sits beside
	   it; otherwise both are the name. */
	resolve: function(s) {
		s = s || {};
		var self = this, mac = this.normMac(s.mac) || str(s.mac);
		var ips = Array.isArray(s.ips) ? s.ips.filter(function(ip) { return typeof ip === 'string' && ip; }) : [];
		var priv = this.isPrivateMac(mac), name = null, source = null;

		function fromIps(map) {
			if (!map) return null;
			for (var i = 0; i < ips.length; i++) {
				var n = Object.prototype.hasOwnProperty.call(map, ips[i]) ? self.cleanHostname(map[ips[i]]) : null;
				if (n) return n;
			}
			return null;
		}

		/* a reverse DNS answer is its holder's, the client that had the
		   address when it was asked: another client has it now and
		   would read as the last one */
		function fromRdns(map) {
			if (!map) return null;
			for (var i = 0; i < ips.length; i++) {
				var e = Object.prototype.hasOwnProperty.call(map, ips[i]) ? map[ips[i]] : null;
				var n = (e && e.mac === mac) ? self.cleanHostname(e.name) : null;
				if (n) return n;
			}
			return null;
		}

		var alias = s.alias && this.validateAlias(s.alias.name);
		if (alias && alias.ok && alias.value) { name = alias.value; source = 'alias'; }
		if (!name && (name = fromRdns(s.rdns))) source = 'dns';
		if (!name && s.hint && (name = this.cleanHostname(s.hint.name))) source = 'dhcp';
		if (!name && (name = fromIps(s.mdns))) source = 'mdns';
		if (!name && s.wps && (name = fmt.safeText(str(s.wps).trim(), NAME_MAX) || null)) source = 'wps';

		var plain = name, tail = fmt.macTail(mac);
		if (!name) {
			if (priv) { plain = _('Private device'); source = 'private'; }
			else if (s.vendor) { plain = _('%s device').format(fmt.safeText(s.vendor, 32)); source = 'vendor'; }
			else { plain = _('Unknown device', 'vantage'); source = 'mac'; }
			name = tail ? plain + ' ' + tail : plain;
		}

		var icon = (s.alias && this.validIcon(s.alias.icon)) || this.guessIcon(source === 'vendor' ? s.vendor : name) || 'device';
		return {
			name: name,
			plain: plain,
			source: source,
			sourceLabel: SOURCES[source],
			icon: icon,
			/* second line: the address when there is one, else the MAC */
			secondary: ips.length ? ips[0] : fmt.mac(mac),
			isPrivate: priv
		};
	}
});

},
"vantage.oui": function(){
const baseclass=load("baseclass");
'use strict';
'require baseclass';

/* Compact manufacturer table (OUI -> vendor) for station naming.

   Loaded lazily by the dashboard, only when a station has a globally
   unique MAC and no better name. Deliberately small and best-effort: a
   few hundred prefixes of vendors common on home and small-office
   networks, written from the public IEEE registry. Unknown prefixes just
   fall back to "Device". A hit is shown with the source tag "Vendor", so
   it reads as a hint, not a fact.

   Grouped per vendor as space-separated 6-hex-digit prefixes. */

var TABLE = {
	'Apple': '000393 000502 000A27 000A95 000D93 0010FA 001124 001451 0016CB 0017F2 0019E3 001B63 001CB3 001D4F 001E52 001EC2 001F5B 001FF3 0021E9 002241 002312 002332 00236C 0023DF 002436 002500 00254B 0025BC 002608 00264A 0026B0 0026BB 003065 0050E4 0056CD 006171 008865 00B362 00C610 00CDFE 00DB70 00F4B9 00F76F 040CCE 041552 041E64 042665 04489A 044BED 0452F3 045453 0469F8 04D3CF 04DB56 04E536 04F13E 04F7E4 086698 086D41 087045 0C74C2 1040F3 10417F 1093E9 10DDB1 14109F 145A05 148FC6 182032 183451 186590 18AF61 18E7F4 1C1AC0 1CABA7 2078F0 20A2E4 24A074 24A2E1 283737 286ABA 28CFDA 28CFE9 28E02C 28E7CF 2CBE08 3010E4 34159E 34C059 38C986 3C0754 3C15C2 403004 406C8F 40A6D9 442A60 48437C 4C8D79 50EAD6 542696 54724F 5855CA 5C5948 5CF938 60334B 60C547 60FB42 64200C 64B9E8 68A86D 6C4008 705681 70CD60 74E1B6 7831C1 78CA39 7C6D62 7CC3A1 80929F 843835 848506 881FA1 885395 8C2DAA 8C5877 9027E4 907240 9803D8 98FE94 9C207B A45E60 A4B197 A82066 A886DD AC87A3 B03495 B817C2 B8C75D B8F6B1 BC52B7 C0847A C82A14 C8BCC8 CC08E0 D023DB D49A20 D83062 D8A25E DC2B61 E0F847 E4CE8F E80688 F0B479 F41BA1 F81EDF',
	'Samsung': '0000F0 0007AB 001247 0012FB 001377 001599 001632 00166B 00166C 0017C9 0017D5 0018AF 001A8A 001B98 001C43 001D25 001E7D 001FCC 002119 002339 002454 002490 002637 08D42B 101DC0 1449E0 183A2D 1C62B8 244B81 28987B 30074D 3423BA 38AA3C 400E85 5001BB 5C0A5B 78471D 8425DB 8C7712 94350A A00BBA BC20A4 C4576E D022BE E4121D F025B7 F47B5E FCA13E',
	'Google': '001A11 1CF29A 3C5AB4 48D6D5 546009 94EB2C A47733 D86C63 F4F5D8 F4F5E8',
	'Amazon': '00FC8B 0C47C9 10CEA9 34D270 38F73D 40B4CD 44650D 50DCE7 6837E9 6854FD 74C246 84D6D0 8871E5 A002DC AC63BE B47C9C F0272D FC65DE FCA183',
	'Raspberry Pi': 'B827EB DCA632 E45F01 D83ADD 28CDC1 2CCF67',
	'Espressif': '240AC4 2462AB 246F28 30AEA4 3C71BF 4C11AE 5CCF7F 600194 807D3A 840D8E 84F3EB 8CAAB5 A020A6 A4CF12 AC67B2 B4E62D BCDDC2 C44F33 CC50E3 D8A01D DC4F22 ECFABC 18FE34 68C63A 98F4AB 7C9EBD 94B97E E8DB84 34865D 483FDA 10521C 083AF2 C82B96 40F520 58BF25 3C6105 308398',
	'Intel': '0002B3 000347 000423 0007E9 000CF1 000E0C 000E35 001111 0012F0 001302 001320 0013CE 0013E8 001500 00166F 001676 0016EA 0016EB 0018DE 0019D1 0019D2 001B21 001B77 001CBF 001CC0 001DE0 001DE1 001E64 001E65 001E67 001F3B 001F3C 00215C 00215D 00216A 00216B 0022FA 0022FB 002314 002315 0024D6 0024D7 0026C6 0026C7 002710 3CA9F4 4C3488 605718 6805CA 7C5CF8 8086F2 8CA982 94659C A08869 A44E31 AC7289 B46BFC DC5360 E8B1FC F81654 3413E8 3C6AA7 4851B7 5C879C 701CE7 843A4B 984FEE A0A8CD C85EA9 D0577B 04D3B0 001517',
	'HP': '0001E6 0001E7 0002A5 0004EA 000802 000BCD 000D9D 000E7F 000F20 000F61 001083 00110A 001185 001279 001321 001438 0014C2 001560 001635 001708 0017A4 001871 0018FE 0019BB 001A4B 001B78 001CC4 001E0B 001F29 00215A 002264 00237D 002481 0025B3 002655 00306E 0060B0 101F74 10604B 1CC1DE 2C4138 2C44FD 308D99 3863BB 3CD92B 5820B1 645106 6CC217 705A0F 78ACC0 80C16E 9457A5 98E7F4 A01D48 A0D3C1 B499BA C8CBB8 D4C9EF E4115B ECB1D7 F4CE46 FC15B4',
	'Xiaomi': '009EC8 0C1DAF 102AB3 14F65A 185936 2082C0 286C07 3480B3 38A4ED 3CBD3E 4C49E3 508F4C 584498 640980 64B473 68DFDD 742344 7802F8 7C1DD9 8CBEBE 98FAE3 9C99A0 A086C6 ACC1EE B0E235 C40BCB C46AB7 D4970B F0B429 F48B32 FC64BA 50EC50 7C49EB',
	'Huawei': '001882 001E10 002568 00259E 00464B 00664B 00E0FC 04C06F 0819A6 0C37DC 101B54 20F3A3 283152 30D17E 404D8E 4846FB 4C5499 548998 5C7D5E 70723C 78D752 80B686 8853D4 8C34FD ACE215 BC7670 C8D15E D07AB5 E0247F F4C714',
	'TP-Link': '001D0F 0023CD 002586 002719 10FEED 14CC20 14CF92 18A6F7 1C3BF3 246968 30B5C2 3460F9 50C7BF 54C80F 5C628B 60E327 6466B3 647002 6C5AB0 74DA88 788CB5 90F652 98DAC4 A0F3C1 AC84C6 B04E26 B09575 C025E9 C46E1F C83A35 D807B6 E4C32A E848B8 EC086B F4F26D F81A67 503EAA 984827 8416F9 1C61B4 3C846A 9CA2F4 B0BE76 2887BA 5CA6E6 6032B1',
	'Netgear': '00095B 000FB5 00146C 00184D 001B2F 001E2A 001F33 00223F 0024B2 0026F2 04A151 08BD43 100D7F 204E7F 28C68E 2CB05D 30469A 4494FC 6CB0CE 841B5E 9C3DCF A00460 A021B7 B07FB9 C03F0E C40415 E0469A E091F5',
	'Ubiquiti': '00156D 002722 0418D6 18E829 24A43C 44D9E7 687251 7483C2 788A20 802AA8 B4FBE4 DC9FDB E063DA F09FC2 FCECDA 245A4C 602232 70A741 942A6F D021F9 E43883',
	'Zyxel': '001349 0019CB 0023F8 00A0C5 107BEF 404A03 5CF4AB 588BF3 B8ECA3 BC9911 C86C87 CC5D4E E4186B EC43F6 FCF528 90EF68',
	'AVM': '00040E 246511 3810D5 3CA62F 444E6D 5C4979 7CFF4D 989BCB B0F208 C02506 CCCE1E DC396F E0286D F0B014 2C91AB 3431C4 74427F',
	'ASUS': '000C6E 000EA6 00112F 0011D8 0013D4 0015F2 001731 0018F3 001A92 001BFC 001D60 001E8C 001FC6 002215 002354 00248C 002618 049226 04D4C4 08606E 10BF48 14DAE9 1C872C 2C4D54 2C56DC 305A3A 382C4A 40167E 50465D 5404A6 6045CB 74D02B 88D7F6 AC220B AC9E17 B06EBF BCEE7B C86000 D850E6 E03F49 F07959 F832E4 04421A 244BFE 7C10C9 A85E45',
	'Sony': '00041F 001315 0015C1 0019C5 001D0D 001FA7 00248D 00D9D1 280DFC 709E29 A8E3EE BC60A7 F8461C FC0FE6 00EB2D 78C881 2CCC44',
	'Nintendo': '0009BF 001656 0017AB 00191D 0019FD 001AE9 001B7A 001BEA 001CBE 001DBC 001E35 001EA9 001F32 001FC5 002147 0021BD 00224C 0022AA 0022D7 002331 0023CC 00241E 002444 0024F3 0025A0 002659 002709 0403D6 2C10C1 34AF2C 40F407 58BDA3 7CBB8A 8C56C5 98B6E9 9CE635 A4C0E1 B8AE6E CC9E00 D86BF7 DC68EB E00C7F E84ECE 64B5C6',
	'Microsoft': '000D3A 00125A 00155D 0017FA 001DD8 002248 0025AE 281878 3059B7 501AC5 6045BD 7C1E52 7CED8D 985FD3 B4AE2B C83F26 DCB4C4 5882A8',
	'Sonos': '000E58 347E5C 48A6B8 542A1B 5CAAFD 7828CA 949F3E B8E937 F0F6C1 38420B',
	'Roku': '000D4B 080581 105932 20EFBD B0A737 B83E59 C83A6B D04D2C DC3A5E AC3A7A CC6DA0',
	'LG': '001C62 001E75 001F6B 001FE3 0021FB 0022A9 002483 0025E5 0026E2 00AA70 10683F 203DBD 2C54CF 344DF7 388C50 40B0FA 58A2B5 64995D 6CD68A 785DC8 88C9D0 A816B2 BCF5AC C49A02 CC2D8C E85B5B F80CF3',
	'Dell': '00065B 000874 000BDB 000D56 000F1F 001143 00123F 001372 001422 0015C5 00188B 0019B9 001AA0 001C23 001D09 001E4F 002170 00219B 002219 0023AE 0024E8 002564 0026B9 141877 14FEB5 180373 1866DA 18A99B 18DBF2 204747 24B6FD 28F10E 3417EB 34E6D7 44A842 484D7E 4C7625 509A4C 549F35 5C260A 74867A 782BCB 847BEB 90B11C 989096 A41F72 B083FE B82A72 B8AC6F BC305B C81F66 D067E5 D481D7 D4AE52 D4BED9 E0DB55 ECF4BB F01FAF F48E38 F8B156 F8BC12 F8DB88',
	'Signify (Hue)': '001788 ECB5FA',
	'Google Nest': '18B430 641666',
	'Belkin': '94103E EC1A59 08863B 149182',
	'Canon': '000085 001E8F 180CAC 2C9EFC F48139 888717 74BFC0',
	'Epson': '000048 0026AB 64EB8C A4EE57 44D244 381A52 9CAED3 AC1826',
	'Brother': '001BA9 008077 30055C 3C2AF4',
	'OnePlus': '94652D C0EEFB 64A2F9',
	'Realtek': '00E04C',
	'Qualcomm': '00037F 00A0C6',
	'MediaTek': '000CE7 000C43',
	'Murata': '000E6D 0026E8 00376D 1C994C 40F308 44A7CF 5CDAD4 6021C0 88308A 90B686 98F170 F02765 FCC2DE',
	'AzureWave': '0015AF 0025D3 1C4BD6 24FD52 485D60 54271E 6C71D9 74C63B 80A589 94DBC9 B0EE45 D0C5D3 DC85DE E0B9A5',
	'Synology': '001132',
	'QNAP': '00089B 245EBE',
	'Hikvision': '4419B6 BCAD28 C056E3 4CBD8F',
	'Dahua': '3CEF8C 9002A9 E0508B',
	'MikroTik': '000C42 4C5E0C 64D154 6C3B6B 744D28 B869F4 CC2DE0 D4CA6D DC2C6E E48D8C 18FD74 2CC81B 488F5A 085531',
	'Linksys': '00045A 000625 000C41 000F66 001217 001310 0014BF 0016B6 001839 0018F8 001A70 001C10 001D7E 001EE5 002129 00226B 002369 00259C 20AA4B 48F8B3 586D8F 687F74 C0C1C0 C8B373',
	'D-Link': '00055D 000D88 000F3D 001195 001346 0015E9 00179A 00195B 001B11 001CF0 001E58 002191 0022B0 002401 00265A 14D64D 1C7EE5 28107B 340804 5CD998 78542E 84C9B2 9094E4 B8A386 C0A0BB C4A81D C8BE19 CCB255 F07D68 FC7516',
	'Cisco': '00000C 000142 001BD4 004096',
	'Wyze': '2CAA8E 7C78B2',
	'Tesla': '4CFCAA'
};

var map = null;

function build() {
	map = new Map();
	Object.keys(TABLE).forEach(function(vendor) {
		TABLE[vendor].split(' ').forEach(function(p) {
			if (/^[0-9A-F]{6}$/.test(p) && !map.has(p)) map.set(p, vendor);
		});
	});
	return map;
}

return baseclass.extend({
	/* 'AA:BB:CC' (names.ouiKey) or a full MAC -> vendor name or null */
	lookup: function(key) {
		var hex = String(key == null ? '' : key).replace(/[^0-9A-Fa-f]/g, '').slice(0, 6).toUpperCase();
		if (hex.length !== 6) return null;
		return (map || build()).get(hex) || null;
	},

	size: function() { return (map || build()).size; }
});

},
"vantage.series": function(){
const baseclass=load("baseclass");
'use strict';
'require baseclass';

/* Time series kept in the browser for the session, and the SVG path
   geometry to draw them. A series is an array of [ t (ms), v0, v1, ... ]
   in strictly increasing t. Pure functions. */

function finite(v) { return typeof v === 'number' && isFinite(v); }
function r1(v) { return Math.round(v * 10) / 10; }

return baseclass.extend({
	/* append, keeping entries newer than now - windowMs and at most max */
	push: function(series, point, windowMs, max) {
		var out = Array.isArray(series) ? series : [];
		if (!Array.isArray(point) || !finite(point[0])) return out;
		if (out.length && out[out.length - 1][0] >= point[0]) return out;
		out.push(point);
		var cutoff = point[0] - (windowMs > 0 ? windowMs : Infinity);
		while (out.length && (out[0][0] < cutoff || (max > 0 && out.length > max))) out.shift();
		return out;
	},

	/* Stored series (sessionStorage) are untrusted: keep arrays of exactly
	   `width` finite numbers with values >= 0 (except t), strictly
	   increasing t, nothing after notAfter, at most maxLen (newest). */
	/* maxValue (optional): larger values are dropped as well */
	valid: function(arr, width, maxLen, notAfter, maxValue) {
		if (!Array.isArray(arr)) return [];
		var out = [], lastT = -Infinity;
		for (var i = 0; i < arr.length; i++) {
			var p = arr[i], ok = Array.isArray(p) && p.length === width;
			for (var j = 0; ok && j < width; j++) ok = finite(p[j]) && (j === 0 || (p[j] >= 0 && !(maxValue != null && p[j] > maxValue)));
			if (!ok || p[0] <= lastT || (notAfter != null && p[0] > notAfter)) continue;
			out.push(p.slice());
			lastT = p[0];
		}
		return out.length > maxLen ? out.slice(out.length - maxLen) : out;
	},

	/* a round axis maximum >= v with finer steps (1, 1.5, 2, 2.5, 3, 4,
	   5, 6, 8, 10 x 10^n), so a 374 Mbit/s peak gets a 400 axis, not 500 */
	niceCeil: function(v) {
		if (!finite(v) || v <= 0) return 1;
		var e = Math.pow(10, Math.floor(Math.log10(v))), f = v / e;
		var steps = [ 1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10 ];
		for (var i = 0; i < steps.length; i++)
			if (f <= steps[i] * (1 + 1e-9)) return steps[i] * e;
		return 10 * e;
	},

	/* { now, peak, avg, n } of column idx over points with t >= t0 (now:
	   the newest finite value); nulls when there is no point */
	stats: function(series, idx, t0) {
		var n = 0, sum = 0, peak = null, now = null;
		(series || []).forEach(function(p) {
			if (!Array.isArray(p) || !finite(p[idx]) || (t0 != null && p[0] < t0)) return;
			n++; sum += p[idx];
			if (peak == null || p[idx] > peak) peak = p[idx];
			now = p[idx];
		});
		return { now: now, peak: peak, avg: n ? sum / n : null, n: n };
	},

	/* Time domain of a chart that fills in while history accumulates:
	   [t1 - span, t1] where span is the age of the oldest point (of any
	   of the series) clamped to [minMs, maxMs]. age: of the oldest point;
	   full: the whole window is covered. -> { t0, t1, span, age, full } */
	domain: function(list, t1, minMs, maxMs) {
		var first = Infinity;
		(list || []).forEach(function(sr) {
			(sr || []).forEach(function(p) { if (Array.isArray(p) && finite(p[0]) && p[0] < first) first = p[0]; });
		});
		var span = isFinite(first) ? Math.max(minMs, Math.min(maxMs, t1 - first)) : minMs;
		return { t0: t1 - span, t1: t1, span: span, age: isFinite(first) ? Math.min(maxMs, t1 - first) : 0, full: span >= maxMs - 1000 };
	},

	/* max over columns idx of the series (for a shared y scale) */
	max: function(series, idx) {
		var m = 0;
		(series || []).forEach(function(p) {
			idx.forEach(function(i) { if (finite(p[i]) && p[i] > m) m = p[i]; });
		});
		return m;
	},

	/* Screen points of column idx within a w x h box: x by time over
	   [t0, t1], y by value over [0, vmax] (0 at the bottom). A gap longer
	   than maxGap ms starts a new segment. -> [ [ [x, y], ... ], ... ] */
	segments: function(series, idx, t0, t1, vmax, w, h, maxGap) {
		var segs = [], cur = null, lastT = null, span = (t1 - t0) || 1;
		vmax = vmax > 0 ? vmax : 1;
		(series || []).forEach(function(p) {
			var v = p[idx];
			if (!finite(v) || p[0] < t0 - (maxGap || 0)) { cur = null; return; }
			if (cur && maxGap && lastT != null && p[0] - lastT > maxGap) cur = null;
			if (!cur) { cur = []; segs.push(cur); }
			var x = (p[0] - t0) / span * w, y = h - Math.min(1, Math.max(0, v / vmax)) * h;
			cur.push([ r1(x), r1(y) ]);
			lastT = p[0];
		});
		return segs;
	},

	/* 'M x y L x y ...' for line segments */
	linePath: function(segs) {
		return (segs || []).filter(function(s) { return s.length > 0; }).map(function(s) {
			if (s.length === 1) return 'M' + s[0][0] + ' ' + s[0][1] + 'h0.1';
			return 'M' + s.map(function(pt) { return pt[0] + ' ' + pt[1]; }).join('L');
		}).join('');
	},

	/* closed area down to the baseline y = h */
	areaPath: function(segs, h) {
		return (segs || []).filter(function(s) { return s.length > 1; }).map(function(s) {
			return 'M' + s[0][0] + ' ' + h + 'L' + s.map(function(pt) { return pt[0] + ' ' + pt[1]; }).join('L') +
				'L' + s[s.length - 1][0] + ' ' + h + 'Z';
		}).join('');
	},

	/* Throughput chart styles, the default first. chartGeom maps a value
	   to a height for each direction (frac: 0 at the top of the plot, 1 at
	   the bottom) and gives the baselines, grid lines and scale labels.
	   Linear scales never go below CHART_FLOOR, so an idle link stays a
	   flat line, and round up with niceCeil. unit: what one step of the
	   labels counts, 8 where they read in bytes, so the scales are round
	   in that unit (1, bits, unless given). */
	CHART_STYLES: [ 'overlay', 'log', 'mirror', 'mirror-split', 'lanes' ],

	/* the style in force: the router's first for a login that may save
	   there, for any other only where this browser has none */
	chartPick: function(saved, mine, first) {
		var ok = this.CHART_STYLES;
		if (ok.indexOf(saved) >= 0 && (first || ok.indexOf(mine) < 0)) return saved;
		return ok.indexOf(mine) >= 0 ? mine : ok[0];
	},
	CHART_FLOOR: 1e4,

	chartGeom: function(style, peakDn, peakUp, unit) {
		var self = this, floor = this.CHART_FLOOR, k = unit === 8 ? 8 : 1;
		/* peaks are capped so the scale arithmetic stays finite */
		var cap = function(v) { return finite(v) ? Math.min(Math.max(v, 0), 1e13) : 0; };
		var pd = cap(peakDn), pu = cap(peakUp);
		var nice = function(v) { return self.niceCeil(Math.max(v * 1.05, floor) / k) * k; };
		var clamp = function(x) { return Math.max(0, Math.min(1, x)); };
		/* a direction drawn over [top, base] (rising) or [base, top] (hanging) */
		var lin = function(scale, top, base) {
			return { scale: scale, base: base, flip: base < top,
				frac: function(v) { return base + (top - base) * clamp(v / scale); } };
		};
		var shared = nice(Math.max(pd, pu)), sd = nice(pd), su = nice(pu);
		switch (style) {
		case 'log':
			/* a grid line per x10 from 1 kbit/s (less sits on the baseline)
			   to at least 1 Mbit/s, so idle chatter stays low; from 1 kB/s
			   to at least 1 MB/s in bytes */
			var lo = 1e3 * k, hi = Math.max(1e6, Math.pow(10, Math.ceil(Math.log10(Math.max(pd, pu, 1) / k * 1.05)))) * k;
			var span = Math.log10(hi / lo), grid = [];
			var lf = function(v) { return 1 - clamp(Math.log10(Math.max(v, lo) / lo) / span); };
			for (var v = lo * 10; v < hi; v *= 10) grid.push(lf(v));
			var dir = { scale: hi, base: 1, flip: false, frac: lf };
			return { dn: dir, up: dir, grid: [ 0 ].concat(grid), axis: [ 1 ],
				labels: [ { at: 0, v: hi }, { at: 1, v: lo, below: true } ] };
		case 'mirror':
			return { dn: lin(shared, 0, .5), up: lin(shared, 1, .5), grid: [ 0, 1 ], axis: [ .5 ],
				labels: [ { at: 0, v: shared }, { at: 1, v: shared, below: true } ] };
		case 'mirror-split':
			return { dn: lin(sd, 0, .5), up: lin(su, 1, .5), grid: [ 0, 1 ], axis: [ .5 ],
				labels: [ { at: 0, v: sd, dir: 'dn' }, { at: 1, v: su, dir: 'up', below: true } ] };
		case 'lanes':
			return { dn: lin(sd, 0, .36), up: lin(su, .64, 1), grid: [ 0, .64 ], axis: [ .36, 1 ],
				/* each lane's scale on its own top line, the upload's in the gap
				   between the lanes, clear of both curves: at the 72 px minimum
				   the gap (20 px) holds the label and the download's end dot */
				labels: [ { at: 0, v: sd, dir: 'dn' }, { at: .64, v: su, dir: 'up' } ] };
		default:
			return { dn: lin(shared, 0, 1), up: lin(shared, 0, 1), grid: [ 0, .5 ], axis: [ 1 ],
				labels: [ { at: 0, v: shared } ] };
		}
	},

	/* Like segments(), with y = frac(v) * h for any scale */
	trace: function(series, idx, t0, t1, w, h, maxGap, frac) {
		var segs = [], cur = null, lastT = null, span = (t1 - t0) || 1;
		(series || []).forEach(function(p) {
			var v = p[idx];
			if (!finite(v) || p[0] < t0 - (maxGap || 0)) { cur = null; return; }
			if (cur && maxGap && lastT != null && p[0] - lastT > maxGap) cur = null;
			if (!cur) { cur = []; segs.push(cur); }
			cur.push([ r1((p[0] - t0) / span * w), r1(frac(v) * h) ]);
			lastT = p[0];
		});
		return segs;
	},

	/* Stretches of [t0, t1] without samples (the page was hidden, polls
	   failed), as [ x0, x1 ] fractions of the width */
	gaps: function(series, t0, t1, maxGap) {
		var out = [], span = (t1 - t0) || 1, prev = null;
		(series || []).forEach(function(p) {
			if (!Array.isArray(p) || !finite(p[0])) return;
			if (prev != null && p[0] - prev > maxGap && p[0] > t0)
				out.push([ Math.max(0, (prev - t0) / span), Math.min(1, (p[0] - t0) / span) ]);
			prev = p[0];
		});
		return out;
	},

	/* Smooth path through each segment: monotone cubic (Fritsch-Carlson),
	   so the curve never overshoots a sample */
	curvePath: function(segs) {
		return (segs || []).filter(function(s) { return s.length > 0; }).map(function(p) {
			var n = p.length, d = [], m = [], i;
			if (n < 3) return n === 1 ? 'M' + p[0][0] + ' ' + p[0][1] + 'h0.1' : 'M' + p[0][0] + ' ' + p[0][1] + 'L' + p[1][0] + ' ' + p[1][1];
			for (i = 0; i < n - 1; i++) d.push((p[i + 1][1] - p[i][1]) / ((p[i + 1][0] - p[i][0]) || 1));
			m[0] = d[0]; m[n - 1] = d[n - 2];
			for (i = 1; i < n - 1; i++) m[i] = d[i - 1] * d[i] <= 0 ? 0 : (d[i - 1] + d[i]) / 2;
			for (i = 0; i < n - 1; i++) {
				if (d[i] === 0) { m[i] = 0; m[i + 1] = 0; continue; }
				var a = m[i] / d[i], b = m[i + 1] / d[i], s = a * a + b * b;
				if (s > 9) { var k = 3 / Math.sqrt(s); m[i] = k * a * d[i]; m[i + 1] = k * b * d[i]; }
			}
			var out = 'M' + p[0][0] + ' ' + p[0][1];
			for (i = 0; i < n - 1; i++) {
				var h = (p[i + 1][0] - p[i][0]) / 3;
				out += 'C' + r1(p[i][0] + h) + ' ' + r1(p[i][1] + m[i] * h) + ' ' + r1(p[i + 1][0] - h) + ' ' +
					r1(p[i + 1][1] - m[i + 1] * h) + ' ' + p[i + 1][0] + ' ' + p[i + 1][1];
			}
			return out;
		}).join('');
	},

	/* curvePath() closed down (or up) to the baseline y = base */
	curveArea: function(segs, base) {
		var self = this;
		return (segs || []).filter(function(s) { return s.length > 1; }).map(function(s) {
			return self.curvePath([ s ]) + 'L' + s[s.length - 1][0] + ' ' + base + 'L' + s[0][0] + ' ' + base + 'Z';
		}).join('');
	},

	/* index of the point closest in time to t (for hover), or -1 */
	nearest: function(series, t) {
		var best = -1, bd = Infinity;
		(series || []).forEach(function(p, i) {
			var d = Math.abs(p[0] - t);
			if (d < bd) { bd = d; best = i; }
		});
		return best;
	}
});

},
"vantage.wifi": function(){
const baseclass=load("baseclass");
const fmt=load("vantage.fmt");
'use strict';
'require baseclass';
'require vantage.fmt as fmt';

/* Wi-Fi vocabulary: bands, channel widths, generations, signal levels,
   security labels and channel geometry. Pure functions. */

function num(v) { v = +v; return isFinite(v) ? v : 0; }
function own(o, k) { return o != null && Object.prototype.hasOwnProperty.call(o, k); }

var BANDS = {
	'2g': { label: _('2.4 GHz', 'vantage'), short: '2.4', lo: 2400, hi: 2495, base: 2407 },
	'5g': { label: _('5 GHz', 'vantage'), short: '5', lo: 5150, hi: 5895, base: 5000 },
	'6g': { label: _('6 GHz', 'vantage'), short: '6', lo: 5925, hi: 7125, base: 5950 },
	'60g': { label: _('60 GHz'), short: '60', lo: 57240, hi: 70200, base: 56160 }
};

/* rank for comparisons; 'legacy' is 802.11a/b/g */
var GEN_RANK = { 'legacy': 0, 'Wi-Fi 4': 4, 'Wi-Fi 5': 5, 'Wi-Fi 6': 6, 'Wi-Fi 6E': 6.5, 'Wi-Fi 7': 7 };

/* UCI encryption -> friendly label, by its protocol. Suffixes like
   +ccmp or /tkip+aes are cipher choices, not a different protocol
   (security() reads them for TKIP). */
var SECURITY = [
	[ /^none$/, _('Open', 'vantage'), _('Open network'), 'open' ],
	[ /^owe$/, _('OWE', 'vantage'), _('Enhanced Open (OWE)'), 'owe' ],
	[ /^sae-mixed$/, _('WPA2/3'), _('WPA2/WPA3-Personal'), 'ok' ],
	[ /^sae(-ext)?$/, _('WPA3', 'vantage'), _('WPA3-Personal'), 'ok' ],
	[ /^psk-mixed$/, _('WPA/WPA2', 'vantage'), _('WPA/WPA2-Personal (TKIP allowed)'), 'weak' ],
	[ /^psk2$/, _('WPA2', 'vantage'), _('WPA2-Personal'), 'ok' ],
	[ /^psk$/, _('WPA', 'vantage'), _('WPA-Personal (legacy)'), 'weak' ],
	[ /^wpa3-mixed$/, _('WPA2/3-Ent'), _('WPA2/WPA3-Enterprise'), 'ok' ],
	[ /^wpa3(-192)?$/, _('WPA3-Ent'), _('WPA3-Enterprise'), 'ok' ],
	[ /^wpa-mixed$/, _('WPA/WPA2-Ent'), _('WPA/WPA2-Enterprise'), 'weak' ],
	[ /^wpa2$/, _('WPA2-Ent'), _('WPA2-Enterprise'), 'ok' ],
	[ /^wpa$/, _('WPA-Ent'), _('WPA-Enterprise (legacy)'), 'weak' ],
	[ /^wep/, _('WEP'), _('WEP (insecure)'), 'weak' ]
];

return baseclass.extend({
	BANDS: BANDS,

	/* '2g' / frequency (MHz) -> '2g' | '5g' | '6g' | '60g' | null */
	bandKey: function(cfgBand, freq) {
		if (typeof cfgBand === 'string' && own(BANDS, cfgBand)) return cfgBand;
		freq = num(freq);
		if (!freq) return null;
		return freq < 2500 ? '2g' : freq < 5925 ? '5g' : freq < 7200 ? '6g' : '60g';
	},

	bandLabel: function(key) {
		return own(BANDS, key) ? BANDS[key].label : fmt.DASH;
	},

	/* 'EHT160' -> { std: 'EHT', gen: 'Wi-Fi 7', width: 160 } */
	htmode: function(mode) {
		var m = String(mode || '').toUpperCase().match(/^(EHT|HE|VHT|HT|NOHT)(\d+)?/);
		if (!m) return { std: null, gen: null, width: null };
		var gen = { EHT: 'Wi-Fi 7', HE: 'Wi-Fi 6', VHT: 'Wi-Fi 5', HT: 'Wi-Fi 4', NOHT: 'legacy' }[m[1]];
		return { std: m[1] === 'NOHT' ? null : m[1], gen: gen, width: m[2] ? +m[2] : (m[1] === 'NOHT' ? 20 : null) };
	},

	/* Wi-Fi generation, marketing name. HE on 6 GHz is "Wi-Fi 6E". */
	genName: function(std, band) {
		switch (std) {
		case 'EHT': return 'Wi-Fi 7';
		case 'HE': return band === '6g' ? 'Wi-Fi 6E' : 'Wi-Fi 6';
		case 'VHT': return 'Wi-Fi 5';
		case 'HT': return 'Wi-Fi 4';
		case 'legacy': return 'legacy';
		}
		return null;
	},

	genRank: function(gen) { return own(GEN_RANK, gen) ? GEN_RANK[gen] : -1; },

	/* std of one iwinfo rate block ({ ht, vht, he, eht, ... }) */
	rateStd: function(r) {
		if (!r || typeof r !== 'object') return null;
		return r.eht ? 'EHT' : r.he ? 'HE' : r.vht ? 'VHT' : r.ht ? 'HT' : 'legacy';
	},

	/* Best standard a client has shown: capability flags from hostapd
	   (ht/vht/he/eht) and the rate flags of the frames seen by iwinfo.
	   The last frame is often a low-rate management frame, so the
	   maximum is what the client can do. */
	clientStd: function(rx, tx, caps) {
		var order = [ 'legacy', 'HT', 'VHT', 'HE', 'EHT' ], best = -1;
		[ this.rateStd(rx), this.rateStd(tx) ].forEach(function(s) { best = Math.max(best, order.indexOf(s)); });
		if (caps && typeof caps === 'object') {
			if (caps.eht) best = Math.max(best, 4);
			else if (caps.he) best = Math.max(best, 3);
			else if (caps.vht) best = Math.max(best, 2);
			else if (caps.ht) best = Math.max(best, 1);
		}
		return best < 0 ? null : order[best];
	},

	/* iwinfo rate block -> { rate (kbit/s), mhz, std, mcs, nss, label } */
	phy: function(r) {
		if (!r || typeof r !== 'object') return null;
		var std = this.rateStd(r), mhz = num(r.mhz) || null, rate = num(r.rate) || null;
		var parts = [ fmt.phyRate(rate) ];
		if (mhz) parts.push(_('%s MHz').format(mhz));
		parts.push(std === 'legacy' ? _('legacy') : std);
		var detail = [];
		if (r.mcs != null && isFinite(+r.mcs)) detail.push(_('MCS %d').format(+r.mcs));
		if (r.nss != null && +r.nss > 0) detail.push((+r.nss) + '×' + (+r.nss));
		/* HT and VHT's 0.4 µs. he_gi and eht_gi count up from the shortest
		   (0, 1, 2: 0.8, 1.6, 3.2 µs), so none of them is "short" */
		if (r.short_gi === true) detail.push(_('short GI'));
		return { rate: rate, mhz: mhz, std: std, mcs: r.mcs != null ? +r.mcs : null, nss: r.nss != null ? +r.nss : null,
			label: parts.join(' · '), detail: detail.join(' · ') };
	},

	/* signal (dBm) -> { bars 0..4, level ok|warn|crit|none, word } */
	signal: function(dbm) {
		dbm = num(dbm);
		if (!dbm || dbm >= 0) return { bars: 0, level: 'none', word: _('No signal') };
		if (dbm >= -55) return { bars: 4, level: 'ok', word: _('Excellent', 'vantage') };
		if (dbm >= -67) return { bars: 3, level: 'ok', word: _('Good', 'vantage') };
		if (dbm >= -75) return { bars: 2, level: 'warn', word: _('Fair', 'vantage') };
		return { bars: 1, level: 'crit', word: _('Weak') };
	},

	/* ath12k (and some others) report a fixed placeholder (-107..-121 dBm)
	   instead of a measured noise floor. Anything below -105 dBm is not
	   physical for a 20 MHz+ channel: unknown, not a fake SNR. */
	noise: function(dbm) {
		dbm = num(dbm);
		return (dbm < 0 && dbm > -105) ? dbm : null;
	},

	/* UCI encryption string -> { short, long, tone: ok|weak|open|owe }.
	   The protocol, then its ciphers after a '+' or a '/'
	   ('psk2+tkip+ccmp', 'wpa2/tkip+aes'). netifd reads the ciphers off
	   the string's end: 'tkip', 'tkip+aes' and 'tkip+ccmp' let TKIP in,
	   which makes a protocol weak that is not on its own */
	security: function(enc) {
		var s = String(enc == null ? 'none' : enc).trim().toLowerCase();
		var e = s.split(/[+\/]/)[0] || 'none', hit = null;
		for (var i = 0; i < SECURITY.length && !hit; i++)
			if (SECURITY[i][0].test(e)) hit = SECURITY[i];
		var out = hit ? { short: hit[1], long: hit[2], tone: hit[3] } : { short: e.toUpperCase(), long: e, tone: 'ok' };
		if (out.tone === 'ok' && /[+\/](.*\+)?tkip(\+(aes|ccmp))?$/.test(s)) {
			out.long = _('%s (TKIP allowed)').format(out.long);
			out.tone = 'weak';
		}
		return out;
	},

	/* channel -> centre frequency (MHz) for the band */
	chanFreq: function(band, chan) {
		chan = num(chan);
		if (!own(BANDS, band) || !chan) return null;
		if (band === '2g') return chan === 14 ? 2484 : 2407 + 5 * chan;
		if (band === '6g' && chan === 2) return 5935;
		if (band === '60g') return 56160 + 2160 * chan;
		return BANDS[band].base + 5 * chan;
	},

	/* IEEE 802.11 bonded-channel centre channel when the driver omits
	   center_chan1 (802.11be MLO links, vendor drivers, disabled radios).
	   5 GHz and 6 GHz 40/80/160 MHz blocks are fixed by the standard;
	   6 GHz 320 MHz defaults to 320-1 unless htmode names 320-2 or the
	   channel sits above 189; 2.4 GHz 40 MHz honours HT40+/HT40- and
	   otherwise uses OpenWrt's default side (+ for ch <= 7, - above). */
	blockCenter: function(band, chan, width, htmode) {
		chan = num(chan);
		width = num(width);
		if (!chan || chan !== Math.floor(chan)) return null;
		var mode = String(htmode || '').toUpperCase();
		if (band === '2g') {
			if (width !== 40 || chan < 1 || chan > 13) return null;
			if (/\+$/.test(mode)) return chan <= 9 ? chan + 2 : null;
			if (/-$/.test(mode)) return chan >= 5 ? chan - 2 : null;
			return chan <= 7 ? chan + 2 : chan - 2;
		}
		if (band === '5g') {
			if (width !== 40 && width !== 80 && width !== 160) return null;
			var start = chan >= 36 && chan <= 64 ? 36
				: chan >= 100 && chan <= (width === 160 ? 128 : 144) ? 100
				: chan >= 149 && chan <= 177 ? 149 : 0;
			if (!start || (chan - start) % 4 !== 0) return null;
			var step = width / 5;
			return start + Math.floor((chan - start) / step) * step + step / 2 - 2;
		}
		if (band === '6g') {
			if ((width !== 40 && width !== 80 && width !== 160 && width !== 320) || chan < 1 || (chan - 1) % 4 !== 0) return null;
			if (width === 40 && chan > 229) return null;
			if (width > 40 && chan > 221) return null;
			if (width === 320) {
				if (/-2$/.test(mode) && chan >= 33) return 33 + Math.floor((chan - 33) / 64) * 64 + 30;
				if (chan >= 193) return 191;
			}
			var s6 = width / 5;
			return 1 + Math.floor((chan - 1) / s6) * s6 + s6 / 2 - 2;
		}
		return null;
	},

	/* Where the occupied channel sits inside its band, as fractions 0..1
	   of the band's span: { from, to, lo, hi, centre } or null. Uses the
	   driver's centre channel (iwinfo center_chan1) when valid, and falls
	   back to the IEEE 802.11 bonded block for wide channels when omitted. */
	spectrum: function(band, chan, centerChan, width, htmode) {
		if (!own(BANDS, band)) return null;
		var b = BANDS[band];
		var primary = this.chanFreq(band, chan);
		width = num(width);
		if (!primary || !(width > 0) || primary < b.lo || primary > b.hi) return null;
		var c = null;
		if (width === 20) {
			c = primary;
		}
		else {
			var reported = this.chanFreq(band, centerChan);
			var off = reported ? Math.abs(primary - reported) : -1;
			if (reported && reported >= b.lo && reported <= b.hi && off < width / 2 && off % 20 === 10) c = reported;
			else c = this.chanFreq(band, this.blockCenter(band, chan, width, htmode));
		}
		if (!c || c < b.lo || c > b.hi) return null;
		var offset = Math.abs(primary - c);
		if (width > 20 && (offset >= width / 2 || offset % 20 !== 10)) return null;
		var lo = c - width / 2, hi = c + width / 2, span = b.hi - b.lo;
		var clamp = function(v) { return Math.max(0, Math.min(1, v)); };
		return { from: clamp((lo - b.lo) / span), to: clamp((hi - b.lo) / span), lo: lo, hi: hi, centre: c, bandLo: b.lo, bandHi: b.hi };
	}
});

},
"vantage.wires": function(){
const baseclass=load("baseclass");
'use strict';
'require baseclass';

/* Geometry of the network path's wires and of the dots that flow along
   them. The view measures the nodes; this module turns two boxes into a
   path (`d` for the SVG wire) plus the same curve as points, and the
   points into evenly spaced keyframes, so the dots can move with
   transform (compositor only) instead of an animated stroke-dashoffset,
   which repainted the whole wire layer every frame. Pure functions.

   A box is { l, r, t, b, cy } relative to the path element, in the
   stylesheet's units: 1/16 rem, a pixel at the browser's default text
   size. The view measures in pixels and divides by the root's font size
   over 16, so every distance here (LANE, GAP, the corners) grows with the
   text as the stylesheet's lengths do; the wires' SVG has its viewBox in
   the same units, and the dots move in rem. */

var STEPS = 32;            /* points per curve before resampling */
var LANE = 10;             /* between the main line's drop and the other lines', stacked */
var GAP = 16;              /* between dots, as the old dash pattern */
var BUS = 16;              /* the line a row of access points hangs from, above the row */
var OVER = 8;              /* and the line of those plugged into another, under that one */
var DROP = 28;             /* into a card's top edge, over its icon */
var TRUNK = 6;             /* down the row's left edge, to the rows after the first */
var LANE2 = 16;            /* a second wire into a row from the one it is plugged into: its line above OVER's */
var STRIDE = 32;           /* a dot travels this far per period */
var PERIOD = { 1: 1600, 2: 1050, 3: 600 };   /* ms per STRIDE by speed */

function f1(v) { return v.toFixed(1); }

/* a path through the points, each stretch along or down, its corners
   rounded (8, or half a stretch where that is shorter), and the same as
   points; a point given twice or in the middle of a straight stretch is
   none */
function poly(P) {
	var Q = [], i, k;
	function same(u, v, at) { return Math.abs(u[at] - v[at]) < .05; }
	P.forEach(function(p) {
		var n = Q.length;
		if (n && same(Q[n - 1], p, 0) && same(Q[n - 1], p, 1)) return;
		if (n > 1 && ((same(Q[n - 2], Q[n - 1], 0) && same(Q[n - 1], p, 0)) || (same(Q[n - 2], Q[n - 1], 1) && same(Q[n - 1], p, 1)))) Q.pop();
		Q.push(p);
	});
	var d = 'M' + f1(Q[0][0]) + ' ' + f1(Q[0][1]), pts = [ Q[0] ];
	for (i = 1; i < Q.length - 1; i++) {
		var a = Q[i - 1], c = Q[i], e = Q[i + 1];
		var la = Math.hypot(c[0] - a[0], c[1] - a[1]), le = Math.hypot(e[0] - c[0], e[1] - c[1]), rad = Math.min(8, la / 2, le / 2);
		var x1 = c[0] + (a[0] - c[0]) * rad / la, y1 = c[1] + (a[1] - c[1]) * rad / la, x2 = c[0] + (e[0] - c[0]) * rad / le, y2 = c[1] + (e[1] - c[1]) * rad / le;
		d += 'L' + f1(x1) + ' ' + f1(y1) + 'Q' + f1(c[0]) + ' ' + f1(c[1]) + ' ' + f1(x2) + ' ' + f1(y2);
		for (k = 0; k <= 8; k++) {
			var s = k / 8, v = 1 - s;
			pts.push([ v * v * x1 + 2 * v * s * c[0] + s * s * x2, v * v * y1 + 2 * v * s * c[1] + s * s * y2 ]);
		}
	}
	if (Q.length > 1) {
		d += 'L' + f1(Q[Q.length - 1][0]) + ' ' + f1(Q[Q.length - 1][1]);
		pts.push(Q[Q.length - 1]);
	}
	return { d: d, pts: pts };
}

return baseclass.extend({
	GAP: GAP,

	/* bits per second -> 1 (idle trickle), 2, 3 (busy) */
	speed: function(bps) { return bps > 100e6 ? 3 : bps > 5e6 ? 2 : 1; },

	/* from box a to box b: side by side an S-curve between their facing
	   edges, stacked an elbow down a's left side into b */
	curve: function(a, b) {
		var x1, y1, x2, y2, pts = [], i;
		if (b.l >= a.r - 2) {
			x1 = a.r; y1 = a.cy; x2 = b.l; y2 = b.cy;
			var mx = (x1 + x2) / 2;
			for (i = 0; i <= STEPS; i++) {
				var t = i / STEPS, u = 1 - t;
				/* cubic Bézier with both control points at mx */
				pts.push([ u * u * u * x1 + 3 * u * t * mx + t * t * t * x2, (u * u * u + 3 * u * u * t) * y1 + (3 * u * t * t + t * t * t) * y2 ]);
			}
			return { d: 'M' + f1(x1) + ' ' + f1(y1) + 'C' + f1(mx) + ' ' + f1(y1) + ' ' + f1(mx) + ' ' + f1(y2) + ' ' + f1(x2) + ' ' + f1(y2), pts: pts };
		}
		x1 = a.l + 18; y1 = a.b; x2 = b.l; y2 = b.cy;
		if (x2 <= x1 + 6) return { d: 'M' + f1(x1) + ' ' + f1(y1) + 'V' + f1(b.t), pts: [ [ x1, y1 ], [ x1, b.t ] ] };
		var rad = Math.min(8, Math.max(0, y2 - y1));
		pts.push([ x1, y1 ]);
		for (i = 0; i <= 8; i++) {
			/* quadratic corner from (x1, y2 - rad) via (x1, y2) to (x1 + rad, y2) */
			var s = i / 8, v = 1 - s;
			pts.push([ v * v * x1 + 2 * v * s * x1 + s * s * (x1 + rad), v * v * (y2 - rad) + 2 * v * s * y2 + s * s * y2 ]);
		}
		pts.push([ x2, y2 ]);
		return { d: 'M' + f1(x1) + ' ' + f1(y1) + 'V' + f1(y2 - rad) + 'Q' + f1(x1) + ' ' + f1(y2) + ' ' + f1(x1 + rad) + ' ' + f1(y2) + 'H' + f1(x2), pts: pts };
	},

	/* from a's bottom edge, near its left, down to b's middle and along
	   into b's left edge, the corner rounded: the gateway to a paired
	   access point, below this device's own node */
	elbow: function(a, b) {
		var x1 = a.l + 24, y1 = a.b, x2 = b.l, y2 = b.cy, rad = Math.min(10, Math.max(0, y2 - y1), Math.max(0, x2 - x1)), pts = [ [ x1, y1 ] ], i;
		if (rad < 1) return { d: 'M' + f1(x1) + ' ' + f1(y1) + 'L' + f1(x2) + ' ' + f1(y2), pts: [ [ x1, y1 ], [ x2, y2 ] ] };
		for (i = 0; i <= 8; i++) {
			var s = i / 8, v = 1 - s;
			pts.push([ v * v * x1 + 2 * v * s * x1 + s * s * (x1 + rad), v * v * (y2 - rad) + 2 * v * s * y2 + s * s * y2 ]);
		}
		pts.push([ x2, y2 ]);
		return { d: 'M' + f1(x1) + ' ' + f1(y1) + 'V' + f1(y2 - rad) + 'Q' + f1(x1) + ' ' + f1(y2) + ' ' + f1(x1 + rad) + ' ' + f1(y2) + 'H' + f1(x2), pts: pts };
	},

	/* The paired access points in their row under the path (app.css
	   .vt-peers), a card each: `cards` their boxes in the row's order (one
	   plugged into another right after it), `under` for each the place of
	   the one it is plugged into (none: -1), `left` the row's own left
	   edge; cards whose tops agree are one row of it. The wire into card
	   i, each one its own from end to end, so that on a stretch several
	   share the busy ones' dots run together:

	   - from `root` (this device; on an access point the gateway):
	     down from the middle of its bottom edge to a line BUS above the
	     first row, along it and down into the card's top edge, over its
	     icon. Into a later row: along that line to the row's left edge,
	     down there (TRUNK in) to the line above the card's own row, and
	     along that. Where both this device and the gateway feed cards in
	     the row (`lane` set for the second root), its bus runs OVER
	     higher and its trunk 4 further in so their stretches never merge.
	   - from the access point it is plugged into (cards[p]): next to
	     it, between their facing edges (curve). With another between
	     them, up from its top edge to a line OVER above the row, along
	     and down into the card. In a later row, down from its bottom
	     edge where its own networks' wires leave it, to the line OVER
	     above the next row, and along into the card; in a row after
	     that, down the row's left edge first, beside the root's wires.
	     Where two come into one row that way, the second has a line of
	     its own, LANE2 further up, so that their stretches never lie on
	     one line (they may cross, once). */
	row: function(root, cards, i, under, left, lane) {
		var p = under[i] >= 0 ? under[i] : -1, b = cards[i], a = p >= 0 ? cards[p] : null, tops = [], xe = b.l + DROP;
		cards.forEach(function(c) { if (!tops.some(function(t) { return Math.abs(t - c.t) < 2; })) tops.push(c.t); });
		tops.sort(function(x, y) { return x - y; });
		function rowOf(c) {
			for (var k = 0; k < tops.length; k++) if (Math.abs(tops[k] - c.t) < 2) return k;
			return 0;
		}
		var rb = rowOf(b);
		if (!a) {
			var bus = BUS + (lane ? OVER : 0), trunk = left + TRUNK + (lane ? 4 : 0);
			var x0 = (root.l + root.r) / 2, y1 = tops[0] - bus;
			return poly(rb === 0 ? [ [ x0, root.b ], [ x0, y1 ], [ xe, y1 ], [ xe, b.t ] ]
				: [ [ x0, root.b ], [ x0, y1 ], [ trunk, y1 ], [ trunk, b.t - bus ], [ xe, b.t - bus ], [ xe, b.t ] ]);
		}
		var ra = rowOf(a);
		if (rb <= ra) {
			if (rb === ra && i === p + 1 && b.l >= a.r - 2) return this.curve(a, b);
			return poly([ [ a.r - DROP, a.t ], [ a.r - DROP, a.t - OVER ], [ xe, a.t - OVER ], [ xe, b.t ] ]);
		}
		var k = 0, j;
		for (j = 0; j < i; j++) if (under[j] >= 0 && rowOf(cards[j]) === rb && rowOf(cards[under[j]]) < rb) k++;
		var over = OVER + LANE2 * (k % 2), xs = a.l + 18, yn = tops[ra + 1] - over, xt = left + TRUNK + OVER;
		return poly(rb === ra + 1 ? [ [ xs, a.b ], [ xs, yn ], [ xe, yn ], [ xe, b.t ] ]
			: [ [ xs, a.b ], [ xs, yn ], [ xt, yn ], [ xt, b.t - over ], [ xe, b.t - over ], [ xe, b.t ] ]);
	},

	/* from another line to the internet (a, the k-th beside the main
	   one) into the device (b), clear of the main line's rates: side by
	   side and below the device, along a's middle and up into b's bottom
	   edge, each further line 14 px further in, so the wires nest
	   without crossing; stacked (a phone), from a's left edge down a lane
	   of their own beside the main line's drop (LANE px to its right, so
	   no line runs inside another's wire or a tunnel's pipe) into b's top
	   edge. Otherwise as curve(). */
	line: function(a, b, k) {
		var x1, y1, x2, y2, rad, i, s, v, pts = [];
		if (b.l >= a.r - 2 && a.cy > b.b) {
			x1 = a.r; y1 = a.cy; y2 = b.b;
			x2 = Math.min(b.l + 18 + 14 * (k || 0), (b.l + b.r) / 2);
			rad = Math.min(8, y1 - y2, x2 - x1);
			if (rad > 0) {
				pts.push([ x1, y1 ]);
				for (i = 0; i <= 8; i++) {
					/* quadratic corner from (x2 - rad, y1) via (x2, y1) to (x2, y1 - rad) */
					s = i / 8; v = 1 - s;
					pts.push([ v * v * (x2 - rad) + 2 * v * s * x2 + s * s * x2, v * v * y1 + 2 * v * s * y1 + s * s * (y1 - rad) ]);
				}
				pts.push([ x2, y2 ]);
				return { d: 'M' + f1(x1) + ' ' + f1(y1) + 'H' + f1(x2 - rad) + 'Q' + f1(x2) + ' ' + f1(y1) + ' ' + f1(x2) + ' ' + f1(y1 - rad) + 'V' + f1(y2), pts: pts };
			}
		}
		if (b.l < a.r - 2 && a.b <= b.t) {
			x1 = a.l; y1 = a.cy; x2 = b.l + 18 + LANE; y2 = b.t;
			rad = Math.min(8, x1 - x2, y2 - y1);
			if (rad > 0) {
				pts.push([ x1, y1 ]);
				for (i = 0; i <= 8; i++) {
					/* quadratic corner from (x2 + rad, y1) via (x2, y1) to (x2, y1 + rad) */
					s = i / 8; v = 1 - s;
					pts.push([ v * v * (x2 + rad) + 2 * v * s * x2 + s * s * x2, v * v * y1 + 2 * v * s * y1 + s * s * (y1 + rad) ]);
				}
				pts.push([ x2, y2 ]);
				return { d: 'M' + f1(x1) + ' ' + f1(y1) + 'H' + f1(x2 + rad) + 'Q' + f1(x2) + ' ' + f1(y1) + ' ' + f1(x2) + ' ' + f1(y1 + rad) + 'V' + f1(y2), pts: pts };
			}
		}
		return this.curve(a, b);
	},

	/* points at equal distances along a polyline, about `step` px apart,
	   each with the direction of travel in degrees (unwrapped, so the
	   keyframes never turn the long way round); { pts: [[x, y, deg]], len } */
	resample: function(pts, step) {
		var cum = [ 0 ], i, out = [];
		for (i = 1; i < pts.length; i++)
			cum.push(cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
		var len = cum[cum.length - 1];
		if (!(len > 0)) return { pts: [], len: 0 };
		var n = Math.max(1, Math.ceil(len / step)), j = 1, prev = null;
		for (i = 0; i <= n; i++) {
			var s = len * i / n;
			while (j < pts.length - 1 && cum[j] < s) j++;
			/* the segment [j-1, j] holds s; skip zero-length segments for the angle */
			var k = j;
			while (k < pts.length - 1 && cum[k] === cum[k - 1]) k++;
			var seg = cum[j] - cum[j - 1], f = seg > 0 ? (s - cum[j - 1]) / seg : 0;
			var dx = pts[k][0] - pts[k - 1][0], dy = pts[k][1] - pts[k - 1][1];
			var deg = Math.atan2(dy, dx) * 180 / Math.PI;
			if (prev != null) { while (deg - prev > 180) deg -= 360; while (deg - prev < -180) deg += 360; }
			prev = deg;
			out.push([ pts[j - 1][0] + (pts[j][0] - pts[j - 1][0]) * f, pts[j - 1][1] + (pts[j][1] - pts[j - 1][1]) * f, deg ]);
		}
		return { pts: out, len: len };
	},

	/* the Web Animations keyframes for one trip along the samples, which
	   are in the stylesheet's units (layout.unit): in rem, so the dots
	   stay on the wire when the text's size changes */
	keyframes: function(samples) {
		var frames = [];
		samples.forEach(function(p) {
			frames.push({ transform: 'translate(' + (p[0] / 16).toFixed(4) + 'rem, ' + (p[1] / 16).toFixed(4) + 'rem) rotate(' + p[2].toFixed(1) + 'deg)' });
		});
		return frames;
	},

	/* how many dots a wire of this length carries (about GAP apart) */
	dots: function(len) { return Math.max(1, Math.round(len / GAP)); },

	/* one trip along a wire at speed 1, in ms; faster speeds play it at
	   rate(speed), so a speed change keeps every dot where it is */
	trip: function(len) { return len / STRIDE * PERIOD[1]; },
	rate: function(speed) { return PERIOD[1] / (PERIOD[speed] || PERIOD[1]); }
});

}};
window.N_=(n,a,b)=>n===1?a:b;
 window._=s=>s;
 String.prototype.format=function(...args){let i=0;return this.replace(/%[ds]/g,()=>args[i++]);};
 function nodes(a){return [a].flat(Infinity).filter(x=>x!=null).map(x=>x instanceof Node?x:document.createTextNode(x))}
 window.E=(t,a,c)=>{if(Array.isArray(t)){const f=document.createDocumentFragment();f.append(...nodes(t));return f}const e=document.createElement(t);if(typeof a==='string'||Array.isArray(a)){c=a;a=null}for(const [k,v] of Object.entries(a||{})){if(typeof v==='function')e.addEventListener(k,v);else if(v!=null)e.setAttribute(k,v)}e.append(...nodes(c));return e};
const tick=()=>Math.floor(performance.now()/1000)+86400;
const mac=i=>"02:00:00:00:00:0"+i;
function rpcReply({object,method},arg){
 const s=tick(), rx=1500000*s+Math.round(900000*Math.sin(s/3)),tx=300000*s+Math.round(200000*Math.cos(s/4));
 const wan={up:true,carrier:true,type:"Network device",speed:2500,statistics:{rx_bytes:rx,tx_bytes:tx}};
 if(object==="iwinfo" && method==="info") return {channel:arg==="wlan0"?6:36,txpower:20,frequency:arg==="wlan0"?2437:5180};
 switch(method){
 case "wired":return {hosts:[],neighbours:[],switches:[]};
 case "board":return {model:profile.name,hostname:"Beam",kernel:profile.kernel,release:{description:"Beam WRT "+profile.version}};
 case "info":return {uptime:s,localtime:Date.now()/1000,memory:{total:1073741824,free:328000000,available:546000000},load:[8234,7134,6234]};
 case "read":return "cpu  "+Math.floor(20*s+10*Math.sin(s))+" 0 "+s*8+" "+s*72+" 0 0 0 0\n";
 case "dump":return [{interface:"wan",up:true,l3_device:"wan",device:"wan",proto:"dhcp",uptime:s,"ipv4-address":[{address:"192.0.2.12",mask:24}],route:[{target:"0.0.0.0",mask:0,nexthop:"192.0.2.1"}]}];
 case "status":return arg?wan:{wan,wlan0:{up:true,statistics:{rx_bytes:tx,tx_bytes:rx}},wlan1:{up:true,statistics:{rx_bytes:tx*2,tx_bytes:rx*2}}};
 case "thermal":return [{type:"cpu",temp:51000}];
 case "wireless":return Object.fromEntries(["2g","5g"].map((band,i)=>["radio"+i,{up:true,config:{band,channel:i?36:6,htmode:i?"EHT80":"HE20"},interfaces:[{ifname:"wlan"+i,config:{mode:"ap",ssid:"Beam "+band,network:["lan"],encryption:"sae"}}]}]));
 case "assoclist":return [{mac:mac(arg==="wlan0"?1:2),signal:-53,connected_time:s,rx:{bytes:tx,rate:286000},tx:{bytes:rx,rate:573000}}];
 case "getHostHints":return {[mac(1)]:{name:"Tablet",ipaddrs:["192.168.1.20"]},[mac(2)]:{name:"Laptop",ipaddrs:["192.168.1.21"]}};
 default:return null;
 }
}
const mods={baseclass:{extend:x=>Object.create(x)},view:{extend:x=>x},dom:{content:(n,c)=>n.replaceChildren(...nodes(c))},rpc:{declare:spec=>async arg=>rpcReply(spec,arg)},poll:{active:()=>true,add(fn,seconds){setInterval(()=>{if(!document.hidden)fn()},1000*(seconds||5))}},ui:{menu:{load:async()=>null}}};
function load(name){return mods[name]??(mods[name]=factories[name]())}
window.L={env:{media:'/luci-static/vantage',resource_version:'demo'},bind:(f,t)=>f.bind(t),url:(...p)=>'../nimbus/?page='+encodeURIComponent(p.join('/')),resource:f=>'../'+f,require:async n=>load(n),resolveDefault:(p,d)=>Promise.resolve(p).catch(()=>d)};
const dashboard=load("main");
dashboard.load().then(data=>document.querySelector("#view").replaceChildren(dashboard.render(data)));

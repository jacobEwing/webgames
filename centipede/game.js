'use strict';

/* ==========================================================================
 * Centipede — Phase 2b
 *
 *   - Same simulation as 2a
 *   - Rendering swapped to sprite.js (sequences drive every component)
 *   - Placeholder sheet generated at startup; swap for a real sheet when art
 *     is ready (see loadSheet() below)
 * ========================================================================== */

const CONFIG = {
	gridW: 30,
	gridH: 32,
	cellSize: 16,
	fieldBottom: 24,
	tickMs: 90,
	shotTickMs: 45,
	mushroomDensity: 0.06,
	startLength: 10,
	maxMushroomHP: 4,
	playerSpeed: 0.18,
	playerFireCooldown: 220,
	mouseSensitivity: 1.0,
};

// The sheet numbers the mushroom artwork the opposite way to the health
// model: mushroom_1 is the healthy sprite, mushroom_4 the most degraded.
// HP runs 4 (healthy) → 1 (nearly destroyed), so look up by hp - 1.
const MUSHROOM_SEQUENCES = ['mushroom_4', 'mushroom_3', 'mushroom_2', 'mushroom_1'];

/* -------------------------------------------------------------------------- */
/* Sheet loading                                                              */
/* -------------------------------------------------------------------------- */

async function loadSheet(canvas) {
	// When real artwork exists, swap this for:
	return SpriteSheet.load('sprites/sprite1.json');
	// (Note: that requires serving over http, not file://.)
	/*
	return buildPlaceholderSheet({
		width: canvas.width,
		height: canvas.height,
		cellSize: CONFIG.cellSize,
		fieldBottom: CONFIG.fieldBottom,
	});
	*/
	
}

/* -------------------------------------------------------------------------- */
/* Background pattern                                                         */
/* -------------------------------------------------------------------------- */

/**
 * Extract a single frame of the sheet into a standalone canvas, so it can be
 * used as a source for createPattern. Drawing the sprite repeatedly can't
 * tile cleanly (each draw is independent), and per-frame loops of drawImage
 * are slower than a cached pattern.
 *
 * Returns null if the frame doesn't exist, so a missing/misspelled
 * background degrades to a black screen rather than crashing.
 */
function frameToTile(sheet, frameName) {
	const frame = sheet.frames[frameName];
	if (!frame) return null;
	const tile = document.createElement('canvas');
	tile.width  = frame.width;
	tile.height = frame.height;
	const tctx = tile.getContext('2d');
	tctx.imageSmoothingEnabled = false;
	tctx.drawImage(
		sheet.image,
		frame.x, frame.y, frame.width, frame.height,
		0, 0, frame.width, frame.height,
	);
	return tile;
}

/* -------------------------------------------------------------------------- */
/* MushroomGrid, Centipede, Player, Shot (unchanged from 2a)                  */
/* -------------------------------------------------------------------------- */

class MushroomGrid {
	constructor(w, h, fieldBottom) {
		this.w = w;
		this.h = h;
		this.fieldBottom = Math.min(fieldBottom, h);
		this.cells = new Uint8Array(w * h);
	}
	inBounds(x, y) { return x >= 0 && x < this.w && y >= 0 && y < this.h; }
	get(x, y) { return this.inBounds(x, y) ? this.cells[y * this.w + x] : 0; }
	set(x, y, hp) { if (this.inBounds(x, y)) this.cells[y * this.w + x] = hp; }
	isSolid(x, y) { return this.get(x, y) > 0; }
	damage(x, y) {
		const hp = this.get(x, y);
		if (hp <= 0) return false;
		const next = hp - 1;
		this.set(x, y, next);
		return next === 0;
	}
	populate(rng = Math.random) {
		for (let y = 0; y < this.fieldBottom; y++) {
			for (let x = 0; x < this.w; x++) {
				if (rng() < CONFIG.mushroomDensity) {
					this.cells[y * this.w + x] = CONFIG.maxMushroomHP;
				}
			}
		}
	}
	clear() { this.cells.fill(0); }
	clearRow(y) {
		if (y < 0 || y >= this.h) return;
		const start = y * this.w;
		for (let x = 0; x < this.w; x++) this.cells[start + x] = 0;
	}
}

class Centipede {
	constructor(grid, segments, direction = 1) {
		this.grid = grid;
		this.segments = segments;
		this.direction = direction;
	}
	get head() { return this.segments[0]; }
	get length() { return this.segments.length; }

	tick() {
		if (this.segments.length === 0) return;
		const head = this.segments[0];

		const nx = head.x + this.direction;
		if (this.grid.inBounds(nx, head.y) && !this.grid.isSolid(nx, head.y)) {
			this._advanceTo(nx, head.y);
			return;
		}
		if (head.y + 1 < this.grid.h) {
			this.direction = -this.direction;
			this._advanceTo(head.x, head.y + 1);
			return;
		}
		if (head.y - 1 >= 0) {
			this.direction = -this.direction;
			this._advanceTo(head.x, head.y - 1);
		}
	}

	_advanceTo(x, y) {
		for (let i = this.segments.length - 1; i > 0; i--) {
			this.segments[i].x = this.segments[i - 1].x;
			this.segments[i].y = this.segments[i - 1].y;
		}
		this.segments[0].x = x;
		this.segments[0].y = y;
	}

	segmentAt(x, y) {
		for (let i = 0; i < this.segments.length; i++) {
			if (this.segments[i].x === x && this.segments[i].y === y) return i;
		}
		return -1;
	}
}

class Player {
	constructor(grid) {
		this.grid = grid;
		this.px = (grid.w / 2) * CONFIG.cellSize;
		this.py = (grid.h - 2) * CONFIG.cellSize;
		this.radius = CONFIG.cellSize * 0.4;
		this.lastFire = -Infinity;
	}

	get cell() {
		return {
			x: Math.floor(this.px / CONFIG.cellSize),
			y: Math.floor(this.py / CONFIG.cellSize),
		};
	}

	_clamp() {
		const minX = CONFIG.cellSize;
		const maxX = (this.grid.w - 1) * CONFIG.cellSize;
		const minY = this.grid.fieldBottom * CONFIG.cellSize;
		const maxY = (this.grid.h - 1) * CONFIG.cellSize;
		this.px = Math.max(minX, Math.min(maxX, this.px));
		this.py = Math.max(minY, Math.min(maxY, this.py));
	}

	movePixels(dx, dy) {
		this.px += dx;
		this.py += dy;
		this._clamp();
	}

	update(dtMs, input) {
		let dx = 0, dy = 0;
		if (input.left)  dx -= 1;
		if (input.right) dx += 1;
		if (input.up)    dy -= 1;
		if (input.down)  dy += 1;

		if (dx !== 0 || dy !== 0) {
			const len = Math.hypot(dx, dy);
			const step = (CONFIG.playerSpeed * dtMs) / len;
			this.movePixels(dx * step, dy * step);
		}
	}

	canFire(now) {
		return now - this.lastFire >= CONFIG.playerFireCooldown;
	}

	tryFire(now, shots) {
		if (!this.canFire(now)) return;
		this.lastFire = now;
		const c = this.cell;
		shots.push(new Shot(c.x, c.y - 1, this.px));
	}
}

class Shot {
	constructor(x, y, pixelX) {
		this.x = x;
		this.y = y;
		// Pixel-x for rendering. The shot travels straight up, so this
		// stays constant for its lifetime. Defaults to the cell's left
		// edge if a caller doesn't supply one.
		this.pixelX = pixelX ?? x * CONFIG.cellSize;
		this.dead = false;
	}

	tick(game) {
		if (this.dead) return;
		this.y -= 1;

		if (this.y < 0) {
			this.dead = true;
			return;
		}

		for (const cent of game.centipedes) {
			const idx = cent.segmentAt(this.x, this.y);
			if (idx !== -1) {
				game.hitCentipede(cent, idx);
				this.dead = true;
				return;
			}
		}

		if (game.grid.isSolid(this.x, this.y)) {
			game.grid.damage(this.x, this.y);
			this.dead = true;
		}
	}
}

/* -------------------------------------------------------------------------- */
/* Renderers — each owns its sprites and exposes update() + draw()            */
/* -------------------------------------------------------------------------- */

class MushroomRenderer {
	constructor(sheet, grid) {
		this.sheet = sheet;
		this.grid = grid;
		this.cellSize = CONFIG.cellSize;
		this.entries = new Map();
	}

	sync() {
		const cs = this.cellSize;
		for (let y = 0; y < this.grid.h; y++) {
			for (let x = 0; x < this.grid.w; x++) {
				const hp = this.grid.get(x, y);
				const key = y * this.grid.w + x;
				const entry = this.entries.get(key);

				if (hp === 0) {
					if (entry) {
						entry.sprite.destroy();
						this.entries.delete(key);
					}
					continue;
				}

				const seqName = MUSHROOM_SEQUENCES[hp - 1];

				if (!entry) {
					const sprite = this.sheet.newSprite();
					sprite.setPosition(x * cs + cs / 2, y * cs + cs / 2);
					sprite.play(seqName);
					this.entries.set(key, { sprite, hp });
				} else if (entry.hp !== hp) {
					entry.sprite.play(seqName);
					entry.hp = hp;
				}
			}
		}
	}

	update(dtMs) {
		for (const { sprite } of this.entries.values()) sprite.update(dtMs);
	}

	draw(ctx) {
		for (const { sprite } of this.entries.values()) sprite.draw(ctx);
	}
}

class CentipedeRenderer {
	constructor(sheet) {
		this.sheet = sheet;
		this.cellSize = CONFIG.cellSize;
		/** @type {Map<Centipede, Sprite[]>} */
		this.centSpriteMap = new Map();
	}

	sync(centipedes) {
		const cs = this.cellSize;
		const live = new Set(centipedes);

		for (const cent of centipedes) {
			let sprites = this.centSpriteMap.get(cent);
			if (!sprites) {
				sprites = [];
				this.centSpriteMap.set(cent, sprites);
			}

			// Reconcile count.
			while (sprites.length > cent.segments.length) sprites.pop().destroy();
			while (sprites.length < cent.segments.length) {
				sprites.push(this.sheet.newSprite());
			}

			// Sync each segment.
			for (let i = 0; i < sprites.length; i++) {
				const seg = cent.segments[i];
				const sprite = sprites[i];
				sprite.setPosition(seg.x * cs + cs / 2, seg.y * cs + cs / 2);
				const seqName = i === 0 ? 'centipede_head' : 'centipede_body';
				if (sprite.sequenceName !== seqName) sprite.play(seqName);
				sprite.flipX = i === 0 && cent.direction < 0;
			}
		}

		// Remove sprites for dead centipedes.
		for (const [cent, sprites] of this.centSpriteMap) {
			if (!live.has(cent)) {
				for (const s of sprites) s.destroy();
				this.centSpriteMap.delete(cent);
			}
		}
	}

	update(dtMs) {
		for (const sprites of this.centSpriteMap.values()) {
			for (const s of sprites) s.update(dtMs);
		}
	}

	draw(ctx) {
		// Tail-first so the head renders on top.
		for (const sprites of this.centSpriteMap.values()) {
			for (let i = sprites.length - 1; i >= 0; i--) sprites[i].draw(ctx);
		}
	}
}

class PlayerRenderer {
	constructor(sheet) {
		this.sheet = sheet;
		this.sprite = sheet.newSprite();
		this.sprite.play('ship_idle');
	}

	sync(player) {
		const cs = CONFIG.cellSize;
		this.sprite.setPosition(player.px + cs / 2, player.py + cs / 2);
	}

	update(dtMs) { this.sprite.update(dtMs); }
	draw(ctx)    { this.sprite.draw(ctx); }
}

class ShotRenderer {
	constructor(sheet) {
		this.sheet = sheet;
		/** @type {Map<Shot, Sprite>} */
		this.shotSpriteMap = new Map();
	}

	sync(shots) {
		const cs = CONFIG.cellSize;
		const live = new Set(shots);

		for (const [shot, sprite] of this.shotSpriteMap) {
			if (!live.has(shot)) {
				sprite.destroy();
				this.shotSpriteMap.delete(shot);
			}
		}

		for (const shot of shots) {
			let sprite = this.shotSpriteMap.get(shot);
			if (!sprite) {
				sprite = this.sheet.newSprite();
				sprite.play('shot');
				this.shotSpriteMap.set(shot, sprite);
			}
			sprite.setPosition(shot.pixelX + cs / 2, shot.y * cs + cs / 2);
		}
	}

	update(dtMs) {
		for (const s of this.shotSpriteMap.values()) s.update(dtMs);
	}

	draw(ctx) {
		for (const s of this.shotSpriteMap.values()) s.draw(ctx);
	}
}

/* -------------------------------------------------------------------------- */
/* Game                                                                       */
/* -------------------------------------------------------------------------- */

class Game {
	constructor(canvas) {
		this.canvas = canvas;
		this.ctx = canvas.getContext('2d');
		this.grid = new MushroomGrid(CONFIG.gridW, CONFIG.gridH, CONFIG.fieldBottom);
		this.centipedes = [];
		this.shots = [];
		this.player = new Player(this.grid);
		this.input = { left: false, right: false, up: false, down: false, fire: false };
		this.pointerLocked = false;
		this.showDebug = false;
		this.accumCent = 0;
		this.accumShot = 0;
		this.lastFrame = performance.now();

		this._bindInput();
	}

	async init() {
		this.sheet = await loadSheet(this.canvas);

		this.mushroomRenderer  = new MushroomRenderer(this.sheet, this.grid);
		this.centipedeRenderer = new CentipedeRenderer(this.sheet);
		this.playerRenderer    = new PlayerRenderer(this.sheet);
		this.shotRenderer      = new ShotRenderer(this.sheet);

		const bgTile = frameToTile(this.sheet, 'background');
		this.backgroundPattern = bgTile
			? this.ctx.createPattern(bgTile, 'repeat')
			: null;

		this._reset();
	}

	_reset() {
		this.grid.clear();
		this.grid.populate();
		this.grid.clearRow(0);
		this.centipedes = [];
		this.shots = [];
		this.player = new Player(this.grid);
		this.spawnCentipede();
		this.accumCent = 0;
		this.accumShot = 0;
	}

	spawnCentipede() {
		const len = Math.min(CONFIG.startLength, CONFIG.gridW);
		const segs = [];
		for (let i = 0; i < len; i++) {
			segs.push({ x: len - 1 - i, y: 0 });
		}
		this.centipedes.push(new Centipede(this.grid, segs, 1));
	}

	_bindInput() {
		const set = (key, val) => {
			if (key === 'a' || key === 'arrowleft')  this.input.left = val;
			if (key === 'd' || key === 'arrowright') this.input.right = val;
			if (key === 'w' || key === 'arrowup')    this.input.up = val;
			if (key === 's' || key === 'arrowdown')  this.input.down = val;
			if (key === ' ') this.input.fire = val;
		};

		window.addEventListener('keydown', (e) => {
			const k = e.key.toLowerCase();
			if (k === 'r') { this._reset(); return; }
			if (k === '`') { this.showDebug = !this.showDebug; return; }
			if (k === ' ') e.preventDefault();
			set(k, true);
		});
		window.addEventListener('keyup', (e) => set(e.key.toLowerCase(), false));

		this.canvas.addEventListener('click', () => {
			if (document.pointerLockElement === this.canvas) return;
			this.canvas.requestPointerLock();
		});

		document.addEventListener('pointerlockchange', () => {
			this.pointerLocked = (document.pointerLockElement === this.canvas);
			if (!this.pointerLocked) this.input.fire = false;
		});
		document.addEventListener('pointerlockerror', () => {
			console.warn('Pointer lock request failed');
		});

		document.addEventListener('mousemove', (e) => {
			if (!this.pointerLocked) return;
			const s = CONFIG.mouseSensitivity;
			this.player.movePixels(e.movementX * s, e.movementY * s);
		});

		document.addEventListener('mousedown', (e) => {
			if (e.button !== 0 || !this.pointerLocked) return;
			this.input.fire = true;
			this.player.tryFire(performance.now(), this.shots);
		});
		document.addEventListener('mouseup', (e) => {
			if (e.button === 0) this.input.fire = false;
		});
	}

	hitCentipede(cent, index) {
		const hitSeg = cent.segments[index];

		if (this.grid.get(hitSeg.x, hitSeg.y) === 0) {
			this.grid.set(hitSeg.x, hitSeg.y, CONFIG.maxMushroomHP);
		}

		const back = cent.segments.slice(index + 1).map(s => ({ x: s.x, y: s.y }));
		cent.segments = cent.segments.slice(0, index);

		if (back.length > 0) {
			let dir = cent.direction;
			if (back.length >= 2) {
				const dx = back[0].x - back[1].x;
				if (dx > 0) dir = +1;
				else if (dx < 0) dir = -1;
			}
			this.centipedes.push(new Centipede(this.grid, back, dir));
		}

		if (cent.segments.length === 0) {
			const i = this.centipedes.indexOf(cent);
			if (i !== -1) this.centipedes.splice(i, 1);
		}
	}

	/* ---- simulation ------------------------------------------------------- */

	update(dtMs) {
		const now = performance.now();

		this.player.update(dtMs, this.input);
		if (this.input.fire) this.player.tryFire(now, this.shots);

		this.accumCent += dtMs;
		let guard = 0;
		while (this.accumCent >= CONFIG.tickMs && guard++ < 20) {
			this.accumCent -= CONFIG.tickMs;
			for (const c of this.centipedes) c.tick();
		}

		this.accumShot += dtMs;
		guard = 0;
		while (this.accumShot >= CONFIG.shotTickMs && guard++ < 40) {
			this.accumShot -= CONFIG.shotTickMs;
			for (const b of this.shots) b.tick(this);
			this.shots = this.shots.filter(b => !b.dead);
		}

		// Sync sprite pool to game state, then advance animations.
		this.mushroomRenderer.sync();
		this.centipedeRenderer.sync(this.centipedes);
		this.playerRenderer.sync(this.player);
		this.shotRenderer.sync(this.shots);

		this.mushroomRenderer.update(dtMs);
		this.centipedeRenderer.update(dtMs);
		this.playerRenderer.update(dtMs);
		this.shotRenderer.update(dtMs);
	}

	/* ---- rendering -------------------------------------------------------- */

	render() {
		if (this.showDebug) { this.renderDebug(); return; }

		const ctx = this.ctx;

		ctx.fillStyle = this.backgroundPattern ?? '#000';
		ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);

		this.mushroomRenderer.draw(ctx);
		this.centipedeRenderer.draw(ctx);
		this.playerRenderer.draw(ctx);
		this.shotRenderer.draw(ctx);
	}

	renderDebug() {
		const ctx = this.ctx;
		const cs = CONFIG.cellSize;
		const W = this.canvas.width;
		const H = this.canvas.height;

		ctx.fillStyle = '#0a0a14';
		ctx.fillRect(0, 0, W, H);

		ctx.fillStyle = 'rgba(40, 40, 80, 0.25)';
		ctx.fillRect(0, this.grid.fieldBottom * cs, W, (this.grid.h - this.grid.fieldBottom) * cs);

		ctx.strokeStyle = 'rgba(255, 255, 255, 0.04)';
		ctx.lineWidth = 1;
		ctx.beginPath();
		for (let x = 0; x <= this.grid.w; x++) {
			ctx.moveTo(x * cs + 0.5, 0);
			ctx.lineTo(x * cs + 0.5, H);
		}
		for (let y = 0; y <= this.grid.h; y++) {
			ctx.moveTo(0, y * cs + 0.5);
			ctx.lineTo(W, y * cs + 0.5);
		}
		ctx.stroke();

		const mushColours = ['', '#c33', '#e84', '#8c3', '#3c3'];
		for (let y = 0; y < this.grid.h; y++) {
			for (let x = 0; x < this.grid.w; x++) {
				const hp = this.grid.get(x, y);
				if (hp <= 0) continue;
				const pad = 1 + (CONFIG.maxMushroomHP - hp) * 0.5;
				ctx.fillStyle = mushColours[hp] || '#888';
				ctx.fillRect(x * cs + pad, y * cs + pad, cs - pad * 2, cs - pad * 2);
			}
		}

		ctx.fillStyle = '#4af';
		ctx.beginPath();
		ctx.arc(this.player.px + cs / 2, this.player.py + cs / 2, this.player.radius, 0, Math.PI * 2);
		ctx.fill();

		ctx.fillStyle = '#ff4';
		for (const b of this.shots) {
			ctx.fillRect(b.x * cs + cs * 0.35, b.y * cs + cs * 0.2, cs * 0.3, cs * 0.6);
		}

		for (const cent of this.centipedes) {
			for (let i = cent.segments.length - 1; i >= 0; i--) {
				const seg = cent.segments[i];
				const cx = seg.x * cs + cs / 2;
				const cy = seg.y * cs + cs / 2;

				ctx.fillStyle = i === 0 ? '#ff4' : '#4f4';
				ctx.beginPath();
				ctx.arc(cx, cy, cs * 0.42, 0, Math.PI * 2);
				ctx.fill();

				if (i === 0) {
					const ex = cx + cent.direction * 1.5;
					ctx.fillStyle = '#000';
					ctx.fillRect(ex - 3, cy - 2, 2, 2);
					ctx.fillRect(ex + 1, cy - 2, 2, 2);
				}
			}
		}
	}

	/* ---- main loop -------------------------------------------------------- */

	start() {
		const frame = (now) => {
			const dt = Math.min(now - this.lastFrame, 100);
			this.lastFrame = now;
			this.update(dt);
			this.render();
			requestAnimationFrame(frame);
		};
		requestAnimationFrame(frame);
	}
}

/* ---- bootstrap ---------------------------------------------------------- */

window.addEventListener('DOMContentLoaded', async () => {
	const canvas = document.getElementById('game');
	if (!canvas) return;
	const game = new Game(canvas);
	await game.init();
	game.start();
});

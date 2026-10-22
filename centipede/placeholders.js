'use strict';

/* ==========================================================================
 * placeholders.js — generates a placeholder sprite sheet as a canvas atlas.
 *
 * Provides distinctive-but-ugly artwork for every game element so the
 * rendering pipeline can be verified before real art exists. Frame layout,
 * centres and sequence names match what the real sheet should use, so the
 * swap is a one-line change in game.js.
 * ========================================================================== */

async function buildPlaceholderSheet({ width, height, cellSize, fieldBottom }) {
	const CELL = cellSize;
	const assetTop = height + 4;
	const atlas = document.createElement('canvas');
	atlas.width  = Math.max(width, 80);
	atlas.height = assetTop + 60;
	const ctx = atlas.getContext('2d');

	const frames = {};
	const sequences = {};

	const addFrame = (name, x, y, w, h, cx, cy) => {
		frames[name] = {
			x, y, width: w, height: h,
			centerx: cx ?? w / 2,
			centery: cy ?? h / 2,
		};
	};
	const addSeq = (name, frameName) => {
		sequences[name] = { frames: [frameName], frameRate: 25, iterations: 0 };
	};
	const circle = (cx, cy, r, colour) => {
		ctx.fillStyle = colour;
		ctx.beginPath();
		ctx.arc(cx, cy, r, 0, Math.PI * 2);
		ctx.fill();
	};

	/* ---- background (level 1) ---------------------------------------- */

	const grad = ctx.createLinearGradient(0, 0, 0, height);
	grad.addColorStop(0, '#10182a');
	grad.addColorStop(1, '#06060e');
	ctx.fillStyle = grad;
	ctx.fillRect(0, 0, width, height);

	// Faint tint over the player area
	ctx.fillStyle = 'rgba(60, 60, 120, 0.18)';
	ctx.fillRect(0, fieldBottom * CELL, width, height - fieldBottom * CELL);

	addFrame('background', 0, 0, width, height);
	addSeq('background', 'background');

	/* ---- mushrooms (healthy) ----------------------------------------- */

	const mush = [
		['mushroom_4', '#5c3', 4.5],
		['mushroom_3', '#4a2', 3.5],
		['mushroom_2', '#383', 2.5],
		['mushroom_1', '#262', 1.5],
	];
	mush.forEach(([name, colour, r], i) => {
		const fx = i * CELL;
		circle(fx + CELL / 2, assetTop + CELL / 2, r, colour);
		addFrame(name, fx, assetTop, CELL, CELL);
		addSeq(name, name);
	});

	/* ---- mushrooms (poisoned) ---------------------------------------- */

	const mushP = [
		['mushroom_poisoned_4', '#c3c', 4.5],
		['mushroom_poisoned_3', '#a2a', 3.5],
		['mushroom_poisoned_2', '#838', 2.5],
		['mushroom_poisoned_1', '#626', 1.5],
	];
	mushP.forEach(([name, colour, r], i) => {
		const fx = i * CELL;
		const fy = assetTop + CELL;
		circle(fx + CELL / 2, fy + CELL / 2, r, colour);
		addFrame(name, fx, fy, CELL, CELL);
		addSeq(name, name);
	});

	/* ---- centipede head ---------------------------------------------- */

	const chY = assetTop + CELL * 2;
	circle(CELL / 2, chY + CELL / 2, 4.5, '#fc4');
	ctx.fillStyle = '#000';
	ctx.fillRect(2, chY + 3, 2, 2);
	ctx.fillRect(6, chY + 3, 2, 2);
	addFrame('centipede_head', 0, chY, CELL, CELL);
	addSeq('centipede_head', 'centipede_head');

	/* ---- centipede body ---------------------------------------------- */

	const cbY = assetTop + CELL * 2;
	circle(CELL + CELL / 2, cbY + CELL / 2, 4.5, '#4c4');
	addFrame('centipede_body', CELL, cbY, CELL, CELL);
	addSeq('centipede_body', 'centipede_body');

	/* ---- player ship ------------------------------------------------- */

	const plY = assetTop + CELL * 3;
	ctx.fillStyle = '#4af';
	ctx.beginPath();
	ctx.moveTo(CELL / 2, plY + 1);
	ctx.lineTo(1, plY + CELL - 1);
	ctx.lineTo(CELL / 2, plY + CELL - 3);
	ctx.lineTo(CELL - 1, plY + CELL - 1);
	ctx.closePath();
	ctx.fill();
	addFrame('ship_idle', 0, plY, CELL, CELL);
	addSeq('ship_idle', 'ship_idle');

	/* ---- shot -------------------------------------------------------- */

	const btY = assetTop + CELL * 4;
	ctx.fillStyle = '#ff4';
	ctx.fillRect(1, btY + 1, 2, CELL - 2);
	addFrame('shot', 0, btY, 4, CELL);
	addSeq('shot', 'shot');

	/* ---- assemble ---------------------------------------------------- */

	return SpriteSheet.fromJSON({
		image: atlas,
		frameWidth: CELL,
		frameHeight: CELL,
		frameRate: 25,
		frames,
		sequences,
	});
}

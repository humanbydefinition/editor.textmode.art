import { describe, expect, it } from 'vitest';
import {
	CONTROLS_PANEL_DEFAULT_HEIGHT,
	CONTROLS_PANEL_TOP_CLEARANCE,
	CONTROLS_PANEL_VIEWPORT_GAP,
	clampControlsPanelPosition,
	computeDockedControlsHeight,
	getKeyboardMoveDelta,
} from './panelGeometry';

describe('panelGeometry', () => {
	it('clamps panel coordinates strictly inside the viewport with edge gap', () => {
		const size = { width: 280, height: 300 };
		const bounds = { width: 1440, height: 900 };

		expect(clampControlsPanelPosition({ x: -50, y: -20 }, size, bounds)).toEqual({
			x: CONTROLS_PANEL_VIEWPORT_GAP,
			y: CONTROLS_PANEL_VIEWPORT_GAP,
		});
		expect(clampControlsPanelPosition({ x: 2000, y: 1200 }, size, bounds)).toEqual({
			x: 1440 - 280 - CONTROLS_PANEL_VIEWPORT_GAP,
			y: 900 - 300 - CONTROLS_PANEL_VIEWPORT_GAP,
		});
		expect(clampControlsPanelPosition({ x: 312.4, y: 128.6 }, size, bounds)).toEqual({
			x: 312,
			y: 129,
		});
	});

	it('falls back to the top-left gap when viewport is smaller than the panel', () => {
		expect(
			clampControlsPanelPosition({ x: 100, y: 100 }, { width: 280, height: 300 }, { width: 240, height: 200 })
		).toEqual({
			x: CONTROLS_PANEL_VIEWPORT_GAP,
			y: CONTROLS_PANEL_VIEWPORT_GAP,
		});
	});

	it('computes fixed desktop height bounded by available vertical space', () => {
		expect(computeDockedControlsHeight(900)).toBe(CONTROLS_PANEL_DEFAULT_HEIGHT);
		expect(computeDockedControlsHeight(900, 188)).toBe(CONTROLS_PANEL_DEFAULT_HEIGHT);
		expect(computeDockedControlsHeight(500, 188)).toBe(236);
		expect(computeDockedControlsHeight(260, CONTROLS_PANEL_TOP_CLEARANCE)).toBe(144);
		expect(computeDockedControlsHeight(160, 100)).toBe(120);
	});

	it('translates arrow keys into keyboard move deltas with Shift acceleration', () => {
		const base = { shiftKey: false, metaKey: false, ctrlKey: false };
		expect(getKeyboardMoveDelta({ ...base, key: 'ArrowUp' })).toEqual({ x: 0, y: -12 });
		expect(getKeyboardMoveDelta({ ...base, key: 'ArrowRight' })).toEqual({ x: 12, y: 0 });
		expect(getKeyboardMoveDelta({ ...base, key: 'ArrowDown' })).toEqual({ x: 0, y: 12 });
		expect(getKeyboardMoveDelta({ ...base, key: 'ArrowLeft' })).toEqual({ x: -12, y: 0 });
		expect(getKeyboardMoveDelta({ ...base, shiftKey: true, key: 'ArrowRight' })).toEqual({ x: 48, y: 0 });
		expect(getKeyboardMoveDelta({ ...base, metaKey: true, key: 'ArrowLeft' })).toBeNull();
		expect(getKeyboardMoveDelta({ ...base, ctrlKey: true, key: 'ArrowLeft' })).toBeNull();
		expect(getKeyboardMoveDelta({ ...base, key: 'Enter' })).toBeNull();
	});
});

export interface PanelPoint {
	x: number;
	y: number;
}

export interface PanelSize {
	width: number;
	height: number;
}

export const CONTROLS_PANEL_WIDTH = 280;
export const CONTROLS_PANEL_DEFAULT_HEIGHT = 300;
export const CONTROLS_PANEL_MIN_HEIGHT = 160;
export const CONTROLS_PANEL_VIEWPORT_GAP = 8;
export const CONTROLS_PANEL_TOP_CLEARANCE = 40;
export const CONTROLS_PANEL_BOTTOM_CLEARANCE = 76;

function clamp(value: number, min: number, max: number): number {
	return Math.min(Math.max(value, min), max);
}

/**
 * Clamps a floating overlay's top-left coordinates so the panel remains inside the viewport.
 */
export function clampControlsPanelPosition(
	position: PanelPoint,
	size: PanelSize,
	bounds: PanelSize,
	gap = CONTROLS_PANEL_VIEWPORT_GAP
): PanelPoint {
	const maxX = Math.max(gap, bounds.width - size.width - gap);
	const maxY = Math.max(gap, bounds.height - size.height - gap);

	return {
		x: Math.round(clamp(position.x, gap, maxX)),
		y: Math.round(clamp(position.y, gap, maxY)),
	};
}

/**
 * Computes the fixed desktop panel height so the docked overlay fits beneath
 * any open sketch metadata card and stays clear of Safari's bottom-right cutout.
 */
export function computeDockedControlsHeight(
	viewportHeight: number,
	occupiedTop = CONTROLS_PANEL_TOP_CLEARANCE
): number {
	const available = Math.max(120, Math.floor(viewportHeight - occupiedTop - CONTROLS_PANEL_BOTTOM_CLEARANCE));
	const preferred = Math.min(CONTROLS_PANEL_DEFAULT_HEIGHT, available);
	return Math.max(Math.min(CONTROLS_PANEL_MIN_HEIGHT, available), preferred);
}

/**
 * Computes an axis delta for keyboard-driven panel positioning on the move handle.
 */
export function getKeyboardMoveDelta(
	event: { key: string; shiftKey: boolean; metaKey: boolean; ctrlKey: boolean },
	baseStep = 12
): PanelPoint | null {
	if (event.metaKey || event.ctrlKey) return null;
	const step = event.shiftKey ? baseStep * 4 : baseStep;

	switch (event.key) {
		case 'ArrowUp':
			return { x: 0, y: -step };
		case 'ArrowRight':
			return { x: step, y: 0 };
		case 'ArrowDown':
			return { x: 0, y: step };
		case 'ArrowLeft':
			return { x: -step, y: 0 };
		default:
			return null;
	}
}

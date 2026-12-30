import type { CodeControl } from '@/features/code-controls/types';
import { MOBILE_BREAKPOINT } from '@/types';
import type { AppSlice } from '../appStore';

export interface ControlsState {
	controls: CodeControl[];
	controlInitialRaw: Record<string, string>;
	controlsPanelOpen: boolean;
	controlsPanelUserPreference: 'open' | 'closed' | null;
	activeControlLine: number | null;
	hoveredControlId: string | null;
}

export interface ControlsSlice extends ControlsState {
	setParsedControls: (controls: CodeControl[], options?: { resetInitials?: boolean; viewportWidth?: number }) => void;
	setControlsPanelOpen: (open: boolean, options?: { userInitiated?: boolean }) => void;
	toggleControlsPanel: () => void;
	setActiveControlLine: (line: number | null) => void;
	setHoveredControlId: (id: string | null) => void;
	resetControlsState: () => void;
}

export const INITIAL_CONTROLS_STATE: ControlsState = {
	controls: [],
	controlInitialRaw: {},
	controlsPanelOpen: false,
	controlsPanelUserPreference: null,
	activeControlLine: null,
	hoveredControlId: null,
};

export const createControlsSlice: AppSlice<ControlsSlice> = (set) => ({
	...INITIAL_CONTROLS_STATE,
	controls: [],
	controlInitialRaw: {},

	setParsedControls: (controls, options) =>
		set((current) => {
			const controlInitialRaw: Record<string, string> = {};
			for (const control of controls) {
				const existingRaw = Object.hasOwn(current.controlInitialRaw, control.id)
					? current.controlInitialRaw[control.id]
					: undefined;
				controlInitialRaw[control.id] =
					!options?.resetInitials && existingRaw !== undefined ? existingRaw : control.rawText;
			}

			let controlsPanelOpen: boolean;
			if (controls.length === 0) {
				controlsPanelOpen = false;
			} else if (current.controlsPanelUserPreference === null) {
				const viewportWidth =
					options?.viewportWidth ?? (typeof window !== 'undefined' ? window.innerWidth : MOBILE_BREAKPOINT);
				controlsPanelOpen = viewportWidth >= MOBILE_BREAKPOINT;
			} else {
				controlsPanelOpen = current.controlsPanelUserPreference === 'open';
			}

			const hoveredControlId =
				current.hoveredControlId !== null && controls.some((control) => control.id === current.hoveredControlId)
					? current.hoveredControlId
					: null;

			return {
				controls,
				controlInitialRaw,
				controlsPanelOpen,
				hoveredControlId,
			};
		}),

	setControlsPanelOpen: (open, options) =>
		set((current) => ({
			controlsPanelOpen: open,
			controlsPanelUserPreference: options?.userInitiated
				? open
					? 'open'
					: 'closed'
				: current.controlsPanelUserPreference,
		})),

	toggleControlsPanel: () =>
		set((current) => {
			if (current.controls.length === 0) return current;
			const nextOpen = !current.controlsPanelOpen;
			return {
				controlsPanelOpen: nextOpen,
				controlsPanelUserPreference: nextOpen ? 'open' : 'closed',
			};
		}),

	setActiveControlLine: (activeControlLine) => set({ activeControlLine }),

	setHoveredControlId: (hoveredControlId) => set({ hoveredControlId }),

	resetControlsState: () =>
		set({
			...INITIAL_CONTROLS_STATE,
			controls: [],
			controlInitialRaw: {},
		}),
});

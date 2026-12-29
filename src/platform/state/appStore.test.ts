import { beforeEach, describe, expect, it } from 'vitest';
import type { CodeControl, SliderControl, ToggleControl } from '@/features/code-controls/types';
import type { SharePayload } from '@/features/share/model/sharePayload';
import { MOBILE_BREAKPOINT } from '@/types';
import { makeGallerySketch } from '../../../tests/support/gallery-fixtures';
import { useAppStore } from './appStore';

const sketch = makeGallerySketch();

const samplePayload: SharePayload = {
	v: 1,
	createdAt: 0,
	engines: { textmode: 't.draw(() => {});' },
};

function makeSlider(
	overrides: Partial<SliderControl> & Pick<SliderControl, 'id' | 'rawText' | 'value'>
): SliderControl {
	return {
		language: 'javascript',
		name: overrides.id,
		label: overrides.id,
		commitMode: 'live',
		valueRange: { start: 0, end: overrides.rawText.length },
		directiveRange: { start: 0, end: 10 },
		lineNumber: 1,
		kind: 'slider',
		min: 0,
		max: 10,
		step: 0.5,
		numericKind: 'float',
		...overrides,
	};
}

function makeToggle(
	overrides: Partial<ToggleControl> & Pick<ToggleControl, 'id' | 'rawText' | 'value'>
): ToggleControl {
	return {
		language: 'javascript',
		name: overrides.id,
		label: overrides.id,
		commitMode: 'live',
		valueRange: { start: 0, end: overrides.rawText.length },
		directiveRange: { start: 0, end: 10 },
		lineNumber: 2,
		kind: 'toggle',
		...overrides,
	};
}

describe('app store', () => {
	beforeEach(() => {
		const state = useAppStore.getState();
		state.clearGallerySketches();
		state.resetControlsState();
		state.setEditorReadOnly(false);
		state.setSharePayload(null);
	});

	it('retains the original gallery sketch while the active sketch is cleared', () => {
		useAppStore.getState().setGallerySketch(sketch);
		useAppStore.getState().setGallerySketch(null);

		expect(useAppStore.getState().gallerySketch).toBeNull();
		expect(useAppStore.getState().originalGallerySketch).toBe(sketch);

		useAppStore.getState().clearGallerySketches();
		expect(useAppStore.getState().originalGallerySketch).toBeNull();
	});

	it('tracks controlInitialRaw across parses, resets on request, and prunes removed IDs', () => {
		const speedV1 = makeSlider({ id: 'js:0:speed:0', name: 'speed', rawText: '1.5', value: 1.5 });
		const speedV2 = makeSlider({ id: 'js:0:speed:0', name: 'speed', rawText: '3', value: 3 });
		const invert = makeToggle({ id: 'js:0:invert:0', name: 'invert', rawText: 'false', value: false });

		useAppStore.getState().setParsedControls([speedV1], { viewportWidth: MOBILE_BREAKPOINT });
		expect(useAppStore.getState().controlInitialRaw).toEqual({ 'js:0:speed:0': '1.5' });

		// Preserve existing baseline, seed newly added ID.
		useAppStore.getState().setParsedControls([speedV2, invert], { viewportWidth: MOBILE_BREAKPOINT });
		expect(useAppStore.getState().controlInitialRaw).toEqual({
			'js:0:speed:0': '1.5',
			'js:0:invert:0': 'false',
		});

		// Prune removed ID while keeping existing baseline.
		useAppStore.getState().setParsedControls([speedV2], { viewportWidth: MOBILE_BREAKPOINT });
		expect(useAppStore.getState().controlInitialRaw).toEqual({
			'js:0:speed:0': '1.5',
		});

		// resetInitials overwrites baselines with current rawText.
		useAppStore
			.getState()
			.setParsedControls([speedV2, invert], { resetInitials: true, viewportWidth: MOBILE_BREAKPOINT });
		expect(useAppStore.getState().controlInitialRaw).toEqual({
			'js:0:speed:0': '3',
			'js:0:invert:0': 'false',
		});
	});

	it('auto-opens on desktop (>= 768), stays collapsed on mobile (< 768), and auto-closes when empty', () => {
		const controls: CodeControl[] = [makeSlider({ id: 'js:0:speed:0', rawText: '1', value: 1 })];

		useAppStore.getState().setParsedControls(controls, { viewportWidth: MOBILE_BREAKPOINT - 1 });
		expect(useAppStore.getState().controlsPanelOpen).toBe(false);
		expect(useAppStore.getState().controlsPanelUserPreference).toBeNull();

		useAppStore.getState().setParsedControls(controls, { viewportWidth: MOBILE_BREAKPOINT });
		expect(useAppStore.getState().controlsPanelOpen).toBe(true);

		useAppStore.getState().setParsedControls([], { viewportWidth: MOBILE_BREAKPOINT });
		expect(useAppStore.getState().controlsPanelOpen).toBe(false);
	});

	it('persists user panel preference across subsequent parses', () => {
		const controls: CodeControl[] = [makeSlider({ id: 'js:0:speed:0', rawText: '1', value: 1 })];

		// User closes on desktop: stays closed even on subsequent desktop parses.
		useAppStore.getState().setParsedControls(controls, { viewportWidth: MOBILE_BREAKPOINT + 200 });
		expect(useAppStore.getState().controlsPanelOpen).toBe(true);

		useAppStore.getState().setControlsPanelOpen(false, { userInitiated: true });
		expect(useAppStore.getState().controlsPanelUserPreference).toBe('closed');
		expect(useAppStore.getState().controlsPanelOpen).toBe(false);

		useAppStore.getState().setParsedControls(controls, { viewportWidth: MOBILE_BREAKPOINT + 200 });
		expect(useAppStore.getState().controlsPanelOpen).toBe(false);

		// Programmatic open without userInitiated keeps preference intact.
		useAppStore.getState().setControlsPanelOpen(true);
		expect(useAppStore.getState().controlsPanelUserPreference).toBe('closed');

		// User opens on mobile: stays open even on subsequent mobile parses.
		useAppStore.getState().setControlsPanelOpen(true, { userInitiated: true });
		expect(useAppStore.getState().controlsPanelUserPreference).toBe('open');
		useAppStore.getState().setParsedControls(controls, { viewportWidth: MOBILE_BREAKPOINT - 100 });
		expect(useAppStore.getState().controlsPanelOpen).toBe(true);

		// Empty controls still auto-close without erasing preference.
		useAppStore.getState().setParsedControls([], { viewportWidth: MOBILE_BREAKPOINT + 200 });
		expect(useAppStore.getState().controlsPanelOpen).toBe(false);
		useAppStore.getState().setParsedControls(controls, { viewportWidth: MOBILE_BREAKPOINT - 100 });
		expect(useAppStore.getState().controlsPanelOpen).toBe(true);
	});

	it('prunes hoveredControlId when its control disappears', () => {
		const speed = makeSlider({ id: 'js:0:speed:0', rawText: '1', value: 1 });
		const invert = makeToggle({ id: 'js:0:invert:0', rawText: 'true', value: true });

		useAppStore.getState().setParsedControls([speed, invert], { viewportWidth: MOBILE_BREAKPOINT });
		useAppStore.getState().setHoveredControlId(invert.id);
		expect(useAppStore.getState().hoveredControlId).toBe(invert.id);

		useAppStore.getState().setParsedControls([speed, invert], { viewportWidth: MOBILE_BREAKPOINT });
		expect(useAppStore.getState().hoveredControlId).toBe(invert.id);

		useAppStore.getState().setParsedControls([speed], { viewportWidth: MOBILE_BREAKPOINT });
		expect(useAppStore.getState().hoveredControlId).toBeNull();
	});

	it('no-ops toggleControlsPanel when empty and toggles with preference when non-empty', () => {
		useAppStore.getState().toggleControlsPanel();
		expect(useAppStore.getState().controlsPanelOpen).toBe(false);
		expect(useAppStore.getState().controlsPanelUserPreference).toBeNull();

		const speed = makeSlider({ id: 'js:0:speed:0', rawText: '1', value: 1 });
		useAppStore.getState().setParsedControls([speed], { viewportWidth: MOBILE_BREAKPOINT });
		expect(useAppStore.getState().controlsPanelOpen).toBe(true);

		useAppStore.getState().toggleControlsPanel();
		expect(useAppStore.getState().controlsPanelOpen).toBe(false);
		expect(useAppStore.getState().controlsPanelUserPreference).toBe('closed');

		useAppStore.getState().toggleControlsPanel();
		expect(useAppStore.getState().controlsPanelOpen).toBe(true);
		expect(useAppStore.getState().controlsPanelUserPreference).toBe('open');
	});

	it('sets activeControlLine and resets all controls state cleanly', () => {
		const speed = makeSlider({ id: 'js:0:speed:0', rawText: '2', value: 2 });
		useAppStore.getState().setParsedControls([speed], { viewportWidth: MOBILE_BREAKPOINT });
		useAppStore.getState().setControlsPanelOpen(false, { userInitiated: true });
		useAppStore.getState().setActiveControlLine(12);
		useAppStore.getState().setHoveredControlId(speed.id);

		expect(useAppStore.getState().activeControlLine).toBe(12);

		useAppStore.getState().resetControlsState();
		expect(useAppStore.getState().controls).toEqual([]);
		expect(useAppStore.getState().controlInitialRaw).toEqual({});
		expect(useAppStore.getState().controlsPanelOpen).toBe(false);
		expect(useAppStore.getState().controlsPanelUserPreference).toBeNull();
		expect(useAppStore.getState().activeControlLine).toBeNull();
		expect(useAppStore.getState().hoveredControlId).toBeNull();
	});

	it('manages editorReadOnly and share.viewOnly transitions', () => {
		expect(useAppStore.getState().editorReadOnly).toBe(false);
		useAppStore.getState().setEditorReadOnly(true);
		expect(useAppStore.getState().editorReadOnly).toBe(true);

		// Cannot enable viewOnly without a payload.
		useAppStore.getState().setShareViewOnly(true);
		expect(useAppStore.getState().share).toEqual({
			payload: null,
			consented: false,
			promptOpen: false,
			viewOnly: false,
		});

		// setSharePayload opens prompt and clears viewOnly.
		useAppStore.getState().setSharePayload(samplePayload);
		expect(useAppStore.getState().share).toEqual({
			payload: samplePayload,
			consented: false,
			promptOpen: true,
			viewOnly: false,
		});

		// setShareViewOnly(true) enables viewOnly and closes prompt.
		useAppStore.getState().setShareViewOnly(true);
		expect(useAppStore.getState().share).toEqual({
			payload: samplePayload,
			consented: false,
			promptOpen: false,
			viewOnly: true,
		});

		// setShareConsented(true) clears both promptOpen and viewOnly.
		useAppStore.getState().setShareConsented(true);
		expect(useAppStore.getState().share).toEqual({
			payload: samplePayload,
			consented: true,
			promptOpen: false,
			viewOnly: false,
		});

		// Clearing payload resets viewOnly.
		useAppStore.getState().setShareViewOnly(true);
		expect(useAppStore.getState().share.viewOnly).toBe(true);
		useAppStore.getState().setSharePayload(null);
		expect(useAppStore.getState().share).toEqual({
			payload: null,
			consented: false,
			promptOpen: false,
			viewOnly: false,
		});
	});
});

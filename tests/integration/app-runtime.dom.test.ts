import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from 'vitest';
import { applyTextEdits } from '../../src/features/code-controls/model/applyControlEdit';
import type { ControlParseDiagnostic, TextRangeEdit, TextSpan } from '../../src/features/code-controls/types';
import { AppRuntime } from '../../src/app/runtime/AppRuntime';
import { makeGallerySketch } from '../support/gallery-fixtures';
import { createMemoryStorage } from '../support/memory-storage';
import { ShareService } from '../../src/features/share/model/ShareService';
import type { SharePayload } from '../../src/features/share/model/sharePayload';
import type { ControlChangeOptions } from '../../src/textmode/TextmodeController';
import { useAppStore } from '../../src/platform/state/appStore';

const { engineInstances, getGallerySketchBySlug, getRandomGallerySketch } = vi.hoisted(() => ({
	engineInstances: [] as FakeTextmodeEngine[],
	getGallerySketchBySlug: vi.fn(),
	getRandomGallerySketch: vi.fn(),
}));

vi.mock('@/features/gallery-sketches/model/catalog', () => ({
	getGallerySketchBySlug,
	getRandomGallerySketch,
}));

vi.mock('@/textmode/TextmodeEngine', () => {
	class TextmodeEngine {
		private initialized = false;

		initialCode = '';
		code = '';
		init = vi.fn((context?: FakeEngineContext) => {
			this.initialCode = context?.getInitialCode() ?? '';
			this.code = this.initialCode;
			this.initialized = true;
		});
		dispose = vi.fn(() => {
			this.initialized = false;
		});
		isInitialized = vi.fn(() => this.initialized);
		getCode = vi.fn(() => this.code);
		setCode = vi.fn((code: string) => {
			this.code = code;
		});
		setReadOnly = vi.fn();
		sendAudioData = vi.fn();
		replaceAndRun = vi.fn((code: string) => {
			this.code = code;
		});
		tryReplaceAndRun = vi.fn(async () => true);
		applyControlEdit = vi.fn((edit: TextRangeEdit, _options: ControlChangeOptions) => {
			this.code = applyTextEdits(this.code, [edit]);
			return true;
		});
		applyControlEdits = vi.fn((edits: readonly TextRangeEdit[], _options: ControlChangeOptions) => {
			if (edits.length === 0) return false;
			this.code = applyTextEdits(this.code, edits);
			return true;
		});
		pushUndoStop = vi.fn();
		revealRange = vi.fn();
		setControlHighlight = vi.fn();
		setControlDirectiveDecorations = vi.fn();
		setControlMarkers = vi.fn();
		reloadSandbox = vi.fn();
		updateSettings = vi.fn();
		focus = vi.fn();

		constructor() {
			engineInstances.push(this);
		}
	}

	return { TextmodeEngine };
});

const runtimes: AppRuntime[] = [];

describe('AppRuntime', () => {
	beforeEach(() => {
		engineInstances.length = 0;
		getGallerySketchBySlug.mockReset();
		getRandomGallerySketch.mockReset();
		vi.stubGlobal('localStorage', createMemoryStorage());
		window.history.replaceState(null, '', '/');
		const state = useAppStore.getState();
		state.setSharePayload(null);
		state.setEditorReadOnly(false);
		state.clearGallerySketches();
		state.resetControlsState();
	});

	afterEach(() => {
		for (const runtime of runtimes.splice(0)) {
			runtime.dispose();
		}
		vi.useRealTimers();
		vi.unstubAllGlobals();
	});

	it.each([
		['container first', (runtime: AppRuntime, container: HTMLElement) => runtime.layout.onTextmodeReady(container)],
		['initialization first', (runtime: AppRuntime) => runtime.init()],
	])('initializes once when both prerequisites arrive: %s', (_label, arrangeFirst) => {
		const runtime = track(new AppRuntime());
		const engine = getEngine();
		const container = document.createElement('div');

		arrangeFirst(runtime, container);
		if (engine.init.mock.calls.length === 0) {
			if (_label === 'container first') runtime.init();
			else runtime.layout.onTextmodeReady(container);
		}

		expect(engine.init).toHaveBeenCalledOnce();
		expect(engine.init).toHaveBeenCalledWith(expect.objectContaining({ editorContainer: container }));

		runtime.init();
		runtime.layout.onTextmodeReady(container);
		expect(engine.init).toHaveBeenCalledOnce();
	});

	it('initializes exactly once per dispose and restart lifecycle', () => {
		const runtime = track(new AppRuntime());
		const engine = getEngine();

		runtime.init();
		runtime.layout.onTextmodeReady(document.createElement('div'));
		runtime.dispose();
		runtime.init();
		runtime.layout.onTextmodeReady(document.createElement('div'));

		expect(engine.init).toHaveBeenCalledTimes(2);
		expect(engine.dispose).toHaveBeenCalledOnce();
	});

	it('loads gallery code through an in-place runtime reset', () => {
		const runtime = track(new AppRuntime());
		const engine = getEngine();
		const sketch = makeGallerySketch({ slug: 'textmodeshift', title: 'TEXTMODESHIFT' });
		engine.init();
		getRandomGallerySketch.mockReturnValue(sketch);

		expect(runtime.actions.randomize()).toBe(true);
		expect(engine.replaceAndRun).toHaveBeenCalledWith(sketch.textmodeCode, 'reset-runtime');
		expect(engine.reloadSandbox).not.toHaveBeenCalled();
	});

	it('loads saved local code on the main route without selecting a gallery sketch', () => {
		const runtime = track(new AppRuntime());
		const engine = getEngine();
		localStorage.setItem('textmode_code', 'saved local code');

		initialize(runtime);

		expect(getInitialCode(engine)).toBe('saved local code');
		expect(getRandomGallerySketch).not.toHaveBeenCalled();
		expect(window.location.pathname).toBe('/');
	});

	it('loads a random gallery sketch when the main route has no local code', () => {
		const runtime = track(new AppRuntime());
		const engine = getEngine();
		const sketch = makeGallerySketch({ slug: 'textmodeshift' });
		getRandomGallerySketch.mockReturnValue(sketch);

		initialize(runtime);

		expect(getInitialCode(engine)).toBe(sketch.textmodeCode);
		expect(getRandomGallerySketch).toHaveBeenCalledOnce();
		expect(window.location.pathname).toBe('/s/textmodeshift/');
	});

	it('prefers an explicit gallery route over saved local code', () => {
		const runtime = track(new AppRuntime());
		const engine = getEngine();
		const sketch = makeGallerySketch({ slug: 'textmodeshift' });
		localStorage.setItem('textmode_code', 'saved local code');
		getGallerySketchBySlug.mockReturnValue(sketch);
		window.history.replaceState(null, '', '/s/textmodeshift/');

		initialize(runtime);

		expect(engine.initialCode).toBe(sketch.textmodeCode);
		expect(engine.replaceAndRun).not.toHaveBeenCalled();
		expect(getRandomGallerySketch).not.toHaveBeenCalled();
	});

	it('prefers a shared sketch over local code and random gallery selection', () => {
		const runtime = track(new AppRuntime());
		const engine = getEngine();
		const payload: SharePayload = {
			v: 1,
			createdAt: 0,
			engines: { textmode: 'shared code' },
		};
		localStorage.setItem('textmode_code', 'saved local code');
		window.history.replaceState(null, '', `/#share=${ShareService.encode(payload)}`);

		initialize(runtime);

		expect(getInitialCode(engine)).toBe('shared code');
		expect(getGallerySketchBySlug).not.toHaveBeenCalled();
		expect(getRandomGallerySketch).not.toHaveBeenCalled();
	});

	it('normalizes an unknown path before applying the main-route fallback', () => {
		const runtime = track(new AppRuntime());
		const engine = getEngine();
		const sketch = makeGallerySketch({ slug: 'textmodetower' });
		getRandomGallerySketch.mockReturnValue(sketch);
		window.history.replaceState(null, '', '/unknown');

		initialize(runtime);

		expect(getInitialCode(engine)).toBe(sketch.textmodeCode);
		expect(window.location.pathname).toBe('/s/textmodetower/');
	});

	it('restores saved local code from an active gallery sketch without rewriting storage', () => {
		const runtime = track(new AppRuntime());
		const engine = getEngine();
		const sketch = makeGallerySketch({ slug: 'textmodeshift' });
		localStorage.setItem('textmode_code', 'saved local code');
		getRandomGallerySketch.mockReturnValue(sketch);
		initialize(runtime);

		expect(runtime.actions.randomize()).toBe(true);
		engine.replaceAndRun.mockClear();

		expect(runtime.actions.hasLocalSketch()).toBe(true);
		expect(runtime.actions.restoreLocalSketch()).toBe(true);
		expect(engine.replaceAndRun).toHaveBeenCalledOnce();
		expect(engine.replaceAndRun).toHaveBeenCalledWith('saved local code', 'reset-runtime');
		expect(localStorage.getItem('textmode_code')).toBe('saved local code');
		expect(window.location.pathname).toBe('/');
		expect(runtime.actions.restoreLocalSketch()).toBe(false);
	});

	it('does not restore when local code is missing or no gallery sketch is active', () => {
		const withoutLocal = track(new AppRuntime());
		const withoutLocalEngine = getEngine();
		getRandomGallerySketch.mockReturnValue(makeGallerySketch());
		initialize(withoutLocal);

		expect(withoutLocal.actions.hasLocalSketch()).toBe(false);
		expect(withoutLocal.actions.restoreLocalSketch()).toBe(false);
		expect(withoutLocalEngine.replaceAndRun).not.toHaveBeenCalled();

		withoutLocal.dispose();
		localStorage.setItem('textmode_code', 'saved local code');
		window.history.replaceState(null, '', '/');
		const withoutGallery = track(new AppRuntime());
		const withoutGalleryEngine = getEngine();
		initialize(withoutGallery);

		expect(withoutGallery.actions.restoreLocalSketch()).toBe(false);
		expect(withoutGalleryEngine.replaceAndRun).not.toHaveBeenCalled();
	});

	it('treats an edited gallery sketch as the new local state', () => {
		const runtime = track(new AppRuntime());
		const engine = getEngine();
		const sketch = makeGallerySketch();
		localStorage.setItem('textmode_code', 'previous local code');
		getRandomGallerySketch.mockReturnValue(sketch);
		initialize(runtime);
		runtime.actions.randomize();

		const context = getEngineContext(engine);
		context.onCodeChanged('edited gallery code');
		context.callbacks.onSaveCode('edited gallery code');

		expect(localStorage.getItem('textmode_code')).toBe('edited gallery code');
		expect(runtime.actions.restoreLocalSketch()).toBe(false);
	});

	it('loads a random gallery sketch when discarding a share without local code', () => {
		const runtime = track(new AppRuntime());
		const engine = getEngine();
		const gallerySketch = makeGallerySketch({ slug: 'textmodearray' });
		const payload: SharePayload = {
			v: 1,
			createdAt: 0,
			engines: { textmode: 'shared code' },
		};
		getRandomGallerySketch.mockReturnValue(gallerySketch);
		window.history.replaceState(null, '', `/#share=${ShareService.encode(payload)}`);
		initialize(runtime);

		runtime.actions.discardShare();

		expect(engine.replaceAndRun).toHaveBeenCalledWith(gallerySketch.textmodeCode, 'reset-runtime');
		expect(window.location.pathname).toBe('/s/textmodearray/');
	});

	it('clears gallery ownership only after a randomized candidate is accepted', async () => {
		const runtime = track(new AppRuntime());
		const engine = getEngine();
		const sketch = makeGallerySketch({ slug: 'textmodeshift', textmodeCode: "const color = '#000000';" });
		getRandomGallerySketch.mockReturnValue(sketch);
		initialize(runtime);
		engine.code = sketch.textmodeCode;
		engine.tryReplaceAndRun.mockResolvedValueOnce(false).mockResolvedValueOnce(true);

		await expect(runtime.actions.makeRandomChange()).resolves.toBe(false);
		expect(useAppStore.getState().gallerySketch?.slug).toBe('textmodeshift');

		await expect(runtime.actions.makeRandomChange()).resolves.toBe(true);
		expect(useAppStore.getState().gallerySketch).toBeNull();
		expect(engine.tryReplaceAndRun).toHaveBeenCalledTimes(2);
		for (const [candidate] of engine.tryReplaceAndRun.mock.calls) {
			expect(candidate).toMatch(/^const color = '#[0-9a-f]{6}';$/);
			expect(candidate).not.toBe(sketch.textmodeCode);
		}
		expect(engine.replaceAndRun).not.toHaveBeenCalledWith(expect.stringContaining('const color'), 'run');
	});

	it('parses controls on boot and pushes directive decorations and warning markers', () => {
		const runtime = track(new AppRuntime());
		const engine = getEngine();
		const code = ['// @slider 0..20', 'const speed = 9;', '// @slider bad-range', 'const other = 1;'].join('\n');
		localStorage.setItem('textmode_code', code);

		initialize(runtime);

		const state = useAppStore.getState();
		expect(state.controls).toHaveLength(1);
		expect(state.controls[0].name).toBe('speed');
		expect(state.controlInitialRaw[state.controls[0].id]).toBe('9');
		expect(engine.setControlDirectiveDecorations).toHaveBeenCalledWith([state.controls[0].directiveRange]);
		expect(engine.setControlMarkers).toHaveBeenCalledWith([
			expect.objectContaining({
				lineNumber: 3,
				message: expect.stringContaining('bad-range'),
			}),
		]);
	});

	it('preserves existing controls during transient JS syntax errors on debounced edits', () => {
		vi.useFakeTimers();
		const runtime = track(new AppRuntime());
		const engine = getEngine();
		localStorage.setItem('textmode_code', '// @slider 0..20\nconst speed = 9;');

		initialize(runtime);
		const initialControl = useAppStore.getState().controls[0];
		expect(initialControl).toBeDefined();

		getEngineContext(engine).onCodeChanged('// @slider 0..20\nconst speed =');
		vi.advanceTimersByTime(119);
		expect(engine.setControlMarkers).toHaveBeenCalledTimes(1);

		vi.advanceTimersByTime(1);
		expect(useAppStore.getState().controls).toEqual([initialControl]);
		expect(engine.setControlMarkers).toHaveBeenLastCalledWith([]);
	});

	it('updates valueRange on re-parse across a slider width change', () => {
		const runtime = track(new AppRuntime());
		const engine = getEngine();
		localStorage.setItem('textmode_code', '// @slider 0..20 step=1\nconst speed = 9;');

		initialize(runtime);
		const [initial] = useAppStore.getState().controls;
		expect(initial.valueRange.end - initial.valueRange.start).toBe(1);

		runtime.actions.beginControlEdit();
		runtime.actions.updateControlValue(initial.id, 10, 'drag');
		runtime.actions.updateControlValue(initial.id, 10, 'commit');
		runtime.actions.endControlEdit();

		expect(engine.pushUndoStop).toHaveBeenCalledTimes(2);
		expect(engine.applyControlEdit).toHaveBeenNthCalledWith(
			1,
			{ startOffset: initial.valueRange.start, endOffset: initial.valueRange.end, text: '10' },
			{ phase: 'drag', commitMode: 'live' }
		);
		expect(engine.code).toBe('// @slider 0..20 step=1\nconst speed = 10;');

		const [updated] = useAppStore.getState().controls;
		expect(updated.rawText).toBe('10');
		expect(updated.valueRange.end - updated.valueRange.start).toBe(2);
		expect(useAppStore.getState().controlInitialRaw[updated.id]).toBe('9');
	});

	it('resets individual and all controls within a single undo stop pair', () => {
		const runtime = track(new AppRuntime());
		const engine = getEngine();
		localStorage.setItem(
			'textmode_code',
			['// @slider 0..20 step=1', 'const speed = 5;', '// @toggle', 'const active = true;'].join('\n')
		);

		initialize(runtime);
		const [speed, active] = useAppStore.getState().controls;

		runtime.actions.updateControlValue(speed.id, 12, 'commit');
		runtime.actions.updateControlValue(active.id, false, 'commit');
		engine.pushUndoStop.mockClear();

		runtime.actions.resetControl(speed.id);
		expect(engine.pushUndoStop).toHaveBeenCalledTimes(2);
		expect(engine.applyControlEdit).toHaveBeenLastCalledWith(expect.objectContaining({ text: '5' }), {
			phase: 'commit',
			commitMode: 'live',
		});
		expect(engine.pushUndoStop.mock.invocationCallOrder[0]).toBeLessThan(
			engine.applyControlEdit.mock.invocationCallOrder.at(-1)!
		);
		expect(engine.applyControlEdit.mock.invocationCallOrder.at(-1)!).toBeLessThan(
			engine.pushUndoStop.mock.invocationCallOrder[1]
		);

		runtime.actions.updateControlValue(speed.id, 15, 'commit');
		engine.pushUndoStop.mockClear();

		runtime.actions.resetAllControls();
		expect(engine.pushUndoStop).toHaveBeenCalledTimes(2);
		expect(engine.applyControlEdits).toHaveBeenCalledOnce();
		expect(engine.pushUndoStop.mock.invocationCallOrder[0]).toBeLessThan(
			engine.applyControlEdits.mock.invocationCallOrder[0]
		);
		expect(engine.applyControlEdits.mock.invocationCallOrder[0]).toBeLessThan(
			engine.pushUndoStop.mock.invocationCallOrder[1]
		);
		expect(engine.code).toBe(
			['// @slider 0..20 step=1', 'const speed = 5;', '// @toggle', 'const active = true;'].join('\n')
		);
	});

	it('delegates hoverControl and focusControlInEditor to the engine', () => {
		const runtime = track(new AppRuntime());
		const engine = getEngine();
		localStorage.setItem('textmode_code', '// @slider 0..20\nconst speed = 9;');

		initialize(runtime);
		const [speed] = useAppStore.getState().controls;

		runtime.actions.hoverControl(speed.id);
		expect(useAppStore.getState().hoveredControlId).toBe(speed.id);
		expect(engine.setControlHighlight).toHaveBeenLastCalledWith(speed.valueRange);

		runtime.actions.hoverControl(null);
		expect(useAppStore.getState().hoveredControlId).toBeNull();
		expect(engine.setControlHighlight).toHaveBeenLastCalledWith(null);

		runtime.actions.focusControlInEditor(speed.id);
		expect(engine.revealRange).toHaveBeenCalledWith(speed.valueRange);
	});

	it('blocks panel toggling while share is locked, and allows toggling without edits in view-only mode', () => {
		const runtime = track(new AppRuntime());
		const engine = getEngine();
		const sharedCode = '// @slider 0..20 step=1\nconst speed = 9;';
		const payload: SharePayload = {
			v: 1,
			createdAt: 0,
			engines: { textmode: sharedCode },
		};
		window.history.replaceState(null, '', `/#share=${ShareService.encode(payload)}`);

		initialize(runtime);
		const [speed] = useAppStore.getState().controls;
		const initialOpen = useAppStore.getState().controlsPanelOpen;

		runtime.actions.toggleControlsPanel();
		expect(useAppStore.getState().controlsPanelOpen).toBe(initialOpen);

		window.dispatchEvent(
			new KeyboardEvent('keydown', { key: 'K', code: 'KeyK', ctrlKey: true, shiftKey: true, cancelable: true })
		);
		expect(useAppStore.getState().controlsPanelOpen).toBe(initialOpen);

		runtime.actions.unlockOnly();
		expect(useAppStore.getState().share.viewOnly).toBe(true);
		expect(useAppStore.getState().editorReadOnly).toBe(true);

		runtime.actions.toggleControlsPanel();
		expect(useAppStore.getState().controlsPanelOpen).toBe(!initialOpen);

		window.dispatchEvent(
			new KeyboardEvent('keydown', { key: 'K', code: 'KeyK', ctrlKey: true, shiftKey: true, cancelable: true })
		);
		expect(useAppStore.getState().controlsPanelOpen).toBe(initialOpen);

		runtime.actions.beginControlEdit();
		runtime.actions.updateControlValue(speed.id, 15, 'commit');
		runtime.actions.endControlEdit();
		runtime.actions.resetControl(speed.id);
		runtime.actions.resetAllControls();
		expect(engine.pushUndoStop).not.toHaveBeenCalled();
		expect(engine.applyControlEdit).not.toHaveBeenCalled();
		expect(engine.applyControlEdits).not.toHaveBeenCalled();
	});

	it('updates activeControlLine when the cursor line changes', () => {
		const runtime = track(new AppRuntime());
		const engine = getEngine();
		localStorage.setItem('textmode_code', '// @slider 0..20\nconst speed = 9;');

		initialize(runtime);
		getEngineContext(engine).onCursorLineChanged?.(2);
		expect(useAppStore.getState().activeControlLine).toBe(2);
	});
});

function track(runtime: AppRuntime): AppRuntime {
	runtimes.push(runtime);
	return runtime;
}

function getEngine(): FakeTextmodeEngine {
	const engine = engineInstances.at(-1);
	if (!engine) throw new Error('Expected AppRuntime to create a TextmodeEngine');
	return engine;
}

function initialize(runtime: AppRuntime): void {
	runtime.init();
	runtime.layout.onTextmodeReady(document.createElement('div'));
}

function getEngineContext(engine: FakeTextmodeEngine): FakeEngineContext {
	const context = engine.init.mock.calls.at(-1)?.[0];
	if (!context) throw new Error('Expected the engine to receive its context');
	return context;
}

function getInitialCode(engine: FakeTextmodeEngine): string {
	return getEngineContext(engine).getInitialCode();
}

interface FakeEngineContext {
	getInitialCode(): string;
	onCodeChanged(code: string): void;
	onCursorLineChanged?: (lineNumber: number) => void;
	callbacks: {
		onSaveCode(code: string): void;
	};
}

interface FakeTextmodeEngine {
	init: Mock<(context?: FakeEngineContext) => void>;
	initialCode: string;
	code: string;
	dispose: Mock<() => void>;
	isInitialized: Mock<() => boolean>;
	replaceAndRun: Mock<(code: string, reason?: string) => void>;
	tryReplaceAndRun: Mock<(code: string) => Promise<boolean>>;
	applyControlEdit: Mock<(edit: TextRangeEdit, options: ControlChangeOptions) => boolean>;
	applyControlEdits: Mock<(edits: readonly TextRangeEdit[], options: ControlChangeOptions) => boolean>;
	pushUndoStop: Mock<() => void>;
	revealRange: Mock<(span: TextSpan) => void>;
	setControlHighlight: Mock<(span: TextSpan | null) => void>;
	setControlDirectiveDecorations: Mock<(spans: readonly TextSpan[]) => void>;
	setControlMarkers: Mock<(diagnostics: readonly ControlParseDiagnostic[]) => void>;
	reloadSandbox: Mock<() => void>;
}

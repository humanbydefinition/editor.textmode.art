import { afterEach, describe, expect, it, vi } from 'vitest';
import {
	TextmodeController,
	type TextmodeControllerDependencies,
	type TextmodeControllerState,
} from './TextmodeController';

describe('TextmodeController execution', () => {
	afterEach(() => {
		vi.useRealTimers();
	});

	it('replaces code without re-entering the change callback or leaving a pending run', () => {
		vi.useFakeTimers();
		const harness = createHarness();
		harness.controller.handleCodeChange('typed code');
		harness.onSaveCode.mockClear();

		harness.controller.replaceAndRun('example code');
		vi.runAllTimers();

		expect(harness.setValue).toHaveBeenCalledWith('example code', { silent: true });
		expect(harness.onSaveCode).toHaveBeenCalledOnce();
		expect(harness.forceRun).toHaveBeenCalledOnce();
		expect(harness.forceRun).toHaveBeenCalledWith('example code');

		harness.controller.dispose();
	});

	it('replaces gallery code through a runtime reset without persisting it', () => {
		const harness = createHarness();

		harness.controller.replaceAndRun('gallery code', 'reset-runtime');

		expect(harness.onSaveCode).not.toHaveBeenCalled();
		expect(harness.resetRuntime).toHaveBeenCalledWith('gallery code');
	});

	it('resets the current sketch runtime in place for the hard-reset shortcut', () => {
		const harness = createHarness();

		harness.controller.handleHardReset();

		expect(harness.resetRuntime).toHaveBeenCalledWith('current code');
		expect(harness.forceRun).not.toHaveBeenCalled();
	});

	it('confirms successful code and cancels confirmation after an error', () => {
		vi.useFakeTimers();
		const harness = createHarness();

		harness.controller.handleRunOk('current code');
		vi.advanceTimersByTime(100);
		expect(harness.setLastWorkingCode).toHaveBeenCalledWith('current code');

		harness.setLastWorkingCode.mockClear();
		harness.controller.handleRunOk('current code');
		harness.controller.handleExecutionError({ message: 'failed' });
		vi.advanceTimersByTime(100);
		expect(harness.setLastWorkingCode).not.toHaveBeenCalled();
		expect(harness.setError).toHaveBeenCalledWith({ message: 'failed' });

		harness.controller.dispose();
	});

	it('commits a candidate only after the runtime probe succeeds', async () => {
		const harness = createHarness();
		harness.tryCandidate.mockResolvedValue(true);

		await expect(harness.controller.tryReplaceAndRun('candidate code')).resolves.toBe(true);

		expect(harness.tryCandidate).toHaveBeenCalledWith('candidate code', 'current code');
		expect(harness.setValue).toHaveBeenCalledWith('candidate code', { silent: true });
		expect(harness.onSaveCode).toHaveBeenCalledWith('candidate code');
		expect(harness.setLastWorkingCode).toHaveBeenCalledWith('candidate code');
	});

	it('leaves editor and persistence untouched when the runtime probe rejects a candidate', async () => {
		const harness = createHarness();
		harness.tryCandidate.mockResolvedValue(false);

		await expect(harness.controller.tryReplaceAndRun('broken code')).resolves.toBe(false);

		expect(harness.tryCandidate).toHaveBeenCalledWith('broken code', 'current code');
		expect(harness.setValue).not.toHaveBeenCalled();
		expect(harness.onSaveCode).not.toHaveBeenCalled();
		expect(harness.setLastWorkingCode).not.toHaveBeenCalled();
	});

	it('ignores concurrent candidate probes and refuses a stale commit after an edit', async () => {
		let resolveProbe!: (value: boolean) => void;
		const probe = new Promise<boolean>((resolve) => {
			resolveProbe = resolve;
		});
		const harness = createHarness();
		harness.tryCandidate.mockReturnValue(probe);

		const first = harness.controller.tryReplaceAndRun('candidate code');
		const second = harness.controller.tryReplaceAndRun('other code');
		harness.editorValue.value = 'edited while probing';
		harness.controller.handleCodeChange('edited while probing');
		harness.editorValue.value = 'current code';
		resolveProbe(true);

		await expect(second).resolves.toBe(false);
		await expect(first).resolves.toBe(false);
		expect(harness.tryCandidate).toHaveBeenCalledOnce();
		expect(harness.forceRun).toHaveBeenCalledWith('current code');
		expect(harness.setValue).not.toHaveBeenCalled();
		harness.controller.dispose();
	});

	it('confirms the acknowledged source rather than the current editor buffer', () => {
		vi.useFakeTimers();
		const harness = createHarness();
		harness.editorValue.value = 'newer unacknowledged code';

		harness.controller.handleRunOk('acknowledged code');
		vi.advanceTimersByTime(100);

		expect(harness.setLastWorkingCode).toHaveBeenCalledWith('acknowledged code');
		harness.controller.dispose();
	});

	it('coalesces rapid live control drags with a trailing 90ms throttle', () => {
		vi.useFakeTimers();
		const harness = createHarness();

		harness.controller.handleControlChange('const v = 1;', { phase: 'drag', commitMode: 'live' });
		vi.advanceTimersByTime(40);
		harness.controller.handleControlChange('const v = 2;', { phase: 'drag', commitMode: 'live' });
		vi.advanceTimersByTime(49);

		expect(harness.forceRun).not.toHaveBeenCalled();
		expect(harness.onSaveCode).toHaveBeenNthCalledWith(1, 'const v = 1;');
		expect(harness.onSaveCode).toHaveBeenNthCalledWith(2, 'const v = 2;');
		expect(harness.onCodeChanged).toHaveBeenNthCalledWith(1, 'const v = 1;');
		expect(harness.onCodeChanged).toHaveBeenNthCalledWith(2, 'const v = 2;');

		vi.advanceTimersByTime(1);
		expect(harness.forceRun).toHaveBeenCalledOnce();
		expect(harness.forceRun).toHaveBeenCalledWith('const v = 2;');

		harness.controller.dispose();
	});

	it('clears a pending live throttle and executes immediately on commit', () => {
		vi.useFakeTimers();
		const harness = createHarness();

		harness.controller.handleControlChange('const v = 1;', { phase: 'drag', commitMode: 'live' });
		vi.advanceTimersByTime(30);
		harness.controller.handleControlChange('const v = 3;', { phase: 'commit', commitMode: 'live' });

		expect(harness.forceRun).toHaveBeenCalledOnce();
		expect(harness.forceRun).toHaveBeenCalledWith('const v = 3;');

		vi.advanceTimersByTime(120);
		expect(harness.forceRun).toHaveBeenCalledOnce();

		harness.controller.dispose();
	});

	it('saves and notifies release-mode drags without running until commit', () => {
		vi.useFakeTimers();
		const harness = createHarness();

		harness.controller.handleControlChange('const v = 5;', { phase: 'drag', commitMode: 'release' });
		vi.advanceTimersByTime(200);

		expect(harness.onCodeChanged).toHaveBeenCalledWith('const v = 5;');
		expect(harness.onSaveCode).toHaveBeenCalledWith('const v = 5;');
		expect(harness.forceRun).not.toHaveBeenCalled();

		harness.controller.handleControlChange('const v = 5;', { phase: 'commit', commitMode: 'release' });
		expect(harness.forceRun).toHaveBeenCalledOnce();
		expect(harness.forceRun).toHaveBeenCalledWith('const v = 5;');

		harness.controller.dispose();
	});

	it('saves and notifies without executing when autoExecute is disabled', () => {
		vi.useFakeTimers();
		const harness = createHarness({ autoExecute: false });

		harness.controller.handleControlChange('const v = 1;', { phase: 'drag', commitMode: 'live' });
		harness.controller.handleControlChange('const v = 2;', { phase: 'commit', commitMode: 'live' });
		vi.advanceTimersByTime(200);

		expect(harness.onCodeChanged).toHaveBeenNthCalledWith(1, 'const v = 1;');
		expect(harness.onCodeChanged).toHaveBeenNthCalledWith(2, 'const v = 2;');
		expect(harness.onSaveCode).toHaveBeenNthCalledWith(1, 'const v = 1;');
		expect(harness.onSaveCode).toHaveBeenNthCalledWith(2, 'const v = 2;');
		expect(harness.forceRun).not.toHaveBeenCalled();

		harness.controller.dispose();
	});

	it('ignores handleControlChange when execution is locked', () => {
		vi.useFakeTimers();
		const harness = createHarness({ locked: true });

		harness.controller.handleControlChange('const v = 1;', { phase: 'drag', commitMode: 'live' });
		harness.controller.handleControlChange('const v = 2;', { phase: 'commit', commitMode: 'live' });
		vi.advanceTimersByTime(200);

		expect(harness.onCodeChanged).not.toHaveBeenCalled();
		expect(harness.onSaveCode).not.toHaveBeenCalled();
		expect(harness.forceRun).not.toHaveBeenCalled();

		harness.controller.dispose();
	});

	it.each([
		['dispose', (harness: ReturnType<typeof createHarness>) => harness.controller.dispose()],
		['replaceAndRun', (harness: ReturnType<typeof createHarness>) => harness.controller.replaceAndRun('new code')],
		['handleForceRun', (harness: ReturnType<typeof createHarness>) => harness.controller.handleForceRun()],
		['handleHardReset', (harness: ReturnType<typeof createHarness>) => harness.controller.handleHardReset()],
		[
			'handleCodeChange',
			(harness: ReturnType<typeof createHarness>) => harness.controller.handleCodeChange('typed code'),
		],
	])('cancels a pending control throttle timer on %s', (_label, cancel) => {
		vi.useFakeTimers();
		const harness = createHarness();

		harness.controller.handleControlChange('stale drag code', { phase: 'drag', commitMode: 'live' });
		cancel(harness);
		vi.advanceTimersByTime(90);

		expect(harness.forceRun).not.toHaveBeenCalledWith('stale drag code');

		harness.controller.dispose();
	});
});

function createHarness(options?: { autoExecute?: boolean; locked?: boolean }) {
	const onSaveCode = vi.fn();
	const onCodeChanged = vi.fn();
	const setValue = vi.fn();
	const forceRun = vi.fn();
	const resetRuntime = vi.fn();
	const tryCandidate = vi.fn<(code: string, baseline: string) => Promise<boolean>>();
	const setError = vi.fn();
	const setLastWorkingCode = vi.fn();
	const editorValue = { value: 'current code' };
	const editor = {
		getValue: () => editorValue.value,
		setValue,
		clearMarkers: vi.fn(),
		setErrorMarker: vi.fn(),
	};
	const state = {
		clearError: vi.fn(),
		setError,
		getLastWorkingCode: () => null,
		setLastWorkingCode,
	} satisfies TextmodeControllerState;
	const dependencies = {
		editor,
		runtime: { forceRun, resetRuntime, tryCandidate },
		getAutoExecute: () => options?.autoExecute ?? true,
		getAutoExecuteDelay: () => 500,
		state,
		isExecutionLocked: () => options?.locked ?? false,
		onCodeChanged,
	} satisfies TextmodeControllerDependencies;
	const controller = new TextmodeController({ onSaveCode }, dependencies);

	return {
		controller,
		onSaveCode,
		onCodeChanged,
		setValue,
		forceRun,
		resetRuntime,
		tryCandidate,
		setError,
		setLastWorkingCode,
		editorValue,
	};
}

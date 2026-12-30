import { afterEach, describe, expect, it, vi } from 'vitest';
import { installShortcuts, type ShortcutActions } from './shortcuts';

describe('installShortcuts', () => {
	const removeShortcuts: Array<() => void> = [];

	afterEach(() => {
		removeShortcuts.splice(0).forEach((remove) => remove());
	});

	it.each([
		['hard reset', { code: 'KeyR', ctrlKey: true, key: 'R', shiftKey: true }, 'hardReset', []],
		['increase font', { ctrlKey: true, key: '+', shiftKey: true }, 'changeFontSize', [1]],
		['decrease font', { ctrlKey: true, key: '-', shiftKey: true }, 'changeFontSize', [-1]],
		['toggle auto-execute', { ctrlKey: true, key: 'e' }, 'toggleAutoExecute', []],
		['toggle controls panel', { code: 'KeyK', ctrlKey: true, key: 'K', shiftKey: true }, 'toggleControlsPanel', []],
		[
			'toggle controls panel (lowercase)',
			{ code: 'KeyK', ctrlKey: true, key: 'k', shiftKey: true },
			'toggleControlsPanel',
			[],
		],
		['toggle backdrop', { ctrlKey: true, key: 'b' }, 'toggleEditorBackdrop', []],
		['toggle UI', { ctrlKey: true, key: 'H', shiftKey: true }, 'toggleUIVisibility', []],
	] as const)('dispatches %s', (_label, init, action, args) => {
		const actions = createActions();
		const event = new KeyboardEvent('keydown', { cancelable: true, ...init });
		removeShortcuts.push(installShortcuts(actions));

		window.dispatchEvent(event);

		expect(actions[action]).toHaveBeenCalledWith(...args);
		expect(event.defaultPrevented).toBe(true);
	});

	it.each([
		['repeated reset', { code: 'KeyR', ctrlKey: true, key: 'R', repeat: true, shiftKey: true }],
		['Command reset', { code: 'KeyR', key: 'R', metaKey: true, shiftKey: true }],
		['reset with Alt', { altKey: true, code: 'KeyR', ctrlKey: true, key: 'R', shiftKey: true }],
		['incomplete reset', { code: 'KeyR', ctrlKey: true, key: 'R' }],
		['controls panel without Shift', { code: 'KeyK', ctrlKey: true, key: 'k' }],
		['controls panel with Alt', { altKey: true, code: 'KeyK', ctrlKey: true, key: 'K', shiftKey: true }],
		['controls panel with Meta', { code: 'KeyK', key: 'K', metaKey: true, shiftKey: true }],
		['repeated controls panel toggle', { code: 'KeyK', ctrlKey: true, key: 'K', repeat: true, shiftKey: true }],
	] as const)('ignores %s', (_label, init) => {
		const actions = createActions();
		removeShortcuts.push(installShortcuts(actions));

		window.dispatchEvent(new KeyboardEvent('keydown', init));

		for (const action of Object.values(actions)) {
			expect(action).not.toHaveBeenCalled();
		}
	});

	it('removes the capture listener', () => {
		const actions = createActions();
		const remove = installShortcuts(actions);
		remove();

		window.dispatchEvent(new KeyboardEvent('keydown', { ctrlKey: true, key: 'e' }));

		expect(actions.toggleAutoExecute).not.toHaveBeenCalled();
	});

	it('stops propagation for toggle controls panel', () => {
		const actions = createActions();
		const event = new KeyboardEvent('keydown', {
			cancelable: true,
			code: 'KeyK',
			ctrlKey: true,
			key: 'k',
			shiftKey: true,
		});
		const stopPropagation = vi.spyOn(event, 'stopPropagation');
		removeShortcuts.push(installShortcuts(actions));

		window.dispatchEvent(event);

		expect(actions.toggleControlsPanel).toHaveBeenCalledOnce();
		expect(event.defaultPrevented).toBe(true);
		expect(stopPropagation).toHaveBeenCalledOnce();
	});

	it('leaves Control+Enter in Monaco to its editor command', () => {
		const actions = createActions();
		removeShortcuts.push(installShortcuts(actions));

		const editor = document.createElement('div');
		editor.className = 'monaco-editor';
		document.body.append(editor);
		const event = new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ctrlKey: true, key: 'Enter' });
		editor.dispatchEvent(event);
		editor.remove();

		expect(event.defaultPrevented).toBe(false);
		for (const action of Object.values(actions)) {
			expect(action).not.toHaveBeenCalled();
		}
	});
});

type ShortcutActionSpies = {
	changeFontSize: ReturnType<typeof vi.fn<(delta: number) => void>>;
	hardReset: ReturnType<typeof vi.fn<() => void>>;
	toggleAutoExecute: ReturnType<typeof vi.fn<() => void>>;
	toggleControlsPanel: ReturnType<typeof vi.fn<() => void>>;
	toggleEditorBackdrop: ReturnType<typeof vi.fn<() => void>>;
	toggleUIVisibility: ReturnType<typeof vi.fn<() => void>>;
};

function createActions(): ShortcutActions & ShortcutActionSpies {
	return {
		changeFontSize: vi.fn<(delta: number) => void>(),
		hardReset: vi.fn<() => void>(),
		toggleAutoExecute: vi.fn<() => void>(),
		toggleControlsPanel: vi.fn<() => void>(),
		toggleEditorBackdrop: vi.fn<() => void>(),
		toggleUIVisibility: vi.fn<() => void>(),
	};
}

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { TooltipProvider } from '@/shared/ui/tooltip';
import type { CodeControl, ColorControl, SelectControl, SliderControl, ToggleControl } from '../types';
import { CodeControlsButton } from './CodeControlsButton';
import { CodeControlsPanel, type CodeControlsPanelProps } from './CodeControlsPanel';

const mountedRoots: Array<{ container: HTMLDivElement; root: Root }> = [];
let originalResizeObserver: typeof ResizeObserver | undefined;

class StubResizeObserver {
	observe(): void {}
	unobserve(): void {}
	disconnect(): void {}
}

function makeSlider(overrides: Partial<SliderControl> = {}): SliderControl {
	return {
		id: 'js:speed',
		language: 'javascript',
		name: 'speed',
		label: 'speed',
		commitMode: 'live',
		valueRange: { start: 10, end: 13 },
		directiveRange: { start: 0, end: 20 },
		lineNumber: 1,
		rawText: '1.5',
		kind: 'slider',
		value: 1.5,
		min: 0,
		max: 5,
		step: 0.5,
		numericKind: 'float',
		...overrides,
	};
}

function makeToggle(overrides: Partial<ToggleControl> = {}): ToggleControl {
	return {
		id: 'js:invert',
		language: 'javascript',
		name: 'invert',
		label: 'invert',
		commitMode: 'live',
		valueRange: { start: 30, end: 35 },
		directiveRange: { start: 21, end: 40 },
		lineNumber: 2,
		rawText: 'false',
		kind: 'toggle',
		value: false,
		...overrides,
	};
}

function makeSelect(overrides: Partial<SelectControl> = {}): SelectControl {
	return {
		id: 'js:mode',
		language: 'javascript',
		name: 'mode',
		label: 'mode',
		commitMode: 'live',
		valueRange: { start: 50, end: 54 },
		directiveRange: { start: 41, end: 60 },
		lineNumber: 3,
		rawText: 'wave',
		kind: 'select',
		value: 'wave',
		options: ['wave', 'grid', 'dots'],
		valueType: 'string',
		quote: "'",
		...overrides,
	};
}

function makeColor(overrides: Partial<ColorControl> = {}): ColorControl {
	return {
		id: 'js:tint',
		language: 'javascript',
		name: 'tint',
		label: 'tint',
		commitMode: 'live',
		valueRange: { start: 70, end: 77 },
		directiveRange: { start: 61, end: 80 },
		lineNumber: 4,
		rawText: '#00ffaa',
		kind: 'color',
		value: '#00ffaa',
		uppercase: false,
		quote: "'",
		...overrides,
	};
}

function makePanelProps(overrides: Partial<CodeControlsPanelProps> = {}): CodeControlsPanelProps {
	const controls: CodeControl[] = [makeSlider(), makeToggle(), makeSelect(), makeColor()];
	return {
		controls,
		initialRaw: Object.fromEntries(controls.map((control) => [control.id, control.rawText])),
		open: true,
		activeControlLine: null,
		hoveredControlId: null,
		autoExecute: true,
		readOnly: false,
		onClose: vi.fn(),
		onBeginEdit: vi.fn(),
		onUpdateValue: vi.fn(),
		onEndEdit: vi.fn(),
		onResetControl: vi.fn(),
		onResetAll: vi.fn(),
		onFocusControl: vi.fn(),
		onHoverControl: vi.fn(),
		...overrides,
	};
}

function mount(element: React.ReactElement): { container: HTMLDivElement; root: Root } {
	const container = document.createElement('div');
	document.body.append(container);
	const root = createRoot(container);
	mountedRoots.push({ container, root });
	act(() => {
		root.render(element);
	});
	return { container, root };
}

function setNativeInputValue(input: HTMLInputElement, value: string): void {
	const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
	if (!setter) throw new Error('HTMLInputElement value setter missing');
	setter.call(input, value);
}

describe('CodeControlsButton', () => {
	beforeEach(() => {
		(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
		originalResizeObserver = globalThis.ResizeObserver;
		if (!globalThis.ResizeObserver) {
			globalThis.ResizeObserver = StubResizeObserver as unknown as typeof ResizeObserver;
		}
	});

	afterEach(() => {
		for (const { container, root } of mountedRoots.splice(0)) {
			act(() => root.unmount());
			container.remove();
		}
		if (originalResizeObserver === undefined) {
			delete (globalThis as { ResizeObserver?: typeof ResizeObserver }).ResizeObserver;
		} else {
			globalThis.ResizeObserver = originalResizeObserver;
		}
		delete (globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT;
	});

	it('returns null when count is 0', () => {
		const { container } = mount(
			createElement(
				TooltipProvider,
				null,
				createElement(CodeControlsButton, { count: 0, open: false, onToggle: vi.fn() })
			)
		);
		expect(container.firstChild).toBeNull();
	});

	it('renders the badge when collapsed and invokes onToggle', () => {
		const onToggle = vi.fn();
		const { container } = mount(
			createElement(TooltipProvider, null, createElement(CodeControlsButton, { count: 3, open: false, onToggle }))
		);

		const button = container.querySelector('button[data-code-controls-trigger]');
		expect(button).not.toBeNull();
		expect(button?.getAttribute('aria-expanded')).toBe('false');
		expect(button?.getAttribute('aria-controls')).toBe('code-controls-panel');
		expect(button?.getAttribute('aria-label')).toBe('Toggle code controls');
		expect(button?.textContent).toBe('3');

		act(() => {
			button?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
		});
		expect(onToggle).toHaveBeenCalledTimes(1);
	});

	it('hides the badge and sets aria-expanded="true" when open', () => {
		const { container } = mount(
			createElement(
				TooltipProvider,
				null,
				createElement(CodeControlsButton, { count: 4, open: true, onToggle: vi.fn() })
			)
		);

		const button = container.querySelector('button[data-code-controls-trigger]');
		expect(button?.getAttribute('aria-expanded')).toBe('true');
		expect(button?.textContent).toBe('');
	});
});

describe('CodeControlsPanel', () => {
	beforeEach(() => {
		(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
		originalResizeObserver = globalThis.ResizeObserver;
		if (!globalThis.ResizeObserver) {
			globalThis.ResizeObserver = StubResizeObserver as unknown as typeof ResizeObserver;
		}
	});

	afterEach(() => {
		for (const { container, root } of mountedRoots.splice(0)) {
			act(() => root.unmount());
			container.remove();
		}
		if (originalResizeObserver === undefined) {
			delete (globalThis as { ResizeObserver?: typeof ResizeObserver }).ResizeObserver;
		} else {
			globalThis.ResizeObserver = originalResizeObserver;
		}
		delete (globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT;
	});

	it('returns null when closed or controls are empty', () => {
		const closed = mount(createElement(CodeControlsPanel, makePanelProps({ open: false })));
		expect(closed.container.firstChild).toBeNull();

		const empty = mount(createElement(CodeControlsPanel, makePanelProps({ controls: [], initialRaw: {} })));
		expect(empty.container.firstChild).toBeNull();
	});

	it('renders ungrouped controls before grouped controls and toggles group collapse', () => {
		const controls: CodeControl[] = [
			makeSlider({ id: 'js:b', name: 'b', label: 'b', group: 'Motion' }),
			makeToggle({ id: 'js:u1', name: 'u1', label: 'u1' }),
			makeSelect({ id: 'js:c', name: 'c', label: 'c', group: 'Palette' }),
			makeColor({ id: 'js:a', name: 'a', label: 'a', group: 'Motion' }),
			makeToggle({ id: 'js:u2', name: 'u2', label: 'u2' }),
		];

		const { container } = mount(createElement(CodeControlsPanel, makePanelProps({ controls })));

		const rows = Array.from(container.querySelectorAll('[data-control-id]')).map((node) =>
			node.getAttribute('data-control-id')
		);
		expect(rows).toEqual(['js:u1', 'js:u2', 'js:b', 'js:a', 'js:c']);

		const groupButtons = Array.from(container.querySelectorAll('button[data-controls-group]'));
		expect(groupButtons.map((button) => button.textContent)).toEqual(['Motion2', 'Palette1']);
		expect(groupButtons[0]?.getAttribute('aria-expanded')).toBe('true');

		act(() => {
			groupButtons[0]?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
		});
		expect(groupButtons[0]?.getAttribute('aria-expanded')).toBe('false');
		const rowsAfterCollapse = Array.from(container.querySelectorAll('[data-control-id]')).map((node) =>
			node.getAttribute('data-control-id')
		);
		expect(rowsAfterCollapse).toEqual(['js:u1', 'js:u2', 'js:c']);

		act(() => {
			groupButtons[0]?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
		});
		expect(groupButtons[0]?.getAttribute('aria-expanded')).toBe('true');
		expect(container.querySelector('[data-control-id="js:b"]')).not.toBeNull();
	});

	it('handles toggle edits with paired begin/commit/end calls', () => {
		const callOrder: string[] = [];
		const onBeginEdit = vi.fn(() => callOrder.push('begin'));
		const onUpdateValue = vi.fn((id, value, phase) => callOrder.push(`update:${id}:${String(value)}:${phase}`));
		const onEndEdit = vi.fn(() => callOrder.push('end'));

		const { container } = mount(
			createElement(
				CodeControlsPanel,
				makePanelProps({
					controls: [makeToggle()],
					onBeginEdit,
					onUpdateValue,
					onEndEdit,
				})
			)
		);

		const toggle = container.querySelector('button[role="switch"][aria-label="invert"]');
		expect(toggle).not.toBeNull();

		act(() => {
			toggle?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
		});

		expect(callOrder).toEqual(['begin', 'update:js:invert:true:commit', 'end']);
	});

	it('renders segmented buttons for short select controls and dropdown for >4 or long options', () => {
		const onBeginEdit = vi.fn();
		const onUpdateValue = vi.fn();
		const onEndEdit = vi.fn();

		const shortNumeric = makeSelect({
			id: 'js:num',
			name: 'num',
			label: 'num',
			value: 1,
			rawText: '1',
			options: [1, 2, 4],
			valueType: 'number',
			numericKind: 'integer',
			quote: undefined,
		});
		const manyOptions = makeSelect({
			id: 'js:many',
			name: 'many',
			label: 'many',
			value: 'a',
			rawText: 'a',
			options: ['a', 'b', 'c', 'd', 'e'],
		});
		const longOption = makeSelect({
			id: 'js:long',
			name: 'long',
			label: 'long',
			value: 'short',
			rawText: 'short',
			options: ['short', 'extraordinarily-long'],
		});
		const outOfRange = makeSelect({
			id: 'js:oor',
			name: 'oor',
			label: 'oor',
			value: 'custom',
			rawText: 'custom',
			options: ['alpha', 'beta', 'gamma', 'delta', 'epsilon'],
		});

		const { container } = mount(
			createElement(
				CodeControlsPanel,
				makePanelProps({
					controls: [shortNumeric, manyOptions, longOption, outOfRange],
					onBeginEdit,
					onUpdateValue,
					onEndEdit,
				})
			)
		);

		const radiogroup = container.querySelector('[role="radiogroup"][aria-label="num"]');
		expect(radiogroup).not.toBeNull();
		const radios = Array.from(radiogroup?.querySelectorAll('button[role="radio"]') ?? []);
		expect(radios.map((radio) => radio.getAttribute('aria-checked'))).toEqual(['true', 'false', 'false']);

		act(() => {
			radios[2]?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
		});
		expect(onBeginEdit).toHaveBeenCalledTimes(1);
		expect(onUpdateValue).toHaveBeenCalledWith('js:num', 4, 'commit');
		expect(onEndEdit).toHaveBeenCalledTimes(1);

		const manySelect = container.querySelector(
			'button[role="combobox"][aria-label="many"]'
		) as HTMLButtonElement | null;
		expect(manySelect).not.toBeNull();
		expect(manySelect?.textContent).toContain('a');

		const longSelect = container.querySelector(
			'button[role="combobox"][aria-label="long"]'
		) as HTMLButtonElement | null;
		expect(longSelect).not.toBeNull();
		expect(longSelect?.textContent).toContain('short');

		const oorSelect = container.querySelector(
			'button[role="combobox"][aria-label="oor"]'
		) as HTMLButtonElement | null;
		expect(oorSelect).not.toBeNull();
		expect(oorSelect?.textContent).toContain('custom');
	});

	it('opens the shadcn color picker popover for live preview, apply, and cancel revert', () => {
		const callOrder: string[] = [];
		const onBeginEdit = vi.fn(() => callOrder.push('begin'));
		const onUpdateValue = vi.fn((id, value, phase) => callOrder.push(`update:${id}:${String(value)}:${phase}`));
		const onEndEdit = vi.fn(() => callOrder.push('end'));

		const colorControl = makeColor({ uppercase: true, value: '#00ffaa', rawText: '#00FFAA' });
		const { container } = mount(
			createElement(
				CodeControlsPanel,
				makePanelProps({
					controls: [colorControl],
					onBeginEdit,
					onUpdateValue,
					onEndEdit,
				})
			)
		);

		const trigger = container.querySelector(
			'button[data-slot="color-picker-trigger"][aria-label="tint"]'
		) as HTMLButtonElement;
		expect(trigger).not.toBeNull();
		expect(trigger.textContent).toContain('#00FFAA');

		// Open popover -> begins edit
		act(() => {
			trigger.click();
		});
		expect(callOrder).toEqual(['begin']);

		const hexInput = document.body.querySelector('input[aria-label="tint hex value"]') as HTMLInputElement;
		expect(hexInput).not.toBeNull();

		// Typing invalid hex shows alert on blur and disables Apply
		act(() => {
			setNativeInputValue(hexInput, '#zzzz');
			hexInput.dispatchEvent(new Event('input', { bubbles: true }));
		});
		act(() => {
			hexInput.dispatchEvent(new FocusEvent('focusout', { bubbles: true }));
		});
		expect(document.body.querySelector('[role="alert"]')?.textContent).toContain('use #rgb or #rrggbb');

		// Typing valid hex triggers live preview
		act(() => {
			setNativeInputValue(hexInput, '#ff3366');
			hexInput.dispatchEvent(new Event('input', { bubbles: true }));
		});
		expect(callOrder).toEqual(['begin', 'update:js:tint:#ff3366:drag']);

		// Clicking apply commits and ends edit
		const applyButton = Array.from(document.body.querySelectorAll('button')).find(
			(btn) => btn.textContent?.trim() === 'apply'
		) as HTMLButtonElement;
		expect(applyButton).not.toBeNull();
		act(() => {
			applyButton.click();
		});
		expect(callOrder).toEqual(['begin', 'update:js:tint:#ff3366:drag', 'update:js:tint:#ff3366:commit', 'end']);

		// Re-open, preview, then cancel -> reverts to initial color
		callOrder.length = 0;
		act(() => {
			trigger.click();
		});
		const hexInput2 = document.body.querySelector('input[aria-label="tint hex value"]') as HTMLInputElement;
		act(() => {
			setNativeInputValue(hexInput2, '#112233');
			hexInput2.dispatchEvent(new Event('input', { bubbles: true }));
		});
		const cancelButton = Array.from(document.body.querySelectorAll('button')).find(
			(btn) => btn.textContent?.trim() === 'cancel'
		) as HTMLButtonElement;
		act(() => {
			cancelButton.click();
		});
		expect(callOrder).toEqual(['begin', 'update:js:tint:#112233:drag', 'update:js:tint:#00ffaa:commit', 'end']);
	});

	it('supports dragging via the move handle, keyboard movement, and docking reset', () => {
		const onPositionChange = vi.fn();
		const { container } = mount(
			createElement(
				CodeControlsPanel,
				makePanelProps({
					draggable: true,
					position: { x: 400, y: 120 },
					onPositionChange,
				})
			)
		);

		const panel = container.querySelector('#code-controls-panel') as HTMLElement;
		vi.spyOn(panel, 'getBoundingClientRect').mockReturnValue({
			left: 400,
			top: 120,
			width: 280,
			height: 440,
			right: 680,
			bottom: 560,
			x: 400,
			y: 120,
			toJSON: () => ({}),
		});

		const moveHandle = container.querySelector('button[data-controls-drag-handle]') as HTMLButtonElement;
		expect(moveHandle).not.toBeNull();

		// Keyboard ArrowRight + Shift moves 48px
		act(() => {
			moveHandle.dispatchEvent(
				new KeyboardEvent('keydown', { key: 'ArrowRight', shiftKey: true, bubbles: true })
			);
		});
		expect(onPositionChange).toHaveBeenLastCalledWith({ x: 448, y: 120 });

		// Home resets dock position to null
		act(() => {
			moveHandle.dispatchEvent(new KeyboardEvent('keydown', { key: 'Home', bubbles: true }));
		});
		expect(onPositionChange).toHaveBeenLastCalledWith(null);

		// Explicit dock button also resets to null
		onPositionChange.mockClear();
		const dockButton = container.querySelector('button[aria-label="Dock controls panel"]') as HTMLButtonElement;
		expect(dockButton).not.toBeNull();
		act(() => {
			dockButton.click();
		});
		expect(onPositionChange).toHaveBeenCalledWith(null);
	});

	it('supports slider inline numeric edit (Enter clamp/snap, Escape cancel, blur commit, IME ignored)', () => {
		const callOrder: string[] = [];
		const onBeginEdit = vi.fn(() => callOrder.push('begin'));
		const onUpdateValue = vi.fn((id, value, phase) => callOrder.push(`update:${id}:${String(value)}:${phase}`));
		const onEndEdit = vi.fn(() => callOrder.push('end'));

		const slider = makeSlider({ min: 0, max: 5, step: 0.5, value: 1.5, rawText: '1.5', commitMode: 'release' });
		const { container } = mount(
			createElement(
				CodeControlsPanel,
				makePanelProps({
					controls: [slider],
					onBeginEdit,
					onUpdateValue,
					onEndEdit,
				})
			)
		);

		const row = container.querySelector('[data-control-id="js:speed"]') as HTMLElement;
		expect(row.querySelector('[title="applies on release"]')?.textContent).toBe('rel');

		const openInlineEditor = (): HTMLInputElement => {
			const readout = row.querySelector('button[title="double-click to edit"]') as HTMLButtonElement;
			act(() => {
				readout.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
			});
			const input = row.querySelector('input[type="text"][aria-label="speed value"]') as HTMLInputElement;
			expect(input).not.toBeNull();
			expect(input.getAttribute('inputmode')).toBe('decimal');
			expect(document.activeElement).toBe(input);
			return input;
		};

		// Valid Enter commit with snapping
		let input = openInlineEditor();
		act(() => {
			setNativeInputValue(input, '2.3');
			input.dispatchEvent(new Event('input', { bubbles: true }));
		});
		act(() => {
			input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
		});
		expect(callOrder).toEqual(['begin', 'update:js:speed:2.5:commit', 'end']);

		// Enter clamp above max
		callOrder.length = 0;
		input = openInlineEditor();
		act(() => {
			setNativeInputValue(input, '99');
			input.dispatchEvent(new Event('input', { bubbles: true }));
		});
		act(() => {
			input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
		});
		expect(callOrder).toEqual(['begin', 'update:js:speed:5:commit', 'end']);

		// IME composing Enter ignored
		callOrder.length = 0;
		input = openInlineEditor();
		act(() => {
			setNativeInputValue(input, '3');
			input.dispatchEvent(new Event('input', { bubbles: true }));
		});
		act(() => {
			input.dispatchEvent(
				new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true, isComposing: true })
			);
		});
		expect(callOrder).toEqual([]);
		expect(row.querySelector('input[type="text"][aria-label="speed value"]')).not.toBeNull();

		// Escape cancels without editing
		act(() => {
			input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
		});
		expect(callOrder).toEqual([]);
		expect(row.querySelector('input[type="text"][aria-label="speed value"]')).toBeNull();

		// Blur commits valid finite number
		input = openInlineEditor();
		act(() => {
			setNativeInputValue(input, '1.2');
			input.dispatchEvent(new Event('input', { bubbles: true }));
		});
		act(() => {
			input.dispatchEvent(new FocusEvent('focusout', { bubbles: true }));
		});
		expect(callOrder).toEqual(['begin', 'update:js:speed:1:commit', 'end']);

		// Blur with invalid text cancels without editing
		callOrder.length = 0;
		input = openInlineEditor();
		act(() => {
			setNativeInputValue(input, 'nope');
			input.dispatchEvent(new Event('input', { bubbles: true }));
		});
		act(() => {
			input.dispatchEvent(new FocusEvent('focusout', { bubbles: true }));
		});
		expect(callOrder).toEqual([]);
	});

	it('wires reset controls, reset all, close, focus, and hover callbacks', () => {
		const onResetControl = vi.fn();
		const onResetAll = vi.fn();
		const onClose = vi.fn();
		const onFocusControl = vi.fn();
		const onHoverControl = vi.fn();

		const slider = makeSlider({ value: 2, rawText: '2' });
		const toggle = makeToggle({ value: false, rawText: 'false' });

		const unmodified = mount(
			createElement(
				CodeControlsPanel,
				makePanelProps({
					controls: [slider, toggle],
					initialRaw: { 'js:speed': '2', 'js:invert': 'false' },
					onResetControl,
					onResetAll,
					onClose,
					onFocusControl,
					onHoverControl,
				})
			)
		);

		const unmodifiedResetAll = unmodified.container.querySelector(
			'button[aria-label="Reset all controls"]'
		) as HTMLButtonElement;
		expect(unmodifiedResetAll.disabled).toBe(true);
		expect(unmodified.container.querySelector('button[aria-label="Reset speed"]')).toBeNull();

		const modified = mount(
			createElement(
				CodeControlsPanel,
				makePanelProps({
					controls: [slider, toggle],
					initialRaw: { 'js:speed': '1.5', 'js:invert': 'false' },
					onResetControl,
					onResetAll,
					onClose,
					onFocusControl,
					onHoverControl,
				})
			)
		);

		const resetAll = modified.container.querySelector(
			'button[aria-label="Reset all controls"]'
		) as HTMLButtonElement;
		expect(resetAll.disabled).toBe(false);
		act(() => {
			resetAll.dispatchEvent(new MouseEvent('click', { bubbles: true }));
		});
		expect(onResetAll).toHaveBeenCalledTimes(1);

		const resetSpeed = modified.container.querySelector('button[aria-label="Reset speed"]') as HTMLButtonElement;
		expect(resetSpeed).not.toBeNull();
		expect(modified.container.querySelector('button[aria-label="Reset invert"]')).toBeNull();
		act(() => {
			resetSpeed.dispatchEvent(new MouseEvent('click', { bubbles: true }));
		});
		expect(onResetControl).toHaveBeenCalledWith('js:speed');

		const closeBtn = modified.container.querySelector(
			'button[aria-label="Collapse controls panel"]'
		) as HTMLButtonElement;
		act(() => {
			closeBtn.dispatchEvent(new MouseEvent('click', { bubbles: true }));
		});
		expect(onClose).toHaveBeenCalledTimes(1);

		const sliderRow = modified.container.querySelector('[data-control-id="js:speed"]') as HTMLElement;
		const labelButton = sliderRow.querySelector('button') as HTMLButtonElement;
		act(() => {
			labelButton.dispatchEvent(new MouseEvent('click', { bubbles: true }));
		});
		expect(onFocusControl).toHaveBeenCalledWith('js:speed');

		act(() => {
			sliderRow.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }));
		});
		expect(onHoverControl).toHaveBeenCalledWith('js:speed');
		act(() => {
			sliderRow.dispatchEvent(new MouseEvent('mouseout', { bubbles: true }));
		});
		expect(onHoverControl).toHaveBeenCalledWith(null);
	});

	it('disables controls and renders appropriate footer for readOnly and !autoExecute', () => {
		const controls: CodeControl[] = [
			makeSlider({ value: 2, rawText: '2' }),
			makeToggle(),
			makeSelect(),
			makeSelect({ id: 'js:drop', name: 'drop', label: 'drop', options: ['a', 'b', 'c', 'd', 'e'], value: 'a' }),
			makeColor(),
		];
		const readOnlyView = mount(
			createElement(
				CodeControlsPanel,
				makePanelProps({
					controls,
					initialRaw: { 'js:speed': '1.5' },
					readOnly: true,
					autoExecute: false,
				})
			)
		);

		expect(readOnlyView.container.textContent).toContain('read-only sketch');
		expect(readOnlyView.container.textContent).not.toContain('auto-execute off');
		expect(
			(readOnlyView.container.querySelector('button[aria-label="Reset all controls"]') as HTMLButtonElement)
				.disabled
		).toBe(true);
		expect(readOnlyView.container.querySelector('button[aria-label="Reset speed"]')).toBeNull();
		expect(
			(readOnlyView.container.querySelector('button[role="switch"][aria-label="invert"]') as HTMLButtonElement)
				.disabled
		).toBe(true);
		expect(
			(
				readOnlyView.container.querySelector(
					'button[data-slot="color-picker-trigger"][aria-label="tint"]'
				) as HTMLButtonElement
			).disabled
		).toBe(true);
		expect(
			(readOnlyView.container.querySelector('button[role="combobox"][aria-label="drop"]') as HTMLButtonElement)
				.disabled
		).toBe(true);
		const radios = Array.from(
			readOnlyView.container.querySelectorAll('button[role="radio"]')
		) as HTMLButtonElement[];
		expect(radios.every((radio) => radio.disabled)).toBe(true);
		const sliderThumb = readOnlyView.container.querySelector('[role="slider"][aria-label="speed"]');
		expect(sliderThumb).not.toBeNull();
		expect(sliderThumb?.getAttribute('data-disabled')).toBe('');

		const manualExecView = mount(
			createElement(
				CodeControlsPanel,
				makePanelProps({
					readOnly: false,
					autoExecute: false,
				})
			)
		);
		expect(manualExecView.container.textContent).toContain('auto-execute off — Ctrl+Enter to run');

		const normalView = mount(
			createElement(CodeControlsPanel, makePanelProps({ readOnly: false, autoExecute: true }))
		);
		expect(normalView.container.textContent).not.toContain('read-only sketch');
		expect(normalView.container.textContent).not.toContain('auto-execute off');
	});

	it('keeps the slider row DOM node mounted when value and offsets change', () => {
		const initial = makeSlider({ value: 1.5, rawText: '1.5', lineNumber: 2, valueRange: { start: 10, end: 13 } });
		const { container, root } = mount(createElement(CodeControlsPanel, makePanelProps({ controls: [initial] })));
		const rowBefore = container.querySelector('[data-control-id="js:speed"]');
		expect(rowBefore).not.toBeNull();

		const updated = makeSlider({ value: 3.5, rawText: '3.5', lineNumber: 8, valueRange: { start: 120, end: 123 } });
		act(() => {
			root.render(createElement(CodeControlsPanel, makePanelProps({ controls: [updated] })));
		});
		const rowAfter = container.querySelector('[data-control-id="js:speed"]');
		expect(rowAfter).toBe(rowBefore);
		expect(rowAfter?.textContent).toContain('3.5');
	});
});

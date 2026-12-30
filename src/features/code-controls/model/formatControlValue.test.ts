import { describe, expect, it } from 'vitest';
import { formatControlValue } from './formatControlValue';
import type { ColorControl, SelectControl, SliderControl, ToggleControl } from '../types';

function makeSlider(overrides: Partial<SliderControl>): SliderControl {
	return {
		id: 'js:0:val:0',
		kind: 'slider',
		language: 'javascript',
		name: 'val',
		label: 'val',
		commitMode: 'live',
		valueRange: { start: 0, end: 1 },
		directiveRange: { start: 2, end: 14 },
		lineNumber: 1,
		rawText: '1',
		value: 1,
		min: 0,
		max: 10,
		step: 1,
		numericKind: 'integer',
		...overrides,
	};
}

function makeToggle(overrides: Partial<ToggleControl> = {}): ToggleControl {
	return {
		id: 'js:0:flag:0',
		kind: 'toggle',
		language: 'javascript',
		name: 'flag',
		label: 'flag',
		commitMode: 'live',
		valueRange: { start: 0, end: 5 },
		directiveRange: { start: 7, end: 14 },
		lineNumber: 1,
		rawText: 'false',
		value: false,
		...overrides,
	};
}

function makeSelect(overrides: Partial<SelectControl>): SelectControl {
	return {
		id: 'js:0:mode:0',
		kind: 'select',
		language: 'javascript',
		name: 'mode',
		label: 'mode',
		commitMode: 'live',
		valueRange: { start: 0, end: 1 },
		directiveRange: { start: 3, end: 15 },
		lineNumber: 1,
		rawText: 'a',
		value: 'a',
		options: ['a', 'b'],
		valueType: 'string',
		...overrides,
	};
}

function makeColor(overrides: Partial<ColorControl> = {}): ColorControl {
	return {
		id: 'js:0:color:0',
		kind: 'color',
		language: 'javascript',
		name: 'color',
		label: 'color',
		commitMode: 'live',
		valueRange: { start: 1, end: 5 },
		directiveRange: { start: 8, end: 14 },
		lineNumber: 1,
		rawText: '#f0a',
		value: '#ff00aa',
		uppercase: false,
		quote: "'",
		...overrides,
	};
}

describe('formatControlValue', () => {
	it('formats JS float sliders with step precision, clamping, -0 normalization, and trailing zero stripping', () => {
		const ctrl = makeSlider({ numericKind: 'float', min: -1, max: 2, step: 0.01, rawText: '0.5' });

		expect(formatControlValue(ctrl, 1.5)).toBe('1.5');
		expect(formatControlValue(ctrl, 2.0)).toBe('2');
		expect(formatControlValue(ctrl, 5)).toBe('2');
		expect(formatControlValue(ctrl, -5)).toBe('-1');
		expect(formatControlValue(ctrl, -0.0001)).toBe('0');

		const fine = makeSlider({ numericKind: 'float', min: 0, max: 1, step: 0.0025, rawText: '0.1' });
		expect(formatControlValue(fine, 0.12345)).toBe('0.1235');

		const sci = makeSlider({ numericKind: 'float', min: 0, max: 1, step: 1e-5, rawText: '1e-5' });
		expect(formatControlValue(sci, 0.000034)).toBe('0.00003');

		const tinySci = makeSlider({ numericKind: 'float', min: 0, max: 1, step: 1e-7, rawText: '1e-7' });
		expect(formatControlValue(tinySci, 3e-7)).toBe('0.0000003');
	});

	it('formats GLSL float sliders with required decimal point and preserved f/F suffix', () => {
		expect(
			formatControlValue(
				makeSlider({ language: 'glsl', numericKind: 'float', min: 0, max: 5, step: 0.1, rawText: '1.0' }),
				2
			)
		).toBe('2.0');
		expect(
			formatControlValue(
				makeSlider({ language: 'glsl', numericKind: 'float', min: 0, max: 5, step: 0.1, rawText: '1.0f' }),
				2
			)
		).toBe('2.0f');
		expect(
			formatControlValue(
				makeSlider({ language: 'glsl', numericKind: 'float', min: 0, max: 5, step: 0.25, rawText: '1.5F' }),
				1.5
			)
		).toBe('1.5F');
		expect(
			formatControlValue(
				makeSlider({ language: 'glsl', numericKind: 'float', min: -1, max: 1, step: 0.01, rawText: '-0.5f' }),
				-0.0001
			)
		).toBe('0.0f');
	});

	it('formats integer and GLSL unsignedInteger sliders', () => {
		const jsInt = makeSlider({ min: -10, max: 10, step: 1, numericKind: 'integer' });
		expect(formatControlValue(jsInt, 3.6)).toBe('4');
		expect(formatControlValue(jsInt, -0.4)).toBe('0');
		expect(formatControlValue(jsInt, 99)).toBe('10');

		const glslUintLower = makeSlider({
			language: 'glsl',
			numericKind: 'unsignedInteger',
			min: 0,
			max: 10,
			rawText: '4u',
		});
		expect(formatControlValue(glslUintLower, -3)).toBe('0u');
		expect(formatControlValue(glslUintLower, 7.2)).toBe('7u');

		const glslUintUpper = makeSlider({
			language: 'glsl',
			numericKind: 'unsignedInteger',
			min: 0,
			max: 10,
			rawText: '4U',
		});
		expect(formatControlValue(glslUintUpper, 5.8)).toBe('6U');
	});

	it('formats toggle controls', () => {
		const toggle = makeToggle();
		expect(formatControlValue(toggle, true)).toBe('true');
		expect(formatControlValue(toggle, false)).toBe('false');
	});

	it('formats string and numeric select controls with quote escaping and GLSL suffixes', () => {
		const singleQuoted = makeSelect({ valueType: 'string', quote: "'" });
		expect(formatControlValue(singleQuoted, "it's a\\b")).toBe("it\\'s a\\\\b");

		const doubleQuoted = makeSelect({ valueType: 'string', quote: '"' });
		expect(formatControlValue(doubleQuoted, 'say "hi" \\ bye')).toBe('say \\"hi\\" \\\\ bye');

		const glslUint = makeSelect({
			language: 'glsl',
			valueType: 'number',
			numericKind: 'unsignedInteger',
			rawText: '2U',
			value: 2,
			options: [0, 2, 4],
		});
		expect(formatControlValue(glslUint, -1)).toBe('0U');
		expect(formatControlValue(glslUint, 4)).toBe('4U');

		const glslFloat = makeSelect({
			language: 'glsl',
			valueType: 'number',
			numericKind: 'float',
			rawText: '1.0f',
			value: 1,
			options: [1, 2],
		});
		expect(formatControlValue(glslFloat, 2)).toBe('2.0f');
		expect(formatControlValue(glslFloat, -0)).toBe('0.0f');

		const jsFloat = makeSelect({
			language: 'javascript',
			valueType: 'number',
			numericKind: 'float',
			rawText: '1.5',
			value: 1.5,
			options: [0.5, 1.5, 2],
		});
		expect(formatControlValue(jsFloat, 2.0)).toBe('2');
		expect(formatControlValue(jsFloat, -0)).toBe('0');
	});

	it('formats color controls by expanding 3-digit hex and preserving casing without quotes', () => {
		expect(formatControlValue(makeColor({ uppercase: false }), '#f0a')).toBe('#ff00aa');
		expect(formatControlValue(makeColor({ uppercase: true }), '#f0a')).toBe('#FF00AA');
		expect(formatControlValue(makeColor({ uppercase: true }), '#12abef')).toBe('#12ABEF');
		expect(formatControlValue(makeColor({ uppercase: false }), '#12ABEF')).toBe('#12abef');
		expect(formatControlValue(makeColor({ uppercase: false, value: '#00aa55' }), 'invalid')).toBe('#00aa55');
	});
});

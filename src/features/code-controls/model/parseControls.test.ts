import { describe, expect, it } from 'vitest';
import { parseControls } from './parseControls';
import type { ColorControl, SelectControl, SliderControl, ToggleControl } from '../types';

function assertValueRangeInvariant(code: string, controls: ReturnType<typeof parseControls>['controls']) {
	for (const control of controls) {
		expect(code.slice(control.valueRange.start, control.valueRange.end)).toBe(control.rawText);
	}
}

describe('parseControls', () => {
	it('parses all four JavaScript control kinds and preserves valueRange/directiveRange invariants', () => {
		const code = [
			'const speed = 1.5; // @slider 0..5 step=0.25 label="Wave Speed" group=\'Motion\' commit=release',
			'const invert = false; // @toggle',
			"const mode = 'wave'; // @select \"wave\", 'dots', grid",
			'const accent = "#f0a"; // @color',
		].join('\n');

		const result = parseControls(code);

		expect(result.syntaxError).toBe(false);
		expect(result.diagnostics).toEqual([]);
		expect(result.controls).toHaveLength(4);
		assertValueRangeInvariant(code, result.controls);

		for (const control of result.controls) {
			expect(code.slice(control.directiveRange.start, control.directiveRange.end)).toMatch(
				/^@(slider|toggle|select|color)/
			);
		}

		const [slider, toggle, select, color] = result.controls as [
			SliderControl,
			ToggleControl,
			SelectControl,
			ColorControl,
		];

		expect(slider).toMatchObject({
			id: 'js:0:speed:0',
			kind: 'slider',
			language: 'javascript',
			name: 'speed',
			label: 'Wave Speed',
			group: 'Motion',
			commitMode: 'release',
			value: 1.5,
			min: 0,
			max: 5,
			step: 0.25,
			numericKind: 'float',
			lineNumber: 1,
			rawText: '1.5',
		});

		expect(toggle).toMatchObject({
			id: 'js:0:invert:0',
			kind: 'toggle',
			language: 'javascript',
			name: 'invert',
			label: 'invert',
			commitMode: 'live',
			value: false,
			lineNumber: 2,
			rawText: 'false',
		});
		expect(toggle.group).toBeUndefined();

		expect(select).toMatchObject({
			id: 'js:0:mode:0',
			kind: 'select',
			language: 'javascript',
			name: 'mode',
			value: 'wave',
			options: ['wave', 'dots', 'grid'],
			valueType: 'string',
			quote: "'",
			lineNumber: 3,
			rawText: 'wave',
		});

		expect(color).toMatchObject({
			id: 'js:0:accent:0',
			kind: 'color',
			language: 'javascript',
			name: 'accent',
			value: '#ff00aa',
			uppercase: false,
			quote: '"',
			lineNumber: 4,
			rawText: '#f0a',
		});
		expect(code.slice(color.directiveRange.start, color.directiveRange.end)).toBe('@color');
	});

	it('parses uppercase and mixed-case hex colors properly', () => {
		const code = [
			"const upper = '#F0A'; // @color",
			"const upper6 = '#1A2B3C'; // @color",
			"const mixed = '#AbCdEf'; // @color",
			"const digits = '#123456'; // @color",
		].join('\n');

		const result = parseControls(code);

		expect(result.diagnostics).toEqual([]);
		assertValueRangeInvariant(code, result.controls);
		const colors = result.controls as ColorControl[];
		expect(colors.map((c) => [c.value, c.uppercase])).toEqual([
			['#ff00aa', true],
			['#1a2b3c', true],
			['#abcdef', false],
			['#123456', false],
		]);
	});

	it('parses JS AssignmentExpression, static MemberExpression, Property, and unary negatives', () => {
		const code = [
			'let count = 0;',
			'count = -4; // @slider -10..10',
			'params.gain = 1e-3; // @slider 1e-3..1',
			'const cfg = {',
			"	'tilt': -2.5, // @slider -5..5",
			'	choice: 2, // @select -1, 0, 2, 4',
			'};',
		].join('\n');

		const result = parseControls(code);

		expect(result.diagnostics).toEqual([]);
		assertValueRangeInvariant(code, result.controls);
		expect(result.controls.map((c) => [c.id, c.name, c.rawText])).toEqual([
			['js:0:count:0', 'count', '-4'],
			['js:0:params.gain:0', 'params.gain', '1e-3'],
			['js:0:tilt:0', 'tilt', '-2.5'],
			['js:0:choice:0', 'choice', '2'],
		]);

		const [count, gain, tilt, choice] = result.controls as [
			SliderControl,
			SliderControl,
			SliderControl,
			SelectControl,
		];
		expect(count.numericKind).toBe('integer');
		expect(count.step).toBe(1);
		expect(gain.numericKind).toBe('float');
		expect(gain.value).toBe(0.001);
		expect(gain.step).toBe(0.01);
		expect(tilt.value).toBe(-2.5);
		expect(choice.valueType).toBe('number');
		expect(choice.options).toEqual([-1, 0, 2, 4]);
		expect(choice.numericKind).toBe('integer');
	});

	it('handles default step and numericKind rules for JS sliders', () => {
		const code = [
			'const INT = 1; // @slider 0..5',
			'const INT_DEC_STEP = 1; // @slider 0..5 step=0.1',
			'const FLOAT_DOT_ZERO = 1.0; // @slider 0..5',
			'const SCI = 1e2; // @slider 0..200',
			'const SMALL = 0.0000002; // @slider 0..0.0000005',
		].join('\n');

		const result = parseControls(code);

		expect(result.diagnostics).toEqual([]);
		assertValueRangeInvariant(code, result.controls);
		const [intCtrl, intDecStep, floatDotZero, sci, small] = result.controls as SliderControl[];

		expect(intCtrl.step).toBe(1);
		expect(intCtrl.numericKind).toBe('integer');

		expect(intDecStep.step).toBe(0.1);
		expect(intDecStep.numericKind).toBe('float');

		expect(floatDotZero.step).toBe(0.05);
		expect(floatDotZero.numericKind).toBe('float');

		expect(sci.step).toBe(2);
		expect(sci.numericKind).toBe('float');

		expect(small.step).toBe(5e-7);
		expect(small.numericKind).toBe('float');
	});

	it('falls back to ES module parsing when script parse fails', () => {
		const code = ["import { x } from './x';", 'export const rate = 2; // @slider 0..10'].join('\n');

		const result = parseControls(code);

		expect(result.syntaxError).toBe(false);
		expect(result.diagnostics).toEqual([]);
		expect(result.controls).toHaveLength(1);
		expect(result.controls[0]).toMatchObject({
			id: 'js:0:rate:0',
			name: 'rate',
			lineNumber: 2,
			rawText: '2',
		});
		assertValueRangeInvariant(code, result.controls);
	});

	it('returns syntaxError: true when both script and module parses fail', () => {
		const result = parseControls('const broken = ; // @slider 0..1');

		expect(result).toEqual({
			controls: [],
			diagnostics: [],
			syntaxError: true,
		});
	});

	it('parses GLSL controls (int, uint, float, unary negative, bool, suffixes, select, assignments)', () => {
		const code = [
			'const gain = 1; // @slider 0..4',
			'const frag = `#version 300 es',
			'precision highp float;',
			'/* // @slider 0..1 inside block comment must be ignored */',
			'const float u_feedShift = 1.5f; // @slider 0..5 step=0.25',
			'const float NEG = -2.0F; // @slider -5..5',
			'int COUNT = -3; // @slider -10..10',
			'uint SEED = 4u; // @slider 0..10',
			'uint MODE = 2U; // @select 0, 2, 4 label="Shader Mode"',
			'bool INVERT = false; // @toggle',
			'void main() {',
			'	COUNT = 2 ; // @slider -5..5',
			'}',
			'`;',
		].join('\n');

		const result = parseControls(code);

		expect(result.syntaxError).toBe(false);
		expect(result.diagnostics).toEqual([]);
		assertValueRangeInvariant(code, result.controls);

		expect(result.controls.map((c) => [c.id, c.language, c.rawText, c.label])).toEqual([
			['js:0:gain:0', 'javascript', '1', 'gain'],
			['glsl:0:u_feedShift:0', 'glsl', '1.5f', 'feed shift'],
			['glsl:0:NEG:0', 'glsl', '-2.0F', 'neg'],
			['glsl:0:COUNT:0', 'glsl', '-3', 'count'],
			['glsl:0:SEED:0', 'glsl', '4u', 'seed'],
			['glsl:0:MODE:0', 'glsl', '2U', 'Shader Mode'],
			['glsl:0:INVERT:0', 'glsl', 'false', 'invert'],
			['glsl:0:COUNT:1', 'glsl', '2', 'count'],
		]);

		const feed = result.controls[1] as SliderControl;
		expect(feed.numericKind).toBe('float');
		expect(code.slice(feed.directiveRange.start, feed.directiveRange.end)).toBe('@slider 0..5 step=0.25');

		const seed = result.controls[4] as SliderControl;
		expect(seed.numericKind).toBe('unsignedInteger');
		expect(seed.step).toBe(1);

		const mode = result.controls[5] as SelectControl;
		expect(mode.numericKind).toBe('unsignedInteger');
		expect(mode.options).toEqual([0, 2, 4]);

		const invert = result.controls[6] as ToggleControl;
		expect(invert.value).toBe(false);
	});

	it('isolates multiple GLSL templates with deterministic container indices and handles invalid GLSL', () => {
		const code = [
			'const jsVal = 1; // @slider 0..5',
			'const badShader = `#version 300 es',
			'const float X = ; // @slider 0..1',
			'`;',
			'const goodShader = `#version 300 es',
			'const float Y = 2.0; // @slider 0..5',
			'`;',
		].join('\n');

		const result = parseControls(code);

		expect(result.syntaxError).toBe(false);
		expect(result.diagnostics).toHaveLength(1);
		expect(result.diagnostics[0].message).toContain('Failed to parse GLSL shader');
		expect(result.controls.map((c) => c.id)).toEqual(['js:0:jsVal:0', 'glsl:1:Y:0']);
		assertValueRangeInvariant(code, result.controls);
	});

	it('handles same-line priority, multi-declarator lines, and preceding-line attachment rules', () => {
		const code = [
			'// @slider 0..10 label="Alpha"',
			'const a = 3;',
			'const x = 1, y = 2; // @slider 0..5',
			'// @slider 0..10',
			'const p = 1, q = 2;',
			'// @slider 0..10',
			'const winner = 4; // @slider 0..20',
			'foo(); // @slider 0..10',
			'const afterNonBindable = 5;',
		].join('\n');

		const result = parseControls(code);

		assertValueRangeInvariant(code, result.controls);
		expect(result.controls.map((c) => [c.id, c.label, (c as SliderControl).max, c.rawText])).toEqual([
			['js:0:a:0', 'Alpha', 10, '3'],
			['js:0:y:0', 'y', 5, '2'],
			['js:0:winner:0', 'winner', 20, '4'],
		]);

		expect(result.diagnostics).toHaveLength(3);
		expect(result.diagnostics.map((d) => d.lineNumber)).toEqual([4, 6, 8]);
	});

	it('ignores prose comments, block comments, and unrelated annotations', () => {
		const code = [
			'// note: see @slider docs for details',
			'/* @slider 0..10 */',
			'// @ts-ignore',
			'// @param speed number',
			'const speed = 1; // trailing @slider mention',
			'const ok = 2; // @slider 0..5',
		].join('\n');

		const result = parseControls(code);

		expect(result.diagnostics).toEqual([]);
		expect(result.controls).toHaveLength(1);
		expect(result.controls[0].name).toBe('ok');
	});

	it('emits diagnostics for malformed directives, invalid modifiers, and mismatched target types', () => {
		const code = [
			'const a = 1; // @slider 10..2',
			'const b = 1; // @slider 0..10 step=0',
			'const c = 1; // @slider 0..10 commit=blur',
			'const d = 1; // @slider 0..10 label=""',
			'const e = 1; // @slider 0..10 group="   "',
			'const f = 1; // @slider 0..10 label="unclosed',
			'const g = true; // @slider 0..10',
			'const h = 1; // @toggle',
			"const i = 'only'; // @select 'only'",
			"const j = 'a'; // @select 'a', '', 'b'",
			"const j2 = 'a'; // @select 'a', , 'b'",
			"const k = 'a'; // @select 'a', 'a'",
			"const l = 'a'; // @select 'a', 'a', 'b'",
			'const m = 1; // @color',
			'const n = "#1234"; // @color',
			'const o = 1; // @slider 0..10 unknown=1',
			'// @slider 0..10',
			'const frag = `#version 300 es',
			'uint U1 = 1u; // @slider -1..5',
			'uint U2 = 1u; // @slider 0..5 step=0.5',
			'int I1 = 1; // @slider 0..5 step=0.5',
			'float F1 = 1.0; // @color',
			'float F2 = 1.0; // @select 1, 2',
			'`;',
		].join('\n');

		const result = parseControls(code);

		expect(result.controls).toEqual([]);
		expect(result.diagnostics.length).toBeGreaterThanOrEqual(22);
		const messages = result.diagnostics.map((d) => d.message);
		expect(messages).toContain('@color requires a JavaScript hex string literal');
		expect(messages).toContain('GLSL unsigned integer @slider requires min >= 0');
		expect(messages).toContain('GLSL unsignedInteger @slider requires an integer step');
		expect(messages).toContain('GLSL integer @slider requires an integer step');
		expect(messages).toContain('GLSL @select requires an int or uint literal target');
	});

	it('emits warning diagnostics for step or unknown modifiers on @toggle, @select, and @color while keeping controls', () => {
		const code = [
			'const flag = true; // @toggle step=1 foo=bar',
			"const mode = 'a'; // @select 'a', 'b' step=2 baz=qux",
			"const tint = '#00ff00'; // @color step=1 extra=yes",
		].join('\n');

		const result = parseControls(code);

		expect(result.controls).toHaveLength(3);
		expect(result.diagnostics).toHaveLength(6);
		assertValueRangeInvariant(code, result.controls);
	});

	it('preserves out-of-list @select values and handles escaped quotes in options and target', () => {
		const code = [
			"const mode = 'custom'; // @select 'a', 'b', 'c'",
			"const quoteOpt = 'it\\'s'; // @select 'it\\'s', \"say \\\"hi\\\"\" label='Pick \"one\"'",
			"const withEq = 'a = b'; // @select 'a = b', 'label=x' group=Test",
			"const glyph = ' '; // @select ' ', '#', '@'",
		].join('\n');

		const result = parseControls(code);

		expect(result.diagnostics).toEqual([]);
		assertValueRangeInvariant(code, result.controls);
		const [mode, quoteOpt, withEq, glyph] = result.controls as SelectControl[];

		expect(mode.value).toBe('custom');
		expect(mode.options).toEqual(['a', 'b', 'c']);

		expect(quoteOpt.value).toBe("it's");
		expect(quoteOpt.rawText).toBe("it\\'s");
		expect(quoteOpt.options).toEqual(["it's", 'say "hi"']);
		expect(quoteOpt.label).toBe('Pick "one"');

		expect(withEq.options).toEqual(['a = b', 'label=x']);
		expect(withEq.group).toBe('Test');

		expect(glyph.value).toBe(' ');
		expect(glyph.options).toEqual([' ', '#', '@']);
	});

	it('humanizes variable names and keeps structural IDs stable across line insertions and value edits', () => {
		const base = [
			'const FONT_SIZE = 12; // @slider 8..32',
			'const substepsPerFrame = 4; // @slider 1..16',
			'const alpha = 1; // @slider 0..10',
			'const uValue = 2; // @slider 0..10',
			'const frag = `#version 300 es',
			'const float u_feedShift = 0.5; // @slider 0..1',
			'const float XMLHttpRatio = 0.5; // @slider 0..1',
			'`;',
		].join('\n');

		const edited = [
			'',
			'// inserted header comment',
			'const FONT_SIZE = 24; // @slider 8..32',
			'const substepsPerFrame = 8; // @slider 1..16',
			'const alpha = 9; // @slider 0..10',
			'const uValue = 7; // @slider 0..10',
			'const frag = `#version 300 es',
			'const float u_feedShift = 0.9; // @slider 0..1',
			'const float XMLHttpRatio = 0.2; // @slider 0..1',
			'`;',
		].join('\n');

		const r1 = parseControls(base);
		const r2 = parseControls(edited);

		expect(r1.controls.map((c) => c.label)).toEqual([
			'font size',
			'substeps per frame',
			'alpha',
			'u value',
			'feed shift',
			'xml http ratio',
		]);
		expect(r2.controls.map((c) => c.id)).toEqual(r1.controls.map((c) => c.id));
	});
});

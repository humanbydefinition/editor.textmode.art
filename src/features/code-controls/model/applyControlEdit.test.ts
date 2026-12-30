import { describe, expect, it } from 'vitest';
import { applyTextEdits, buildControlEdit, buildResetAllEdits, buildResetControlEdit } from './applyControlEdit';
import { parseControls } from './parseControls';

describe('applyControlEdit', () => {
	it('builds and applies single value edits across JS and GLSL controls', () => {
		const code = [
			'const speed = 1.5; // @slider 0..5 step=0.25',
			"const tint = '#f0a'; // @color",
			'const frag = `#version 300 es',
			'uint COUNT = 4u; // @slider 0..10',
			'`;',
		].join('\n');

		const { controls } = parseControls(code);
		const speed = controls[0];
		const tint = controls[1];
		const count = controls[2];

		const next1 = applyTextEdits(code, [buildControlEdit(speed, 2.5)]);
		expect(next1).toContain('const speed = 2.5;');

		const next2 = applyTextEdits(code, [
			buildControlEdit(speed, 3),
			buildControlEdit(tint, '#0aF'),
			buildControlEdit(count, 8),
		]);
		expect(next2).toBe(
			[
				'const speed = 3; // @slider 0..5 step=0.25',
				"const tint = '#00aaff'; // @color",
				'const frag = `#version 300 es',
				'uint COUNT = 8u; // @slider 0..10',
				'`;',
			].join('\n')
		);
	});

	it('builds single reset edits restoring the original rawText', () => {
		const code = 'const speed = 2.5; // @slider 0..5 step=0.25';
		const { controls } = parseControls(code);

		const edit = buildResetControlEdit(controls[0], '1.5');
		expect(applyTextEdits(code, [edit])).toBe('const speed = 1.5; // @slider 0..5 step=0.25');
	});

	it('builds reverse-ordered batch reset edits only for changed controls', () => {
		const initialCode = [
			'const a = 1; // @slider 0..10',
			'const b = 2.0; // @slider 0..10',
			"const c = '#abc'; // @color",
		].join('\n');
		const initialParsed = parseControls(initialCode);
		const initialRawMap: Record<string, string> = {};
		for (const control of initialParsed.controls) {
			initialRawMap[control.id] = control.rawText;
		}

		const modifiedCode = [
			'const a = 9; // @slider 0..10',
			'const b = 2.0; // @slider 0..10',
			"const c = '#112233'; // @color",
		].join('\n');
		const modifiedParsed = parseControls(modifiedCode);

		const edits = buildResetAllEdits(modifiedParsed.controls, initialRawMap);

		expect(edits).toHaveLength(2);
		expect(edits[0].startOffset).toBeGreaterThan(edits[1].startOffset);
		expect(applyTextEdits(modifiedCode, edits)).toBe(initialCode);
	});

	it('sorts caller-supplied edits descending so ascending input order does not corrupt offsets', () => {
		const source = 'aa bb cc';
		const result = applyTextEdits(source, [
			{ startOffset: 0, endOffset: 2, text: 'AAAA' },
			{ startOffset: 3, endOffset: 5, text: 'B' },
			{ startOffset: 6, endOffset: 8, text: 'CCCCCC' },
		]);

		expect(result).toBe('AAAA B CCCCCC');
	});
});

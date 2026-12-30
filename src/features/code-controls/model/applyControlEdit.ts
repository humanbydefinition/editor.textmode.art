import type { CodeControl, TextRangeEdit } from '../types';
import { formatControlValue } from './formatControlValue';

export function buildControlEdit(control: CodeControl, nextValue: number | boolean | string): TextRangeEdit {
	return {
		startOffset: control.valueRange.start,
		endOffset: control.valueRange.end,
		text: formatControlValue(control, nextValue),
	};
}

export function buildResetControlEdit(control: CodeControl, initialRaw: string): TextRangeEdit {
	return {
		startOffset: control.valueRange.start,
		endOffset: control.valueRange.end,
		text: initialRaw,
	};
}

export function buildResetAllEdits(
	controls: readonly CodeControl[],
	initialRawMap: Readonly<Record<string, string>>
): TextRangeEdit[] {
	const edits: TextRangeEdit[] = [];
	for (const control of controls) {
		if (!Object.hasOwn(initialRawMap, control.id)) continue;
		const initialRaw = initialRawMap[control.id];
		if (control.rawText !== initialRaw) {
			edits.push(buildResetControlEdit(control, initialRaw));
		}
	}
	return sortEditsDescending(edits);
}

export function applyTextEdits(source: string, edits: readonly TextRangeEdit[]): string {
	let result = source;
	for (const edit of sortEditsDescending(edits)) {
		result = `${result.slice(0, edit.startOffset)}${edit.text}${result.slice(edit.endOffset)}`;
	}
	return result;
}

function sortEditsDescending(edits: readonly TextRangeEdit[]): TextRangeEdit[] {
	return [...edits].sort((a, b) => b.startOffset - a.startOffset || b.endOffset - a.endOffset);
}

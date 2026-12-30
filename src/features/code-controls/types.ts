export type ControlLanguage = 'javascript' | 'glsl';

export type ControlCommitMode = 'live' | 'release';

export type ControlChangePhase = 'drag' | 'commit';

export type NumericControlKind = 'integer' | 'unsignedInteger' | 'float';

export interface TextSpan {
	start: number;
	end: number;
}

export interface TextRangeEdit {
	startOffset: number;
	endOffset: number;
	text: string;
}

export interface ControlBase {
	id: string;
	language: ControlLanguage;
	name: string;
	label: string;
	group?: string;
	commitMode: ControlCommitMode;
	valueRange: TextSpan;
	directiveRange: TextSpan;
	lineNumber: number;
	rawText: string;
}

export interface SliderControl extends ControlBase {
	kind: 'slider';
	value: number;
	min: number;
	max: number;
	step: number;
	numericKind: NumericControlKind;
}

export interface ToggleControl extends ControlBase {
	kind: 'toggle';
	value: boolean;
}

export interface SelectControl extends ControlBase {
	kind: 'select';
	value: string | number;
	options: Array<string | number>;
	valueType: 'string' | 'number';
	numericKind?: NumericControlKind;
	quote?: "'" | '"';
}

export interface ColorControl extends ControlBase {
	kind: 'color';
	value: string;
	uppercase: boolean;
	quote: "'" | '"';
}

export type CodeControl = SliderControl | ToggleControl | SelectControl | ColorControl;

export interface ControlParseDiagnostic {
	message: string;
	range: TextSpan;
	lineNumber: number;
}

export interface ControlParseResult {
	controls: CodeControl[];
	diagnostics: ControlParseDiagnostic[];
	syntaxError: boolean;
}

export type ControlDirectiveKind = 'slider' | 'toggle' | 'select' | 'color';

export interface MonacoTextModelLike {
	getLineContent(lineNumber: number): string;
}

export interface MonacoPositionLike {
	readonly lineNumber: number;
	readonly column: number;
}

export interface MonacoRangeLike {
	startLineNumber: number;
	endLineNumber: number;
	startColumn: number;
	endColumn: number;
}

export interface MonacoMarkdownStringLike {
	value: string;
}

export interface MonacoCompletionItemLike {
	label: string;
	kind: number;
	insertText: string;
	insertTextRules: number;
	detail: string;
	documentation: MonacoMarkdownStringLike;
	filterText: string;
	range: MonacoRangeLike;
}

export interface MonacoCompletionListLike {
	suggestions: MonacoCompletionItemLike[];
}

export interface MonacoHoverLike {
	range: MonacoRangeLike;
	contents: MonacoMarkdownStringLike[];
}

export interface MonacoCompletionApi {
	readonly languages: {
		readonly CompletionItemKind: {
			readonly Snippet: number;
		};
		readonly CompletionItemInsertTextRule: {
			readonly InsertAsSnippet: number;
		};
	};
}

export interface MonacoRegistrationApi extends MonacoCompletionApi {
	readonly languages: MonacoCompletionApi['languages'] & {
		registerCompletionItemProvider(
			languageSelector: string,
			provider: {
				triggerCharacters?: string[];
				provideCompletionItems(
					model: MonacoTextModelLike,
					position: MonacoPositionLike
				): MonacoCompletionListLike;
			}
		): unknown;
		registerHoverProvider(
			languageSelector: string,
			provider: {
				provideHover(model: MonacoTextModelLike, position: MonacoPositionLike): MonacoHoverLike | null;
			}
		): unknown;
	};
}

interface DirectiveMetadata {
	kind: ControlDirectiveKind;
	label: string;
	insertText: string;
	detail: string;
	completionDoc: string;
	hoverDoc: string;
}

const COMPLETION_BEFORE_CURSOR = /\/\/\s*(@[a-zA-Z]*)$/;
const DIRECTIVE_HOVER_PATTERN = /\/\/\s*(@(slider|toggle|select|color)(?=\s|$)[^\r\n]*)/;

const DIRECTIVE_SPECS: readonly DirectiveMetadata[] = [
	{
		kind: 'slider',
		label: '@slider',
		insertText: '@slider ${1:0}..${2:10} step=${3:0.1}',
		detail: 'Numeric range control',
		completionDoc:
			'Expose a numeric literal as a slider. Modifiers: `step=<n>`, `label="..."`, `group="..."`, `commit=live|release`.',
		hoverDoc: [
			'**`@slider`** — Numeric range control',
			'',
			'Syntax: `// @slider <min>..<max> [step=<n>] [label="..."] [group="..."] [commit=live|release]`',
			'',
			'Modifiers: `step` (increment), `label` (display name), `group` (section), `commit=live|release` (drag or release updates).',
		].join('\n'),
	},
	{
		kind: 'toggle',
		label: '@toggle',
		insertText: '@toggle label="${1:enabled}"',
		detail: 'Boolean switch control',
		completionDoc:
			'Expose a boolean literal as a toggle switch. Modifiers: `label="..."`, `group="..."`, `commit=live|release`.',
		hoverDoc: [
			'**`@toggle`** — Boolean switch control',
			'',
			'Syntax: `// @toggle [label="..."] [group="..."] [commit=live|release]`',
			'',
			'Modifiers: `label` (display name), `group` (section), `commit=live|release` (apply immediately or on commit).',
		].join('\n'),
	},
	{
		kind: 'select',
		label: '@select',
		insertText: '@select ${1:a}, ${2:b}, ${3:c}',
		detail: 'Option dropdown control',
		completionDoc:
			'Expose a string or numeric literal as a select list. Modifiers: `label="..."`, `group="..."`, `commit=live|release`.',
		hoverDoc: [
			'**`@select`** — Option dropdown control',
			'',
			'Syntax: `// @select <opt1>, <opt2>, ... [label="..."] [group="..."] [commit=live|release]`',
			'',
			'Modifiers: `label` (display name), `group` (section), `commit=live|release` (apply immediately or on commit).',
		].join('\n'),
	},
	{
		kind: 'color',
		label: '@color',
		insertText: '@color label="${1:color}"',
		detail: 'Hex color picker control',
		completionDoc:
			'Expose a hex color string literal as a color picker. Modifiers: `label="..."`, `group="..."`, `commit=live|release`.',
		hoverDoc: [
			'**`@color`** — Hex color picker control',
			'',
			'Syntax: `// @color [label="..."] [group="..."] [commit=live|release]`',
			'',
			'Modifiers: `label` (display name), `group` (section), `commit=live|release` (drag or release updates).',
		].join('\n'),
	},
];

const DIRECTIVE_DOCS: Record<ControlDirectiveKind, string> = {
	slider: DIRECTIVE_SPECS[0].hoverDoc,
	toggle: DIRECTIVE_SPECS[1].hoverDoc,
	select: DIRECTIVE_SPECS[2].hoverDoc,
	color: DIRECTIVE_SPECS[3].hoverDoc,
};

const registeredMonacoInstances = new WeakSet<object>();

export function getDirectiveCompletions(
	lineContent: string,
	lineNumber: number,
	column: number,
	monacoApi: MonacoCompletionApi
): MonacoCompletionListLike {
	const safeColumn = Math.max(1, column);
	const textBeforeCursor = lineContent.slice(0, safeColumn - 1);
	const match = COMPLETION_BEFORE_CURSOR.exec(textBeforeCursor);
	if (!match) {
		return { suggestions: [] };
	}

	const typedPrefix = match[1].toLowerCase();
	const matchingSpecs = DIRECTIVE_SPECS.filter((spec) => spec.label.toLowerCase().startsWith(typedPrefix));
	if (matchingSpecs.length === 0) {
		return { suggestions: [] };
	}

	const atColumn = textBeforeCursor.length - match[1].length + 1;
	const range: MonacoRangeLike = {
		startLineNumber: lineNumber,
		endLineNumber: lineNumber,
		startColumn: atColumn,
		endColumn: safeColumn,
	};

	return {
		suggestions: matchingSpecs.map((spec) => ({
			label: spec.label,
			kind: monacoApi.languages.CompletionItemKind.Snippet,
			insertText: spec.insertText,
			insertTextRules: monacoApi.languages.CompletionItemInsertTextRule.InsertAsSnippet,
			detail: spec.detail,
			documentation: { value: spec.completionDoc },
			filterText: spec.label,
			range,
		})),
	};
}

export function getDirectiveHover(lineContent: string, lineNumber: number, column: number): MonacoHoverLike | null {
	const match = DIRECTIVE_HOVER_PATTERN.exec(lineContent);
	if (!match) {
		return null;
	}

	const directiveText = match[1].trimEnd();
	const directiveStartIndex = match.index + match[0].indexOf('@');
	const startColumn = directiveStartIndex + 1;
	const endColumn = directiveStartIndex + directiveText.length + 1;

	if (column < startColumn || column > endColumn) {
		return null;
	}

	const kind = match[2] as ControlDirectiveKind;
	return {
		range: {
			startLineNumber: lineNumber,
			endLineNumber: lineNumber,
			startColumn,
			endColumn,
		},
		contents: [{ value: DIRECTIVE_DOCS[kind] }],
	};
}

export function registerMonacoControls(monacoApi: MonacoRegistrationApi): void {
	if (registeredMonacoInstances.has(monacoApi)) {
		return;
	}
	registeredMonacoInstances.add(monacoApi);

	monacoApi.languages.registerCompletionItemProvider('javascript', {
		triggerCharacters: ['@'],
		provideCompletionItems(model, position) {
			return getDirectiveCompletions(
				model.getLineContent(position.lineNumber),
				position.lineNumber,
				position.column,
				monacoApi
			);
		},
	});

	monacoApi.languages.registerHoverProvider('javascript', {
		provideHover(model, position) {
			return getDirectiveHover(model.getLineContent(position.lineNumber), position.lineNumber, position.column);
		},
	});
}

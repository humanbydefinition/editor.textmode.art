import { describe, expect, it, vi } from 'vitest';
import {
	getDirectiveCompletions,
	getDirectiveHover,
	registerMonacoControls,
	type MonacoCompletionListLike,
	type MonacoHoverLike,
	type MonacoPositionLike,
	type MonacoRegistrationApi,
	type MonacoTextModelLike,
} from './monacoControls';

function createFakeMonaco(): {
	api: MonacoRegistrationApi;
	registerCompletion: ReturnType<typeof vi.fn>;
	registerHover: ReturnType<typeof vi.fn>;
	getCompletionProvider: () => {
		triggerCharacters?: string[];
		provideCompletionItems(model: MonacoTextModelLike, position: MonacoPositionLike): MonacoCompletionListLike;
	};
	getHoverProvider: () => {
		provideHover(model: MonacoTextModelLike, position: MonacoPositionLike): MonacoHoverLike | null;
	};
} {
	const registerCompletion = vi.fn();
	const registerHover = vi.fn();

	const api: MonacoRegistrationApi = {
		languages: {
			CompletionItemKind: { Snippet: 28 },
			CompletionItemInsertTextRule: { InsertAsSnippet: 4 },
			registerCompletionItemProvider: registerCompletion,
			registerHoverProvider: registerHover,
		},
	};

	return {
		api,
		registerCompletion,
		registerHover,
		getCompletionProvider: () => registerCompletion.mock.calls[0][1],
		getHoverProvider: () => registerHover.mock.calls[0][1],
	};
}

describe('monacoControls', () => {
	describe('getDirectiveCompletions', () => {
		it('offers all four directive snippets after // @ with replacement range starting at @', () => {
			const { api } = createFakeMonaco();
			const line = 'const speed = 1; // @';
			const result = getDirectiveCompletions(line, 3, line.length + 1, api);

			expect(result.suggestions.map((item) => item.label)).toEqual(['@slider', '@toggle', '@select', '@color']);
			for (const item of result.suggestions) {
				expect(item.kind).toBe(28);
				expect(item.insertTextRules).toBe(4);
				expect(item.range).toEqual({
					startLineNumber: 3,
					endLineNumber: 3,
					startColumn: 21,
					endColumn: 22,
				});
			}
		});

		it('filters snippets case-insensitively on // @sl and never duplicates the @ prefix', () => {
			const { api } = createFakeMonaco();
			const line = '// @sl';
			const result = getDirectiveCompletions(line, 1, line.length + 1, api);

			expect(result.suggestions).toHaveLength(1);
			const slider = result.suggestions[0];
			expect(slider.label).toBe('@slider');
			expect(slider.insertText).toBe('@slider ${1:0}..${2:10} step=${3:0.1}');
			expect(slider.range).toEqual({
				startLineNumber: 1,
				endLineNumber: 1,
				startColumn: 4,
				endColumn: 7,
			});

			const replaced =
				line.slice(0, slider.range.startColumn - 1) +
				slider.insertText +
				line.slice(slider.range.endColumn - 1);
			expect(replaced.startsWith('// @slider ')).toBe(true);
			expect(replaced).not.toContain('@@');
		});

		it('triggers immediately after //@ without whitespace', () => {
			const { api } = createFakeMonaco();
			const line = '//@';
			const result = getDirectiveCompletions(line, 2, 4, api);

			expect(result.suggestions).toHaveLength(4);
			expect(result.suggestions[0].range).toEqual({
				startLineNumber: 2,
				endLineNumber: 2,
				startColumn: 3,
				endColumn: 4,
			});
		});

		it('ignores prose comments, unknown @ tags, and non-comment code', () => {
			const { api } = createFakeMonaco();

			expect(getDirectiveCompletions('// see @slider docs', 1, 20, api).suggestions).toEqual([]);
			expect(getDirectiveCompletions('// note: @', 1, 11, api).suggestions).toEqual([]);
			expect(getDirectiveCompletions('// @ts-ignore', 1, 14, api).suggestions).toEqual([]);
			expect(getDirectiveCompletions('// @ts', 1, 7, api).suggestions).toEqual([]);
			expect(getDirectiveCompletions("const x = '@';", 1, 13, api).suggestions).toEqual([]);
		});
	});

	describe('getDirectiveHover', () => {
		it('returns markdown syntax and modifier docs for all four directives', () => {
			const cases = [
				{
					line: 'const x = 1; // @slider 0..10 step=0.5',
					expected: ['@slider', 'step', 'label', 'group', 'commit=live|release'],
				},
				{
					line: 'const on = true; // @toggle label="On"',
					expected: ['@toggle', 'label', 'group', 'commit=live|release'],
				},
				{
					line: "const mode = 'a'; // @select a, b",
					expected: ['@select', 'label', 'group', 'commit=live|release'],
				},
				{ line: "const c = '#fff'; // @color", expected: ['@color', 'label', 'group', 'commit=live|release'] },
			];

			for (const testCase of cases) {
				const atColumn = testCase.line.indexOf('@') + 1;
				const hover = getDirectiveHover(testCase.line, 4, atColumn);

				expect(hover).not.toBeNull();
				expect(hover?.range.startLineNumber).toBe(4);
				expect(hover?.range.startColumn).toBe(atColumn);
				const markdown = hover?.contents[0].value ?? '';
				for (const fragment of testCase.expected) {
					expect(markdown).toContain(fragment);
				}
			}
		});

		it('returns hover when cursor is inside the directive body and null outside or on non-directives', () => {
			const line = 'const x = 1; // @slider 0..10   ';
			expect(getDirectiveHover(line, 1, line.indexOf('0..10') + 1)).not.toBeNull();
			expect(getDirectiveHover(line, 1, 3)).toBeNull();
			expect(getDirectiveHover(line, 1, line.length)).toBeNull();
			expect(getDirectiveHover('// see @slider docs', 1, 10)).toBeNull();
			expect(getDirectiveHover('// @ts-ignore', 1, 5)).toBeNull();
			expect(getDirectiveHover("const x = '@slider 0..10';", 1, 15)).toBeNull();
		});
	});

	describe('registerMonacoControls', () => {
		it('registers completion and hover providers once per Monaco instance and delegates callbacks', () => {
			const first = createFakeMonaco();
			const second = createFakeMonaco();

			registerMonacoControls(first.api);
			registerMonacoControls(first.api);
			expect(first.registerCompletion).toHaveBeenCalledTimes(1);
			expect(first.registerHover).toHaveBeenCalledTimes(1);
			expect(first.registerCompletion).toHaveBeenCalledWith(
				'javascript',
				expect.objectContaining({ triggerCharacters: ['@'] })
			);
			expect(first.registerHover).toHaveBeenCalledWith('javascript', expect.any(Object));

			registerMonacoControls(second.api);
			expect(second.registerCompletion).toHaveBeenCalledTimes(1);
			expect(second.registerHover).toHaveBeenCalledTimes(1);

			const model: MonacoTextModelLike = {
				getLineContent: () => 'const a = 1; // @to',
			};
			const completionResult = first.getCompletionProvider().provideCompletionItems(model, {
				lineNumber: 2,
				column: 20,
			});
			expect(completionResult.suggestions.map((item) => item.label)).toEqual(['@toggle']);

			const hoverModel: MonacoTextModelLike = {
				getLineContent: () => "const c = '#000'; // @color",
			};
			const hoverResult = first.getHoverProvider().provideHover(hoverModel, {
				lineNumber: 5,
				column: 24,
			});
			expect(hoverResult?.contents[0].value).toContain('@color');
		});
	});
});

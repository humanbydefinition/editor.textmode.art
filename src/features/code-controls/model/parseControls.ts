import parseGlsl from '@shaderfrog/glsl-parser/parser/index.js';
import type {
	AssignmentNode,
	BoolConstantNode,
	DeclarationNode,
	FloatConstantNode,
	IntConstantNode,
	PostfixNode,
	UintConstantNode,
	UnaryNode,
} from '@shaderfrog/glsl-parser/ast/index.js';
import {
	parse as parseJs,
	type AnyNode,
	type AssignmentExpression,
	type Identifier,
	type Literal,
	type MemberExpression,
	type Property,
	type TemplateLiteral,
	type UnaryExpression,
	type VariableDeclarator,
} from 'acorn';
import type {
	CodeControl,
	ColorControl,
	ControlCommitMode,
	ControlLanguage,
	ControlParseDiagnostic,
	ControlParseResult,
	NumericControlKind,
	SelectControl,
	SliderControl,
	TextSpan,
	ToggleControl,
} from '../types';
import { normalizeHexColor } from './formatControlValue';

const DIRECTIVE_HEADER = /^@(slider|toggle|select|color)(?=\s|$)/;
const GLSL_300_ES_HEADER = /^\s*#version\s+300\s+es\b/;
const NUMBER_PATTERN = '[+-]?(?:\\d+\\.?\\d*|\\.\\d+)(?:[eE][+-]?\\d+)?';
const STRICT_NUMBER = new RegExp(`^${NUMBER_PATTERN}$`);
const SLIDER_RANGE = new RegExp(`^(${NUMBER_PATTERN})\\.\\.(${NUMBER_PATTERN})$`);
const HEX_COLOR = /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/;
const MODIFIER_START = /^([a-zA-Z_][a-zA-Z0-9_-]*)=/;

type DirectiveKind = 'slider' | 'toggle' | 'select' | 'color';

interface LineComment {
	value: string;
	start: number;
	end: number;
}

interface ParsedDirectiveComment {
	kind: DirectiveKind;
	argsText: string;
	commentStart: number;
	directiveRange: TextSpan;
	lineNumber: number;
	hasCodeBefore: boolean;
}

interface GlslTemplate {
	containerIndex: number;
	start: number;
	end: number;
	text: string;
}

type TargetValue =
	| { kind: 'number'; value: number; numericKind: NumericControlKind }
	| { kind: 'boolean'; value: boolean }
	| { kind: 'string'; value: string; quote: "'" | '"' };

interface BindableTarget {
	language: ControlLanguage;
	containerIndex: number;
	name: string;
	valueRange: TextSpan;
	rawText: string;
	endOffset: number;
	endLine: number;
	value: TargetValue;
}

interface ParsedModifiers {
	step?: number;
	label?: string;
	group?: string;
	commitMode: ControlCommitMode;
	warnings: string[];
	positionalTokens: string[];
	error?: string;
}

interface RawSelectOption {
	text: string;
	quoted: boolean;
}

type ParsedDirectiveSpec =
	| {
			kind: 'slider';
			min: number;
			max: number;
			step?: number;
			label?: string;
			group?: string;
			commitMode: ControlCommitMode;
			warnings: string[];
	  }
	| {
			kind: 'toggle';
			label?: string;
			group?: string;
			commitMode: ControlCommitMode;
			warnings: string[];
	  }
	| {
			kind: 'select';
			options: RawSelectOption[];
			label?: string;
			group?: string;
			commitMode: ControlCommitMode;
			warnings: string[];
	  }
	| {
			kind: 'color';
			label?: string;
			group?: string;
			commitMode: ControlCommitMode;
			warnings: string[];
	  };

type CodeControlDraft =
	Omit<SliderControl, 'id'> | Omit<ToggleControl, 'id'> | Omit<SelectControl, 'id'> | Omit<ColorControl, 'id'>;

interface ControlDraft {
	containerIndex: number;
	control: CodeControlDraft;
}

interface LineIndex {
	lineStarts: number[];
	lineNumberAt: (offset: number) => number;
	lineStartFor: (lineNumber: number) => number;
}

export function parseControls(code: string): ControlParseResult {
	const jsParsed = parseJavaScript(code);
	if (!jsParsed) {
		return { controls: [], diagnostics: [], syntaxError: true };
	}

	const lines = buildLineIndex(code);
	const diagnostics: ControlParseDiagnostic[] = [];
	const drafts: ControlDraft[] = [];

	const { targets: jsTargets, glslTemplates } = collectJavaScriptTargets(code, jsParsed.program, lines);
	const jsDirectives = collectDirectiveComments(code, jsParsed.comments, 0, lines);

	processContainer(jsDirectives, jsTargets, drafts, diagnostics);

	for (const template of glslTemplates) {
		let program: unknown;
		try {
			program = parseGlsl(template.text, {
				includeLocation: true,
				quiet: true,
				stage: 'either',
			});
		} catch (error) {
			const detail = error instanceof Error && error.message ? `: ${error.message}` : '';
			diagnostics.push({
				message: `Failed to parse GLSL shader${detail}`,
				range: { start: template.start, end: template.end },
				lineNumber: lines.lineNumberAt(template.start),
			});
			continue;
		}

		const glslComments = scanGlslLineComments(template.text, template.start);
		const glslDirectives = collectDirectiveComments(code, glslComments, template.start, lines);
		if (glslDirectives.length === 0) continue;

		const glslTargets = collectGlslTargets(code, program, template, lines);
		processContainer(glslDirectives, glslTargets, drafts, diagnostics);
	}

	const controls = assignControlIds(drafts);
	diagnostics.sort((a, b) => a.lineNumber - b.lineNumber || a.range.start - b.range.start);

	return {
		controls,
		diagnostics,
		syntaxError: false,
	};
}

function parseJavaScript(code: string): { program: AnyNode; comments: LineComment[] } | null {
	const attempt = (sourceType: 'script' | 'module') => {
		const comments: LineComment[] = [];
		const program = parseJs(code, {
			ecmaVersion: 'latest',
			sourceType,
			allowAwaitOutsideFunction: true,
			allowReturnOutsideFunction: true,
			locations: true,
			onComment: (isBlock, text, start, end) => {
				if (!isBlock) {
					comments.push({ value: text, start, end });
				}
			},
		});
		return { program, comments };
	};

	try {
		return attempt('script');
	} catch {
		try {
			return attempt('module');
		} catch {
			return null;
		}
	}
}

function buildLineIndex(code: string): LineIndex {
	const lineStarts = [0];
	for (let i = 0; i < code.length; i += 1) {
		const ch = code[i];
		if (ch === '\r') {
			if (code[i + 1] === '\n') i += 1;
			lineStarts.push(i + 1);
		} else if (ch === '\n') {
			lineStarts.push(i + 1);
		}
	}

	const lineNumberAt = (offset: number): number => {
		let low = 0;
		let high = lineStarts.length - 1;
		while (low <= high) {
			const mid = (low + high) >> 1;
			if (lineStarts[mid] <= offset) {
				low = mid + 1;
			} else {
				high = mid - 1;
			}
		}
		return Math.max(1, high + 1);
	};

	const lineStartFor = (lineNumber: number): number => lineStarts[Math.max(0, lineNumber - 1)] ?? 0;

	return { lineStarts, lineNumberAt, lineStartFor };
}

function collectDirectiveComments(
	code: string,
	comments: readonly LineComment[],
	containerStart: number,
	lines: LineIndex
): ParsedDirectiveComment[] {
	const result: ParsedDirectiveComment[] = [];
	for (const comment of comments) {
		const leadingWs = comment.value.length - comment.value.trimStart().length;
		const trailingWs = comment.value.length - comment.value.trimEnd().length;
		const trimmed = comment.value.trim();
		const match = DIRECTIVE_HEADER.exec(trimmed);
		if (!match) continue;

		const kind = match[1] as DirectiveKind;
		const directiveStart = comment.start + 2 + leadingWs;
		const directiveEnd = Math.max(directiveStart, comment.end - trailingWs);
		const lineNumber = lines.lineNumberAt(comment.start);
		const effectiveLineStart = Math.max(lines.lineStartFor(lineNumber), containerStart);
		const hasCodeBefore = code.slice(effectiveLineStart, comment.start).trim().length > 0;

		result.push({
			kind,
			argsText: trimmed.slice(match[0].length).trim(),
			commentStart: comment.start,
			directiveRange: { start: directiveStart, end: directiveEnd },
			lineNumber,
			hasCodeBefore,
		});
	}
	result.sort((a, b) => a.commentStart - b.commentStart);
	return result;
}

function scanGlslLineComments(text: string, baseOffset: number): LineComment[] {
	const comments: LineComment[] = [];
	let i = 0;
	while (i < text.length) {
		const ch = text[i];
		const next = text[i + 1];
		if (ch === '/' && next === '*') {
			i += 2;
			while (i < text.length && !(text[i] === '*' && text[i + 1] === '/')) {
				i += 1;
			}
			i += 2;
			continue;
		}
		if (ch === '/' && next === '/') {
			const start = i;
			i += 2;
			const valueStart = i;
			while (i < text.length && text[i] !== '\n' && text[i] !== '\r') {
				i += 1;
			}
			comments.push({
				value: text.slice(valueStart, i),
				start: baseOffset + start,
				end: baseOffset + i,
			});
			continue;
		}
		i += 1;
	}
	return comments;
}

function collectJavaScriptTargets(
	code: string,
	program: AnyNode,
	lines: LineIndex
): { targets: BindableTarget[]; glslTemplates: GlslTemplate[] } {
	const targets: BindableTarget[] = [];
	const glslTemplates: GlslTemplate[] = [];

	walkJs(program, (node) => {
		if (node.type === 'TemplateLiteral') {
			const template = node as TemplateLiteral;
			if (template.expressions.length !== 0) return;
			const text = code.slice(template.start + 1, template.end - 1);
			if (GLSL_300_ES_HEADER.test(text)) {
				glslTemplates.push({
					containerIndex: glslTemplates.length,
					start: template.start + 1,
					end: template.end - 1,
					text,
				});
			}
			return;
		}

		if (node.type === 'VariableDeclarator') {
			const decl = node as VariableDeclarator;
			if (decl.id.type !== 'Identifier' || !decl.init) return;
			const target = createJsTarget(code, decl.id.name, decl.init, lines);
			if (target) targets.push(target);
			return;
		}

		if (node.type === 'AssignmentExpression') {
			const expr = node as AssignmentExpression;
			if (expr.operator !== '=') return;
			const name = staticMemberName(expr.left);
			if (!name) return;
			const target = createJsTarget(code, name, expr.right, lines);
			if (target) targets.push(target);
			return;
		}

		if (node.type === 'Property') {
			const prop = node as Property;
			if (prop.kind !== 'init') return;
			const name = staticPropertyName(prop.key, prop.computed);
			if (!name) return;
			const target = createJsTarget(code, name, prop.value, lines);
			if (target) targets.push(target);
		}
	});

	targets.sort((a, b) => a.valueRange.start - b.valueRange.start);
	return { targets, glslTemplates };
}

function createJsTarget(code: string, name: string, valueNode: AnyNode, lines: LineIndex): BindableTarget | null {
	if (valueNode.type === 'UnaryExpression') {
		const unary = valueNode as UnaryExpression;
		if (unary.operator !== '-' || unary.argument.type !== 'Literal') return null;
		const literal = unary.argument as Literal;
		if (typeof literal.value !== 'number' || !Number.isFinite(literal.value)) return null;
		const rawText = code.slice(unary.start, literal.end);
		const value = normalizeZero(-literal.value);
		return {
			language: 'javascript',
			containerIndex: 0,
			name,
			valueRange: { start: unary.start, end: literal.end },
			rawText,
			endOffset: literal.end,
			endLine: lines.lineNumberAt(unary.start),
			value: {
				kind: 'number',
				value,
				numericKind: hasDecimalOrExponent(rawText) ? 'float' : 'integer',
			},
		};
	}

	if (valueNode.type !== 'Literal') return null;
	const literal = valueNode as Literal;

	if (typeof literal.value === 'number' && Number.isFinite(literal.value)) {
		const rawText = code.slice(literal.start, literal.end);
		return {
			language: 'javascript',
			containerIndex: 0,
			name,
			valueRange: { start: literal.start, end: literal.end },
			rawText,
			endOffset: literal.end,
			endLine: lines.lineNumberAt(literal.start),
			value: {
				kind: 'number',
				value: normalizeZero(literal.value),
				numericKind: hasDecimalOrExponent(rawText) ? 'float' : 'integer',
			},
		};
	}

	if (typeof literal.value === 'boolean') {
		const rawText = code.slice(literal.start, literal.end);
		return {
			language: 'javascript',
			containerIndex: 0,
			name,
			valueRange: { start: literal.start, end: literal.end },
			rawText,
			endOffset: literal.end,
			endLine: lines.lineNumberAt(literal.start),
			value: { kind: 'boolean', value: literal.value },
		};
	}

	if (typeof literal.value === 'string') {
		const quote = code[literal.start];
		if ((quote !== "'" && quote !== '"') || code[literal.end - 1] !== quote) return null;
		const start = literal.start + 1;
		const end = literal.end - 1;
		return {
			language: 'javascript',
			containerIndex: 0,
			name,
			valueRange: { start, end },
			rawText: code.slice(start, end),
			endOffset: literal.end,
			endLine: lines.lineNumberAt(literal.start),
			value: { kind: 'string', value: literal.value, quote },
		};
	}

	return null;
}

function collectGlslTargets(
	code: string,
	program: unknown,
	template: GlslTemplate,
	lines: LineIndex
): BindableTarget[] {
	const targets: BindableTarget[] = [];

	walkGlsl(program, (node) => {
		if (node.type === 'declaration') {
			const decl = node as DeclarationNode;
			const name = decl.identifier?.identifier;
			if (!name || !decl.initializer) return;
			const target = createGlslTarget(code, template, name, decl.initializer, lines);
			if (target) targets.push(target);
			return;
		}

		if (node.type === 'assignment') {
			const assignment = node as AssignmentNode;
			if (assignment.operator?.literal !== '=') return;
			const name = staticGlslLeftName(assignment.left);
			if (!name) return;
			const target = createGlslTarget(code, template, name, assignment.right, lines);
			if (target) targets.push(target);
		}
	});

	targets.sort((a, b) => a.valueRange.start - b.valueRange.start);
	return targets;
}

function createGlslTarget(
	code: string,
	template: GlslTemplate,
	name: string,
	valueNode: unknown,
	lines: LineIndex
): BindableTarget | null {
	if (!isTypedNode(valueNode)) return null;

	if (valueNode.type === 'bool_constant') {
		const boolNode = valueNode as BoolConstantNode;
		if (!boolNode.location) return null;
		const start = template.start + boolNode.location.start.offset;
		const end = start + boolNode.token.length;
		return {
			language: 'glsl',
			containerIndex: template.containerIndex,
			name,
			valueRange: { start, end },
			rawText: code.slice(start, end),
			endOffset: end,
			endLine: lines.lineNumberAt(start),
			value: { kind: 'boolean', value: boolNode.token === 'true' },
		};
	}

	if (valueNode.type === 'unary') {
		const unary = valueNode as UnaryNode;
		if (unary.operator?.literal !== '-' || !unary.location) return null;
		const parsed = parseGlslNumericNode(unary.expression);
		if (!parsed) return null;
		const start = template.start + unary.location.start.offset;
		const end = template.start + parsed.localEnd;
		return {
			language: 'glsl',
			containerIndex: template.containerIndex,
			name,
			valueRange: { start, end },
			rawText: code.slice(start, end),
			endOffset: end,
			endLine: lines.lineNumberAt(start),
			value: {
				kind: 'number',
				value: normalizeZero(-parsed.value),
				numericKind: parsed.numericKind,
			},
		};
	}

	const parsed = parseGlslNumericNode(valueNode);
	if (!parsed) return null;
	const start = template.start + parsed.localStart;
	const end = template.start + parsed.localEnd;
	return {
		language: 'glsl',
		containerIndex: template.containerIndex,
		name,
		valueRange: { start, end },
		rawText: code.slice(start, end),
		endOffset: end,
		endLine: lines.lineNumberAt(start),
		value: {
			kind: 'number',
			value: normalizeZero(parsed.value),
			numericKind: parsed.numericKind,
		},
	};
}

function parseGlslNumericNode(
	node: unknown
): { value: number; numericKind: NumericControlKind; localStart: number; localEnd: number } | null {
	if (!isTypedNode(node)) return null;
	if (node.type !== 'int_constant' && node.type !== 'uint_constant' && node.type !== 'float_constant') {
		return null;
	}
	const numNode = node as IntConstantNode | UintConstantNode | FloatConstantNode;
	if (!numNode.location) return null;

	const numericKind: NumericControlKind =
		numNode.type === 'float_constant'
			? 'float'
			: numNode.type === 'uint_constant' || /[uU]$/.test(numNode.token)
				? 'unsignedInteger'
				: 'integer';

	const cleaned = numericKind === 'float' ? numNode.token.replace(/[fF]$/, '') : numNode.token.replace(/[uU]$/, '');
	const value = numericKind === 'float' ? Number.parseFloat(cleaned) : parseIntegerToken(cleaned);
	if (!Number.isFinite(value)) return null;

	const localStart = numNode.location.start.offset;
	const localEnd = localStart + numNode.token.length;
	return { value, numericKind, localStart, localEnd };
}

function parseIntegerToken(token: string): number {
	if (/^0[xX]/.test(token)) return Number.parseInt(token.slice(2), 16);
	if (/^0[bB]/.test(token)) return Number.parseInt(token.slice(2), 2);
	if (/^0[oO]/.test(token)) return Number.parseInt(token.slice(2), 8);
	return Number.parseInt(token, 10);
}

function staticGlslLeftName(node: unknown): string | null {
	if (!isTypedNode(node)) return null;
	if (node.type === 'identifier') {
		return (node as { identifier?: string }).identifier ?? null;
	}
	if (node.type === 'postfix') {
		const postfix = node as PostfixNode;
		const base = staticGlslLeftName(postfix.expression);
		if (!base || !isTypedNode(postfix.postfix)) return null;
		if (postfix.postfix.type === 'field_selection') {
			const selection = (postfix.postfix as { selection?: { identifier?: string; literal?: string } }).selection;
			const field = selection?.identifier ?? selection?.literal;
			return field ? `${base}.${field}` : null;
		}
	}
	return null;
}

function processContainer(
	directives: readonly ParsedDirectiveComment[],
	targets: readonly BindableTarget[],
	drafts: ControlDraft[],
	diagnostics: ControlParseDiagnostic[]
): void {
	const linesWithTrailingDirective = new Set<number>();
	for (const directive of directives) {
		if (directive.hasCodeBefore) {
			linesWithTrailingDirective.add(directive.lineNumber);
		}
	}

	const usedTargets = new Set<BindableTarget>();
	const parsedDirectives = directives.map((directive) => ({
		directive,
		spec: parseDirectiveSpec(directive),
	}));

	// Pass 1: same-line trailing directives claim their target first.
	for (const entry of parsedDirectives) {
		if (!entry.directive.hasCodeBefore) continue;
		const { directive, spec } = entry;
		if ('error' in spec) {
			diagnostics.push({
				message: spec.error,
				range: directive.directiveRange,
				lineNumber: directive.lineNumber,
			});
			continue;
		}

		const sameLineCandidates = targets.filter(
			(target) => target.endLine === directive.lineNumber && target.endOffset <= directive.commentStart
		);
		const target = sameLineCandidates[sameLineCandidates.length - 1];
		if (!target || usedTargets.has(target)) {
			diagnostics.push({
				message: 'Directive has no bindable literal on this line',
				range: directive.directiveRange,
				lineNumber: directive.lineNumber,
			});
			continue;
		}

		usedTargets.add(target);
		buildControl(directive, spec, target, drafts, diagnostics);
	}

	// Pass 2: comment-only directives bind strictly to line + 1.
	for (const entry of parsedDirectives) {
		if (entry.directive.hasCodeBefore) continue;
		const { directive, spec } = entry;
		if ('error' in spec) {
			diagnostics.push({
				message: spec.error,
				range: directive.directiveRange,
				lineNumber: directive.lineNumber,
			});
			continue;
		}

		const nextLine = directive.lineNumber + 1;
		if (linesWithTrailingDirective.has(nextLine)) {
			diagnostics.push({
				message: 'Directive has no bindable literal on this or the following line',
				range: directive.directiveRange,
				lineNumber: directive.lineNumber,
			});
			continue;
		}

		const nextLineCandidates = targets.filter((target) => target.endLine === nextLine);
		if (nextLineCandidates.length !== 1 || usedTargets.has(nextLineCandidates[0])) {
			diagnostics.push({
				message: 'Directive has no bindable literal on this or the following line',
				range: directive.directiveRange,
				lineNumber: directive.lineNumber,
			});
			continue;
		}

		const target = nextLineCandidates[0];
		usedTargets.add(target);
		buildControl(directive, spec, target, drafts, diagnostics);
	}
}

function parseDirectiveSpec(directive: ParsedDirectiveComment): ParsedDirectiveSpec | { error: string } {
	if (directive.kind === 'slider') {
		return parseSliderSpec(directive.argsText);
	}
	if (directive.kind === 'select') {
		return parseSelectSpec(directive.argsText);
	}

	const modifiers = parseModifiers(directive.argsText, directive.kind);
	if (modifiers.error) return { error: modifiers.error };
	const warnings = [...modifiers.warnings];
	if (modifiers.positionalTokens.length > 0) {
		warnings.push(`Unexpected argument "${modifiers.positionalTokens[0]}" on @${directive.kind}`);
	}

	return {
		kind: directive.kind,
		...(modifiers.label !== undefined ? { label: modifiers.label } : {}),
		...(modifiers.group !== undefined ? { group: modifiers.group } : {}),
		commitMode: modifiers.commitMode,
		warnings,
	};
}

function parseSliderSpec(argsText: string): ParsedDirectiveSpec | { error: string } {
	const tokenized = tokenizeArgs(argsText);
	if (tokenized.error) return { error: tokenized.error };
	if (tokenized.tokens.length === 0) {
		return { error: '@slider requires a <min>..<max> range' };
	}

	const rangeToken = tokenized.tokens[0];
	const rangeMatch = SLIDER_RANGE.exec(rangeToken);
	if (!rangeMatch) {
		return { error: `Invalid @slider range "${rangeToken}"` };
	}

	const min = Number(rangeMatch[1]);
	const max = Number(rangeMatch[2]);
	if (!Number.isFinite(min) || !Number.isFinite(max) || min >= max) {
		return { error: `@slider range must satisfy finite min < max (got "${rangeToken}")` };
	}

	const modifiers = parseModifierTokens(tokenized.tokens.slice(1), 'slider');
	if (modifiers.error) return { error: modifiers.error };

	return {
		kind: 'slider',
		min,
		max,
		...(modifiers.step !== undefined ? { step: modifiers.step } : {}),
		...(modifiers.label !== undefined ? { label: modifiers.label } : {}),
		...(modifiers.group !== undefined ? { group: modifiers.group } : {}),
		commitMode: modifiers.commitMode,
		warnings: modifiers.warnings,
	};
}

function parseSelectSpec(argsText: string): ParsedDirectiveSpec | { error: string } {
	const { optionsText, modifiersText } = splitSelectArgs(argsText);
	const parsedOptions = parseRawSelectOptions(optionsText);
	if (parsedOptions.error) return { error: parsedOptions.error };

	const modifiers = parseModifiers(modifiersText, 'select');
	if (modifiers.error) return { error: modifiers.error };
	const warnings = [...modifiers.warnings];
	if (modifiers.positionalTokens.length > 0) {
		warnings.push(`Unexpected argument "${modifiers.positionalTokens[0]}" on @select`);
	}

	return {
		kind: 'select',
		options: parsedOptions.options,
		...(modifiers.label !== undefined ? { label: modifiers.label } : {}),
		...(modifiers.group !== undefined ? { group: modifiers.group } : {}),
		commitMode: modifiers.commitMode,
		warnings,
	};
}

function splitSelectArgs(argsText: string): { optionsText: string; modifiersText: string } {
	let quote: "'" | '"' | null = null;
	let escaped = false;
	for (let i = 0; i < argsText.length; i += 1) {
		const ch = argsText[i];
		if (quote) {
			if (escaped) {
				escaped = false;
			} else if (ch === '\\') {
				escaped = true;
			} else if (ch === quote) {
				quote = null;
			}
			continue;
		}
		if (ch === "'" || ch === '"') {
			quote = ch;
			continue;
		}
		if (/\s/.test(ch)) {
			let j = i;
			while (j < argsText.length && /\s/.test(argsText[j])) j += 1;
			if (MODIFIER_START.test(argsText.slice(j))) {
				return {
					optionsText: argsText.slice(0, i).trim(),
					modifiersText: argsText.slice(j).trim(),
				};
			}
			i = j - 1;
		}
	}
	return { optionsText: argsText.trim(), modifiersText: '' };
}

function parseRawSelectOptions(optionsText: string): { options: RawSelectOption[]; error?: string } {
	if (optionsText.length === 0) {
		return { options: [], error: '@select requires at least 2 options' };
	}

	const rawParts: string[] = [];
	let quote: "'" | '"' | null = null;
	let escaped = false;
	let partStart = 0;

	for (let i = 0; i < optionsText.length; i += 1) {
		const ch = optionsText[i];
		if (quote) {
			if (escaped) {
				escaped = false;
			} else if (ch === '\\') {
				escaped = true;
			} else if (ch === quote) {
				quote = null;
			}
			continue;
		}
		if (ch === "'" || ch === '"') {
			quote = ch;
			continue;
		}
		if (ch === ',') {
			rawParts.push(optionsText.slice(partStart, i));
			partStart = i + 1;
		}
	}

	if (quote || escaped) {
		return { options: [], error: 'Unclosed quote in @select options' };
	}
	rawParts.push(optionsText.slice(partStart));

	const options: RawSelectOption[] = [];
	for (const rawPart of rawParts) {
		const trimmed = rawPart.trim();
		if (trimmed.length === 0) {
			return { options: [], error: 'Empty option in @select' };
		}
		if (trimmed[0] === "'" || trimmed[0] === '"') {
			const unquoted = unquoteOption(trimmed);
			if (unquoted.error) return { options: [], error: unquoted.error };
			if (unquoted.value.length === 0) {
				return { options: [], error: 'Empty option in @select' };
			}
			options.push({ text: unquoted.value, quoted: true });
		} else {
			options.push({ text: trimmed, quoted: false });
		}
	}

	if (options.length < 2) {
		return { options: [], error: '@select requires at least 2 distinct options' };
	}
	return { options };
}

function unquoteOption(token: string): { value: string; error?: string } {
	const quote = token[0];
	let value = '';
	let escaped = false;
	for (let i = 1; i < token.length; i += 1) {
		const ch = token[i];
		if (escaped) {
			value += ch;
			escaped = false;
			continue;
		}
		if (ch === '\\') {
			escaped = true;
			continue;
		}
		if (ch === quote) {
			if (i !== token.length - 1) {
				return { value: '', error: `Unexpected characters after quoted option "${token}"` };
			}
			return { value };
		}
		value += ch;
	}
	return { value: '', error: 'Unclosed quote in @select option' };
}

function parseModifiers(argsText: string, directiveKind: DirectiveKind): ParsedModifiers {
	if (argsText.length === 0) {
		return { commitMode: 'live', warnings: [], positionalTokens: [] };
	}
	const tokenized = tokenizeArgs(argsText);
	if (tokenized.error) {
		return { commitMode: 'live', warnings: [], positionalTokens: [], error: tokenized.error };
	}
	return parseModifierTokens(tokenized.tokens, directiveKind);
}

function parseModifierTokens(tokens: readonly string[], directiveKind: DirectiveKind): ParsedModifiers {
	let step: number | undefined;
	let label: string | undefined;
	let group: string | undefined;
	let commitMode: ControlCommitMode = 'live';
	const warnings: string[] = [];
	const positionalTokens: string[] = [];

	for (const token of tokens) {
		const eqIndex = token.indexOf('=');
		if (eqIndex === -1) {
			if (directiveKind === 'slider') {
				return { commitMode, warnings, positionalTokens, error: `Unexpected token "${token}" in @slider` };
			}
			positionalTokens.push(token);
			continue;
		}

		const key = token.slice(0, eqIndex);
		const value = token.slice(eqIndex + 1);

		if (key === 'label') {
			const trimmed = value.trim();
			if (trimmed.length === 0) {
				return { commitMode, warnings, positionalTokens, error: 'label must not be empty' };
			}
			label = trimmed;
			continue;
		}

		if (key === 'group') {
			const trimmed = value.trim();
			if (trimmed.length === 0) {
				return { commitMode, warnings, positionalTokens, error: 'group must not be empty' };
			}
			group = trimmed;
			continue;
		}

		if (key === 'commit') {
			if (value !== 'live' && value !== 'release') {
				return {
					commitMode,
					warnings,
					positionalTokens,
					error: `Invalid commit mode "${value}" (expected "live" or "release")`,
				};
			}
			commitMode = value;
			continue;
		}

		if (key === 'step') {
			if (directiveKind !== 'slider') {
				warnings.push(`Modifier "step" is ignored on @${directiveKind}`);
				continue;
			}
			if (!STRICT_NUMBER.test(value)) {
				return { commitMode, warnings, positionalTokens, error: `Invalid step value "${value}"` };
			}
			const parsedStep = Number(value);
			if (!Number.isFinite(parsedStep) || parsedStep <= 0) {
				return { commitMode, warnings, positionalTokens, error: `step must be a finite number > 0` };
			}
			step = parsedStep;
			continue;
		}

		if (directiveKind === 'slider') {
			return { commitMode, warnings, positionalTokens, error: `Unknown modifier "${key}" on @slider` };
		}
		warnings.push(`Unknown modifier "${key}" on @${directiveKind}`);
	}

	return {
		...(step !== undefined ? { step } : {}),
		...(label !== undefined ? { label } : {}),
		...(group !== undefined ? { group } : {}),
		commitMode,
		warnings,
		positionalTokens,
	};
}

function tokenizeArgs(input: string): { tokens: string[]; error?: string } {
	const tokens: string[] = [];
	let i = 0;

	while (i < input.length) {
		while (i < input.length && /\s/.test(input[i])) i += 1;
		if (i >= input.length) break;

		let token = '';
		let quote: "'" | '"' | null = null;
		let escaped = false;

		while (i < input.length) {
			const ch = input[i];
			if (quote) {
				if (escaped) {
					token += ch;
					escaped = false;
				} else if (ch === '\\') {
					escaped = true;
				} else if (ch === quote) {
					quote = null;
				} else {
					token += ch;
				}
				i += 1;
				continue;
			}

			if (/\s/.test(ch)) break;
			if (ch === "'" || ch === '"') {
				quote = ch;
				i += 1;
				continue;
			}
			token += ch;
			i += 1;
		}

		if (quote || escaped) {
			return { tokens: [], error: 'Unclosed quote in directive' };
		}
		tokens.push(token);
	}

	return { tokens };
}

function buildControl(
	directive: ParsedDirectiveComment,
	spec: ParsedDirectiveSpec,
	target: BindableTarget,
	drafts: ControlDraft[],
	diagnostics: ControlParseDiagnostic[]
): void {
	const pushDiagnostic = (message: string) => {
		diagnostics.push({
			message,
			range: directive.directiveRange,
			lineNumber: directive.lineNumber,
		});
	};

	const base = {
		language: target.language,
		name: target.name,
		label: spec.label ?? humanizeLabel(target.name),
		...(spec.group !== undefined ? { group: spec.group } : {}),
		commitMode: spec.commitMode,
		valueRange: target.valueRange,
		directiveRange: directive.directiveRange,
		lineNumber: directive.lineNumber,
		rawText: target.rawText,
	};

	if (spec.kind === 'slider') {
		if (target.value.kind !== 'number') {
			pushDiagnostic('@slider requires a numeric literal target');
			return;
		}

		const isGlslUnsigned = target.language === 'glsl' && target.value.numericKind === 'unsignedInteger';
		const isGlslInteger = target.language === 'glsl' && target.value.numericKind === 'integer';

		if (isGlslUnsigned && spec.min < 0) {
			pushDiagnostic('GLSL unsigned integer @slider requires min >= 0');
			return;
		}
		if ((isGlslUnsigned || isGlslInteger) && spec.step !== undefined && !Number.isInteger(spec.step)) {
			pushDiagnostic(`GLSL ${target.value.numericKind} @slider requires an integer step`);
			return;
		}

		const step =
			spec.step ??
			computeDefaultStep(spec.min, spec.max, target.value.value, target.rawText, isGlslInteger || isGlslUnsigned);

		const numericKind: NumericControlKind =
			target.language === 'glsl'
				? target.value.numericKind
				: Number.isInteger(step) &&
					  Number.isInteger(spec.min) &&
					  Number.isInteger(spec.max) &&
					  Number.isInteger(target.value.value) &&
					  !hasDecimalOrExponent(target.rawText)
					? 'integer'
					: 'float';

		drafts.push({
			containerIndex: target.containerIndex,
			control: {
				...base,
				kind: 'slider',
				value: target.value.value,
				min: spec.min,
				max: spec.max,
				step,
				numericKind,
			},
		});
		return;
	}

	if (spec.kind === 'toggle') {
		if (target.value.kind !== 'boolean') {
			pushDiagnostic('@toggle requires a boolean literal target');
			return;
		}
		for (const warning of spec.warnings) pushDiagnostic(warning);
		drafts.push({
			containerIndex: target.containerIndex,
			control: {
				...base,
				kind: 'toggle',
				value: target.value.value,
			},
		});
		return;
	}

	if (spec.kind === 'color') {
		if (target.language === 'glsl') {
			pushDiagnostic('@color requires a JavaScript hex string literal');
			return;
		}
		if (target.value.kind !== 'string' || !HEX_COLOR.test(target.value.value)) {
			pushDiagnostic('@color requires a JavaScript hex string literal');
			return;
		}
		const normalized = normalizeHexColor(target.value.value);
		if (!normalized) {
			pushDiagnostic('@color requires a JavaScript hex string literal');
			return;
		}
		const digits = target.value.value.slice(1);
		const uppercase = /[A-F]/.test(digits) && !/[a-f]/.test(digits);
		for (const warning of spec.warnings) pushDiagnostic(warning);
		drafts.push({
			containerIndex: target.containerIndex,
			control: {
				...base,
				kind: 'color',
				value: normalized,
				uppercase,
				quote: target.value.quote,
			},
		});
		return;
	}

	// @select
	if (target.value.kind === 'string') {
		if (target.language !== 'javascript') {
			pushDiagnostic('@select string options require a JavaScript string literal target');
			return;
		}
		const options: string[] = [];
		const seen = new Set<string>();
		for (const rawOption of spec.options) {
			if (seen.has(rawOption.text)) {
				pushDiagnostic(`Duplicate @select option "${rawOption.text}"`);
				return;
			}
			seen.add(rawOption.text);
			options.push(rawOption.text);
		}
		if (options.length < 2) {
			pushDiagnostic('@select requires at least 2 distinct options');
			return;
		}
		for (const warning of spec.warnings) pushDiagnostic(warning);
		drafts.push({
			containerIndex: target.containerIndex,
			control: {
				...base,
				kind: 'select',
				value: target.value.value,
				options,
				valueType: 'string',
				quote: target.value.quote,
			},
		});
		return;
	}

	if (target.value.kind === 'number') {
		if (target.language === 'glsl' && target.value.numericKind === 'float') {
			pushDiagnostic('GLSL @select requires an int or uint literal target');
			return;
		}
		const isGlslUnsigned = target.language === 'glsl' && target.value.numericKind === 'unsignedInteger';
		const isGlslInteger = target.language === 'glsl' && target.value.numericKind === 'integer';
		const options: number[] = [];
		const seen = new Set<number>();

		for (const rawOption of spec.options) {
			if (rawOption.quoted || !STRICT_NUMBER.test(rawOption.text)) {
				pushDiagnostic(`Invalid numeric @select option "${rawOption.text}"`);
				return;
			}
			const numeric = normalizeZero(Number(rawOption.text));
			if (!Number.isFinite(numeric)) {
				pushDiagnostic(`Invalid numeric @select option "${rawOption.text}"`);
				return;
			}
			if ((isGlslInteger || isGlslUnsigned) && !Number.isInteger(numeric)) {
				pushDiagnostic(`GLSL ${target.value.numericKind} @select requires integer options`);
				return;
			}
			if (isGlslUnsigned && numeric < 0) {
				pushDiagnostic('GLSL unsigned integer @select requires options >= 0');
				return;
			}
			if (seen.has(numeric)) {
				pushDiagnostic(`Duplicate @select option "${rawOption.text}"`);
				return;
			}
			seen.add(numeric);
			options.push(numeric);
		}

		if (options.length < 2) {
			pushDiagnostic('@select requires at least 2 distinct options');
			return;
		}

		const numericKind: NumericControlKind =
			target.language === 'glsl'
				? target.value.numericKind
				: options.every((opt) => Number.isInteger(opt)) &&
					  Number.isInteger(target.value.value) &&
					  !hasDecimalOrExponent(target.rawText)
					? 'integer'
					: 'float';

		for (const warning of spec.warnings) pushDiagnostic(warning);
		drafts.push({
			containerIndex: target.containerIndex,
			control: {
				...base,
				kind: 'select',
				value: target.value.value,
				options,
				valueType: 'number',
				numericKind,
			},
		});
		return;
	}

	pushDiagnostic('@select requires a string or numeric literal target');
}

function computeDefaultStep(min: number, max: number, value: number, rawText: string, forceInteger: boolean): number {
	const range = max - min;
	if (forceInteger) return 1;
	if (Number.isInteger(min) && Number.isInteger(max) && Number.isInteger(value) && !hasDecimalOrExponent(rawText)) {
		return 1;
	}
	const rough = range / 100;
	if (rough <= 1e-6) return Math.min(1e-6, range);
	const exponent = Math.floor(Math.log10(rough));
	const scale = 10 ** exponent;
	const fraction = rough / scale;
	let niceFraction: number;
	if (fraction < 1.5) niceFraction = 1;
	else if (fraction < 3.5) niceFraction = 2;
	else if (fraction < 7.5) niceFraction = 5;
	else niceFraction = 10;
	const snapped = Number((niceFraction * scale).toPrecision(12));
	return Math.min(range, Math.max(1e-6, snapped));
}

function hasDecimalOrExponent(rawText: string): boolean {
	const cleaned = rawText
		.replace(/^-/, '')
		.replaceAll('_', '')
		.replace(/[fFuU]$/, '');
	return cleaned.includes('.') || (!/^0[xXbBoO]/.test(cleaned) && /[eE]/.test(cleaned));
}

function humanizeLabel(name: string): string {
	return name
		.replace(/^[uva]_/, '')
		.replaceAll('_', ' ')
		.replace(/([a-z])([A-Z])/g, '$1 $2')
		.replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2')
		.replace(/\s+/g, ' ')
		.trim()
		.toLowerCase();
}

function assignControlIds(drafts: readonly ControlDraft[]): CodeControl[] {
	const sorted = [...drafts].sort(
		(a, b) => a.control.lineNumber - b.control.lineNumber || a.control.valueRange.start - b.control.valueRange.start
	);
	const counts = new Map<string, number>();

	return sorted.map(({ containerIndex, control }) => {
		const langPrefix = control.language === 'glsl' ? 'glsl' : 'js';
		const key = `${langPrefix}:${containerIndex}:${control.name}`;
		const occurrenceIndex = counts.get(key) ?? 0;
		counts.set(key, occurrenceIndex + 1);
		return {
			...control,
			id: `${key}:${occurrenceIndex}`,
		} as CodeControl;
	});
}

function staticMemberName(node: AnyNode): string | null {
	if (node.type === 'Identifier') return (node as Identifier).name;
	if (node.type === 'MemberExpression') {
		const member = node as MemberExpression;
		const prop = staticPropertyName(member.property, member.computed);
		if (!prop) return null;
		if (member.object.type === 'ThisExpression') return prop;
		const objectName = staticMemberName(member.object);
		return objectName ? `${objectName}.${prop}` : null;
	}
	return null;
}

function staticPropertyName(node: AnyNode, computed: boolean): string | null {
	if (!computed && node.type === 'Identifier') return (node as Identifier).name;
	if (node.type === 'Literal' && typeof (node as Literal).value === 'string') {
		return (node as Literal).value as string;
	}
	return null;
}

function walkJs(node: AnyNode, visit: (node: AnyNode) => void): void {
	visit(node);
	for (const value of Object.values(node)) {
		if (Array.isArray(value)) {
			for (const child of value) {
				if (isNode(child)) walkJs(child, visit);
			}
		} else if (isNode(value)) {
			walkJs(value, visit);
		}
	}
}

function walkGlsl(node: unknown, visit: (node: { type: string }) => void): void {
	if (!isTypedNode(node)) return;
	visit(node);
	for (const value of Object.values(node)) {
		if (Array.isArray(value)) {
			for (const child of value) {
				walkGlsl(child, visit);
			}
		} else if (isTypedNode(value)) {
			walkGlsl(value, visit);
		}
	}
}

function isNode(value: unknown): value is AnyNode {
	return typeof value === 'object' && value !== null && 'type' in value && typeof value.type === 'string';
}

function isTypedNode(value: unknown): value is { type: string } {
	return typeof value === 'object' && value !== null && 'type' in value && typeof value.type === 'string';
}

function normalizeZero(value: number): number {
	return value === 0 ? 0 : value;
}

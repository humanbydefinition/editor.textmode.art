import type { CodeControl, ColorControl, SelectControl, SliderControl } from '../types';

const HEX_COLOR = /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/;
const FLOAT_SUFFIX = /[fF]$/;
const UINT_SUFFIX = /[uU]$/;

export function normalizeHexColor(value: string): string | null {
	const match = HEX_COLOR.exec(value.trim());
	if (!match) return null;
	const digits = match[1];
	const expanded =
		digits.length === 3 ? `${digits[0]}${digits[0]}${digits[1]}${digits[1]}${digits[2]}${digits[2]}` : digits;
	return `#${expanded.toLowerCase()}`;
}

export function formatControlValue(control: CodeControl, nextValue: number | boolean | string): string {
	switch (control.kind) {
		case 'slider':
			return formatSliderValue(control, nextValue);
		case 'toggle':
			return nextValue ? 'true' : 'false';
		case 'select':
			return formatSelectValue(control, nextValue);
		case 'color':
			return formatColorValue(control, nextValue);
	}
}

function formatSliderValue(control: SliderControl, nextValue: number | boolean | string): string {
	const safe = toFiniteNumber(nextValue, control.value);
	const clamped = Math.min(control.max, Math.max(control.min, safe));

	if (control.numericKind === 'float') {
		const decimals = decimalsFromStep(control.step);
		return formatFloat(clamped, decimals, control.language, control.rawText);
	}

	const rounded = normalizeZero(Math.round(clamped));
	if (control.numericKind === 'unsignedInteger') {
		const unsigned = Math.max(0, rounded);
		const suffix = control.language === 'glsl' ? (UINT_SUFFIX.exec(control.rawText)?.[0] ?? 'u') : '';
		return `${unsigned}${suffix}`;
	}

	return String(rounded);
}

function formatSelectValue(control: SelectControl, nextValue: number | boolean | string): string {
	if (control.valueType === 'string') {
		let escaped = String(nextValue).replaceAll('\\', '\\\\');
		if (control.quote === "'" || control.quote === '"') {
			escaped = escaped.replaceAll(control.quote, `\\${control.quote}`);
		}
		return escaped;
	}

	const fallback = typeof control.value === 'number' ? control.value : 0;
	const safe = toFiniteNumber(nextValue, fallback);

	if (control.numericKind === 'unsignedInteger') {
		const unsigned = normalizeZero(Math.max(0, Math.round(safe)));
		const suffix = control.language === 'glsl' ? (UINT_SUFFIX.exec(control.rawText)?.[0] ?? 'u') : '';
		return `${unsigned}${suffix}`;
	}

	if (control.numericKind === 'integer') {
		return String(normalizeZero(Math.round(safe)));
	}

	const normalized = normalizeZero(safe);
	let text = String(normalized);
	if (control.language === 'glsl') {
		if (!text.includes('.') && !/[eE]/.test(text)) {
			text += '.0';
		}
		const suffix = FLOAT_SUFFIX.exec(control.rawText)?.[0] ?? '';
		return `${text}${suffix}`;
	}
	return text;
}

function formatColorValue(control: ColorControl, nextValue: number | boolean | string): string {
	const normalized = normalizeHexColor(String(nextValue)) ?? normalizeHexColor(control.value) ?? '#000000';
	return control.uppercase ? normalized.toUpperCase() : normalized;
}

function decimalsFromStep(step: number): number {
	if (!Number.isFinite(step) || step <= 0) return 0;
	const text = String(step);
	const sciMatch = /^(\d+)(?:\.(\d+))?[eE]([+-]?\d+)$/.exec(text);
	if (sciMatch) {
		const fracLen = sciMatch[2]?.length ?? 0;
		const exponent = Number.parseInt(sciMatch[3], 10);
		return Math.min(20, Math.max(0, fracLen - exponent));
	}
	const dotIndex = text.indexOf('.');
	return dotIndex === -1 ? 0 : Math.min(20, text.length - dotIndex - 1);
}

function formatFloat(value: number, decimals: number, language: 'javascript' | 'glsl', rawText: string): string {
	const rounded = normalizeZero(Number(value.toFixed(decimals)));
	let text = rounded.toFixed(decimals);
	if (text.includes('.')) {
		text = text.replace(/\.?0+$/, '');
	}
	if (text === '-0') text = '0';
	if (language === 'glsl') {
		if (!text.includes('.')) text += '.0';
		const suffix = FLOAT_SUFFIX.exec(rawText)?.[0] ?? '';
		return `${text}${suffix}`;
	}
	return text;
}

function toFiniteNumber(value: number | boolean | string, fallback: number): number {
	const numeric = typeof value === 'number' ? value : Number(value);
	return Number.isFinite(numeric) ? numeric : fallback;
}

function normalizeZero(value: number): number {
	return value === 0 ? 0 : value;
}

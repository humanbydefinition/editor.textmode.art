import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { HexColorPicker } from 'react-colorful';

import { cn } from '@/shared/lib/cn';
import { Button } from './button';
import { ColorSwatch } from './color-swatch';
import { Input } from './input';
import { Popover, PopoverContent, PopoverTrigger } from './popover';

const SHORT_HEX = /^#?([0-9a-f]{3})$/i;
const FULL_HEX = /^#?([0-9a-f]{6})$/i;

function normalizeHexInput(value: string): string | null {
	const trimmed = value.trim();
	const shortMatch = SHORT_HEX.exec(trimmed);
	if (shortMatch) {
		return `#${[...shortMatch[1]].map((ch) => ch.repeat(2)).join('')}`.toLowerCase();
	}
	const fullMatch = FULL_HEX.exec(trimmed);
	if (!fullMatch) return null;
	return `#${fullMatch[1]}`.toLowerCase();
}

export interface ColorPickerProps {
	color: string;
	displayValue?: string;
	uppercase?: boolean;
	label: string;
	disabled?: boolean;
	className?: string;
	onOpen?: () => void;
	onPreview?: (color: string) => void;
	onApply: (color: string) => void;
	onCancel?: (initialColor: string, dirty: boolean) => void;
	onClose?: (finalColor: string, dirty: boolean) => void;
}

function formatHexDisplay(hex: string, uppercase: boolean): string {
	return uppercase ? hex.toUpperCase() : hex.toLowerCase();
}

export function ColorPicker({
	color,
	displayValue,
	uppercase = false,
	label,
	disabled = false,
	className,
	onOpen,
	onPreview,
	onApply,
	onCancel,
	onClose,
}: ColorPickerProps) {
	const [open, setOpen] = useState(false);
	const [draft, setDraft] = useState(color);
	const [input, setInput] = useState(() => formatHexDisplay(color, uppercase));
	const [showInvalid, setShowInvalid] = useState(false);

	const initialColorRef = useRef(color);
	const draftRef = useRef(color);
	const dirtyRef = useRef(false);
	const openRef = useRef(false);
	const settledRef = useRef(false);
	const onCloseRef = useRef(onClose);
	const supportId = useId();

	useEffect(() => {
		onCloseRef.current = onClose;
	}, [onClose]);

	useEffect(() => {
		return () => {
			if (openRef.current && !settledRef.current) {
				settledRef.current = true;
				openRef.current = false;
				onCloseRef.current?.(draftRef.current, dirtyRef.current);
			}
		};
	}, []);

	const normalized = useMemo(() => normalizeHexInput(input), [input]);
	const shownTriggerValue = displayValue ?? formatHexDisplay(color, uppercase);

	const handleOpenChange = (next: boolean) => {
		if (next) {
			if (disabled) return;
			initialColorRef.current = color;
			draftRef.current = color;
			dirtyRef.current = false;
			settledRef.current = false;
			openRef.current = true;
			setDraft(color);
			setInput(formatHexDisplay(color, uppercase));
			setShowInvalid(false);
			setOpen(true);
			onOpen?.();
			return;
		}

		openRef.current = false;
		setOpen(false);
		if (!settledRef.current) {
			settledRef.current = true;
			onClose?.(draftRef.current, dirtyRef.current);
		}
	};

	const previewValue = (raw: string) => {
		const next = normalizeHexInput(raw);
		if (!next) return;
		dirtyRef.current = true;
		draftRef.current = next;
		setDraft(next);
		setInput(formatHexDisplay(next, uppercase));
		setShowInvalid(false);
		onPreview?.(next);
	};

	const handleCancel = () => {
		settledRef.current = true;
		openRef.current = false;
		setOpen(false);
		onCancel?.(initialColorRef.current, dirtyRef.current);
	};

	const handleApply = () => {
		if (!normalized) {
			setShowInvalid(true);
			return;
		}
		settledRef.current = true;
		openRef.current = false;
		draftRef.current = normalized;
		setOpen(false);
		onApply(normalized);
	};

	const handleInputKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
		if (event.nativeEvent.isComposing) return;
		if (event.key === 'Enter') {
			event.preventDefault();
			handleApply();
		} else if (event.key === 'Escape') {
			event.preventDefault();
			event.stopPropagation();
			handleCancel();
		}
	};

	return (
		<Popover open={open && !disabled} onOpenChange={handleOpenChange}>
			<PopoverTrigger asChild>
				<button
					type="button"
					disabled={disabled}
					aria-label={label}
					data-slot="color-picker-trigger"
					onMouseDown={(event) => event.preventDefault()}
					className={cn(
						'inline-flex h-7 cursor-pointer items-center gap-2 rounded-md border border-white/10 bg-white/[0.06] px-2 font-mono text-[11px] tabular-nums text-zinc-200 transition-colors outline-none',
						'hover:border-white/20 hover:bg-white/10 hover:text-white focus-visible:ring-2 focus-visible:ring-ring/50',
						'disabled:cursor-not-allowed disabled:opacity-50',
						className
					)}
				>
					<ColorSwatch color={color} size="xs" aria-hidden="true" />
					<span>{shownTriggerValue}</span>
				</button>
			</PopoverTrigger>
			<PopoverContent
				side="left"
				align="start"
				collisionPadding={8}
				className="w-[236px]"
				onEscapeKeyDown={(event) => {
					event.preventDefault();
					handleCancel();
				}}
			>
				<div className="flex flex-col">
					<div className="flex items-center justify-between gap-2 border-b border-white/10 px-3 py-2.5">
						<span className="truncate text-xs font-medium lowercase text-zinc-100">{label}</span>
						<span className="inline-flex shrink-0 items-center gap-1.5 font-mono text-[11px] tabular-nums text-zinc-300">
							<ColorSwatch color={draft} size="xs" aria-hidden="true" />
							{formatHexDisplay(draft, uppercase)}
						</span>
					</div>

					<div className="flex flex-col gap-3 p-3">
						<div className="code-controls-color-picker rounded-md border border-white/10 bg-white/[0.04] p-1.5">
							<HexColorPicker color={draft} onChange={previewValue} />
						</div>

						<div className="flex flex-col gap-1">
							<Input
								value={input}
								className="bg-white/[0.06] hover:border-white/25"
								aria-label={`${label} hex value`}
								aria-describedby={showInvalid && !normalized ? supportId : undefined}
								aria-invalid={(showInvalid && !normalized) || undefined}
								autoComplete="off"
								autoCapitalize="none"
								autoCorrect="off"
								spellCheck={false}
								maxLength={7}
								onChange={(event) => {
									const raw = event.target.value;
									setInput(raw);
									const next = normalizeHexInput(raw);
									if (next) {
										dirtyRef.current = true;
										draftRef.current = next;
										setDraft(next);
										setShowInvalid(false);
										onPreview?.(next);
									}
								}}
								onKeyDown={handleInputKeyDown}
								onBlur={() => {
									if (!normalized) setShowInvalid(true);
								}}
							/>
							{showInvalid && !normalized ? (
								<p id={supportId} role="alert" className="text-[11px] leading-tight text-red-400">
									use #rgb or #rrggbb
								</p>
							) : null}
						</div>
					</div>

					<div className="flex items-center justify-end gap-2 border-t border-white/10 px-3 py-2.5">
						<Button
							type="button"
							variant="ghost"
							size="sm"
							onClick={handleCancel}
							className="h-7 px-2.5 text-xs text-zinc-300 hover:bg-white/10 hover:text-white"
						>
							cancel
						</Button>
						<Button
							type="button"
							size="sm"
							disabled={!normalized}
							onClick={handleApply}
							className="h-7 bg-zinc-100 px-3 text-xs text-zinc-950 hover:bg-white"
						>
							apply
						</Button>
					</div>
				</div>
			</PopoverContent>
		</Popover>
	);
}

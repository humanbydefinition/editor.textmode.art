import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { RotateCcw } from 'lucide-react';
import { cn } from '@/shared/lib/cn';
import { Slider } from '@/shared/ui/slider';
import { formatControlValue } from '../../model/formatControlValue';
import type { ControlChangePhase, SliderControl } from '../../types';

export interface SliderControlRowProps {
	control: SliderControl;
	modified: boolean;
	isActiveLine: boolean;
	isHovered: boolean;
	readOnly: boolean;
	onBeginEdit: () => void;
	onUpdateValue: (controlId: string, nextValue: number | boolean | string, phase: ControlChangePhase) => void;
	onEndEdit: () => void;
	onResetControl: (controlId: string) => void;
	onFocusControl: (controlId: string) => void;
	onHoverControl: (controlId: string | null) => void;
}

export function SliderControlRow({
	control,
	modified,
	isActiveLine,
	isHovered,
	readOnly,
	onBeginEdit,
	onUpdateValue,
	onEndEdit,
	onResetControl,
	onFocusControl,
	onHoverControl,
}: SliderControlRowProps) {
	const [editing, setEditing] = useState(false);
	const [draftValue, setDraftValue] = useState('');
	const editingRef = useRef(false);
	const draggingRef = useRef(false);
	const inputRef = useRef<HTMLInputElement>(null);
	const onEndEditRef = useRef(onEndEdit);

	useEffect(() => {
		onEndEditRef.current = onEndEdit;
	}, [onEndEdit]);

	useEffect(() => {
		return () => {
			if (draggingRef.current) {
				draggingRef.current = false;
				onEndEditRef.current();
			}
		};
	}, []);

	const isEditing = editing && !readOnly;

	useEffect(() => {
		if (!isEditing) return;
		const input = inputRef.current;
		if (!input) return;
		input.focus();
		input.select();
	}, [isEditing]);

	const displayValue = formatControlValue(control, control.value);
	const clampedValue = Math.min(control.max, Math.max(control.min, control.value));

	const startEditing = () => {
		if (readOnly) return;
		setDraftValue(displayValue.replace(/[fFuU]$/, ''));
		editingRef.current = true;
		setEditing(true);
	};

	const cancelEdit = () => {
		editingRef.current = false;
		setEditing(false);
	};

	const commitDraft = () => {
		if (!editingRef.current) return;
		editingRef.current = false;
		setEditing(false);
		if (readOnly) return;

		const parsed = parseNumericDraft(draftValue);
		if (parsed === null) return;

		const clamped = Math.min(control.max, Math.max(control.min, parsed));
		const snapped =
			Number.isFinite(control.step) && control.step > 0
				? Math.min(
						control.max,
						Math.max(
							control.min,
							control.min + Math.round((clamped - control.min) / control.step) * control.step
						)
					)
				: clamped;

		onBeginEdit();
		onUpdateValue(control.id, snapped, 'commit');
		onEndEdit();
	};

	const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
		if (event.nativeEvent.isComposing) return;
		if (event.key === 'Enter') {
			event.preventDefault();
			commitDraft();
		} else if (event.key === 'Escape') {
			event.preventDefault();
			cancelEdit();
		}
	};

	const handleBlur = () => {
		if (!editingRef.current) return;
		commitDraft();
	};

	const finishDragIfActive = () => {
		if (!draggingRef.current) return;
		draggingRef.current = false;
		onEndEdit();
	};

	return (
		<div
			data-control-id={control.id}
			onMouseEnter={() => onHoverControl(control.id)}
			onMouseLeave={() => onHoverControl(null)}
			className={cn(
				'flex min-h-9 flex-col gap-2 rounded-md px-2.5 py-2 transition-colors',
				isActiveLine ? 'bg-white/[0.06]' : isHovered ? 'bg-white/[0.05]' : 'hover:bg-white/[0.04]'
			)}
		>
			<div className="flex h-5 items-center justify-between gap-2">
				<div className="flex min-w-0 items-center gap-1.5">
					<button
						type="button"
						onClick={() => onFocusControl(control.id)}
						onMouseDown={(event) => event.preventDefault()}
						className="cursor-pointer truncate rounded-sm text-left text-xs font-medium leading-none lowercase text-zinc-200 transition-colors hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
					>
						{control.label}
					</button>
					{control.commitMode === 'release' && (
						<span
							title="applies on release"
							className="shrink-0 rounded border border-white/10 bg-white/5 px-1.5 py-0.5 font-mono text-[9px] leading-none text-zinc-400"
						>
							rel
						</span>
					)}
				</div>
				<div className="flex shrink-0 items-center gap-1">
					{modified && !readOnly && (
						<button
							type="button"
							aria-label={`Reset ${control.label}`}
							title="reset"
							onClick={() => onResetControl(control.id)}
							onMouseDown={(event) => event.preventDefault()}
							className="inline-flex size-5 cursor-pointer items-center justify-center rounded-full text-zinc-400 transition-colors hover:bg-white/10 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
						>
							<RotateCcw className="size-3" aria-hidden="true" />
						</button>
					)}
					{isEditing ? (
						<input
							ref={inputRef}
							type="text"
							inputMode="decimal"
							autoCorrect="off"
							autoCapitalize="none"
							spellCheck={false}
							aria-label={`${control.label} value`}
							value={draftValue}
							onChange={(event) => setDraftValue(event.target.value)}
							onKeyDown={handleKeyDown}
							onBlur={handleBlur}
							className="h-5 w-16 rounded border border-white/25 bg-zinc-950/90 px-1.5 text-right font-mono text-[11px] leading-none tabular-nums text-zinc-100 outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
						/>
					) : (
						<button
							type="button"
							disabled={readOnly}
							title={readOnly ? undefined : 'double-click to edit'}
							onDoubleClick={startEditing}
							onMouseDown={(event) => event.preventDefault()}
							className="min-w-8 cursor-pointer rounded px-1 py-0.5 text-right font-mono text-[11px] leading-none tabular-nums text-zinc-400 transition-colors hover:bg-white/5 hover:text-zinc-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50"
						>
							{displayValue}
						</button>
					)}
				</div>
			</div>
			<Slider
				min={control.min}
				max={control.max}
				step={control.step}
				value={[clampedValue]}
				disabled={readOnly}
				aria-label={control.label}
				className="py-1 [&_[data-slot=slider-range]]:bg-zinc-200 [&_[data-slot=slider-thumb]]:size-3.5 [&_[data-slot=slider-thumb]]:border-zinc-200 [&_[data-slot=slider-thumb]]:bg-zinc-950"
				onPointerDown={() => {
					if (readOnly || draggingRef.current) return;
					draggingRef.current = true;
					onBeginEdit();
				}}
				onPointerCancel={finishDragIfActive}
				onValueChange={(values) => {
					if (readOnly) return;
					const next = values[0];
					if (next === undefined) return;
					if (!draggingRef.current) {
						draggingRef.current = true;
						onBeginEdit();
					}
					onUpdateValue(control.id, next, 'drag');
				}}
				onValueCommit={(values) => {
					if (readOnly) return;
					const next = values[0];
					if (next !== undefined) {
						onUpdateValue(control.id, next, 'commit');
					}
					finishDragIfActive();
				}}
			/>
		</div>
	);
}

function parseNumericDraft(raw: string): number | null {
	const cleaned = raw.trim().replace(/[fFuU]$/, '');
	if (cleaned.length === 0) return null;
	const parsed = Number(cleaned);
	return Number.isFinite(parsed) ? parsed : null;
}

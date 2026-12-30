import { useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent } from 'react';
import { ChevronDown, ChevronRight, CornerUpRight, GripVertical, RotateCcw, X } from 'lucide-react';
import { cn } from '@/shared/lib/cn';
import { ScrollArea } from '@/shared/ui/scroll-area';
import { clampControlsPanelPosition, getKeyboardMoveDelta, type PanelPoint } from '../model/panelGeometry';
import type { CodeControl, ControlChangePhase } from '../types';
import { ColorControlRow } from './controls/ColorControlRow';
import { SelectControlRow } from './controls/SelectControlRow';
import { SliderControlRow } from './controls/SliderControlRow';
import { ToggleControlRow } from './controls/ToggleControlRow';

export interface CodeControlsPanelProps {
	controls: readonly CodeControl[];
	initialRaw: Readonly<Record<string, string>>;
	open: boolean;
	activeControlLine: number | null;
	hoveredControlId: string | null;
	autoExecute: boolean;
	readOnly: boolean;
	draggable?: boolean;
	position?: PanelPoint | null;
	onPositionChange?: (position: PanelPoint | null) => void;
	onClose: () => void;
	onBeginEdit: () => void;
	onUpdateValue: (controlId: string, nextValue: number | boolean | string, phase: ControlChangePhase) => void;
	onEndEdit: () => void;
	onResetControl: (controlId: string) => void;
	onResetAll: () => void;
	onFocusControl: (controlId: string) => void;
	onHoverControl: (controlId: string | null) => void;
	className?: string;
	style?: CSSProperties;
}

interface ControlGroup {
	name: string;
	controls: CodeControl[];
}

interface DragState {
	pointerId: number;
	startClientX: number;
	startClientY: number;
	originX: number;
	originY: number;
	width: number;
	height: number;
	moved: boolean;
}

const DRAG_THRESHOLD_PX = 3;

export function CodeControlsPanel({
	controls,
	initialRaw,
	open,
	activeControlLine,
	hoveredControlId,
	autoExecute,
	readOnly,
	draggable = false,
	position = null,
	onPositionChange,
	onClose,
	onBeginEdit,
	onUpdateValue,
	onEndEdit,
	onResetControl,
	onResetAll,
	onFocusControl,
	onHoverControl,
	className,
	style,
}: CodeControlsPanelProps) {
	const [collapsedGroups, setCollapsedGroups] = useState<Record<string, boolean>>({});
	const [isDragging, setIsDragging] = useState(false);
	const panelRef = useRef<HTMLElement>(null);
	const dragRef = useRef<DragState | null>(null);

	if (!open || controls.length === 0) return null;

	const isModified = (control: CodeControl): boolean =>
		Object.hasOwn(initialRaw, control.id) && control.rawText !== initialRaw[control.id];

	const hasAnyModified = controls.some(isModified);

	const ungrouped: CodeControl[] = [];
	const groupsByName = new Map<string, ControlGroup>();

	for (const control of controls) {
		if (!control.group) {
			ungrouped.push(control);
			continue;
		}
		let group = groupsByName.get(control.group);
		if (!group) {
			group = { name: control.group, controls: [] };
			groupsByName.set(control.group, group);
		}
		group.controls.push(control);
	}

	const groups = Array.from(groupsByName.values());

	const toggleGroup = (name: string) => {
		setCollapsedGroups((current) => ({ ...current, [name]: !current[name] }));
	};

	const startDrag = (event: PointerEvent<HTMLElement>) => {
		if (!draggable || !onPositionChange || event.button !== 0) return;
		const panel = panelRef.current;
		if (!panel) return;

		event.preventDefault();
		const rect = panel.getBoundingClientRect();
		dragRef.current = {
			pointerId: event.pointerId,
			startClientX: event.clientX,
			startClientY: event.clientY,
			originX: rect.left,
			originY: rect.top,
			width: rect.width,
			height: rect.height,
			moved: false,
		};
		event.currentTarget.setPointerCapture?.(event.pointerId);
	};

	const moveDrag = (event: PointerEvent<HTMLElement>) => {
		const drag = dragRef.current;
		if (!drag || drag.pointerId !== event.pointerId || !onPositionChange) return;

		const dx = event.clientX - drag.startClientX;
		const dy = event.clientY - drag.startClientY;
		if (!drag.moved) {
			if (Math.hypot(dx, dy) < DRAG_THRESHOLD_PX) return;
			drag.moved = true;
			setIsDragging(true);
		}

		const next = clampControlsPanelPosition(
			{
				x: drag.originX + dx,
				y: drag.originY + dy,
			},
			{ width: drag.width, height: drag.height },
			{ width: window.innerWidth, height: window.innerHeight }
		);
		onPositionChange(next);
	};

	const endDrag = (event: PointerEvent<HTMLElement>) => {
		const drag = dragRef.current;
		if (!drag || drag.pointerId !== event.pointerId) return;
		dragRef.current = null;
		setIsDragging(false);
		if (event.currentTarget.hasPointerCapture?.(event.pointerId)) {
			event.currentTarget.releasePointerCapture(event.pointerId);
		}
	};

	const handleMoveKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
		if (!draggable || !onPositionChange) return;
		if (event.key === 'Home') {
			event.preventDefault();
			onPositionChange(null);
			return;
		}
		const delta = getKeyboardMoveDelta(event);
		if (!delta) return;

		const panel = panelRef.current;
		if (!panel) return;
		event.preventDefault();
		const rect = panel.getBoundingClientRect();
		const next = clampControlsPanelPosition(
			{ x: rect.left + delta.x, y: rect.top + delta.y },
			{ width: rect.width, height: rect.height },
			{ width: window.innerWidth, height: window.innerHeight }
		);
		onPositionChange(next);
	};

	const renderRow = (control: CodeControl) => {
		const commonProps = {
			modified: isModified(control),
			isActiveLine: activeControlLine === control.lineNumber,
			isHovered: hoveredControlId === control.id,
			readOnly,
			onBeginEdit,
			onUpdateValue,
			onEndEdit,
			onResetControl,
			onFocusControl,
			onHoverControl,
		};

		switch (control.kind) {
			case 'slider':
				return <SliderControlRow key={control.id} control={control} {...commonProps} />;
			case 'toggle':
				return <ToggleControlRow key={control.id} control={control} {...commonProps} />;
			case 'select':
				return <SelectControlRow key={control.id} control={control} {...commonProps} />;
			case 'color':
				return <ColorControlRow key={control.id} control={control} {...commonProps} />;
		}
	};

	const footerMessage = readOnly ? 'read-only sketch' : !autoExecute ? 'auto-execute off — Ctrl+Enter to run' : null;
	const isDetached = draggable && position !== null;

	return (
		<section
			ref={panelRef}
			id="code-controls-panel"
			aria-label="Code controls"
			data-dragging={isDragging ? 'true' : undefined}
			data-detached={isDetached ? 'true' : undefined}
			style={style}
			className={cn(
				'flex flex-col overflow-hidden rounded-lg border bg-zinc-900/70 text-zinc-100 backdrop-blur-xl shadow-xl shadow-black/50 select-none transition-[border-color]',
				isDragging ? 'border-white/25' : 'border-white/10',
				className
			)}
		>
			<div className="flex h-10 shrink-0 items-center justify-between gap-2 border-b border-white/5 px-2.5">
				<div className="flex min-w-0 flex-1 items-center gap-1">
					{draggable && (
						<button
							type="button"
							data-controls-drag-handle=""
							aria-label="Move controls panel"
							title="drag to move (arrow keys, home to dock)"
							onPointerDown={startDrag}
							onPointerMove={moveDrag}
							onPointerUp={endDrag}
							onPointerCancel={endDrag}
							onLostPointerCapture={endDrag}
							onKeyDown={handleMoveKeyDown}
							onDoubleClick={() => onPositionChange?.(null)}
							className="inline-flex size-6 shrink-0 cursor-grab items-center justify-center rounded-md text-zinc-500 touch-none transition-colors hover:bg-white/5 hover:text-zinc-200 active:cursor-grabbing focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
						>
							<GripVertical className="size-3.5" aria-hidden="true" />
						</button>
					)}

					<div
						onPointerDown={draggable ? startDrag : undefined}
						onPointerMove={draggable ? moveDrag : undefined}
						onPointerUp={draggable ? endDrag : undefined}
						onPointerCancel={draggable ? endDrag : undefined}
						onLostPointerCapture={draggable ? endDrag : undefined}
						onDoubleClick={draggable && isDetached ? () => onPositionChange?.(null) : undefined}
						className={cn(
							'flex min-w-0 flex-1 items-center gap-2 py-1',
							draggable && 'cursor-grab touch-none active:cursor-grabbing'
						)}
					>
						<span className="truncate text-[13px] font-semibold leading-none tracking-tight text-zinc-50">
							controls
						</span>
						<span className="font-mono text-[11px] leading-none tabular-nums text-zinc-500">
							{controls.length}
						</span>
					</div>
				</div>

				<div className="flex shrink-0 items-center gap-0.5">
					{isDetached && (
						<button
							type="button"
							aria-label="Dock controls panel"
							title="dock to top-right"
							onClick={() => onPositionChange?.(null)}
							onMouseDown={(event) => event.preventDefault()}
							className="inline-flex size-7 cursor-pointer items-center justify-center rounded-full text-zinc-400 transition-colors hover:bg-white/10 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
						>
							<CornerUpRight className="size-3.5" aria-hidden="true" />
						</button>
					)}
					<button
						type="button"
						aria-label="Reset all controls"
						title="reset all"
						disabled={readOnly || !hasAnyModified}
						onClick={onResetAll}
						onMouseDown={(event) => event.preventDefault()}
						className="inline-flex size-7 cursor-pointer items-center justify-center rounded-full text-zinc-400 transition-colors hover:bg-white/10 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-35 disabled:hover:bg-transparent disabled:hover:text-zinc-400"
					>
						<RotateCcw className="size-3.5" aria-hidden="true" />
					</button>
					<button
						type="button"
						aria-label="Collapse controls panel"
						title="collapse (Ctrl+Shift+K)"
						onClick={onClose}
						onMouseDown={(event) => event.preventDefault()}
						className="inline-flex size-7 cursor-pointer items-center justify-center rounded-full text-zinc-400 transition-colors hover:bg-white/10 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
					>
						<X className="size-4" aria-hidden="true" />
					</button>
				</div>
			</div>

			<ScrollArea type="auto" className="min-h-0 flex-1 overflow-hidden">
				<div className="flex flex-col gap-3 p-2.5 pr-3">
					{ungrouped.length > 0 && <div className="flex flex-col gap-1">{ungrouped.map(renderRow)}</div>}

					{groups.map((group, index) => {
						const collapsed = Boolean(collapsedGroups[group.name]);
						return (
							<div
								key={group.name}
								className={cn(
									'flex flex-col gap-1',
									(ungrouped.length > 0 || index > 0) && 'border-t border-white/5 pt-2.5'
								)}
							>
								<button
									type="button"
									data-controls-group={group.name}
									aria-expanded={!collapsed}
									onClick={() => toggleGroup(group.name)}
									onMouseDown={(event) => event.preventDefault()}
									className="flex h-6 w-full cursor-pointer items-center justify-between gap-2 rounded-md px-2 text-left text-[11px] font-medium uppercase tracking-wider text-zinc-500 transition-colors hover:bg-white/5 hover:text-zinc-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
								>
									<span className="flex min-w-0 items-center gap-1.5">
										{collapsed ? (
											<ChevronRight className="size-3 shrink-0" aria-hidden="true" />
										) : (
											<ChevronDown className="size-3 shrink-0" aria-hidden="true" />
										)}
										<span className="truncate">{group.name}</span>
									</span>
									<span className="font-mono text-[10px] font-normal tabular-nums text-zinc-500">
										{group.controls.length}
									</span>
								</button>
								{!collapsed && (
									<div className="flex flex-col gap-1">{group.controls.map(renderRow)}</div>
								)}
							</div>
						);
					})}
				</div>
			</ScrollArea>

			{footerMessage && (
				<div className="flex shrink-0 items-center border-t border-white/5 px-3 py-2 text-[11px] text-zinc-400">
					{footerMessage}
				</div>
			)}
		</section>
	);
}

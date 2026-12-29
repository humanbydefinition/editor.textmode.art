import { RotateCcw } from 'lucide-react';
import { cn } from '@/shared/lib/cn';
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from '@/shared/ui/select';
import type { ControlChangePhase, SelectControl } from '../../types';

export interface SelectControlRowProps {
	control: SelectControl;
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

export function SelectControlRow({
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
}: SelectControlRowProps) {
	const useSegmented = control.options.length <= 4 && control.options.every((option) => String(option).length <= 10);
	const matchedIndex = control.options.findIndex((option) => option === control.value);
	const selectValue = matchedIndex >= 0 ? String(matchedIndex) : '__current__';

	const commitOption = (nextOption: string | number) => {
		if (readOnly || nextOption === control.value) return;
		onBeginEdit();
		onUpdateValue(control.id, nextOption, 'commit');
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
				<button
					type="button"
					onClick={() => onFocusControl(control.id)}
					onMouseDown={(event) => event.preventDefault()}
					className="min-w-0 cursor-pointer truncate rounded-sm text-left text-xs font-medium leading-none lowercase text-zinc-200 transition-colors hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
				>
					{control.label}
				</button>
				<div className="flex shrink-0 items-center gap-1">
					{useSegmented && matchedIndex === -1 && (
						<span className="font-mono text-[11px] leading-none text-zinc-500">
							{String(control.value)}
						</span>
					)}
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
				</div>
			</div>
			{useSegmented ? (
				<div
					role="radiogroup"
					aria-label={control.label}
					className="flex gap-0.5 rounded-md border border-white/10 bg-white/[0.05] p-0.5"
				>
					{control.options.map((option, index) => {
						const selected = option === control.value;
						return (
							<button
								key={`${index}-${String(option)}`}
								type="button"
								role="radio"
								aria-checked={selected}
								disabled={readOnly}
								onMouseDown={(event) => event.preventDefault()}
								onClick={() => commitOption(option)}
								className={cn(
									'h-7 flex-auto min-w-0 cursor-pointer truncate rounded-[5px] px-2 font-mono text-[11px] leading-none transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50',
									selected
										? 'bg-white/15 font-medium text-white shadow-xs'
										: 'text-zinc-400 hover:bg-white/5 hover:text-zinc-200'
								)}
							>
								{String(option)}
							</button>
						);
					})}
				</div>
			) : (
				<Select
					value={selectValue}
					disabled={readOnly}
					onValueChange={(rawIndex) => {
						if (readOnly || rawIndex === '__current__') return;
						const index = Number.parseInt(rawIndex, 10);
						const nextOption = control.options[index];
						if (nextOption === undefined) return;
						commitOption(nextOption);
					}}
				>
					<SelectTrigger aria-label={control.label} onMouseDown={(event) => event.preventDefault()}>
						<SelectValue>{String(control.value)}</SelectValue>
					</SelectTrigger>
					<SelectContent>
						<SelectGroup>
							{matchedIndex === -1 && (
								<SelectItem value="__current__" disabled>
									{String(control.value)}
								</SelectItem>
							)}
							{control.options.map((option, index) => (
								<SelectItem key={`${index}-${String(option)}`} value={String(index)}>
									{String(option)}
								</SelectItem>
							))}
						</SelectGroup>
					</SelectContent>
				</Select>
			)}
		</div>
	);
}

import { RotateCcw } from 'lucide-react';
import { cn } from '@/shared/lib/cn';
import { Switch } from '@/shared/ui/switch';
import type { ControlChangePhase, ToggleControl } from '../../types';

export interface ToggleControlRowProps {
	control: ToggleControl;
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

export function ToggleControlRow({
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
}: ToggleControlRowProps) {
	return (
		<div
			data-control-id={control.id}
			onMouseEnter={() => onHoverControl(control.id)}
			onMouseLeave={() => onHoverControl(null)}
			className={cn(
				'flex min-h-9 items-center justify-between gap-2 rounded-md px-2.5 py-2 transition-colors',
				isActiveLine ? 'bg-white/[0.06]' : isHovered ? 'bg-white/[0.05]' : 'hover:bg-white/[0.04]'
			)}
		>
			<button
				type="button"
				onClick={() => onFocusControl(control.id)}
				onMouseDown={(event) => event.preventDefault()}
				className="min-w-0 cursor-pointer truncate rounded-sm text-left text-xs font-medium leading-none lowercase text-zinc-200 transition-colors hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
			>
				{control.label}
			</button>
			<div className="flex h-5 shrink-0 items-center gap-1.5">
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
				<Switch
					checked={control.value}
					disabled={readOnly}
					aria-label={control.label}
					onCheckedChange={(checked) => {
						if (readOnly) return;
						onBeginEdit();
						onUpdateValue(control.id, checked, 'commit');
						onEndEdit();
					}}
				/>
			</div>
		</div>
	);
}

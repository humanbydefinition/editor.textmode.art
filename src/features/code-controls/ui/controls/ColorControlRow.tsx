import { RotateCcw } from 'lucide-react';
import { cn } from '@/shared/lib/cn';
import { ColorPicker } from '@/shared/ui/color-picker';
import type { ColorControl, ControlChangePhase } from '../../types';

export interface ColorControlRowProps {
	control: ColorControl;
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

export function ColorControlRow({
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
}: ColorControlRowProps) {
	const displayHex = control.uppercase ? control.value.toUpperCase() : control.value.toLowerCase();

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
			<div className="flex shrink-0 items-center gap-1.5">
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
				<ColorPicker
					color={control.value}
					displayValue={displayHex}
					uppercase={control.uppercase}
					label={control.label}
					disabled={readOnly}
					onOpen={() => {
						if (readOnly) return;
						onBeginEdit();
					}}
					onPreview={(nextColor) => {
						if (readOnly) return;
						onUpdateValue(control.id, nextColor, 'drag');
					}}
					onApply={(nextColor) => {
						if (readOnly) return;
						onUpdateValue(control.id, nextColor, 'commit');
						onEndEdit();
					}}
					onCancel={(initialColor, dirty) => {
						if (readOnly) return;
						if (dirty) {
							onUpdateValue(control.id, initialColor, 'commit');
						}
						onEndEdit();
					}}
					onClose={(finalColor, dirty) => {
						if (readOnly) return;
						if (dirty) {
							onUpdateValue(control.id, finalColor, 'commit');
						}
						onEndEdit();
					}}
				/>
			</div>
		</div>
	);
}

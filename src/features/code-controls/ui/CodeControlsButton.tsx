import { SlidersHorizontal } from 'lucide-react';
import { cn } from '@/shared/lib/cn';
import { FloatingActionButton } from '@/shared/ui/floating-action-button';

export interface CodeControlsButtonProps {
	count: number;
	open: boolean;
	onToggle: () => void;
	className?: string;
}

export function CodeControlsButton({ count, open, onToggle, className }: CodeControlsButtonProps) {
	if (count === 0) return null;

	return (
		<FloatingActionButton
			data-code-controls-trigger=""
			aria-label="Toggle code controls"
			aria-expanded={open}
			aria-controls="code-controls-panel"
			tooltip="controls (Ctrl+Shift+K)"
			onClick={onToggle}
			onMouseDown={(event) => event.preventDefault()}
			className={cn(
				'relative',
				open && 'border-white/20 bg-zinc-800/70 text-white ring-1 ring-white/15',
				className
			)}
		>
			<SlidersHorizontal className="h-[14px] w-[14px]" />
			{!open && (
				<span className="pointer-events-none absolute -top-1 -right-1 flex h-3.5 min-w-3.5 items-center justify-center rounded-full bg-zinc-100 px-1 font-mono text-[9px] font-semibold leading-none tabular-nums text-zinc-950">
					{count}
				</span>
			)}
		</FloatingActionButton>
	);
}

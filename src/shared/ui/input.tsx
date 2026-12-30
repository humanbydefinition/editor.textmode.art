import * as React from 'react';

import { cn } from '@/shared/lib/cn';

function Input({ className, type = 'text', ...props }: React.ComponentProps<'input'>) {
	return (
		<input
			type={type}
			data-slot="input"
			className={cn(
				'flex h-8 w-full min-w-0 rounded-md border border-white/10 bg-zinc-900/80 px-2.5 font-mono text-xs text-zinc-100 transition-colors outline-none',
				'placeholder:text-zinc-500 hover:border-white/20 focus-visible:border-white/30 focus-visible:ring-2 focus-visible:ring-ring/40',
				'aria-invalid:border-destructive disabled:cursor-not-allowed disabled:opacity-50',
				className
			)}
			{...props}
		/>
	);
}

export { Input };

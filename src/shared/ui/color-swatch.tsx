import { cva, type VariantProps } from 'class-variance-authority';
import * as React from 'react';

import { cn } from '@/shared/lib/cn';

const colorSwatchVariants = cva(
	'box-border shrink-0 rounded-[4px] border border-white/20 shadow-xs [background-clip:padding-box] data-[disabled]:pointer-events-none data-[disabled]:opacity-50',
	{
		variants: {
			size: {
				xs: 'size-3.5',
				sm: 'size-4',
				default: 'size-6',
				lg: 'size-8',
			},
		},
		defaultVariants: {
			size: 'default',
		},
	}
);

export interface ColorSwatchProps
	extends Omit<React.ComponentProps<'div'>, 'children'>, VariantProps<typeof colorSwatchVariants> {
	color?: string;
	disabled?: boolean;
}

function ColorSwatch({ color, size = 'default', disabled = false, className, style, ...props }: ColorSwatchProps) {
	const colorValue = color?.trim();

	return (
		<div
			role="img"
			aria-label={colorValue ? `color swatch: ${colorValue}` : 'no color selected'}
			aria-disabled={disabled || undefined}
			data-disabled={disabled ? '' : undefined}
			data-slot="color-swatch"
			{...props}
			className={cn(colorSwatchVariants({ size }), className)}
			style={{
				backgroundColor: colorValue || 'transparent',
				forcedColorAdjust: 'none',
				...style,
			}}
		/>
	);
}

export { ColorSwatch };

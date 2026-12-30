import * as React from 'react';
import * as SliderPrimitive from '@radix-ui/react-slider';
import { cn } from '@/shared/lib/cn';

const Slider = React.forwardRef<
	React.ElementRef<typeof SliderPrimitive.Root>,
	React.ComponentPropsWithoutRef<typeof SliderPrimitive.Root>
>(({ className, 'aria-label': ariaLabel, 'aria-labelledby': ariaLabelledBy, ...props }, ref) => (
	<SliderPrimitive.Root
		ref={ref}
		data-slot="slider"
		className={cn(
			'relative flex w-full touch-none select-none items-center cursor-pointer data-[disabled]:cursor-not-allowed data-[disabled]:opacity-50',
			className
		)}
		{...props}
	>
		<SliderPrimitive.Track
			data-slot="slider-track"
			className="relative h-1.5 w-full grow overflow-hidden rounded-full bg-zinc-800"
		>
			<SliderPrimitive.Range data-slot="slider-range" className="absolute h-full bg-emerald-500" />
		</SliderPrimitive.Track>
		<SliderPrimitive.Thumb
			data-slot="slider-thumb"
			aria-label={ariaLabel}
			aria-labelledby={ariaLabelledBy}
			className="block h-4 w-4 rounded-full border-2 border-emerald-500 bg-zinc-950 ring-offset-zinc-950 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50 hover:bg-zinc-800"
		/>
	</SliderPrimitive.Root>
));
Slider.displayName = SliderPrimitive.Root.displayName;

export { Slider };

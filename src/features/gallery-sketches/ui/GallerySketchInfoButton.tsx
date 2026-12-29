import { useCallback, useEffect, useRef, useState } from 'react';
import { Info, Share2 } from 'lucide-react';
import { FloatingActionButton } from '@/shared/ui/floating-action-button';
import { MOBILE_BREAKPOINT } from '@/types';
import type { GallerySketch } from '../types';
import { SketchMetaCard } from './SketchMetaCard';

interface GallerySketchInfoButtonProps {
	sketch: Pick<
		GallerySketch,
		| 'slug'
		| 'title'
		| 'description'
		| 'authorName'
		| 'license'
		| 'socialLinks'
		| 'interactive'
		| 'audio-reactive'
		| 'audioReactive'
	> | null;
	modified?: boolean;
	className?: string;
	autoOpenEnabled?: boolean;
	onShare: () => void;
	open?: boolean;
	onOpenChange?: (open: boolean) => void;
	hidePopover?: boolean;
}

export function GallerySketchInfoButton({
	sketch,
	modified = false,
	className,
	autoOpenEnabled = true,
	onShare,
	open: controlledOpen,
	onOpenChange,
	hidePopover = false,
}: GallerySketchInfoButtonProps) {
	const [internalOpen, setInternalOpen] = useState(false);
	const isControlled = controlledOpen !== undefined;
	const open = isControlled ? controlledOpen : internalOpen;
	const isControlledRef = useRef(isControlled);
	const onOpenChangeRef = useRef(onOpenChange);
	const previousSlugRef = useRef<string | null>(null);
	const sketchSlug = sketch?.slug ?? null;

	useEffect(() => {
		isControlledRef.current = isControlled;
		onOpenChangeRef.current = onOpenChange;
	}, [isControlled, onOpenChange]);

	const setOpen = useCallback((next: boolean) => {
		if (!isControlledRef.current) {
			setInternalOpen(next);
		}
		onOpenChangeRef.current?.(next);
	}, []);

	useEffect(() => {
		if (!autoOpenEnabled || !sketchSlug) {
			previousSlugRef.current = null;
			setOpen(false);
			return;
		}

		if (previousSlugRef.current !== sketchSlug) {
			const isDesktop = typeof window === 'undefined' || window.innerWidth >= MOBILE_BREAKPOINT;
			setOpen(isDesktop);
			previousSlugRef.current = sketchSlug;
		}
	}, [autoOpenEnabled, sketchSlug, setOpen]);

	if (!sketch) {
		return (
			<FloatingActionButton
				className={className}
				aria-label="Share sketch"
				onClick={onShare}
				onMouseDown={(event) => event.preventDefault()}
				tooltip="share sketch"
			>
				<Share2 className="h-[14px] w-[14px]" />
			</FloatingActionButton>
		);
	}

	return (
		<>
			<FloatingActionButton
				className={className}
				active={open}
				aria-label="Gallery sketch info"
				aria-expanded={open}
				onClick={() => setOpen(!open)}
				onMouseDown={(event) => event.preventDefault()}
				tooltip="sketch info"
			>
				<Info className="h-[14px] w-[14px]" />
			</FloatingActionButton>

			{!hidePopover && open && (
				<div className="fixed right-2 top-9 z-50 w-[min(calc(100vw-1rem),360px)] pointer-events-auto">
					<SketchMetaCard sketch={sketch} modified={modified} showDismiss onDismiss={() => setOpen(false)} />
				</div>
			)}
		</>
	);
}

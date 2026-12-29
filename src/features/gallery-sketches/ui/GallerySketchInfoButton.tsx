import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';
import { Info, Share2 } from 'lucide-react';
import { FloatingActionButton } from '@/shared/ui/floating-action-button';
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
	className?: string;
	autoOpenEnabled?: boolean;
	onShare: () => void;
	open?: boolean;
	onOpenChange?: (open: boolean) => void;
	hidePopover?: boolean;
	externalPanelRef?: RefObject<HTMLDivElement | null>;
}

export function GallerySketchInfoButton({
	sketch,
	className,
	autoOpenEnabled = true,
	onShare,
	open: controlledOpen,
	onOpenChange,
	hidePopover = false,
	externalPanelRef,
}: GallerySketchInfoButtonProps) {
	const [internalOpen, setInternalOpen] = useState(false);
	const isControlled = controlledOpen !== undefined;
	const open = isControlled ? controlledOpen : internalOpen;
	const isControlledRef = useRef(isControlled);
	const onOpenChangeRef = useRef(onOpenChange);
	const previousSlugRef = useRef<string | null>(null);
	const panelRef = useRef<HTMLDivElement | null>(null);
	const buttonRef = useRef<HTMLButtonElement | null>(null);
	const activePanelRef = externalPanelRef ?? panelRef;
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
			setOpen(true);
			previousSlugRef.current = sketchSlug;
		}
	}, [autoOpenEnabled, sketchSlug, setOpen]);

	useEffect(() => {
		if (!open) return;

		const handlePointerDown = (event: PointerEvent): void => {
			const target = event.target as Node | null;
			if (!target) return;
			if (activePanelRef.current?.contains(target) || buttonRef.current?.contains(target)) return;
			if (
				target instanceof Element &&
				target.closest(
					'#code-controls-panel, [data-code-controls-trigger], [data-slot="popover-content"], [data-slot="select-content"]'
				)
			) {
				return;
			}
			setOpen(false);
		};

		const handleKeyDown = (event: KeyboardEvent): void => {
			if (event.key === 'Escape') {
				setOpen(false);
			}
		};

		document.addEventListener('pointerdown', handlePointerDown, true);
		document.addEventListener('keydown', handleKeyDown);
		return () => {
			document.removeEventListener('pointerdown', handlePointerDown, true);
			document.removeEventListener('keydown', handleKeyDown);
		};
	}, [open, activePanelRef, setOpen]);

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
				ref={buttonRef}
				className={className}
				aria-label="Gallery sketch info"
				aria-expanded={open}
				onClick={() => setOpen(!open)}
				onMouseDown={(event) => event.preventDefault()}
				tooltip="sketch info"
			>
				<Info className="h-[14px] w-[14px]" />
			</FloatingActionButton>

			{!hidePopover && open && (
				<div
					ref={panelRef}
					className="fixed right-2 top-9 z-50 w-[min(calc(100vw-1rem),360px)] pointer-events-auto"
				>
					<SketchMetaCard sketch={sketch} showDismiss onDismiss={() => setOpen(false)} />
				</div>
			)}
		</>
	);
}

import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import { WelcomeDialog } from '@/features/onboarding';
import { SystemMenu } from '@/features/system-menu';
import { Toaster } from '@/shared/ui/sonner';
import { cn } from '@/shared/lib/cn';
import { useAppStore } from '@/platform/state/appStore';
import { ShareConsentDialog, ShareExportDialog, type ShareExportData } from '@/features/share';
import {
	CONTROLS_PANEL_TOP_CLEARANCE,
	CONTROLS_PANEL_VIEWPORT_GAP,
	CONTROLS_PANEL_WIDTH,
	CodeControlsButton,
	CodeControlsPanel,
	clampControlsPanelPosition,
	computeDockedControlsHeight,
	type PanelPoint,
} from '@/features/code-controls';
import { GallerySketchInfoButton, SketchMetaCard } from '@/features/gallery-sketches';
import { Lock } from 'lucide-react';
import { FloatingActionButton } from '@/shared/ui/floating-action-button';
import type { AppRuntime } from '@/app/runtime/AppRuntime';
import { MOBILE_BREAKPOINT } from '@/types';
import { RunnerUnavailableAlert } from './RunnerUnavailableAlert';
import { toast } from 'sonner';
import { AnalyticsConsentBanner } from '@/features/analytics-consent/ui/AnalyticsConsentBanner';

interface AppShellProps {
	actions: AppRuntime['actions'];
	layout: AppRuntime['layout'];
}

/**
 * Root component for the application.
 * Renders the editor pane and the UI shell layer.
 */
export function AppShell({ actions, layout }: AppShellProps) {
	const [welcomeOpen, setWelcomeOpen] = useState(true);

	// Local UI State for Share Export
	const [shareExportOpen, setShareExportOpen] = useState(false);
	const [shareExportData, setShareExportData] = useState<ShareExportData | null>(null);
	const [sketchInfoOpen, setSketchInfoOpen] = useState(false);
	const [sketchMetaHeight, setSketchMetaHeight] = useState(0);
	const [controlsPosition, setControlsPosition] = useState<PanelPoint | null>(null);
	const sketchMetaRef = useRef<HTMLDivElement | null>(null);
	const viewport = useViewportSize();
	const isDesktop = viewport.width >= MOBILE_BREAKPOINT;

	// Store State
	const autoExecute = useAppStore((state) => state.settings.autoExecute);
	const editorBackdrop = useAppStore((state) => state.settings.editorBackdrop);
	const error = useAppStore((state) => state.error);
	const textmodeHasLastWorking = useAppStore((state) => state.lastWorkingCode !== null);
	const setError = useAppStore((state) => state.setError);
	const sharePayload = useAppStore((state) => state.share.payload);
	const shareConsented = useAppStore((state) => state.share.consented);
	const sharePromptOpen = useAppStore((state) => state.share.promptOpen);
	const shareViewOnly = useAppStore((state) => state.share.viewOnly);
	const editorReadOnly = useAppStore((state) => state.editorReadOnly);
	const gallerySketch = useAppStore((state) => state.gallerySketch);
	const originalGallerySketch = useAppStore((state) => state.originalGallerySketch);
	const displayedGallerySketch = gallerySketch ?? originalGallerySketch;
	const isGallerySketchModified = Boolean(originalGallerySketch && !gallerySketch);
	const hasLocalSketch = actions.hasLocalSketch();
	const textmodeRunnerStatus = useAppStore((state) => state.runnerStatus);
	const audioInput = useAppStore((state) => state.audioInput);
	const controls = useAppStore((state) => state.controls);
	const controlInitialRaw = useAppStore((state) => state.controlInitialRaw);
	const controlsPanelOpen = useAppStore((state) => state.controlsPanelOpen);
	const activeControlLine = useAppStore((state) => state.activeControlLine);
	const hoveredControlId = useAppStore((state) => state.hoveredControlId);
	const showShareLock = Boolean(sharePayload && !shareConsented && !sharePromptOpen);
	const isShareLocked = Boolean(sharePayload && !shareConsented && !shareViewOnly);
	const showSketchMetaCard = !showShareLock && sketchInfoOpen && Boolean(displayedGallerySketch);

	useLayoutEffect(() => {
		if (!showSketchMetaCard) {
			setSketchMetaHeight(0);
			return;
		}
		const element = sketchMetaRef.current;
		if (!element) return;

		const measure = () => {
			setSketchMetaHeight(Math.ceil(element.getBoundingClientRect().height));
		};
		measure();

		if (typeof ResizeObserver === 'undefined') return;
		const observer = new ResizeObserver(measure);
		observer.observe(element);
		return () => observer.disconnect();
	}, [showSketchMetaCard, displayedGallerySketch]);

	const dockedControlsTop =
		showSketchMetaCard && sketchMetaHeight > 0
			? CONTROLS_PANEL_TOP_CLEARANCE + sketchMetaHeight + CONTROLS_PANEL_VIEWPORT_GAP
			: CONTROLS_PANEL_TOP_CLEARANCE;
	const desktopControlsHeight = computeDockedControlsHeight(
		viewport.height,
		controlsPosition ? CONTROLS_PANEL_VIEWPORT_GAP : dockedControlsTop
	);
	const clampedControlsPosition =
		isDesktop && controlsPosition
			? clampControlsPanelPosition(
					controlsPosition,
					{ width: CONTROLS_PANEL_WIDTH, height: desktopControlsHeight },
					viewport
				)
			: null;

	const desktopControlsStyle: CSSProperties | undefined = isDesktop
		? clampedControlsPosition
			? {
					left: `${clampedControlsPosition.x}px`,
					top: `${clampedControlsPosition.y}px`,
					width: `${CONTROLS_PANEL_WIDTH}px`,
					height: `${desktopControlsHeight}px`,
				}
			: {
					right: `${CONTROLS_PANEL_VIEWPORT_GAP}px`,
					top: `${dockedControlsTop}px`,
					width: `${CONTROLS_PANEL_WIDTH}px`,
					height: `${desktopControlsHeight}px`,
				}
		: undefined;

	useEffect(() => {
		const toastId = 'textmode-error';
		if (!error) {
			toast.dismiss(toastId);
			return;
		}

		toast.error('textmode pane error', {
			id: toastId,
			toasterId: ENGINE_ERROR_TOASTER_ID,
			description: getErrorDescription(error),
			duration: Number.POSITIVE_INFINITY,
			closeButton: true,
			action: textmodeHasLastWorking
				? {
						label: 'revert',
						onClick: () => {
							actions.revertToLastWorking();
						},
					}
				: undefined,
			onDismiss: () => {
				setError(null);
			},
		});
	}, [error, textmodeHasLastWorking, setError]);

	const handleShare = () => {
		const data = actions.getShareExportData();
		setShareExportData(data);
		setShareExportOpen(true);
	};

	const controlsPanelProps = {
		controls,
		initialRaw: controlInitialRaw,
		open: controlsPanelOpen,
		activeControlLine,
		hoveredControlId,
		autoExecute,
		readOnly: editorReadOnly,
		onClose: () => actions.setControlsPanelOpen(false),
		onBeginEdit: actions.beginControlEdit,
		onUpdateValue: actions.updateControlValue,
		onEndEdit: actions.endControlEdit,
		onResetControl: actions.resetControl,
		onResetAll: actions.resetAllControls,
		onFocusControl: actions.focusControlInEditor,
		onHoverControl: actions.hoverControl,
	};

	return (
		<>
			{/* Layout layer - single editor pane */}
			<div
				ref={(container) => {
					if (container) {
						layout.onTextmodeReady(container);
					}
				}}
				id="editor-panel-textmode"
				className={`layout-pane panel-editor ${editorBackdrop ? 'editor-backdrop' : ''}`}
			/>

			{/* UI shell layer - elevated above editors */}
			<div id="shell-container" className="fixed inset-0 z-[100] pointer-events-none">
				<RunnerUnavailableAlert status={textmodeRunnerStatus} onReconnect={actions.reloadSandbox} />

				<WelcomeDialog onOpenChange={setWelcomeOpen} />

				{!welcomeOpen && (
					<ShareConsentDialog
						onUnlockAndRun={actions.unlockAndRun}
						onUnlockOnly={actions.unlockOnly}
						onDiscard={actions.discardShare}
						onKeepLocked={actions.keepShareLocked}
					/>
				)}

				<ShareExportDialog
					open={shareExportOpen}
					data={shareExportData}
					onOpenChange={setShareExportOpen}
					onCopyLink={actions.copyShareExportUrl}
				/>

				{showShareLock && (
					<FloatingActionButton
						onClick={actions.openSharePrompt}
						tone="warning"
						className={cn('fixed bottom-2 right-2 z-50 pointer-events-auto', 'duration-200')}
						aria-label="Sketch locked (click to unlock)"
						tooltip="sketch locked - click to unlock"
					>
						<Lock className="w-[14px] h-[14px]" />
					</FloatingActionButton>
				)}

				{/* Main UI - hidden when welcome modal is open, with smooth transition */}
				<div
					className={cn(
						'transition-opacity duration-500 ease-out pointer-events-none',
						welcomeOpen ? 'opacity-0' : 'opacity-100'
					)}
				>
					{(!showShareLock || shareViewOnly) && (
						<div className="fixed top-2 right-2 z-50 flex items-center gap-2 pointer-events-none">
							{!isShareLocked && (
								<CodeControlsButton
									count={controls.length}
									open={controlsPanelOpen}
									onToggle={actions.toggleControlsPanel}
									className="pointer-events-auto"
								/>
							)}
							{!showShareLock && (
								<>
									<GallerySketchInfoButton
										sketch={displayedGallerySketch}
										modified={isGallerySketchModified}
										autoOpenEnabled={!welcomeOpen}
										onShare={handleShare}
										open={sketchInfoOpen}
										onOpenChange={setSketchInfoOpen}
										hidePopover
										className="pointer-events-auto"
									/>

									<SystemMenu
										onShare={handleShare}
										onRandomize={actions.randomize}
										onMakeRandomChange={actions.makeRandomChange}
										onResetRunners={actions.reloadSandbox}
										isGallerySketchActive={Boolean(gallerySketch)}
										hasLocalSketch={hasLocalSketch}
										onRestoreLocalSketch={actions.restoreLocalSketch}
										audioInput={audioInput}
										onEnableAudioInput={actions.enableAudioInput}
										onDisableAudioInput={actions.disableAudioInput}
										onRefreshAudioInputDevices={actions.refreshAudioInputDevices}
										onSelectAudioInputDevice={actions.selectAudioInputDevice}
									/>
								</>
							)}
						</div>
					)}

					{showSketchMetaCard && displayedGallerySketch && (
						<div
							ref={sketchMetaRef}
							className="fixed right-2 top-10 z-40 w-[min(calc(100vw-1rem),360px)] pointer-events-auto"
						>
							<SketchMetaCard
								sketch={displayedGallerySketch}
								modified={isGallerySketchModified}
								showDismiss
								onDismiss={() => setSketchInfoOpen(false)}
							/>
						</div>
					)}

					{!isShareLocked && (
						<CodeControlsPanel
							{...controlsPanelProps}
							draggable={isDesktop}
							position={clampedControlsPosition}
							onPositionChange={setControlsPosition}
							style={desktopControlsStyle}
							className={cn(
								'fixed z-40 pointer-events-auto',
								!isDesktop && 'inset-x-2 bottom-2 h-[300px] max-h-[42dvh]'
							)}
						/>
					)}
				</div>
			</div>
			<Toaster />
			<Toaster
				id={ENGINE_ERROR_TOASTER_ID}
				position="bottom-left"
				visibleToasts={2}
				swipeDirections={[]}
				offset={8}
				className="pointer-events-auto"
			/>
			<AnalyticsConsentBanner />
		</>
	);
}

const ENGINE_ERROR_TOASTER_ID = 'engine-errors';

function getErrorDescription(error: { message: string; line?: number; column?: number }): string {
	const location =
		error.line !== undefined ? `line ${error.line}${error.column !== undefined ? `:${error.column}` : ''}` : null;

	return location ? `${location}: ${error.message}` : error.message;
}

function useViewportSize(): { width: number; height: number } {
	const [size, setSize] = useState(() =>
		typeof window === 'undefined'
			? { width: 1440, height: 900 }
			: { width: window.innerWidth, height: window.innerHeight }
	);

	useEffect(() => {
		if (typeof window === 'undefined') return;
		const update = () => {
			setSize((current) =>
				current.width === window.innerWidth && current.height === window.innerHeight
					? current
					: { width: window.innerWidth, height: window.innerHeight }
			);
		};
		update();
		window.addEventListener('resize', update);
		return () => window.removeEventListener('resize', update);
	}, []);

	return size;
}

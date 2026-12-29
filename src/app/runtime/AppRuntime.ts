import {
	buildControlEdit,
	buildResetAllEdits,
	buildResetControlEdit,
} from '@/features/code-controls/model/applyControlEdit';
import { parseControls } from '@/features/code-controls/model/parseControls';
import type { ControlChangePhase } from '@/features/code-controls/types';
import { ShareManager, type ShareExportData } from '@/features/share';
import { GalleryManager, type GallerySketch } from '@/features/gallery-sketches';
import { installShortcuts, type ShortcutActions } from '@/platform/input/shortcuts';
import { makeRandomChange } from './CodeRandomizer';
import { TextmodeEngine, type TextmodeEngineContext } from '@/textmode/TextmodeEngine';
import { useAppStore } from '@/platform/state/appStore';
import { EditorStorage, editorStorage } from '@/platform/storage/EditorStorage';
import { AudioInputController } from '@/platform/audio/AudioInputController';

import { MOBILE_BREAKPOINT, type AppSettings } from '@/types';
import type { SharePayload } from '@/features/share/model/sharePayload';

const getAppState = useAppStore.getState;
const CONTROL_PARSE_DEBOUNCE_MS = 120;

/**
 * Main application composition root.
 * Orchestrates the textmode engine, share workflow, and UI.
 * Instantiated from within a React component (EditorApp).
 */
export class AppRuntime {
	private readonly storage: EditorStorage;

	private readonly textmodeEngine: TextmodeEngine;
	private readonly shareManager: ShareManager;
	private readonly galleryManager: GalleryManager;
	private readonly audioInput: AudioInputController;

	/** Stable action references for React context (never change after construction). */
	readonly actions;
	/** Stable layout callbacks for React context. */
	readonly layout;

	private textmodeContainer: HTMLElement | null = null;
	private removeShortcuts: (() => void) | null = null;
	private storeUnsubscribers: Array<() => void> = [];
	private initialized = false;
	private lifecycleId = 0;
	private runnerReconnectTimer: number | null = null;
	private controlParseTimer: number | null = null;

	constructor() {
		this.storage = editorStorage;

		// Create engine directly
		this.textmodeEngine = new TextmodeEngine();
		this.audioInput = new AudioInputController();

		this.shareManager = new ShareManager({
			getShare: () => getAppState().share,
			setSharePayload: (payload) => getAppState().setSharePayload(payload),
			setShareConsented: (consented) => getAppState().setShareConsented(consented),
			setSharePromptOpen: (open) => getAppState().setSharePromptOpen(open),
			setShareViewOnly: (viewOnly) => getAppState().setShareViewOnly(viewOnly),
			setEditorReadOnly: (readOnly) => this.setEditorReadOnly(readOnly),
			applyPayload: (payload) => this.applySharePayload(payload),
			focusEditor: () => this.focusEditor(),
			restoreMainSketch: () => this.restoreMainSketch(),
			runCode: () => this.textmodeEngine.run(),
			replaceUrl: (url) => window.history.replaceState(null, '', url),
		});

		this.galleryManager = new GalleryManager({
			getGallerySketch: () => getAppState().gallerySketch,
			getOriginalGallerySketch: () => getAppState().originalGallerySketch,
			setGallerySketch: (sketch) => getAppState().setGallerySketch(sketch),
			clearGallerySketches: () => getAppState().clearGallerySketches(),
			setSharePayload: (payload) => getAppState().setSharePayload(payload),
			setError: (error) => getAppState().setError(error),
			applyGallerySketch: (sketch) => this.applyGallerySketch(sketch),
			replaceUrl: (url) => window.history.replaceState(null, '', url),
		});

		this.actions = {
			randomize: () => this.loadRandomGallerySketch(),
			makeRandomChange: () => this.makeRandomChange(),
			reloadSandbox: () => this.reloadTextmodeSandbox(),
			hasLocalSketch: () => this.hasLocalSketch(),
			restoreLocalSketch: () => this.restoreLocalSketch(),
			revertToLastWorking: () => this.textmodeEngine.revertToLastWorking(),
			enableAudioInput: (deviceId?: string) => this.audioInput.enable(deviceId),
			disableAudioInput: () => this.audioInput.disable(),
			refreshAudioInputDevices: () => this.audioInput.refresh(),
			selectAudioInputDevice: (deviceId: string) => this.audioInput.select(deviceId),
			unlockAndRun: () => this.shareManager.unlockAndRun(),
			unlockOnly: () => this.shareManager.unlockOnly(),
			discardShare: () => this.shareManager.discard(),
			openSharePrompt: () => this.shareManager.openPrompt(),
			keepShareLocked: () => this.shareManager.keepLocked(),
			copyShareExportUrl: (url: string) => this.copyShareExportUrl(url),
			getShareExportData: () => this.getShareExportData(),
			beginControlEdit: () => this.beginControlEdit(),
			updateControlValue: (controlId: string, nextValue: number | boolean | string, phase: ControlChangePhase) =>
				this.updateControlValue(controlId, nextValue, phase),
			endControlEdit: () => this.endControlEdit(),
			resetControl: (controlId: string) => this.resetControl(controlId),
			resetAllControls: () => this.resetAllControls(),
			focusControlInEditor: (controlId: string) => this.focusControlInEditor(controlId),
			hoverControl: (controlId: string | null) => this.hoverControl(controlId),
			toggleControlsPanel: () => this.toggleControlsPanel(),
			setControlsPanelOpen: (open: boolean) => getAppState().setControlsPanelOpen(open, { userInitiated: true }),
		};

		this.layout = {
			onTextmodeReady: (container: HTMLElement) => this.handleTextmodePaneReady(container),
		};
	}

	private get settings(): AppSettings {
		return getAppState().settings;
	}

	init(): void {
		if (this.initialized) return;

		this.audioInput.init((frame) => {
			this.textmodeEngine.sendAudioData({
				fft: frame.fft,
				waveform: frame.waveform,
				timestamp: frame.timestamp,
			});
		});
		this.initializeApp();
	}

	dispose(): void {
		this.lifecycleId += 1;
		this.clearRunnerReconnectTimer();
		this.clearControlParseTimer();
		this.removeShortcuts?.();
		this.removeShortcuts = null;
		this.audioInput.dispose();
		this.shareManager.dispose();

		for (const unsubscribe of this.storeUnsubscribers) {
			unsubscribe();
		}
		this.storeUnsubscribers = [];

		this.textmodeContainer = null;
		if (this.textmodeEngine.isInitialized()) {
			this.textmodeEngine.dispose();
		}
		getAppState().resetControlsState();
		getAppState().setEditorReadOnly(false);
		getAppState().setRunnerStatus('connected');

		this.initialized = false;
	}

	// ----- Engine lifecycle (inlined from EngineLifecycle) -----

	private maybeInitializeEngine(): void {
		if (!this.initialized || this.textmodeEngine.isInitialized() || !this.textmodeContainer) {
			return;
		}

		this.bootstrapEngine(this.textmodeContainer);
	}

	private bootstrapEngine(container: HTMLElement): void {
		this.textmodeEngine.init(this.createEngineContext(container));
		if (!this.initialized) return;

		this.syncControlsFromCode(this.textmodeEngine.getCode() || this.getInitialCode(), { resetInitials: true });
		this.shareManager.setInitialReadOnlyIfNeeded();
		this.shareManager.attachInteractionGuards();

		if (!this.removeShortcuts) {
			this.removeShortcuts = installShortcuts(this.createShortcutActions());
		}

		if (this.storeUnsubscribers.length === 0) {
			this.registerStoreSubscriptions();
		}
	}

	private createEngineContext(editorContainer: HTMLElement): TextmodeEngineContext {
		const lifecycleId = this.lifecycleId;
		return {
			editorContainer,
			visualContainer: document.body,
			getSettings: () => getAppState().settings,
			controllerState: {
				clearError: () => getAppState().setError(null),
				setError: (error) => getAppState().setError(error),
				getLastWorkingCode: () => getAppState().lastWorkingCode,
				setLastWorkingCode: (code) => getAppState().setLastWorkingCode(code),
			},
			isExecutionLocked: () => this.shareManager.lockExecutionIfNeeded(),
			onCodeChanged: (code) => {
				this.galleryManager.syncActiveSketchWithCode(code);
				this.scheduleControlsParse(code);
			},
			onCursorLineChanged: (line) => getAppState().setActiveControlLine(line),
			callbacks: {
				onSaveCode: (code: string) => this.storage.saveCode(code),
			},
			getInitialCode: () => this.getInitialCode(),
			toggleUI: () => this.toggleUIVisibility(),
			changeFontSize: (delta) => this.changeFontSize(delta),
			onRunnerConnected: () => {
				if (this.lifecycleId !== lifecycleId) return;
				getAppState().setRunnerStatus('connected');
			},
			onRunnerDisconnected: () => {
				if (this.lifecycleId !== lifecycleId) return;
				getAppState().setRunnerStatus('unavailable');
			},
		};
	}

	private initializeApp(): void {
		if (this.initialized) return;

		const loadedSettings = this.storage.loadSettings();
		getAppState().setSettings(loadedSettings);
		this.shareManager.hydrateFromLocation(window.location);
		if (!getAppState().share.payload) {
			this.galleryManager.hydrateFromLocation(window.location);
			this.replaceUnknownEditorPath(window.location);
			this.loadInitialRandomGallerySketchIfNeeded();
		} else {
			this.galleryManager.clear();
		}

		this.initialized = true;
		this.maybeInitializeEngine();
	}

	private getInitialCode(): string {
		return (
			getAppState().share.payload?.engines.textmode ??
			getAppState().gallerySketch?.textmodeCode ??
			this.storage.loadCode() ??
			''
		);
	}

	private getShareExportData(): ShareExportData {
		return {
			createdAt: Date.now(),
			textmodeCode: this.textmodeEngine.getCode(),
		};
	}

	private copyShareExportUrl(url: string): void {
		if (navigator.clipboard?.writeText) {
			navigator.clipboard.writeText(url).catch(() => this.fallbackCopy(url));
			return;
		}
		this.fallbackCopy(url);
	}

	private fallbackCopy(value: string): void {
		window.prompt('Copy this link to share your sketch:', value);
	}

	private toggleUIVisibility(): void {
		getAppState().updateSettings({ uiVisible: !this.settings.uiVisible });
	}

	private changeFontSize(delta: number): void {
		const fontSize = Math.min(32, Math.max(10, this.settings.fontSize + delta));
		if (fontSize !== this.settings.fontSize) {
			getAppState().updateSettings({ fontSize });
		}
	}

	private applySharePayload(payload: SharePayload): void {
		if (!this.textmodeEngine.isInitialized()) return;
		const code = payload.engines.textmode;
		if (typeof code !== 'string') return;
		this.textmodeEngine.setCode(code, { silent: true });
		this.syncControlsFromCode(code, { resetInitials: true });
	}

	private hasLocalSketch(): boolean {
		return this.storage.loadCode() !== null;
	}

	private restoreLocalSketch(): boolean {
		if (!this.textmodeEngine.isInitialized() || !getAppState().gallerySketch) return false;
		const code = this.storage.loadCode();
		if (code === null) return false;

		this.galleryManager.clear();
		this.replaceEditorUrl('/');
		this.textmodeEngine.replaceAndRun(code, 'reset-runtime');
		this.syncControlsFromCode(code, { resetInitials: true });
		return true;
	}

	private restoreMainSketch(): void {
		if (!this.textmodeEngine.isInitialized()) return;

		const code = this.storage.loadCode();
		if (code !== null) {
			this.galleryManager.clear();
			this.replaceEditorUrl('/');
			this.textmodeEngine.replaceAndRun(code, 'reset-runtime');
			this.syncControlsFromCode(code, { resetInitials: true });
			return;
		}

		this.galleryManager.clear();
		this.loadRandomGallerySketch();
	}

	private setEditorReadOnly(readOnly: boolean): void {
		this.textmodeEngine.setReadOnly(readOnly);
		getAppState().setEditorReadOnly(readOnly);
	}

	private focusEditor(): void {
		this.textmodeEngine.focus();
	}

	private handleTextmodePaneReady(container: HTMLElement): void {
		this.textmodeContainer = container;
		this.maybeInitializeEngine();
	}

	private applyGallerySketch(sketch: GallerySketch): void {
		if (!this.textmodeEngine.isInitialized()) return;

		const code = sketch.textmodeCode;
		this.textmodeEngine.replaceAndRun(code, 'reset-runtime');
		this.syncControlsFromCode(code, { resetInitials: true });
	}

	private reloadTextmodeSandbox(): void {
		if (!this.textmodeEngine.isInitialized()) return;

		this.textmodeEngine.reloadSandbox();
		this.markRunnerReconnecting();
	}

	private markRunnerReconnecting(): void {
		getAppState().setRunnerStatus('reconnecting');
		this.clearRunnerReconnectTimer();
		this.runnerReconnectTimer = window.setTimeout(() => {
			this.runnerReconnectTimer = null;
			if (getAppState().runnerStatus === 'reconnecting') {
				getAppState().setRunnerStatus('unavailable');
			}
		}, 10000);
	}

	private clearRunnerReconnectTimer(): void {
		if (this.runnerReconnectTimer === null) return;
		window.clearTimeout(this.runnerReconnectTimer);
		this.runnerReconnectTimer = null;
	}

	private canEditControls(): boolean {
		const state = getAppState();
		return (
			this.textmodeEngine.isInitialized() &&
			!state.editorReadOnly &&
			!(state.share.payload && !state.share.consented)
		);
	}

	private syncControlsFromCode(code: string, options?: { resetInitials?: boolean }): void {
		this.clearControlParseTimer();
		const result = parseControls(code);
		this.textmodeEngine.setControlMarkers(result.diagnostics);
		if (result.syntaxError) return;
		getAppState().setParsedControls(result.controls, { resetInitials: options?.resetInitials });
		this.textmodeEngine.setControlDirectiveDecorations(result.controls.map((control) => control.directiveRange));
	}

	private scheduleControlsParse(code: string): void {
		this.clearControlParseTimer();
		this.controlParseTimer = window.setTimeout(() => {
			this.controlParseTimer = null;
			this.syncControlsFromCode(code, { resetInitials: false });
		}, CONTROL_PARSE_DEBOUNCE_MS);
	}

	private clearControlParseTimer(): void {
		if (this.controlParseTimer === null) return;
		window.clearTimeout(this.controlParseTimer);
		this.controlParseTimer = null;
	}

	private beginControlEdit(): void {
		if (!this.canEditControls()) return;
		this.textmodeEngine.pushUndoStop();
	}

	private updateControlValue(
		controlId: string,
		nextValue: number | boolean | string,
		phase: ControlChangePhase
	): void {
		if (!this.canEditControls()) return;
		const control = getAppState().controls.find((candidate) => candidate.id === controlId);
		if (!control) return;
		const edit = buildControlEdit(control, nextValue);
		const applied = this.textmodeEngine.applyControlEdit(edit, { phase, commitMode: control.commitMode });
		if (applied) {
			this.syncControlsFromCode(this.textmodeEngine.getCode(), { resetInitials: false });
		}
	}

	private endControlEdit(): void {
		if (!this.canEditControls()) return;
		this.textmodeEngine.pushUndoStop();
	}

	private resetControl(controlId: string): void {
		if (!this.canEditControls()) return;
		const state = getAppState();
		const control = state.controls.find((candidate) => candidate.id === controlId);
		const initialRaw = Object.hasOwn(state.controlInitialRaw, controlId)
			? state.controlInitialRaw[controlId]
			: undefined;
		if (!control || initialRaw === undefined || control.rawText === initialRaw) return;
		this.textmodeEngine.pushUndoStop();
		const edit = buildResetControlEdit(control, initialRaw);
		this.textmodeEngine.applyControlEdit(edit, { phase: 'commit', commitMode: control.commitMode });
		this.textmodeEngine.pushUndoStop();
		this.syncControlsFromCode(this.textmodeEngine.getCode(), { resetInitials: false });
	}

	private resetAllControls(): void {
		if (!this.canEditControls()) return;
		const state = getAppState();
		const edits = buildResetAllEdits(state.controls, state.controlInitialRaw);
		if (edits.length === 0) return;
		this.textmodeEngine.pushUndoStop();
		this.textmodeEngine.applyControlEdits(edits, { phase: 'commit', commitMode: 'live' });
		this.textmodeEngine.pushUndoStop();
		this.syncControlsFromCode(this.textmodeEngine.getCode(), { resetInitials: false });
	}

	private focusControlInEditor(controlId: string): void {
		const control = getAppState().controls.find((candidate) => candidate.id === controlId);
		if (control) {
			this.textmodeEngine.revealRange(control.valueRange);
		}
	}

	private hoverControl(controlId: string | null): void {
		getAppState().setHoveredControlId(controlId);
		if (!controlId) {
			this.textmodeEngine.setControlHighlight(null);
			return;
		}
		const control = getAppState().controls.find((candidate) => candidate.id === controlId);
		this.textmodeEngine.setControlHighlight(control ? control.valueRange : null);
	}

	private toggleControlsPanel(): void {
		const { share } = getAppState();
		if (share.payload && !share.consented && !share.viewOnly) return;
		getAppState().toggleControlsPanel();
	}

	// ----- End engine lifecycle -----

	private createShortcutActions(): ShortcutActions {
		return {
			changeFontSize: (delta) => this.changeFontSize(delta),
			toggleAutoExecute: () => {
				const s = this.settings;
				getAppState().updateSettings({ autoExecute: !s.autoExecute });
			},
			toggleControlsPanel: () => this.toggleControlsPanel(),
			toggleEditorBackdrop: () => {
				const s = this.settings;
				getAppState().updateSettings({ editorBackdrop: !s.editorBackdrop });
			},
			hardReset: () => this.textmodeEngine.resetRuntime(),
			toggleUIVisibility: () => this.toggleUIVisibility(),
		};
	}

	private registerStoreSubscriptions(): void {
		const settingsUnsubscribe = useAppStore.subscribe(
			(state) => state.settings,
			(settings) => {
				this.storage.saveSettings(settings);
				this.textmodeEngine.updateSettings(settings);
			}
		);

		const uiVisibilityUnsubscribe = useAppStore.subscribe(
			(state) => state.settings.uiVisible,
			(uiVisible) => {
				const container = document.getElementById('app-container');
				if (container) {
					container.style.display = uiVisible ? '' : 'none';
				}
			}
		);

		this.storeUnsubscribers.push(settingsUnsubscribe, uiVisibilityUnsubscribe);
	}

	private async makeRandomChange(): Promise<boolean> {
		const code = this.textmodeEngine.getCode();
		const newCode = makeRandomChange(code);

		if (code === newCode) return false;

		const accepted = await this.textmodeEngine.tryReplaceAndRun(newCode);
		if (accepted) {
			getAppState().setGallerySketch(null);
			this.syncControlsFromCode(newCode, { resetInitials: false });
			// On mobile, avoid forcing editor focus to prevent opening the software keyboard.
			if (window.innerWidth > MOBILE_BREAKPOINT) {
				this.focusEditor();
			}
		}

		return accepted;
	}

	private loadRandomGallerySketch(): boolean {
		if (!this.textmodeEngine.isInitialized()) return false;
		return this.galleryManager.loadRandom();
	}

	private loadInitialRandomGallerySketchIfNeeded(): void {
		if (window.location.pathname !== '/' || getAppState().gallerySketch || this.hasLocalSketch()) return;
		this.galleryManager.loadRandom();
	}

	private replaceUnknownEditorPath(location: Location): void {
		if (location.pathname === '/') return;
		if (getAppState().gallerySketch) return;
		this.replaceEditorUrl('/');
	}

	private replaceEditorUrl(url: string): void {
		window.history.replaceState(null, '', url);
	}
}

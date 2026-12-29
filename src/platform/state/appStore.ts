/**
 * Centralized application state. Audio remains separate because its controller
 * owns a non-trivial browser lifecycle; the rest is direct application state.
 */
import { create, type StateCreator } from 'zustand';
import { devtools, subscribeWithSelector } from 'zustand/middleware';
import type { GallerySketch } from '@/features/gallery-sketches';
import type { SharePayload } from '@/features/share/model/sharePayload';
import { DEFAULT_SETTINGS, type AppSettings, type CodeError } from '@/types';
import { createAudioSlice, type AudioSlice } from './slices/audioSlice';
import { createControlsSlice, type ControlsSlice } from './slices/controlsSlice';

export type RunnerStatus = 'connected' | 'unavailable' | 'reconnecting';

export interface AppState extends AudioSlice, ControlsSlice {
	settings: AppSettings;
	error: CodeError | null;
	lastWorkingCode: string | null;
	runnerStatus: RunnerStatus;
	editorReadOnly: boolean;
	share: {
		payload: SharePayload | null;
		consented: boolean;
		promptOpen: boolean;
		viewOnly: boolean;
	};
	gallerySketch: GallerySketch | null;
	originalGallerySketch: GallerySketch | null;

	setSettings: (settings: AppSettings) => void;
	updateSettings: (settings: Partial<AppSettings>) => void;
	setError: (error: CodeError | null) => void;
	setLastWorkingCode: (code: string | null) => void;
	setRunnerStatus: (status: RunnerStatus) => void;
	setEditorReadOnly: (readOnly: boolean) => void;
	setSharePayload: (payload: SharePayload | null) => void;
	setShareConsented: (consented: boolean) => void;
	setSharePromptOpen: (open: boolean) => void;
	setShareViewOnly: (viewOnly: boolean) => void;
	setGallerySketch: (sketch: GallerySketch | null) => void;
	clearGallerySketches: () => void;
}

export type AppSlice<T> = StateCreator<
	AppState,
	[['zustand/devtools', never], ['zustand/subscribeWithSelector', never]],
	[],
	T
>;

export const useAppStore = create<AppState>()(
	devtools(
		subscribeWithSelector((set, get, store) => ({
			settings: DEFAULT_SETTINGS,
			error: null,
			lastWorkingCode: null,
			runnerStatus: 'connected',
			editorReadOnly: false,
			share: { payload: null, consented: false, promptOpen: false, viewOnly: false },
			gallerySketch: null,
			originalGallerySketch: null,

			setSettings: (settings) => set({ settings }),
			updateSettings: (settings) => set((state) => ({ settings: { ...state.settings, ...settings } })),
			setError: (error) => set({ error }),
			setLastWorkingCode: (lastWorkingCode) => set({ lastWorkingCode }),
			setRunnerStatus: (runnerStatus) => set({ runnerStatus }),
			setEditorReadOnly: (editorReadOnly) => set({ editorReadOnly }),
			setSharePayload: (payload) =>
				set({ share: { payload, consented: false, promptOpen: Boolean(payload), viewOnly: false } }),
			setShareConsented: (consented) =>
				set((state) => ({
					share: {
						...state.share,
						consented,
						promptOpen: consented ? false : state.share.promptOpen,
						viewOnly: consented ? false : state.share.viewOnly,
					},
				})),
			setSharePromptOpen: (promptOpen) =>
				set((state) => ({
					share: { ...state.share, promptOpen: promptOpen && Boolean(state.share.payload) },
				})),
			setShareViewOnly: (viewOnly) =>
				set((state) => ({
					share: {
						...state.share,
						viewOnly: viewOnly && Boolean(state.share.payload),
						promptOpen: viewOnly ? false : state.share.promptOpen,
					},
				})),
			setGallerySketch: (sketch) =>
				set(sketch ? { gallerySketch: sketch, originalGallerySketch: sketch } : { gallerySketch: null }),
			clearGallerySketches: () => set({ gallerySketch: null, originalGallerySketch: null }),

			...createAudioSlice(set, get, store),
			...createControlsSlice(set, get, store),
		})),
		{ name: 'AppStore', enabled: import.meta.env.DEV }
	)
);

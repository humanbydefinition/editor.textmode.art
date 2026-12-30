import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { makeGallerySketch } from '../../../../tests/support/gallery-fixtures';
import { SketchMetaCard } from './SketchMetaCard';

const mountedRoots: Array<{ container: HTMLDivElement; root: Root }> = [];

describe('SketchMetaCard', () => {
	beforeEach(() => {
		(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
	});

	afterEach(() => {
		for (const { container, root } of mountedRoots.splice(0)) {
			act(() => root.unmount());
			container.remove();
		}
		delete (globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT;
	});

	it('renders the interactive badge with icon and label when interactive is true', () => {
		const sketch = makeGallerySketch({
			title: 'Interactive Test Sketch',
			interactive: true,
		});

		const { container } = renderCard(sketch);

		const badges = Array.from(container.querySelectorAll('span'));
		const interactiveBadge = badges.find((span) => span.textContent?.toLowerCase().includes('interactive'));
		expect(interactiveBadge).not.toBeUndefined();
		expect(interactiveBadge?.querySelector('svg')).not.toBeNull();
	});

	it('does not render the interactive badge when interactive is false or omitted', () => {
		const omittedSketch = makeGallerySketch({
			title: 'Static Sketch',
		});
		const { container: container1 } = renderCard(omittedSketch);
		expect(container1.textContent?.toLowerCase()).not.toContain('interactive');

		const falseSketch = makeGallerySketch({
			title: 'Explicitly False Sketch',
			interactive: false,
		});
		const { container: container2 } = renderCard(falseSketch);
		expect(container2.textContent?.toLowerCase()).not.toContain('interactive');
	});

	it('renders the audio-reactive badge with icon and label when audio-reactive is true', () => {
		const sketch = makeGallerySketch({
			title: 'Audio Sketch',
			'audio-reactive': true,
		});

		const { container } = renderCard(sketch);

		const badges = Array.from(container.querySelectorAll('span'));
		const audioBadge = badges.find((span) => span.textContent?.toLowerCase().includes('audio-reactive'));
		expect(audioBadge).not.toBeUndefined();
		expect(audioBadge?.querySelector('svg')).not.toBeNull();
	});

	it('renders the audio-reactive badge when audioReactive camelCase is true', () => {
		const sketch = makeGallerySketch({
			title: 'Audio Sketch',
			audioReactive: true,
		});

		const { container } = renderCard(sketch);

		const badges = Array.from(container.querySelectorAll('span'));
		const audioBadge = badges.find((span) => span.textContent?.toLowerCase().includes('audio-reactive'));
		expect(audioBadge).not.toBeUndefined();
		expect(audioBadge?.querySelector('svg')).not.toBeNull();
	});

	it('does not render the audio-reactive badge when audio-reactive is false or omitted', () => {
		const omittedSketch = makeGallerySketch({
			title: 'Silent Sketch',
		});
		const { container: container1 } = renderCard(omittedSketch);
		expect(container1.textContent?.toLowerCase()).not.toContain('audio-reactive');

		const falseSketch = makeGallerySketch({
			title: 'Explicitly Non-Audio Sketch',
			'audio-reactive': false,
		});
		const { container: container2 } = renderCard(falseSketch);
		expect(container2.textContent?.toLowerCase()).not.toContain('audio-reactive');
	});

	it('renders the modified badge with icon and label only when modified is true', () => {
		const sketch = makeGallerySketch({
			title: 'Example Sketch',
		});

		const { container: unmodified } = renderCard(sketch);
		expect(unmodified.textContent?.toLowerCase()).not.toContain('modified');

		const { container: modified } = renderCard(sketch, { modified: true });
		const badges = Array.from(modified.querySelectorAll('span'));
		const modifiedBadge = badges.find((span) => span.textContent?.toLowerCase().includes('modified'));
		expect(modifiedBadge).not.toBeUndefined();
		expect(modifiedBadge?.querySelector('svg')).not.toBeNull();
	});
});

function renderCard(
	sketch: Parameters<typeof SketchMetaCard>[0]['sketch'],
	props?: Partial<Omit<Parameters<typeof SketchMetaCard>[0], 'sketch'>>
): { container: HTMLDivElement } {
	const container = document.createElement('div');
	document.body.append(container);
	const root = createRoot(container);
	mountedRoots.push({ container, root });

	act(() => root.render(createElement(SketchMetaCard, { sketch, ...props })));

	return { container };
}

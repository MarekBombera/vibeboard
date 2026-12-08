import { hashHtml } from '../../../../src/disk/hash';
import { type PostedCanvasFrame } from '../../../../src/webview/hostMessages';
import {
	boxOf,
	canvasUpdated,
	clickChrome,
	lastRequest,
	postToChrome,
	zoomSelect,
} from '../../harness';
import { frameGesture, handleOf, labelOf } from '../interact';
import { FRAMES, MOBILE_HTML, type Session, settle, type StateDefinition } from '../scene';

export const stageStates: StateDefinition[] = [];

const add = (definition: StateDefinition): void => {
	stageStates.push(definition);
};

const stageState = (
	state: string,
	setup: string,
	run: (session: Session) => Promise<void>,
	notes?: string[],
): void => {
	add({ surface: 'stage', state, setup, notes, run });
};
stageState('empty', 'No canvas:updated (no artboards).', async ({ open, shoot }) => {
	await open({ noCanvas: true });
	await shoot();
});
// 13p: the empty state's agent line, one scene per status shape (the plain `empty` is `null`).
for (const [state, agentStatus] of [
	['empty-no-agent', { editor: null, connected: [] }],
	['empty-registered', { editor: 'Cursor', connected: [] }],
	['empty-connected', { editor: 'Cursor', connected: ['Claude Code'] }],
] as const) {
	stageState(
		state,
		`No artboards; ui:status agentStatus ${JSON.stringify(agentStatus)}.`,
		async ({ open, shoot, page }) => {
			await open({ noCanvas: true });
			await postToChrome(page, {
				type: 'ui:status',
				mcpAvailable: true,
				handoffStale: false,
				agentStatus: { editor: agentStatus.editor, connected: [...agentStatus.connected] },
			});
			await settle(page);
			await shoot();
		},
	);
}
stageState(
	'empty-panel-open',
	'No artboards, panel opened via saved state.',
	async ({ open, shoot }) => {
		await open({ noCanvas: true, panel: true });
		await shoot();
	},
);
stageState(
	'three-frames-100',
	'Three frames (Home 480, Pricing 420, Mobile 320; groups Web / Mobile) at 100%, no comments.',
	async ({ open, shoot }) => {
		await open({});
		await shoot();
	},
);
stageState(
	'no-groups',
	'Same frames with group removed (no group headings).',
	async ({ open, shoot }) => {
		await open({ frames: FRAMES.map(({ group: _group, ...rest }) => rest) });
		await shoot();
	},
);
stageState('fit-all', 'Clicked Fit all.', async ({ open, shoot, page }) => {
	await open({});
	await clickChrome(page.getByRole('button', { name: 'Fit all' }));
	await settle(page);
	await shoot();
});
stageState('zoom-50', 'Zoom 50%.', async ({ open, shoot, page }) => {
	await open({});
	await zoomSelect(page).selectOption('0.5');
	await settle(page);
	await shoot();
});
stageState('zoom-200', 'Zoom 200%.', async ({ open, shoot, page }) => {
	await open({});
	await zoomSelect(page).selectOption('2');
	await settle(page);
	await shoot();
});
stageState(
	'frame-label-hover',
	'Mouse over the Home frame label.',
	async ({ open, shoot, page }) => {
		await open({});
		const box = await boxOf(labelOf(page, 'home'));
		await page.mouse.move(box.x + 10, box.y + box.height / 2);
		await settle(page);
		await shoot();
	},
);
// 13j LT-10: two titles that differ only at the end, at two widths; middle truncation keeps both
// endings.
const titlePair = (width: number): PostedCanvasFrame[] =>
	FRAMES.slice(0, 2).map((frame, index) => ({
		...frame,
		label: `Pricing page with a long name v${String(index + 3)}`,
		x: index * (width + 24),
		width,
	}));
stageState(
	'title-long',
	'Two 360 px frames titled "Pricing page with a long name v3" / "... v4".',
	async ({ open, shoot }) => {
		await open({ frames: titlePair(360) });
		await shoot();
	},
);
stageState('title-narrow', 'The same two titles on 120 px frames.', async ({ open, shoot }) => {
	await open({ frames: titlePair(120) });
	await shoot();
});
stageState(
	'title-narrow-short',
	'Two 120 px frames titled "Checkout": the size text gives way, the title stays whole.',
	async ({ open, shoot }) => {
		await open({
			frames: titlePair(120).map((frame) => ({ ...frame, label: 'Checkout' })),
		});
		await shoot();
	},
);
stageState(
	'title-focused',
	'Tab, then the Home title focused by keyboard: grip and focus ring.',
	async ({ open, shoot, page }) => {
		await open({});
		// A key press first, so :focus-visible applies to the scripted focus.
		await page.keyboard.press('Tab');
		await labelOf(page, 'home').focus();
		await settle(page);
		await shoot();
	},
);
stageState(
	'resize-handle-hover',
	'Mouse over the right-edge resize handle of Home.',
	async ({ open, shoot, page }) => {
		await open({});
		const box = await boxOf(handleOf(page, 'home'));
		await page.mouse.move(box.x + box.width / 2, box.y + 200);
		await settle(page);
		await shoot({ closeup: { x: box.x - 40, y: box.y + 160, width: 90, height: 90 } });
	},
);
stageState(
	'drag-move-mid',
	'Mouse down on the Pricing label, moved +90,+50 in steps, screenshot before release.',
	async ({ open, shoot, page }) => {
		await open({});
		await frameGesture({ page, label: labelOf(page, 'pricing'), dx: 90, dy: 50, release: false });
		await settle(page);
		await shoot();
		await page.mouse.up();
	},
);
stageState(
	'drag-resize-mid',
	'Mouse down on Home right-edge handle, moved +70px, screenshot before release.',
	async ({ open, shoot, page }) => {
		await open({});
		const box = await boxOf(handleOf(page, 'home'));
		await page.mouse.move(box.x + box.width / 2, box.y + 200);
		await page.mouse.down();
		await page.mouse.move(box.x + 70, box.y + 200, { steps: 10 });
		await settle(page);
		await shoot();
		await page.mouse.up();
	},
);
stageState(
	'place-refused-error',
	'Dragged the Pricing label, released, host answered canvas:updated at base then artboard:error.',
	async ({ open, shoot, page }) => {
		await open({});
		await frameGesture({ page, label: labelOf(page, 'pricing'), dx: 90, dy: 50, release: true });
		await postToChrome(page, canvasUpdated(FRAMES));
		await postToChrome(page, {
			type: 'artboard:error',
			message: 'Could not move frame "pricing".',
		});
		await settle(page);
		await shoot();
	},
);
stageState(
	'error-tile',
	'Pricing posted with errorMessage (per-frame load failure) in place of html.',
	async ({ open, shoot }) => {
		await open({
			frames: FRAMES.map((frame) =>
				frame.id === 'pricing'
					? {
							...frame,
							html: '',
							errorMessage: 'Could not read pricing.html: it is larger than 2 MB.',
						}
					: frame,
			),
		});
		await shoot();
	},
);
stageState('empty-artboard-tile', 'Pricing posted with empty html.', async ({ open, shoot }) => {
	await open({
		frames: FRAMES.map((frame) => (frame.id === 'pricing' ? { ...frame, html: '' } : frame)),
	});
	await shoot();
});
stageState(
	'fit-many-frames',
	'Seven frames (3 real + 4 copies of Mobile) in two groups, Fit all.',
	async ({ open, shoot, page }) => {
		const extra: PostedCanvasFrame[] = [0, 1, 2, 3].map((index) => ({
			id: `m${index}`,
			label: `Mobile ${index + 2}`,
			x: 1272 + index * 344,
			y: index % 2 === 0 ? 0 : 60,
			width: 320,
			group: 'Mobile',
			generation: 1,
			hash: hashHtml('test'),
			canUndo: false,
			canRedo: false,
			html: MOBILE_HTML,
		}));
		await open({ frames: [...FRAMES, ...extra] });
		await clickChrome(page.getByRole('button', { name: 'Fit all' }));
		await settle(page);
		await shoot();
	},
);

// 13b: Agent work. Blurred first (headless Chromium keeps real focus), so on-screen dots stay.
const blurPanel = (page: Session['page']): Promise<void> =>
	page.evaluate(() => {
		document.hasFocus = () => false;
		window.dispatchEvent(new Event('blur'));
	});

const agentFrame = (index: number): PostedCanvasFrame => ({
	id: `agent-${index}`,
	label: index === 1 ? 'Pricing v4' : `Variant ${index}`,
	x: 4000 * index,
	y: 0,
	width: 320,
	generation: 1,
	hash: hashHtml(`agent-${index}`),
	canUndo: false,
	canRedo: false,
	html: MOBILE_HTML,
});

stageState(
	'agent-chip-one',
	'The Agent added one frame off screen while the panel was blurred: the chip names it.',
	async ({ open, shoot, page }) => {
		await open({});
		await blurPanel(page);
		await postToChrome(page, canvasUpdated([...FRAMES, agentFrame(1)]));
		await settle(page);
		await shoot();
	},
);
stageState(
	'agent-chip-six',
	'The Agent added six frames off screen: the chip counts them.',
	async ({ open, shoot, page }) => {
		await open({});
		await blurPanel(page);
		for (let count = 1; count <= 6; count += 1) {
			await postToChrome(
				page,
				canvasUpdated([
					...FRAMES,
					...Array.from({ length: count }, (_, index) => agentFrame(index + 1)),
				]),
			);
		}
		await settle(page);
		await shoot();
	},
);
stageState(
	'agent-title-dots',
	'The Agent changed Home and Pricing while the panel was blurred: their labels show a dot.',
	async ({ open, shoot, page }) => {
		await open({});
		await blurPanel(page);
		await postToChrome(
			page,
			canvasUpdated(
				FRAMES.map((frame, index) =>
					index < 2 ? { ...frame, hash: hashHtml(`changed-${frame.id}`) } : frame,
				),
			),
		);
		await settle(page);
		await shoot();
	},
);

// 13l: the rename field (plain and with the host's error) and the Undo toast after a delete.
stageState(
	'frame-rename',
	'F2 on the Home label: the rename field.',
	async ({ open, shoot, page }) => {
		await open({});
		await labelOf(page, 'home').focus();
		await page.keyboard.press('F2');
		await settle(page);
		await shoot();
	},
);
stageState(
	'frame-rename-error',
	'An emptied name sent; the host answers ui:error: the field stays open with the copy.',
	async ({ open, shoot, page }) => {
		await open({});
		await labelOf(page, 'home').focus();
		await page.keyboard.press('F2');
		await page.keyboard.press('Backspace');
		await page.keyboard.press('Enter');
		const request = await lastRequest(page, 'frame:rename');
		await postToChrome(page, {
			type: 'ui:error',
			requestId: String(request.requestId),
			message: 'A frame name needs 1 to 80 characters and no control characters.',
		});
		await settle(page);
		await shoot();
	},
);
stageState(
	'frame-undo-toast',
	'Delete on the Pricing label, answered: the Undo toast.',
	async ({ open, shoot, page }) => {
		await open({});
		await labelOf(page, 'pricing').focus();
		await page.keyboard.press('Delete');
		const request = await lastRequest(page, 'frame:delete');
		await postToChrome(page, {
			type: 'frame:saved',
			requestId: String(request.requestId),
			deletionId: 'frame-page-1-20261206T123456789Z-pricing',
		});
		await postToChrome(page, canvasUpdated(FRAMES.filter((frame) => frame.id !== 'pricing')));
		await settle(page);
		await shoot();
	},
);

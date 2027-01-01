// The Files pane's uploads (`useUploads`), into any folder of one machine: files, each its card, and folders dropped
// from the device, a card for the whole of each. At most `SENDS` files are on their way at once, whatever was dropped:
// an upload's address lasts a minute, which a file waiting behind hundreds in the browser's own queue would outlast.
// A name there already, or with another upload of it under way, asks first (Replace or Cancel). One name in one folder
// has one upload under way at a time: a Replace waits until the other settled, so the later choice lands last. Every
// step after an await checks Cancel, so a cancelled upload never lands; the pane's end cancels every upload under way
// (nothing would show it or its failure). A landing needs nothing more here: the server reads the folder's listings
// again.
// A folder's own folders are made first (one there already is kept, its files beside the new ones), then its files sent.
// Those already there are left until the rest landed, and asked about once for all of them; those that failed are too,
// and Retry sends them alone.

import { type Context, parentPath, withAbortSignal } from "@earendil-works/pi-roam/v1";
import { useAction, useMessages } from "@earendil-works/pi-roam/v1/web";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { type Dropped, fileOf, type PlacedFile, treeOf } from "./dropped.ts";
import type { FilesAccess } from "./machine-files.ts";
import { messages as customMessages, baseMessages as messages } from "./messages.ts";
import { LANDED, sendFile } from "./send.ts";

/** One upload, a file or a folder: its card's place (its folder) and words, the same object while it is under way. */
export type Upload = {
	readonly id: number;
	readonly kind: "file" | "folder";
	readonly folder: string;
	readonly name: string;
	/** A file's size; a folder's is none until it was read, and never told. */
	readonly size: number;
};

/** How an upload stands, as its card shows it: a byte sent changes only this. */
export type UploadState =
	| { readonly kind: "checking" }
	/** A name already there; of a folder, how many of its files' names are. */
	| { readonly kind: "asking"; readonly count?: number }
	| { readonly kind: "sending"; readonly sent: number }
	/** A folder's files: how many are done of all of them. */
	| { readonly kind: "sending-folder"; readonly done: number; readonly total: number }
	| { readonly kind: "failed"; readonly error: string };

/** What the pane does with its uploads. */
export type Uploads = {
	/** The uploads under way, in the order picked: one array while none starts or ends. */
	readonly uploads: readonly Upload[];
	/** Each upload's state, by id. */
	readonly states: ReadonlyMap<number, UploadState>;
	/** Uploads what was dropped or picked into folder `folder`. */
	start(picked: Dropped, folder: string): void;
	/** Sends an upload asking about names already there, replacing them. */
	replace(id: number): void;
	/** Tries a failed upload again, from the name's check (a folder's failed files alone, once it was read). */
	retry(id: number): void;
	/** Ends an upload at any step (or dismisses a failed one): nothing of it lands. */
	cancel(id: number): void;
};

/**
 * A listing's uploads where the reader may upload (a reader with Use on the machine): those under way, the device's
 * picker opened for a folder ("Upload here…"), and files and folders dropped on a folder.
 */
export type Sending = {
	readonly uploads: Uploads;
	readonly onUpload: (folder: string) => void;
	readonly onFiles: (dropped: Dropped, folder: string) => void;
};

/** One upload under way: its file, its folder and its abort (Cancel). */
type Job = { readonly file: File; readonly folder: string; readonly cancelled: AbortController };

/** One folder's upload under way, as a file's; `left` once it was read: its files still to send. */
type TreeJob = {
	readonly tree: FileSystemDirectoryEntry;
	readonly folder: string;
	readonly cancelled: AbortController;
	left?: readonly PlacedFile[];
};

/** An upload checking its name or sending: settled once it landed, failed, or was cancelled. */
type Flying = { readonly job: Job; readonly settled: Promise<void> };

/** An upload's first state: its name being checked. */
const CHECKING: UploadState = { kind: "checking" };

/** How many files are sent at once. */
const SENDS = 3;

/** The uploads of machine `files` (see the file's head); `refresh` reads a folder again when it shows. */
export function useUploads(files: FilesAccess, refresh: (folder: string, ctx: Context) => Promise<void>): Uploads {
	const { t } = useMessages(messages);
	const { t: own } = useMessages(customMessages);
	// Each step's call: its refusal in the reader's words; the uploads keep their own state per upload, and several go
	// at once (`overlap`).
	const { overlap } = useAction(files);
	const [uploads, setUploads] = useState<readonly Upload[]>([]);
	const [states, setStates] = useState<ReadonlyMap<number, UploadState>>(new Map());
	// The uploads by id: what Replace sends, Retry starts again and Cancel aborts.
	const jobs = useRef(new Map<number, Job | TreeJob>());
	// The turns of the files sent at once.
	const [turn] = useState(() => turns(SENDS));
	// The uploads checking their name or sending, by id: one name in one folder has one at a time.
	const flying = useRef(new Map<number, Flying>());
	const next = useRef(0);
	useEffect(() => {
		const all = jobs.current;
		return () => {
			for (const job of all.values()) job.cancelled.abort();
		};
	}, []);
	const update = useCallback((id: number, state: UploadState | undefined) => {
		if (state !== undefined) {
			setStates((shown) => (shown.has(id) ? new Map(shown).set(id, state) : shown));
			return;
		}
		jobs.current.delete(id);
		setUploads((shown) => shown.filter((upload) => upload.id !== id));
		setStates((shown) => {
			const left = new Map(shown);
			left.delete(id);
			return left;
		});
	}, []);
	const send = useCallback(
		async (id: number, { file, folder, cancelled }: Job) => {
			const { signal } = cancelled;
			const sent = await overlap((ctx) =>
				turn(() => {
					update(id, { kind: "sending", sent: 0 });
					return sendFile(
						file,
						{ files, folder, name: file.name },
						(sent) => update(id, { kind: "sending", sent }),
						signal,
						ctx,
					);
				}),
			);
			if (signal.aborted) return;
			if (sent.kind === "failed") update(id, { kind: "failed", error: sent.error });
			else if (sent.value !== LANDED)
				update(id, { kind: "failed", error: t(sent.value === 403 ? "uploadRefused" : "uploadFailed") });
			else update(id, undefined);
		},
		[files, update, overlap, t, turn],
	);
	const check = useCallback(
		async (id: number, job: Job) => {
			const { signal } = job.cancelled;
			// Another upload to the name under way: this one would replace it on landing, so it asks first (one under
			// way when the check starts is either still under way, or landed and found by the check).
			if (ahead(flying.current, id, job) !== undefined) {
				update(id, { kind: "asking" });
				return;
			}
			update(id, CHECKING);
			const found = await overlap((ctx) =>
				files.entry({ folder: job.folder, name: job.file.name }, withAbortSignal(signal, ctx)),
			);
			if (signal.aborted) return;
			// Only a confirmed absence sends without asking.
			if (found.kind === "failed") update(id, { kind: "failed", error: found.error });
			else if (found.value.kind === "absent") await send(id, job);
			else update(id, { kind: "asking" });
		},
		[files, send, update, overlap],
	);
	const sendTree = useCallback(
		async (id: number, job: TreeJob, replacing: boolean) => {
			const { signal } = job.cancelled;
			update(id, CHECKING);
			if (job.left === undefined) {
				const read = await overlap(async (ctx) => {
					const working = withAbortSignal(signal, ctx);
					const { folders, files: placed } = await treeOf(job.tree, job.folder, signal);
					for (const path of folders) await files.makeFolder({ path }, working);
					// A new folder is no landing: the listings that show one are read again here.
					const above = new Set([job.folder, ...folders.map((path) => parentPath(path) ?? path)]);
					await Promise.all([...above].map((path) => refresh(path, working)));
					return placed;
				});
				if (signal.aborted) return;
				if (read.kind === "failed") return update(id, { kind: "failed", error: read.error });
				job.left = read.value;
			}
			const total = job.left.length;
			const existing: PlacedFile[] = [];
			const failed: PlacedFile[] = [];
			let why = "";
			let done = 0;
			update(id, { kind: "sending-folder", done, total });
			const queue = job.left.values();
			const sendNext = async () => {
				for (const placed of queue) {
					const { entry, folder } = placed;
					const { name } = entry;
					const sent = await overlap(async (ctx) => {
						const working = withAbortSignal(signal, ctx);
						if (!replacing && (await files.entry({ folder, name }, working)).kind === "present") return "there";
						return turn(async () =>
							sendFile(await fileOf(entry), { files, folder, name }, () => {}, signal, ctx),
						);
					});
					if (signal.aborted) return;
					if (sent.kind === "done" && sent.value === "there") existing.push(placed);
					else if (sent.kind === "failed" || sent.value !== LANDED) {
						failed.push(placed);
						why = sent.kind === "failed" ? sent.error : t(sent.value === 403 ? "uploadRefused" : "uploadFailed");
					}
					done++;
					update(id, { kind: "sending-folder", done, total });
				}
			};
			await Promise.all(Array.from({ length: SENDS }, sendNext));
			if (signal.aborted) return;
			job.left = [...failed, ...existing];
			if (failed.length > 0) update(id, { kind: "failed", error: own("folderFailed", failed.length, why) });
			else if (existing.length > 0) update(id, { kind: "asking", count: existing.length });
			else update(id, undefined);
		},
		[files, refresh, update, overlap, t, own, turn],
	);
	const start = useCallback(
		({ files: picked, folders }: Dropped, folder: string) => {
			const show = (upload: Omit<Upload, "id">, job: Job | TreeJob) => {
				const id = next.current++;
				jobs.current.set(id, job);
				setUploads((shown) => [...shown, { ...upload, id }]);
				setStates((shown) => new Map(shown).set(id, CHECKING));
				return id;
			};
			for (const tree of folders) {
				const job: TreeJob = { tree, folder, cancelled: new AbortController() };
				void sendTree(show({ kind: "folder", folder, name: `${tree.name}/`, size: 0 }, job), job, false);
			}
			for (const file of picked) {
				const job: Job = { file, folder, cancelled: new AbortController() };
				const id = show({ kind: "file", folder, name: file.name, size: file.size }, job);
				fly(flying.current, id, job, check(id, job));
			}
		},
		[check, sendTree],
	);
	const replace = useCallback(
		async (id: number) => {
			const job = jobs.current.get(id);
			if (job === undefined || job.cancelled.signal.aborted) return;
			if ("tree" in job) return void sendTree(id, job, true);
			// Another of the name under way: this one sends once that settled (and any that took its turn meanwhile).
			for (
				let before = ahead(flying.current, id, job);
				before !== undefined;
				before = ahead(flying.current, id, job)
			) {
				update(id, CHECKING);
				await before;
				if (job.cancelled.signal.aborted) return;
			}
			fly(flying.current, id, job, send(id, job));
		},
		[send, sendTree, update],
	);
	const retry = useCallback(
		(id: number) => {
			const job = jobs.current.get(id);
			if (job === undefined) return;
			// A new abort: the failed try's ended with it.
			const again = { ...job, cancelled: new AbortController() };
			jobs.current.set(id, again);
			if ("tree" in again) return void sendTree(id, again, false);
			fly(flying.current, id, again, check(id, again));
		},
		[check, sendTree],
	);
	const cancel = useCallback(
		(id: number) => {
			jobs.current.get(id)?.cancelled.abort();
			update(id, undefined);
		},
		[update],
	);
	return useMemo(
		() => ({ uploads, states, start, replace, retry, cancel }),
		[uploads, states, start, replace, retry, cancel],
	);
}

/**
 * Records upload `id` (`job`) as under way until `work` (its check, or its send) settled: `work` began already, its
 * first step taken, and nothing of it looks at `flying` before its first await.
 */
function fly(flying: Map<number, Flying>, id: number, job: Job, work: Promise<void>): void {
	const settled = work.finally(() => {
		// A Retry of the same upload may have taken its place meanwhile.
		if (flying.get(id)?.settled === settled) flying.delete(id);
	});
	flying.set(id, { job, settled });
}

/** The settling of an upload other than `id` under way to `job`'s folder and name, if one is. */
function ahead(flying: ReadonlyMap<number, Flying>, id: number, job: Job): Promise<void> | undefined {
	for (const [other, each] of flying)
		if (other !== id && each.job.folder === job.folder && each.job.file.name === job.file.name) return each.settled;
	return undefined;
}

/** Runs what it is given at most `most` at once, the rest waiting for a turn in order. */
function turns(most: number): <T>(work: () => Promise<T>) => Promise<T> {
	let running = 0;
	const waiting: (() => void)[] = [];
	return async (work) => {
		// A turn given up goes straight to the next one waiting: it stays counted.
		if (running < most) running++;
		else await new Promise<void>((resolve) => waiting.push(resolve));
		try {
			return await work();
		} finally {
			const next = waiting.shift();
			if (next === undefined) running--;
			else next();
		}
	};
}

// The tree's selection of several entries (`useSelection`), as a desktop's file manager selects: Ctrl (Cmd on a Mac)
// and a click takes an entry in or out, Shift and a click takes every row from the last one clicked to it (with Ctrl
// beside what is selected), a plain click lets go of the selection and does what it always did. Ctrl+A selects every
// row, Escape none, Delete asks to delete them. Only entries that show are selected: one that went, or whose folder is
// closed, is not acted on. Its bar (`SelectionBar`) says how many and what can be done with them; it sits at the pane's
// bottom, so the rows stay under the pointer when it comes.

import { IconButton, Text } from "@earendil-works/elanor-react";
import { CloseIcon, DeleteIcon, DownloadIcon, MoveUpIcon, useMessages } from "@earendil-works/pi-roam/v1/web";
import { useCallback, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { FileEntry } from "./contract.ts";
import type { FileActions } from "./file-actions.tsx";
import styles from "./files.module.css";
import { messages } from "./messages.ts";

/** What of a click says how it selects. */
type Modifiers = { readonly shiftKey: boolean; readonly ctrlKey: boolean; readonly metaKey: boolean };

/** Whether a click with `keys` selects, rather than opens. */
export function selects({ shiftKey, ctrlKey, metaKey }: Modifiers): boolean {
	return shiftKey || ctrlKey || metaKey;
}

/** The selection: its functions the same while it lives. */
export type Selection = {
	/** The entries selected, in the order they show. */
	readonly entries: readonly FileEntry[];
	readonly paths: ReadonlySet<string>;
	/** A click on `entry` with `keys`. */
	readonly click: (entry: FileEntry, keys: Modifiers) => void;
	/** What a drag or a key on `entry` is about: the selection when it is in it, else it alone. */
	readonly around: (entry: FileEntry) => readonly FileEntry[];
	readonly all: () => void;
	readonly clear: () => void;
};

/** The selection among `rows`, the entries that show, in order. */
export function useSelection(rows: readonly FileEntry[]): Selection {
	const [picked, setPicked] = useState<ReadonlySet<string>>(NONE);
	const entries = useMemo(
		() => (picked.size === 0 ? NO_ENTRIES : rows.filter(({ path }) => picked.has(path))),
		[rows, picked],
	);
	const paths = useMemo(() => new Set(entries.map(({ path }) => path)), [entries]);
	// Where a Shift click's range starts: the last row clicked without it.
	const anchor = useRef<string>(undefined);
	const latest = useRef({ rows, entries, paths });
	useLayoutEffect(() => {
		latest.current = { rows, entries, paths };
	});
	const click = useCallback((entry: FileEntry, keys: Modifiers) => {
		const { rows: shown, paths: before } = latest.current;
		const adds = keys.ctrlKey || keys.metaKey;
		if (keys.shiftKey) {
			const to = shown.findIndex(({ path }) => path === entry.path);
			const from = shown.findIndex(({ path }) => path === anchor.current);
			const range = shown.slice(Math.min(from < 0 ? to : from, to), Math.max(from, to) + 1).map(({ path }) => path);
			if (from < 0) anchor.current = entry.path;
			setPicked(new Set(adds ? [...before, ...range] : range));
			return;
		}
		anchor.current = entry.path;
		if (!adds) return setPicked(NONE);
		const next = new Set(before);
		if (!next.delete(entry.path)) next.add(entry.path);
		setPicked(next);
	}, []);
	const around = useCallback((entry: FileEntry) => {
		const { entries: selected, paths: within } = latest.current;
		return within.has(entry.path) ? selected : [entry];
	}, []);
	const all = useCallback(() => setPicked(new Set(latest.current.rows.map(({ path }) => path))), []);
	const clear = useCallback(() => setPicked(NONE), []);
	return useMemo(() => ({ entries, paths, click, around, all, clear }), [entries, paths, click, around, all, clear]);
}

/** Nothing selected: one value each. */
const NONE: ReadonlySet<string> = new Set();
const NO_ENTRIES: readonly FileEntry[] = [];

/** How many entries are selected, and what can be done with them; nothing while none is. */
export function SelectionBar({ selection, actions }: { readonly selection: Selection; readonly actions: FileActions }) {
	const { t } = useMessages(messages);
	const { entries, clear } = selection;
	if (entries.length === 0) return null;
	return (
		<div className={styles.selection} data-files-custom-selection={entries.length}>
			<Text className={styles.selected} role="status">
				{t("selected", entries.length)}
			</Text>
			{actions.canArchive ? (
				<IconButton
					aria-label={t("downloadSelected")}
					data-files-custom-download-selected=""
					density="compact"
					hierarchy="tertiary"
					onClick={() => actions.onDownload(entries)}
					title={t("downloadSelected")}
				>
					<DownloadIcon />
				</IconButton>
			) : null}
			{actions.canEdit ? (
				<IconButton
					aria-label={t("moveSelected")}
					data-files-custom-move-selected=""
					density="compact"
					hierarchy="tertiary"
					onClick={() => actions.onMoveTo(entries)}
					title={t("moveSelected")}
				>
					<MoveUpIcon />
				</IconButton>
			) : null}
			{actions.canEdit ? (
				<IconButton
					aria-label={t("deleteSelected")}
					data-files-custom-delete-selected=""
					density="compact"
					hierarchy="tertiary"
					onClick={() => actions.onDelete(entries)}
					title={t("deleteSelected")}
				>
					<DeleteIcon />
				</IconButton>
			) : null}
			<IconButton
				aria-label={t("clearSelection")}
				data-files-custom-clear-selection=""
				density="compact"
				hierarchy="tertiary"
				onClick={clear}
				title={t("clearSelection")}
			>
				<CloseIcon />
			</IconButton>
		</div>
	);
}

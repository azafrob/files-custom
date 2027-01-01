// What the pane's rows and crumbs do with a drag (`useDrops`). A row dragged carries mentions of its entries (dropped on
// a conversation they are chips in its composer) and, for a reader with Use, moves them when dropped on a folder of the
// same pane; files and folders dragged from the device upload there. While a drag is over a target only its types can be
// read, so a drag that moves names itself in a type of its own: another pane's, or one whose end was missed, is never
// taken for the entries kept here.

import { parentPath, type WorkspaceId } from "@earendil-works/pi-roam/v1";
import type { MachineId } from "@earendil-works/pi-roam/v1/environments";
import { MENTIONS_MAX, mentionPart } from "@earendil-works/pi-roam/v1/mentions";
import { dragMentions } from "@earendil-works/pi-roam/v1/web/mentions";
import { type DragEvent, useCallback, useMemo, useRef, useState } from "react";
import type { FileEntry } from "./contract.ts";
import { type Dropped, droppedOn } from "./dropped.ts";
import { FileMention } from "./file-mention.ts";
import { strictlyBelow } from "./paths.ts";

/** What a drop target takes: anything (`all`), or only entries of the pane moved there (`moves`). */
type Takes = "all" | "moves";

/** What the pane's rows and targets do with a drag: one object while what the reader may do stays. */
export type Drops = {
	/** Starts the drag of `entries`. */
	readonly onDragStart: (event: DragEvent, entries: readonly FileEntry[]) => void;
	/** Ends it, wherever it was dropped. */
	readonly onDragEnd: () => void;
	/** A drag over a target of folder `folder`. */
	readonly onDragOver: (event: DragEvent, folder: string, takes?: Takes) => void;
	/** A drag leaving a target (not for something inside it). */
	readonly onDragLeave: (event: DragEvent) => void;
	/** A drop on a target of folder `folder`. */
	readonly onDrop: (event: DragEvent, folder: string, takes?: Takes) => void;
};

/**
 * The drags of a pane on `machine` from `workspace`: `onFiles` uploads what the device's drag holds into a folder,
 * `onMove` moves entries into one (none: the reader may not). `over` is the folder a drop would go to now, none while
 * nothing it takes is over one.
 */
export function useDrops({
	workspace,
	machine,
	onFiles,
	onMove,
}: {
	readonly workspace: WorkspaceId;
	readonly machine: MachineId;
	readonly onFiles: ((dropped: Dropped, folder: string) => void) | undefined;
	readonly onMove: ((entries: readonly FileEntry[], folder: string) => void) | undefined;
}): { readonly over: string | undefined; readonly drops: Drops } {
	const [over, setOver] = useState<string>();
	// The drag that moves, by the type it names itself with.
	const moving = useRef<{ readonly type: string; readonly entries: readonly FileEntry[] }>(undefined);
	const onDragStart = useCallback(
		(event: DragEvent, entries: readonly FileEntry[]) => {
			const data = event.dataTransfer;
			const mentions = entries
				.slice(0, MENTIONS_MAX)
				.map(({ kind, name, path }) =>
					mentionPart(FileMention, { machine, path }, kind === "directory" ? `${name}/` : name),
				);
			dragMentions(data, { from: workspace, mentions }, entries.map(({ path }) => path).join("\n"));
			moving.current = undefined;
			if (onMove === undefined) return;
			// In lower case: a browser lowers a drag's types.
			const type = `application/x-files-custom-move.${Math.random().toString(36).slice(2)}`;
			data.setData(type, "move");
			data.effectAllowed = "copyMove";
			moving.current = { type, entries };
		},
		[workspace, machine, onMove],
	);
	const onDragEnd = useCallback(() => {
		moving.current = undefined;
		setOver(undefined);
	}, []);
	/** What the drag `event` over folder `folder` is: the device's, the pane's entries (`goes`: there), or not its. */
	const dragged = useCallback(
		(event: DragEvent, folder: string, takes: Takes) => {
			const { types } = event.dataTransfer;
			if (types.includes("Files")) return onFiles !== undefined && takes === "all" ? "files" : undefined;
			const move = moving.current;
			if (onMove === undefined || move === undefined || !types.includes(move.type)) return undefined;
			return movesTo(move.entries, folder) ? "move" : "stays";
		},
		[onFiles, onMove],
	);
	const onDragOver = useCallback(
		(event: DragEvent, folder: string, takes: Takes = "all") => {
			const what = dragged(event, folder, takes);
			// Nothing for it here: the drag isn't taken, so the browser offers no drop.
			if (what === undefined) return;
			// The innermost folder's: one the entries can't go to never means the folder around it.
			event.stopPropagation();
			setOver(what === "stays" ? undefined : folder);
			if (what === "stays") return;
			event.preventDefault();
			event.dataTransfer.dropEffect = what === "move" ? "move" : "copy";
		},
		[dragged],
	);
	const onDragLeave = useCallback((event: DragEvent) => {
		if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setOver(undefined);
	}, []);
	const onDrop = useCallback(
		(event: DragEvent, folder: string, takes: Takes = "all") => {
			const what = dragged(event, folder, takes);
			if (what === undefined) return;
			event.preventDefault();
			event.stopPropagation();
			setOver(undefined);
			if (what === "files") onFiles?.(droppedOn(event.dataTransfer), folder);
			if (what === "move") onMove?.(moving.current?.entries ?? [], folder);
			moving.current = undefined;
		},
		[dragged, onFiles, onMove],
	);
	const drops = useMemo(
		() => ({ onDragStart, onDragEnd, onDragOver, onDragLeave, onDrop }),
		[onDragStart, onDragEnd, onDragOver, onDragLeave, onDrop],
	);
	return { over, drops };
}

/** Whether `entries` can move to folder `folder`: none into itself or below, and at least one not there already. */
export function movesTo(entries: readonly FileEntry[], folder: string): boolean {
	return (
		entries.every(({ path }) => path !== folder && !strictlyBelow(path, folder)) &&
		entries.some(({ path }) => parentPath(path) !== folder)
	);
}

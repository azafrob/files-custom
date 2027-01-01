// What a drop from the device holds: its files, and its folders read with everything below them. A folder comes as an
// entry only while the drop is handled (`droppedOn`); what is in it is read after (`treeOf`).

import { appendedPath } from "@earendil-works/pi-roam/v1";

/** What was dropped or picked: files, and folders to read. */
export type Dropped = {
	readonly files: readonly File[];
	readonly folders: readonly FileSystemDirectoryEntry[];
};

/** What the drop `data` holds; called in the drop's own event, which alone may read it. */
export function droppedOn(data: DataTransfer): Dropped {
	const files: File[] = [];
	const folders: FileSystemDirectoryEntry[] = [];
	for (const item of data.items) {
		if (item.kind !== "file") continue;
		const entry = item.webkitGetAsEntry();
		if (entry?.isDirectory === true) {
			folders.push(entry as FileSystemDirectoryEntry);
			continue;
		}
		const file = item.getAsFile();
		if (file !== null) files.push(file);
	}
	return { files, folders };
}

/** A file of a dropped folder and the full path of the folder it goes into. */
export type PlacedFile = { readonly entry: FileSystemFileEntry; readonly folder: string };

/**
 * A dropped folder as it lands in a folder of the machine: the folders to make (the innermost: making one makes those
 * above it) and its files.
 */
export type Tree = { readonly folders: readonly string[]; readonly files: readonly PlacedFile[] };

/** Dropped folder `top` with everything below it, landing in full folder `into`; ends with `signal`'s reason. */
export async function treeOf(top: FileSystemDirectoryEntry, into: string, signal: AbortSignal): Promise<Tree> {
	const folders: string[] = [];
	const files: PlacedFile[] = [];
	const read = async (directory: FileSystemDirectoryEntry, above: string): Promise<void> => {
		// A full folder and one name always join.
		const folder = appendedPath(above, directory.name)!;
		const reader = directory.createReader();
		let innermost = true;
		// A reader gives its entries some at a time, none once all came.
		for (;;) {
			signal.throwIfAborted();
			const entries = await new Promise<FileSystemEntry[]>((resolve, reject) => reader.readEntries(resolve, reject));
			if (entries.length === 0) break;
			for (const entry of entries) {
				if (entry.isDirectory) {
					innermost = false;
					await read(entry as FileSystemDirectoryEntry, folder);
				} else files.push({ entry: entry as FileSystemFileEntry, folder });
			}
		}
		if (innermost) folders.push(folder);
	};
	await read(top, into);
	return { folders, files };
}

/** The file `entry` names, read from the device now. */
export function fileOf(entry: FileSystemFileEntry): Promise<File> {
	return new Promise((resolve, reject) => entry.file(resolve, reject));
}

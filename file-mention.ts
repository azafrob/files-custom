// The mention type of the files the pane's rows drag (`pi.files.file`, the built-in Files plugin's): the mentions this
// pane builds with it are drawn and expanded by the built-in plugin's own registration, so this module only describes
// the type's name and subject and registers nothing.

import { obj, PLACED_PATH_PATTERN, type Static, str } from "@earendil-works/pi-roam/v1";
import type { MachineId } from "@earendil-works/pi-roam/v1/environments";
import { defineMentionType } from "@earendil-works/pi-roam/v1/mentions";

/**
 * A file's or a folder's full path as its machine spells it (`PLACED_PATH_PATTERN`, `FolderPath`'s grammar and bound,
 * unbranded: a file's too).
 */
export const PlacedFilePath = str({ min: 1, max: 4096, pattern: PLACED_PATH_PATTERN });

/** What a file mention names: a machine and a full path on it (see the built-in Files plugin's `FileSubject`). */
export const FileSubject = obj({
	machine: str<MachineId>({ min: 1, max: 200, pattern: "^(?!\\.\\.?$)[^/\\\\?#%\\s]+$" }),
	path: PlacedFilePath,
});

/** What a file mention names (see `FileSubject`). */
export type FileSubject = Static<typeof FileSubject>;

/** A file or a folder on a machine: the built-in `pi.files.file` mention type, built here for the rows' drags. */
export const FileMention = defineMentionType("pi.files.file", FileSubject);

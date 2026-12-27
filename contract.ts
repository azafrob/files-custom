// Files Custom's contract: the built-in Files contract (so the pane reads, lists, uploads and downloads through the
// built-in plugin's objects and types) plus the edit operations this plugin adds on top: renaming and removing a file.

export * from "@earendil-works/pi-roam/v1/files";

import { method, obj, Server, WorkspaceId } from "@earendil-works/pi-roam/v1";
import { MachineId } from "@earendil-works/pi-roam/v1/environments";
import { FileName, FilePath, FilesAdmitted } from "@earendil-works/pi-roam/v1/files";
import { filesCustomPlugin } from "./plugin.ts";

/**
 * One machine's files from `workspace` for a person with Use on it there, live (admitted as `Files` is, with the same
 * access), changed in place: every path is placed first (links resolved), and `rename` and `remove` refuse a person
 * with Read alone on the machine.
 */
export const FileEdits = filesCustomPlugin.remote("edits", {
	version: 1,
	params: { workspace: WorkspaceId, machine: MachineId },
	hostAddress: () => Server(),
	admission: FilesAdmitted,
	state: {},
	methods: {
		/**
		 * Renames file `path` to `name` in the same folder, answering the file's new full path. Refused for Read
		 * (`renameNeedsUse`), for a path that is no file (`notFile`), for a name taken in that folder (`nameTaken`),
		 * and where the machine can't rename the file.
		 */
		rename: method(obj({ path: FilePath, name: FileName }), obj({ path: FilePath })),
		/**
		 * Removes file `path`. Refused for Read (`deleteNeedsUse`), for a path that is no file (`notFile`: a folder is
		 * never removed recursively), and where the machine can't remove the file.
		 */
		remove: method(obj({ path: FilePath }), obj({})),
	},
});

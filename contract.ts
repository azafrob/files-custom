// Files Custom's contract: the built-in Files contract (so the pane reads, lists, uploads and downloads through the
// built-in plugin's objects and types) plus the edit operations this plugin adds on top: renaming and removing files
// and folders, and creating a folder.

export * from "@earendil-works/pi-roam/v1/files";

import { method, obj, Server, WorkspaceId } from "@earendil-works/pi-roam/v1";
import { MachineId } from "@earendil-works/pi-roam/v1/environments";
import { FileName, FilePath, FilesAdmitted } from "@earendil-works/pi-roam/v1/files";
import { filesCustomPlugin } from "./plugin.ts";

/**
 * One machine's files from `workspace` for a person with Use on it there, live (admitted as `Files` is, with the same
 * access), changed in place: every path is placed first (links resolved), and `rename`, `remove` and `createFolder`
 * refuse a person with Read alone on the machine.
 */
export const FileEdits = filesCustomPlugin.remote("edits", {
	version: 1,
	params: { workspace: WorkspaceId, machine: MachineId },
	hostAddress: () => Server(),
	admission: FilesAdmitted,
	state: {},
	methods: {
		/**
		 * Renames file or folder `path` to `name` in the same folder, answering its new full path. Refused for Read
		 * (`renameNeedsUse`), for a path that is no file or folder (`notFile`), for the root folder (`rootRefused`),
		 * for a name taken in that folder (`nameTaken`), and where the machine can't rename the entry.
		 */
		rename: method(obj({ path: FilePath, name: FileName }), obj({ path: FilePath })),
		/**
		 * Removes file or folder `path`; a folder goes with all its content (`recursive`). Refused for Read
		 * (`deleteNeedsUse`), for a path that is no file or folder (`notFile`), for the root folder (`rootRefused`),
		 * and where the machine can't remove it.
		 */
		remove: method(obj({ path: FilePath }), obj({})),
		/**
		 * Creates a folder named `name` inside folder `path`, answering the new folder's full path. Refused for Read
		 * (`createNeedsUse`), for a path that is no folder (`notFolder`), for a name taken in it (`nameTaken`), and
		 * where the machine can't create it.
		 */
		createFolder: method(obj({ path: FilePath, name: FileName }), obj({ path: FilePath })),
	},
});

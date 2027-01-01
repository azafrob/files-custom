// Files Custom's contract: the built-in Files contract (so the pane reads, lists, uploads and downloads through the
// built-in plugin's objects and types) plus the operations this plugin adds on top: renaming, moving and removing files
// and folders, creating a folder, and saving files and folders as one .zip.

export * from "@earendil-works/pi-roam/v1/files";

import { arr, method, obj, opt, Server, str, WorkspaceId } from "@earendil-works/pi-roam/v1";
import { MachineId } from "@earendil-works/pi-roam/v1/environments";
import { FileName, FilePath, FilesAdmitted, ReadFailure } from "@earendil-works/pi-roam/v1/files";
import { filesCustomPlugin } from "./plugin.ts";

/** The most entries one call names: a selection's. */
export const ENTRIES_MAX = 1000;

/** The entries a call acts on: one inside another goes with it. */
const Entries = arr(FilePath, { min: 1, max: ENTRIES_MAX });

/**
 * One machine's files from `workspace` for a person with Use on it there, live (admitted as `Files` is, with the same
 * access), changed in place: an entry's folder is placed first (links resolved) and the entry taken as itself (a link
 * is changed, never what it leads to). Everything but `archive` refuses a person with Read alone on the machine.
 */
export const FileEdits = filesCustomPlugin.remote("edits", {
	version: 1,
	params: { workspace: WorkspaceId, machine: MachineId },
	hostAddress: () => Server(),
	admission: FilesAdmitted,
	state: {},
	methods: {
		/**
		 * Renames entry `path` to `name` in the same folder, answering its new full path. Refused for Read
		 * (`renameNeedsUse`), for the root folder (`rootRefused`), for a name taken in that folder (`nameTaken`), and
		 * where the machine can't rename the entry.
		 */
		rename: method(obj({ path: FilePath, name: FileName }), obj({ path: FilePath })),
		/**
		 * Moves entries `paths` into folder `folder`, answering each one moved with its new full path; one there already
		 * stays and isn't answered. Refused, nothing moved, for Read (`moveNeedsUse`), for a path that is no folder
		 * (`notFolder`), for the root folder (`rootRefused`), for a folder moved into itself (`moveInside`) and for a
		 * name taken there or by another of `paths` (`nameTaken`). To another disk an entry is copied,
		 * then deleted (`relocate.ts`). Where the machine can't move one, those before it are moved and `failed` says
		 * why.
		 */
		move: method(
			obj({ paths: Entries, folder: FilePath }),
			obj({ moved: arr(obj({ from: FilePath, to: FilePath })), failed: opt(ReadFailure) }),
		),
		/**
		 * Removes entry `path`; a folder goes with all its content. Refused for Read (`deleteNeedsUse`), for the root
		 * folder (`rootRefused`), and where the machine can't remove it.
		 */
		remove: method(obj({ path: FilePath }), obj({})),
		/**
		 * Creates a folder named `name` inside folder `path`, answering the new folder's full path. Refused for Read
		 * (`createNeedsUse`), for a path that is no folder (`notFolder`), for a name taken in it (`nameTaken`), and
		 * where the machine can't create it.
		 */
		createFolder: method(obj({ path: FilePath, name: FileName }), obj({ path: FilePath })),
		/**
		 * Where a browser downloads files and folders `paths` from as one .zip (`archive.ts`): an address signed in as
		 * the calling sign-in, for one use within 60 s. For Read, only in the place's folders and its uploads folder, as
		 * `Files.download` is. Refused for a path that isn't there and for the root folder (`rootRefused`).
		 */
		archive: method(obj({ paths: Entries }), obj({ url: str() })),
	},
});

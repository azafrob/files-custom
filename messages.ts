// Files Custom's texts people see: the per-file menu (rename, download, delete), the rename sheet and the delete
// confirm, and the refusals of the edit operations. The pane's other texts are the built-in Files plugin's catalog
// (`baseMessages`), so they keep every language Pi Roam ships.

import { messages as files } from "@earendil-works/pi-roam/v1/files";
import { filesCustomPlugin } from "./plugin.ts";

/** The built-in Files plugin's texts, for the parts of the pane this plugin copies from it. */
export const baseMessages = files;

/** The Files Custom texts, by key. */
export const messages = filesCustomPlugin.messages({
	en: {
		/** The pane's name in the session area's "+" menu and on its tab. */
		paneTitle: "Files Custom",
		/** The "…" menu's items on a file row. */
		rename: "Rename…",
		download: "Download",
		delete: "Delete…",
		/** The rename sheet. */
		renameTitle: (name: string) => `Rename “${name}”`,
		renameLabel: "New name",
		renameAct: "Rename",
		renameEmpty: "Type a name.",
		renameInvalid: "A name can't be “.” or “..”, or hold “/” or “\\”.",
		renameTooLong: "A name can have at most 255 characters.",
		/** The rename refusal of a name already taken in the folder. */
		nameTaken: (name: string) => `An entry named ${name} is already here.`,
		/** The delete confirm. */
		deleteTitle: (name: string) => `Delete “${name}”?`,
		deleteText: (name: string) => `“${name}” will be removed from this machine. This can't be undone.`,
		deleteAct: "Delete",
		/** The server's refusals for a reader with Read alone on the machine. */
		renameNeedsUse: "Only people who may use this machine can rename files here.",
		deleteNeedsUse: "Only people who may use this machine can delete files here.",
	},
});

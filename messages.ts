// Files Custom's texts people see: the pane's refresh button, the file and folder menus (rename, download, delete,
// new folder), the rename and new-folder sheets, the delete confirm, and the refusals of the edit operations. The
// pane's other texts are the built-in Files plugin's catalog (`baseMessages`), so they keep every language Pi Roam
// ships.

import { messages as files } from "@earendil-works/pi-roam/v1/files";
import { filesCustomPlugin } from "./plugin.ts";

/** The built-in Files plugin's texts, for the parts of the pane this plugin copies from it. */
export const baseMessages = files;

/** The Files Custom texts, by key. */
export const messages = filesCustomPlugin.messages({
	en: {
		/** The pane's name in the session area's "+" menu and on its tab. */
		paneTitle: "Files Custom",
		/** The folder head's button reading the shown folders again. */
		refresh: "Refresh",
		/** The "…" menu's items on a file or folder row. */
		rename: "Rename…",
		download: "Download",
		delete: "Delete…",
		newFolder: "New folder…",
		/** The rename sheet. */
		renameTitle: (name: string) => `Rename “${name}”`,
		renameLabel: "New name",
		renameAct: "Rename",
		renameEmpty: "Type a name.",
		renameInvalid: "A name can't be “.” or “..”, or hold “/” or “\\”.",
		renameTooLong: "A name can have at most 255 characters.",
		/** The new-folder sheet. */
		newFolderTitle: "New folder",
		newFolderLabel: "Folder name",
		newFolderAct: "Create",
		/** The refusal of a name already taken in the folder. */
		nameTaken: (name: string) => `An entry named ${name} is already here.`,
		/** The delete confirm. */
		deleteTitle: (name: string) => `Delete “${name}”?`,
		deleteText: (name: string) => `“${name}” will be removed from this machine. This can't be undone.`,
		deleteFolderText: (name: string) =>
			`“${name}” and everything inside it will be removed from this machine. This can't be undone.`,
		deleteAct: "Delete",
		/** The server's refusals for a reader with Read alone on the machine. */
		renameNeedsUse: "Only people who may use this machine can rename files here.",
		deleteNeedsUse: "Only people who may use this machine can delete files here.",
		createNeedsUse: "Only people who may use this machine can create folders here.",
		/** The server's refusal to rename or remove the root folder. */
		rootRefused: "The root folder can't be changed.",
	},
});

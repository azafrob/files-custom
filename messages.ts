// Files Custom's texts people see, in English and Spanish: the pane's refresh button, the file and folder menus
// (rename, download, delete, new folder), the selection's bar, the rename and new-folder sheets, the delete confirm, a
// dropped folder's card, and the refusals of the edit operations. The pane's other texts are the built-in Files
// plugin's catalog (`baseMessages`), so they keep every language Pi Roam ships.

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
		downloadZip: "Download as .zip",
		delete: "Delete…",
		moveTo: "Move to…",
		newFolder: "New folder…",
		/** The selection's bar: how many entries, and what it does with them. */
		selected: (count: number) => (count === 1 ? "1 selected" : `${count} selected`),
		downloadSelected: "Download selection",
		moveSelected: "Move selection to…",
		deleteSelected: "Delete selection…",
		clearSelection: "Clear selection",
		/** A move that takes its time (a copy to another disk). */
		moving: "Moving…",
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
		deleteManyTitle: (count: number) => `Delete ${count} entries?`,
		deleteManyText:
			"They and everything inside their folders will be removed from this machine. This can't be undone.",
		deleteAct: "Delete",
		/** A dropped folder's card: its files sent so far, those already there, those that didn't arrive. */
		folderProgress: (done: number, total: number) => `${done} of ${total} files`,
		folderExisting: (count: number) =>
			count === 1 ? "1 file is already there. Replace it?" : `${count} files are already there. Replace them?`,
		folderFailed: (count: number, why: string) =>
			count === 1 ? `1 file wasn't uploaded: ${why}` : `${count} files weren't uploaded: ${why}`,
		/** The server's refusals for a reader with Read alone on the machine. */
		renameNeedsUse: "Only people who may use this machine can rename files here.",
		moveNeedsUse: "Only people who may use this machine can move files here.",
		deleteNeedsUse: "Only people who may use this machine can delete files here.",
		createNeedsUse: "Only people who may use this machine can create folders here.",
		/** The server's refusal to rename or remove the root folder. */
		rootRefused: "This can't be done with the root folder.",
		/** The server's refusal to move a folder into itself or below. */
		moveInside: (name: string) => `“${name}” can't be moved into itself.`,
		/** A move to another disk whose original couldn't be deleted after its copy. */
		moveKeptOriginal: (name: string, why: string) =>
			`“${name}” was copied whole, but the original couldn't be deleted: ${why}`,
	},
	es: {
		paneTitle: "Files Custom",
		refresh: "Actualizar",
		rename: "Cambiar nombre…",
		download: "Descargar",
		downloadZip: "Descargar como .zip",
		delete: "Eliminar…",
		moveTo: "Mover a…",
		newFolder: "Nueva carpeta…",
		selected: (count: number) => (count === 1 ? "1 seleccionado" : `${count} seleccionados`),
		downloadSelected: "Descargar la selección",
		moveSelected: "Mover la selección a…",
		deleteSelected: "Eliminar la selección…",
		clearSelection: "Quitar la selección",
		moving: "Moviendo…",
		renameTitle: (name: string) => `Cambiar el nombre de «${name}»`,
		renameLabel: "Nombre nuevo",
		renameAct: "Cambiar nombre",
		renameEmpty: "Escribe un nombre.",
		renameInvalid: "Un nombre no puede ser «.» ni «..», ni contener «/» o «\\».",
		renameTooLong: "Un nombre puede tener como máximo 255 caracteres.",
		newFolderTitle: "Nueva carpeta",
		newFolderLabel: "Nombre de la carpeta",
		newFolderAct: "Crear",
		nameTaken: (name: string) => `Aquí ya hay algo llamado ${name}.`,
		deleteTitle: (name: string) => `¿Eliminar «${name}»?`,
		deleteText: (name: string) => `«${name}» se eliminará de esta máquina. No se puede deshacer.`,
		deleteFolderText: (name: string) =>
			`«${name}» y todo su contenido se eliminarán de esta máquina. No se puede deshacer.`,
		deleteManyTitle: (count: number) => `¿Eliminar ${count} elementos?`,
		deleteManyText:
			"Se eliminarán de esta máquina, junto con todo el contenido de sus carpetas. No se puede deshacer.",
		deleteAct: "Eliminar",
		folderProgress: (done: number, total: number) => `${done} de ${total} archivos`,
		folderExisting: (count: number) =>
			count === 1 ? "1 archivo ya existe. ¿Reemplazarlo?" : `${count} archivos ya existen. ¿Reemplazarlos?`,
		folderFailed: (count: number, why: string) =>
			count === 1 ? `1 archivo no se ha subido: ${why}` : `${count} archivos no se han subido: ${why}`,
		renameNeedsUse: "Solo quien puede usar esta máquina puede cambiar nombres aquí.",
		moveNeedsUse: "Solo quien puede usar esta máquina puede mover archivos aquí.",
		deleteNeedsUse: "Solo quien puede usar esta máquina puede eliminar archivos aquí.",
		createNeedsUse: "Solo quien puede usar esta máquina puede crear carpetas aquí.",
		rootRefused: "Esto no se puede hacer con la carpeta raíz.",
		moveKeptOriginal: (name: string, why: string) =>
			`«${name}» se ha copiado entero, pero no se ha podido eliminar el original: ${why}`,
		moveInside: (name: string) => `«${name}» no se puede mover dentro de sí misma.`,
	},
});

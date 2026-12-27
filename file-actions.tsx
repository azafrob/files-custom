// The file operations the Files Custom pane adds on top of browsing: a file's "…" menu (Rename…, Download, Delete…),
// the rename sheet and the delete confirm. Rename and delete go through the plugin's `FileEdits` object (rename,
// remove), refused for a reader without Use on the machine; Download goes through the built-in `Files.download`, like
// the File pane's own Download. Read alone sees only Download in the menu.

import { Button, IconButton, Stack, Text } from "@earendil-works/elanor-react";
import { type Context, parentPath, type WorkspaceId } from "@earendil-works/pi-roam/v1";
import type { MachineId } from "@earendil-works/pi-roam/v1/environments";
import {
	ActionRow,
	ConfirmSheet,
	DeleteIcon,
	DownloadIcon,
	EditIcon,
	ErrorLine,
	InputRow,
	Menu,
	MoreHorizIcon,
	type PlainAccess,
	RowList,
	SheetFrame,
	useAction,
	useHeld,
	useMessages,
	usePopup,
	useSheet,
} from "@earendil-works/pi-roam/v1/web";
import { type ReactNode, useCallback, useState } from "react";
import { type FileEntry, FileEdits } from "./contract.ts";
import styles from "./files.module.css";
import type { FilesAccess } from "./machine-files.ts";
import { baseMessages, messages } from "./messages.ts";

/** What the pane calls of `FileEdits`: its methods, every one plain. */
type Edits = PlainAccess<typeof FileEdits>;

/** The per-file actions a row's "…" menu offers (see the file's head). */
export type FileActions = {
	/** Whether the reader may rename and delete files (Use on the machine): download is offered either way. */
	readonly canEdit: boolean;
	readonly onRename: (entry: FileEntry) => void;
	readonly onDownload: (entry: FileEntry) => void;
	readonly onDelete: (entry: FileEntry) => void;
	/** Opens the row's one sheet with the same actions (a phone row's "…" button). */
	readonly onMenu: (entry: FileEntry) => void;
};

/** What changed of a file: renamed from `from` to `to` (new full path), or removed (`to` left out). */
export type FileChange = { readonly from: FileEntry; readonly to?: string };

/** A hold reading no state member of `FileEdits`: the pane calls its methods only. */
const NO_READ = [] as const;

/** The one sheet id of the rename sheet (`useSheet`). */
const RENAME = "rename";

/** The one sheet id of the actions sheet of a phone row's "…" (`useSheet`). */
const MENU = "menu";

/**
 * The file actions of machine `machine` from `workspace`: the per-file menu's actions, the rename and delete sheets
 * (`dialogs`), and a refused download's words (`notice`). `refresh(folder, ctx)` reads again the listing whose
 * entries changed; `changed(change)` tells the pane about the file itself (its new path, or that it went).
 */
export function useFileActions({
	workspace,
	machine,
	files,
	canEdit,
	refresh,
	changed,
}: {
	readonly workspace: WorkspaceId;
	readonly machine: MachineId;
	readonly files: FilesAccess;
	/** Whether the reader has Use on the machine (Read alone keeps the menu's Download only). */
	readonly canEdit: boolean;
	readonly refresh: (folder: string, ctx: Context) => Promise<void> | void;
	readonly changed?: ((change: FileChange) => void) | undefined;
}): { readonly actions: FileActions; readonly dialogs: ReactNode; readonly notice: string | undefined } {
	const { t: own } = useMessages(messages);
	const hold = useHeld(FileEdits, { workspace, machine }, NO_READ);
	const edits = hold.kind === "ready" ? hold.held.plain : undefined;
	const downloads = useAction(files);
	const sheet = useSheet();
	const [renaming, setRenaming] = useState<FileEntry>();
	const [deleting, setDeleting] = useState<FileEntry>();
	const [menuFor, setMenuFor] = useState<FileEntry>();
	const openRename = useCallback(
		(entry: FileEntry) => {
			setRenaming(entry);
			sheet.open(RENAME, { ended: () => setRenaming(undefined) });
		},
		[sheet.open],
	);
	const openDelete = useCallback((entry: FileEntry) => setDeleting(entry), []);
	const openMenu = useCallback(
		(entry: FileEntry) => {
			setMenuFor(entry);
			sheet.open(MENU, { ended: () => setMenuFor(undefined) });
		},
		[sheet.open],
	);
	const download = useCallback(
		(entry: FileEntry) => {
			void downloads.run(async (ctx) => {
				const { url } = await files.download({ path: entry.path }, ctx);
				// A download link: the browser saves the answer and the page stays, whatever the address answers.
				const link = document.createElement("a");
				link.href = url;
				link.download = entry.name;
				link.click();
			});
		},
		[downloads.run, files],
	);
	const mayEdit = canEdit && edits !== undefined;
	const actions: FileActions = {
		canEdit: mayEdit,
		onRename: (entry) => {
			if (mayEdit) openRename(entry);
		},
		onDownload: download,
		onDelete: (entry) => {
			if (mayEdit) openDelete(entry);
		},
		onMenu: openMenu,
	};
	const dialogs = (
		<>
			{sheet.isOpen(MENU) && menuFor !== undefined ? (
				<SheetFrame onClose={sheet.close} title={menuFor.name}>
					<RowList>
						{actions.canEdit ? (
							<ActionRow
								Icon={EditIcon}
								data={{ "data-files-custom-rename": menuFor.path }}
								label={own("rename")}
								onChoose={() => {
									const entry = menuFor;
									sheet.close();
									openRename(entry);
								}}
							/>
						) : null}
						<ActionRow
							Icon={DownloadIcon}
							data={{ "data-files-custom-download": menuFor.path }}
							label={own("download")}
							onChoose={() => {
								const entry = menuFor;
								sheet.close();
								download(entry);
							}}
						/>
						{actions.canEdit ? (
							<ActionRow
								Icon={DeleteIcon}
								data={{ "data-files-custom-delete": menuFor.path }}
								danger
								label={own("delete")}
								onChoose={() => {
									const entry = menuFor;
									sheet.close();
									openDelete(entry);
								}}
							/>
						) : null}
					</RowList>
				</SheetFrame>
			) : null}
			{sheet.isOpen(RENAME) && renaming !== undefined && edits !== undefined ? (
				<SheetFrame onClose={sheet.close} title={own("renameTitle", renaming.name)}>
					<RenameForm
						edits={edits}
						entry={renaming}
						onClose={sheet.close}
						onSaved={async (name, ctx) => {
							const { path } = await edits.rename({ path: renaming.path, name }, ctx);
							await refresh(parentPath(renaming.path) ?? "", ctx);
							changed?.({ from: renaming, to: path });
						}}
					/>
				</SheetFrame>
			) : null}
			{deleting !== undefined && edits !== undefined ? (
				<ConfirmSheet
					act={own("deleteAct")}
					data={{ "data-files-custom-delete-confirm": deleting.path }}
					onClose={() => setDeleting(undefined)}
					onConfirm={async (ctx) => {
						await edits.remove({ path: deleting.path }, ctx);
						await refresh(parentPath(deleting.path) ?? "", ctx);
						changed?.({ from: deleting });
					}}
					text={own("deleteText", deleting.name)}
					title={own("deleteTitle", deleting.name)}
				/>
			) : null}
		</>
	);
	return { actions, dialogs, notice: downloads.error };
}

/** A file's "…" menu on a desktop tree row: Rename…, Download, and Delete… for a reader with Use. */
export function FileMenu({ entry, actions }: { readonly entry: FileEntry; readonly actions: FileActions }) {
	const { t } = useMessages(baseMessages);
	const { t: own } = useMessages(messages);
	const popup = usePopup();
	return (
		<Menu.Root popup={popup}>
			<Menu.Trigger
				render={
					<IconButton
						aria-label={t("fileMenu", entry.name)}
						className={styles.folderMenu}
						data-files-custom-menu={entry.path}
						density="compact"
						hierarchy="tertiary"
						// A press or a key on the menu is not one on its row: the row neither opens nor takes it. Only plain
						// keys stop here: a chord goes on to the page's commands.
						onClick={(event) => event.stopPropagation()}
						onDoubleClick={(event) => event.stopPropagation()}
						onKeyDown={(event) => {
							if (!event.altKey && !event.ctrlKey && !event.metaKey) event.stopPropagation();
						}}
					/>
				}
			>
				<MoreHorizIcon />
			</Menu.Trigger>
			<Menu.Portal>
				<Menu.Positioner align="end" sideOffset={4}>
					<Menu.Popup
						// The popup is a DOM portal but still a child of this row in the React tree: a press on an item would
						// bubble to the row and open the file in the File pane. The menu's own events stop here.
						onClick={(event) => event.stopPropagation()}
						onDoubleClick={(event) => event.stopPropagation()}
						onPointerDown={(event) => event.stopPropagation()}
					>
						{actions.canEdit ? (
							<Menu.Item
								data-files-custom-rename={entry.path}
								icon={<EditIcon />}
								onClick={() => actions.onRename(entry)}
							>
								{own("rename")}
							</Menu.Item>
						) : null}
						<Menu.Item
							data-files-custom-download={entry.path}
							icon={<DownloadIcon />}
							onClick={() => actions.onDownload(entry)}
						>
							{own("download")}
						</Menu.Item>
						{actions.canEdit ? (
							<Menu.Item
								data-files-custom-delete={entry.path}
								icon={<DeleteIcon />}
								onClick={() => actions.onDelete(entry)}
							>
								{own("delete")}
							</Menu.Item>
						) : null}
					</Menu.Popup>
				</Menu.Positioner>
			</Menu.Portal>
		</Menu.Root>
	);
}

/** The rename sheet's content: a text field with the file's current name, and Rename. */
function RenameForm({
	entry,
	edits,
	onSaved,
	onClose,
}: {
	readonly entry: FileEntry;
	readonly edits: Edits;
	readonly onSaved: (name: string, ctx: Context) => Promise<void>;
	readonly onClose: () => void;
}) {
	const { t: own } = useMessages(messages);
	const action = useAction(edits);
	const [name, setName] = useState(entry.name);
	const wanted = name.trim();
	const problem = nameProblem(wanted);
	const unchanged = wanted === entry.name;
	const blocked = problem !== undefined || unchanged || action.pending;
	const submit = () => {
		if (blocked) return;
		void action.run(async (ctx) => {
			await onSaved(wanted, ctx);
			onClose();
		});
	};
	return (
		<Stack gap="small">
			<RowList>
				<InputRow
					autoFocus
					data={{ "data-files-custom-rename-input": "" }}
					label={own("renameLabel")}
					onChange={setName}
					onSubmit={submit}
					value={name}
				/>
			</RowList>
			{problem === undefined ? null : <ErrorLine text={own(problem)} />}
			<div>
				<Button
					data-files-custom-rename-save=""
					disabled={blocked}
					pending={action.pending}
					onClick={submit}
				>
					{own("renameAct")}
				</Button>
			</div>
			<ErrorLine text={action.error} />
		</Stack>
	);
}

/** Why `name` is no file name (`FileName`'s rule, in the reader's words), or `undefined` when it is one. */
function nameProblem(name: string): "renameEmpty" | "renameInvalid" | "renameTooLong" | undefined {
	if (name.length === 0) return "renameEmpty";
	if (name === "." || name === ".." || /[/\\\x00]/.test(name)) return "renameInvalid";
	if (name.length > 255) return "renameTooLong";
	return undefined;
}

/** A refused download's words, shown above the listing (a sheet shows its own refusals). */
export function ActionNotice({ text }: { readonly text: string | undefined }) {
	if (text === undefined) return null;
	return (
		<Text className={styles.error} data-files-custom-notice="" role="alert">
			{text}
		</Text>
	);
}

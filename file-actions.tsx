// The file and folder operations the Files Custom pane adds on top of browsing: a file's "…" menu (Rename…,
// Download, Delete…), a folder's "…" menu (New folder…, Rename…, Download as .zip, Delete…), a selection's download and
// delete, a move (a drag's, or "Move to…", which asks for the folder with the built-in picker: a phone's way), the
// rename and new-folder sheets and the delete confirm. Rename, move, delete and new folder go
// through the plugin's `FileEdits` object, refused for a reader without Use on the machine; one file downloads through
// the built-in `Files.download`, like the File pane's own Download, a folder or several entries as one .zip
// (`FileEdits.archive`). Read alone sees only the downloads.

import { Button, IconButton, Stack, Text } from "@earendil-works/elanor-react";
import { appendedPath, type Context, lastName, parentPath, type WorkspaceId } from "@earendil-works/pi-roam/v1";
import type { MachineId } from "@earendil-works/pi-roam/v1/environments";
import {
	ActionRow,
	AddIcon,
	ConfirmSheet,
	DeleteIcon,
	DownloadIcon,
	EditIcon,
	ErrorLine,
	InputRow,
	Menu,
	MoreHorizIcon,
	MoveUpIcon,
	type PlainAccess,
	RowList,
	SheetFrame,
	useAction,
	useHeld,
	useMessages,
	usePopup,
	useSheet,
} from "@earendil-works/pi-roam/v1/web";
import { FolderPicker } from "@earendil-works/pi-roam/v1/web/files";
import { type ReactNode, useCallback, useEffect, useMemo, useState } from "react";
import { FileEdits, type FileEntry } from "./contract.ts";
import { useFailureText } from "./failure-text.ts";
import styles from "./files.module.css";
import type { FilesAccess } from "./machine-files.ts";
import { baseMessages, messages } from "./messages.ts";
import { outermostOf } from "./paths.ts";

/** What the pane calls of `FileEdits`: its methods, every one plain. */
type Edits = PlainAccess<typeof FileEdits>;

/** What of an entry a download needs. */
type Downloaded = Pick<FileEntry, "kind" | "name" | "path">;

/**
 * The actions on entries a row's "…" menu, a selection's bar and a drag offer (see the file's head): one object while
 * what the reader may do stays, so the rows drawn with it aren't drawn again.
 */
export type FileActions = {
	/** Whether the reader may rename, move, delete and create folders (Use on the machine). */
	readonly canEdit: boolean;
	/** Whether folders and several entries can be downloaded (`FileEdits` is there). */
	readonly canArchive: boolean;
	readonly onRename: (entry: FileEntry) => void;
	readonly onDownload: (entries: readonly Downloaded[]) => void;
	readonly onDelete: (entries: readonly FileEntry[]) => void;
	/** Moves `entries` into folder `folder`. */
	readonly onMove: (entries: readonly FileEntry[], folder: string) => void;
	/** Opens the folder picker, which moves `entries` into the folder picked. */
	readonly onMoveTo: (entries: readonly FileEntry[]) => void;
	/** Opens the new-folder sheet for folder `folder`. */
	readonly onNewFolder: (folder: string) => void;
	/** Opens the row's one sheet with the same actions (a phone row's "…" button). */
	readonly onMenu: (entry: FileEntry) => void;
};

/** What `useFileActions` answers: the actions, the sheets it draws, and the words of a refused download or move. */
export type FileActionsState = {
	readonly actions: FileActions;
	readonly dialogs: ReactNode;
	readonly notice: string | undefined;
	/** Whether a move is taking its time. */
	readonly moving: boolean;
};

/** What changed of an entry: renamed or moved from `from` to `to` (new full path), or removed (`to` left out). */
export type FileChange = { readonly from: FileEntry; readonly to?: string };

/** A hold reading no state member of `FileEdits`: the pane calls its methods only. */
const NO_READ = [] as const;

/** The one sheet id of the rename sheet (`useSheet`). */
const RENAME = "rename";

/** The one sheet id of the new-folder sheet (`useSheet`). */
const CREATE = "create";

/** The one sheet id of the folder picker of "Move to…" (`useSheet`). */
const MOVE = "move";

/** How long a move is under way before the pane says so: most end sooner. */
const MOVING_AFTER_MS = 500;

/** The one sheet id of the actions sheet of a phone row's "…" (`useSheet`). */
const MENU = "menu";

/**
 * The file actions of machine `machine` from `workspace`: the per-file menu's actions, the rename and delete sheets
 * (`dialogs`), and the words of a refused download or move (`notice`). `refresh(folder, ctx)` reads again the listing
 * whose entries changed; `changed(change)` tells the pane about the entry itself (its new path, or that it went).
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
	/** Whether the reader has Use on the machine (Read alone keeps the downloads only). */
	readonly canEdit: boolean;
	readonly refresh: (folder: string, ctx: Context) => Promise<void>;
	readonly changed: (change: FileChange) => void;
}): FileActionsState {
	const { t: own } = useMessages(messages);
	const hold = useHeld(FileEdits, { workspace, machine }, NO_READ);
	const edits = hold.kind === "ready" ? hold.held.plain : undefined;
	const failureText = useFailureText();
	const downloads = useAction(files);
	const moves = useAction(edits);
	// Why a move stopped part way.
	const [stopped, setStopped] = useState<string>();
	const [moving, setMoving] = useState(false);
	useEffect(() => {
		if (!moves.pending) return;
		const late = setTimeout(() => setMoving(true), MOVING_AFTER_MS);
		return () => {
			clearTimeout(late);
			setMoving(false);
		};
	}, [moves.pending]);
	const sheet = useSheet();
	const [renaming, setRenaming] = useState<FileEntry>();
	const [deleting, setDeleting] = useState<readonly FileEntry[]>();
	const [creating, setCreating] = useState<string>();
	const [movingTo, setMovingTo] = useState<readonly FileEntry[]>();
	const [menuFor, setMenuFor] = useState<FileEntry>();
	const openRename = useCallback(
		(entry: FileEntry) => {
			setRenaming(entry);
			sheet.open(RENAME, { ended: () => setRenaming(undefined) });
		},
		[sheet.open],
	);
	const openCreate = useCallback(
		(folder: string) => {
			setCreating(folder);
			sheet.open(CREATE, { ended: () => setCreating(undefined) });
		},
		[sheet.open],
	);
	const openMove = useCallback(
		(entries: readonly FileEntry[]) => {
			setMovingTo(entries);
			sheet.open(MOVE, { ended: () => setMovingTo(undefined) });
		},
		[sheet.open],
	);
	const openDelete = useCallback((entries: readonly FileEntry[]) => {
		const outermost = new Set(outermostOf(entries.map(({ path }) => path)));
		setDeleting(entries.filter(({ path }) => outermost.has(path)));
	}, []);
	// The folders that hold `paths` read again: after the change is done, whose failure is its listing's to show.
	const reread = useCallback(
		async (paths: readonly string[], ctx: Context) => {
			const folders = new Set(paths.map((path) => parentPath(path) ?? path));
			await Promise.allSettled([...folders].map((folder) => refresh(folder, ctx)));
		},
		[refresh],
	);
	const openMenu = useCallback(
		(entry: FileEntry) => {
			setMenuFor(entry);
			sheet.open(MENU, { ended: () => setMenuFor(undefined) });
		},
		[sheet.open],
	);
	const download = useCallback(
		(entries: readonly Downloaded[]) => {
			const [first] = entries;
			if (first === undefined) return;
			const single = entries.length === 1 && first.kind !== "directory";
			void downloads.run(async (ctx) => {
				if (!single && edits === undefined) return;
				const { url } = single
					? await files.download({ path: first.path }, ctx)
					: await edits!.archive({ paths: entries.map(({ path }) => path) }, ctx);
				// A download link: the browser saves the answer and the page stays, whatever the address answers. An
				// archive's name is the server's.
				const link = document.createElement("a");
				link.href = url;
				link.download = single ? first.name : "";
				link.click();
			});
		},
		[downloads.run, files, edits],
	);
	const move = useCallback(
		(entries: readonly FileEntry[], folder: string) => {
			setStopped(undefined);
			void moves.overlap(async (ctx) => {
				if (edits === undefined) return;
				const { moved, failed } = await edits.move({ paths: entries.map(({ path }) => path), folder }, ctx);
				for (const { from, to } of moved) {
					const entry = entries.find(({ path }) => path === from);
					if (entry !== undefined) changed({ from: entry, to });
				}
				if (failed !== undefined) setStopped(failureText(failed));
				// All asked for, moved or not: one stopped part way may have changed its folders too.
				const landed = entries.flatMap(({ name }) => appendedPath(folder, name) ?? []);
				await reread([...entries.map(({ path }) => path), ...landed], ctx);
			});
		},
		[moves.overlap, edits, changed, reread, failureText],
	);
	const mayEdit = canEdit && edits !== undefined;
	const canArchive = edits !== undefined;
	const actions = useMemo(
		(): FileActions => ({
			canEdit: mayEdit,
			canArchive,
			onRename: (entry) => {
				if (mayEdit) openRename(entry);
			},
			onDownload: download,
			onDelete: (entries) => {
				if (mayEdit && entries.length > 0) openDelete(entries);
			},
			onMove: (entries, folder) => {
				if (mayEdit) move(entries, folder);
			},
			onMoveTo: (entries) => {
				if (mayEdit && entries.length > 0) openMove(entries);
			},
			onNewFolder: (folder) => {
				if (mayEdit) openCreate(folder);
			},
			onMenu: openMenu,
		}),
		[mayEdit, canArchive, openRename, download, openDelete, move, openMove, openCreate, openMenu],
	);
	const dialogs = (
		<>
			{sheet.isOpen(MENU) && menuFor !== undefined ? (
				<SheetFrame onClose={sheet.close} title={menuFor.name}>
					<RowList>
						{actions.canEdit && menuFor.kind === "directory" ? (
							<ActionRow
								Icon={AddIcon}
								data={{ "data-files-custom-new-folder": menuFor.path }}
								label={own("newFolder")}
								onChoose={() => {
									const folder = menuFor.path;
									sheet.close();
									openCreate(folder);
								}}
							/>
						) : null}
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
						{actions.canEdit ? (
							<ActionRow
								Icon={MoveUpIcon}
								data={{ "data-files-custom-move": menuFor.path }}
								label={own("moveTo")}
								onChoose={() => {
									const entry = menuFor;
									sheet.close();
									openMove([entry]);
								}}
							/>
						) : null}
						{menuFor.kind === "directory" && !actions.canArchive ? null : (
							<ActionRow
								Icon={DownloadIcon}
								data={{ "data-files-custom-download": menuFor.path }}
								label={own(menuFor.kind === "directory" ? "downloadZip" : "download")}
								onChoose={() => {
									const entry = menuFor;
									sheet.close();
									download([entry]);
								}}
							/>
						)}
						{actions.canEdit ? (
							<ActionRow
								Icon={DeleteIcon}
								data={{ "data-files-custom-delete": menuFor.path }}
								danger
								label={own("delete")}
								onChoose={() => {
									const entry = menuFor;
									sheet.close();
									openDelete([entry]);
								}}
							/>
						) : null}
					</RowList>
				</SheetFrame>
			) : null}
			{sheet.isOpen(RENAME) && renaming !== undefined && edits !== undefined ? (
				<SheetFrame onClose={sheet.close} title={own("renameTitle", renaming.name)}>
					<NameForm
						act={own("renameAct")}
						edits={edits}
						initial={renaming.name}
						kind="rename"
						label={own("renameLabel")}
						onClose={sheet.close}
						onSaved={async (name, ctx) => {
							const { path } = await edits.rename({ path: renaming.path, name }, ctx);
							changed({ from: renaming, to: path });
							await reread([renaming.path], ctx);
						}}
						sameAs={renaming.name}
					/>
				</SheetFrame>
			) : null}
			{sheet.isOpen(MOVE) && movingTo !== undefined ? (
				<FolderPicker
					machine={machine}
					onClose={sheet.close}
					onPick={(folder) => {
						const entries = movingTo;
						sheet.close();
						move(entries, folder);
					}}
					// Where they are: a listed entry's path is full.
					start={parentPath(movingTo[0]!.path)!}
					workspace={workspace}
				/>
			) : null}
			{sheet.isOpen(CREATE) && creating !== undefined && edits !== undefined ? (
				<SheetFrame onClose={sheet.close} title={own("newFolderTitle")}>
					<NameForm
						act={own("newFolderAct")}
						edits={edits}
						initial=""
						kind="new-folder"
						label={own("newFolderLabel")}
						onClose={sheet.close}
						onSaved={async (name, ctx) => {
							const { path } = await edits.createFolder({ path: creating, name }, ctx);
							await reread([path], ctx);
						}}
					/>
				</SheetFrame>
			) : null}
			{deleting !== undefined && edits !== undefined ? (
				<DeleteSheet
					entries={deleting}
					onClose={() => setDeleting(undefined)}
					onConfirm={async (ctx) => {
						const gone: string[] = [];
						try {
							for (const [at, entry] of deleting.entries()) {
								await edits.remove({ path: entry.path }, ctx);
								gone.push(entry.path);
								changed({ from: entry });
								// One refused leaves the sheet asking about it and those after it, not those that went.
								if (at < deleting.length - 1) setDeleting(deleting.slice(at + 1));
							}
						} finally {
							await reread(gone, ctx);
						}
					}}
				/>
			) : null}
		</>
	);
	return { actions, dialogs, notice: downloads.error ?? moves.error ?? stopped, moving };
}

/** The question before `entries` (one or more) are deleted. */
function DeleteSheet({
	entries,
	onConfirm,
	onClose,
}: {
	readonly entries: readonly FileEntry[];
	readonly onConfirm: (ctx: Context) => Promise<void>;
	readonly onClose: () => void;
}) {
	const { t } = useMessages(messages);
	const { kind, name, path } = entries[0]!;
	const single = entries.length === 1;
	return (
		<ConfirmSheet
			act={t("deleteAct")}
			data={{ "data-files-custom-delete-confirm": path }}
			onClose={onClose}
			onConfirm={onConfirm}
			text={single ? t(kind === "directory" ? "deleteFolderText" : "deleteText", name) : t("deleteManyText")}
			title={single ? t("deleteTitle", name) : t("deleteManyTitle", entries.length)}
		/>
	);
}

/** A folder menu's "Download as .zip" item, for folder `folder` (also on a phone's listing menu). */
export function DownloadZipItem({
	folder,
	onDownload,
}: {
	readonly folder: string;
	readonly onDownload: (entries: readonly Downloaded[]) => void;
}) {
	const { t } = useMessages(messages);
	return (
		<Menu.Item
			data-files-custom-download={folder}
			icon={<DownloadIcon />}
			onClick={() => onDownload([{ kind: "directory", name: lastName(folder), path: folder }])}
		>
			{t("downloadZip")}
		</Menu.Item>
	);
}

/** A folder menu's "New folder…" item, opening the new-folder sheet for `folder` (also on a phone's listing menu). */
export function NewFolderItem({
	folder,
	onNewFolder,
}: {
	readonly folder: string;
	readonly onNewFolder: (folder: string) => void;
}) {
	const { t: own } = useMessages(messages);
	return (
		<Menu.Item data-files-custom-new-folder={folder} icon={<AddIcon />} onClick={() => onNewFolder(folder)}>
			{own("newFolder")}
		</Menu.Item>
	);
}

/** A row menu's "Move to…" item, for `entry`. */
export function MoveToItem({
	entry,
	onMoveTo,
}: {
	readonly entry: FileEntry;
	readonly onMoveTo: FileActions["onMoveTo"];
}) {
	const { t } = useMessages(messages);
	return (
		<Menu.Item data-files-custom-move={entry.path} icon={<MoveUpIcon />} onClick={() => onMoveTo([entry])}>
			{t("moveTo")}
		</Menu.Item>
	);
}

/** A file's "…" menu on a desktop tree row: Rename…, Move to…, Download, and Delete… for a reader with Use. */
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
						{actions.canEdit ? <MoveToItem entry={entry} onMoveTo={actions.onMoveTo} /> : null}
						<Menu.Item
							data-files-custom-download={entry.path}
							icon={<DownloadIcon />}
							onClick={() => actions.onDownload([entry])}
						>
							{own("download")}
						</Menu.Item>
						{actions.canEdit ? (
							<Menu.Item
								data-files-custom-delete={entry.path}
								icon={<DeleteIcon />}
								onClick={() => actions.onDelete([entry])}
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

/**
 * The rename and new-folder sheets' content: a text field with the current name (none for a new folder, and with
 * `sameAs` a rename to the name it has is blocked), and the sheet's act.
 */
function NameForm({
	kind,
	initial,
	label,
	act,
	sameAs,
	edits,
	onSaved,
	onClose,
}: {
	readonly kind: "rename" | "new-folder";
	readonly initial: string;
	readonly label: string;
	readonly act: string;
	/** A rename's current name: typing it changes nothing, so it is blocked; none for a new folder. */
	readonly sameAs?: string | undefined;
	readonly edits: Edits;
	readonly onSaved: (name: string, ctx: Context) => Promise<void>;
	readonly onClose: () => void;
}) {
	const { t: own } = useMessages(messages);
	const action = useAction(edits);
	const [name, setName] = useState(initial);
	const wanted = name.trim();
	const problem = nameProblem(wanted);
	const unchanged = sameAs !== undefined && wanted === sameAs;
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
					data={
						kind === "rename"
							? { "data-files-custom-rename-input": "" }
							: { "data-files-custom-new-folder-input": "" }
					}
					label={label}
					onChange={setName}
					onSubmit={submit}
					value={name}
				/>
			</RowList>
			{problem === undefined ? null : <ErrorLine text={own(problem)} />}
			<div>
				<Button
					{...(kind === "rename"
						? { "data-files-custom-rename-save": "" }
						: { "data-files-custom-new-folder-save": "" })}
					disabled={blocked}
					pending={action.pending}
					onClick={submit}
				>
					{act}
				</Button>
			</div>
			<ErrorLine text={action.error} />
		</Stack>
	);
}

/** Why `name` is no file name (`FileName`'s rule, in the reader's words), or `undefined` when it is one. */
function nameProblem(name: string): "renameEmpty" | "renameInvalid" | "renameTooLong" | undefined {
	if (name.length === 0) return "renameEmpty";
	if (name === "." || name === ".." || ["/", "\\", "\0"].some((char) => name.includes(char))) return "renameInvalid";
	if (name.length > 255) return "renameTooLong";
	return undefined;
}

/** What is shown above the listing: the words of a refused download or move, else that a move is taking its time. */
export function ActionNotice({ state: { notice, moving } }: { readonly state: FileActionsState }) {
	const { t } = useMessages(messages);
	if (notice !== undefined)
		return (
			<Text className={styles.error} data-files-custom-notice="" role="alert">
				{notice}
			</Text>
		);
	if (!moving) return null;
	return (
		<Text className={styles.faded} data-files-custom-moving="" role="status">
			{t("moving")}
		</Text>
	);
}

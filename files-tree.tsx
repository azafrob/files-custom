// The Files pane's tree on a desktop (Elanor's `FileTree`): one folder as its root, each folder shown (the root and
// every expanded folder whose folders above are expanded too) a `FolderListing` of its own (`useListings`: the server
// reads it once while shown and again after an upload landed in it), folders expanding in place (an expand holds that
// folder's listing; a collapse lets go of it and of every folder below it), More a row of its own widening a folder's
// list. The open file is the tree's current row. A double-click on a file or a link opens it kept (`onKeep`). A file
// or a link a tap opens (`onOpen`: the pane opens it where it leads); a folder a tap expands; with Ctrl, Cmd or Shift a
// click selects instead (`selection.tsx`), its bar below the rows.
// Drags (`drops.ts`): a row drags its entry, or the whole selection when it is in it, as mentions (dropped on a
// conversation's view they go into the composer as chips, `AttachDrop`) that move when dropped in the tree. Every row
// takes a drop for the folder it is in, a folder's row for itself, and the tree's free space for its root: files and
// folders from the device upload there, the pane's own entries move there. The folder a drop would go to highlights; a
// closed one opens when the drag stays over it.
// Each folder row has a menu (`FolderMenu`): "Upload here…" where the reader may upload (`Sending`), "New folder…",
// "Rename…" and "Delete…" for a reader with Use, and "Download as .zip". An upload's card stands first under its folder
// (the root's first in the tree) until it landed. The tree's rows are made of the listings and the uploads under way
// (grouped by folder once per change), never of how an upload stands: a byte sent renders its card alone
// (`UploadStates`), not the tree. A failed listing is a row saying why; a tap on it reads the folder again (`refresh`).

import { FileTree, IconButton, type IconButtonDensity, Text } from "@earendil-works/elanor-react";
import { appendedPath, parentPath, pathBelow } from "@earendil-works/pi-roam/v1";
import {
	DeleteIcon,
	EditIcon,
	FolderIcon,
	LinkIcon,
	Menu,
	MoreHorizIcon,
	UploadFileIcon,
	useAction,
	useMessages,
	usePopup,
} from "@earendil-works/pi-roam/v1/web";
import {
	createContext,
	type DragEvent,
	type KeyboardEvent,
	type MouseEvent,
	memo,
	type ReactNode,
	use,
	useCallback,
	useEffect,
	useMemo,
} from "react";
import type { FileEntry } from "./contract.ts";
import type { Drops } from "./drops.ts";
import {
	ActionNotice,
	DownloadZipItem,
	type FileActions,
	type FileActionsState,
	FileMenu,
	MoveToItem,
	NewFolderItem,
} from "./file-actions.tsx";
import styles from "./files.module.css";
import type { ListingCalls, Shown } from "./folders.ts";
import { messages as customMessages, baseMessages as messages } from "./messages.ts";
import { type Selection, SelectionBar, selects, useSelection } from "./selection.tsx";
import { type UploadActions, UploadCard } from "./upload-card.tsx";
import type { Sending, Upload, UploadState } from "./uploads.ts";

/** A row of the tree: an entry (a folder with its children), More, a folder still loading or failing, an upload. */
type TreeNode =
	| {
			readonly kind: "entry";
			readonly id: string;
			readonly name: string;
			readonly entry: FileEntry;
			readonly children?: readonly TreeNode[];
	  }
	| {
			readonly kind: "more";
			readonly id: string;
			readonly name: string;
			readonly folder: string;
			readonly calls: ListingCalls;
	  }
	| { readonly kind: "loading"; readonly id: string; readonly name: string; readonly folder: string }
	| {
			readonly kind: "failed";
			readonly id: string;
			readonly name: string;
			readonly folder: string;
			readonly text: string;
			/** Reads the folder again; none where that can't help (the reader kept out). */
			readonly calls: ListingCalls | undefined;
	  }
	| { readonly kind: "upload"; readonly id: string; readonly name: string; readonly upload: Upload };

/** How long a drag stays over a closed folder before it opens. */
const OPEN_AFTER_MS = 700;

/** The tree rooted at folder `root` (see the file's head). */
export function FilesTree({
	root,
	sending,
	expanded,
	current,
	shown,
	fileActions,
	drops,
	over,
	onExpanded,
	onOpen,
	onKeep,
}: {
	readonly root: string;
	/** None: nothing uploads here (no folder drop, no "Upload here…"). */
	readonly sending: Sending | undefined;
	readonly expanded: readonly string[];
	/** The open file's path: the tree's current row. */
	readonly current: string | undefined;
	/** The folders shown, as the pane holds their listings: the root, then each expanded folder below it. */
	readonly shown: readonly Shown[];
	/** The actions on entries, the sheets and a refused one's words. */
	readonly fileActions: FileActionsState;
	/** The rows' drags, and what a drop on a folder does. */
	readonly drops: Drops;
	/** The folder a drop would go to now. */
	readonly over: string | undefined;
	readonly onExpanded: (expanded: readonly string[]) => void;
	readonly onOpen: (entry: FileEntry) => void;
	readonly onKeep: (entry: FileEntry) => void;
}) {
	const { t } = useMessages(messages);
	const uploads = sending?.uploads;
	const placed = uploads?.uploads ?? NO_UPLOADS;
	const byPlace = useMemo(() => byFolder(placed), [placed]);
	const items = useMemo(() => {
		const listed = new Map(shown.map((each) => [each.path, each]));
		return childrenOf(root, listed, byPlace, t("loading"), t("more"));
	}, [root, shown, byPlace, t]);
	const cancel = uploads?.cancel;
	const replace = uploads?.replace;
	const again = uploads?.retry;
	const actions = useMemo(
		(): UploadActions | undefined =>
			cancel === undefined || replace === undefined || again === undefined
				? undefined
				: { onCancel: cancel, onReplace: replace, onRetry: again },
		[cancel, replace, again],
	);
	const rows = useMemo(() => entriesOf(items, new Set(expanded)), [items, expanded]);
	const selection = useSelection(rows);
	const onUpload = sending?.onUpload;
	const expand = useCallback(
		(next: string[]) => onExpanded(next.filter((path) => reached(root, path, next))),
		[root, onExpanded],
	);
	// A closed folder a drag stays over opens, so what is below it can be reached.
	const closed = over !== undefined && !expanded.includes(over) && rows.some(({ path }) => path === over);
	useEffect(() => {
		if (!closed) return;
		const opening = setTimeout(() => expand([...expanded, over!]), OPEN_AFTER_MS);
		return () => clearTimeout(opening);
	}, [closed, over, expanded, expand]);
	const { paths, click, around, all, clear } = selection;
	// The tree draws every row's shell again when the selection or a drag's folder changes, the row itself (`Row`, a
	// memo) only where its own part of it did.
	const row = useCallback(
		({ node }: { readonly node: TreeNode }) => (
			<Row
				actions={actions}
				around={around}
				drops={drops}
				fileActions={fileActions.actions}
				node={node}
				onKeep={onKeep}
				onOpen={onOpen}
				onSelect={click}
				onUpload={onUpload}
				over={over === node.id}
				selected={paths.has(node.id)}
			/>
		),
		[actions, fileActions.actions, drops, around, click, onOpen, onKeep, onUpload, over, paths],
	);
	const { onDelete } = fileActions.actions;
	const onKeyDown = (event: KeyboardEvent) => {
		// Keys on a row only: a sheet or a menu opened from the tree is inside it for React, not in the page.
		if (!(event.target instanceof Element) || event.target.closest('[role="treeitem"]') !== event.target) return;
		const chord = event.ctrlKey || event.metaKey;
		if (chord && !event.altKey && !event.shiftKey && event.key.toLowerCase() === "a") all();
		else if (selection.entries.length === 0 || chord || event.altKey) return;
		else if (event.key === "Escape") clear();
		else if (event.key === "Delete") onDelete(selection.entries);
		else return;
		event.preventDefault();
		event.stopPropagation();
	};
	const rootView = shown[0]?.view;
	return (
		<section
			aria-label={t("folder")}
			className={styles.tree}
			data-files-drop=""
			data-files-drop-over={over === root ? "" : undefined}
			data-files-rows=""
			onDragLeave={drops.onDragLeave}
			onDragOver={(event) => drops.onDragOver(event, root)}
			onDrop={(event) => drops.onDrop(event, root)}
			onKeyDown={onKeyDown}
		>
			<ActionNotice state={fileActions} />
			{rootView?.kind === "listed" && rootView.rows.length === 0 ? (
				<Text className={styles.faded}>{t("empty")}</Text>
			) : null}
			<UploadStates value={uploads?.states ?? NO_STATES}>
				<FileTree.Root
					aria-label={root}
					aria-multiselectable
					currentId={current ?? null}
					expanded={expanded}
					items={items}
					onExpandedChange={expand}
				>
					{row}
				</FileTree.Root>
			</UploadStates>
			<SelectionBar actions={fileActions.actions} selection={selection} />
			{fileActions.dialogs}
		</section>
	);
}

/** How the tree's uploads stand, by id: read by each upload's card alone. */
const UploadStates = createContext<ReadonlyMap<number, UploadState>>(new Map());

/** No uploads under way (a reader who may not upload). */
const NO_UPLOADS: readonly Upload[] = [];

/** No upload's state (a reader who may not upload). */
const NO_STATES: ReadonlyMap<number, UploadState> = new Map();

/** The entries among `nodes` that show with the folders `expanded` open, in order. */
function entriesOf(nodes: readonly TreeNode[], expanded: ReadonlySet<string>): readonly FileEntry[] {
	return nodes.flatMap((node) => {
		if (node.kind !== "entry") return [];
		const below = node.children !== undefined && expanded.has(node.id) ? entriesOf(node.children, expanded) : [];
		return [node.entry, ...below];
	});
}

/** The folder a drop on `node`'s row goes to: a folder itself, else the one it is in. */
function folderOf(node: TreeNode): string {
	switch (node.kind) {
		case "entry":
			// A listed entry's path is full, as its machine spells it.
			return node.entry.kind === "directory" ? node.entry.path : parentPath(node.entry.path)!;
		case "upload":
			return node.upload.folder;
		default:
			return node.folder;
	}
}

/** The folders the tree shows: its root, then each expanded folder below it whose folders above it are expanded. */
export function shownFolders(root: string, expanded: readonly string[]): readonly string[] {
	return [root, ...expanded.filter((path) => reached(root, path, expanded))];
}

/** Whether folder `path` shows in the tree rooted at `root` with `expanded` open: below it, every folder between open. */
function reached(root: string, path: string, expanded: readonly string[]): boolean {
	const below = pathBelow(root, path);
	if (below === undefined || below.length === 0) return false;
	// Each folder between is named as the machine joins it (by the root's rules), as its listed entry is; a full folder
	// and one name always join.
	let folder = root;
	for (const name of below.slice(0, -1)) {
		folder = appendedPath(folder, name)!;
		if (!expanded.includes(folder)) return false;
	}
	return true;
}

/** The uploads under way by folder, each folder's in the order picked. */
function byFolder(uploads: readonly Upload[]): ReadonlyMap<string, readonly TreeNode[]> {
	const sending = new Map<string, TreeNode[]>();
	for (const upload of uploads) {
		const node: TreeNode = { kind: "upload", id: `upload:${upload.id}`, name: upload.name, upload };
		const shown = sending.get(upload.folder);
		if (shown === undefined) sending.set(upload.folder, [node]);
		else shown.push(node);
	}
	return sending;
}

/** No rows. */
const NONE: readonly TreeNode[] = [];

/**
 * Folder `folder`'s rows: its uploads first, then its entries as listed (a folder with its own rows while shown, else
 * only its uploads), More while the list goes on; while it loads or after it failed, one row saying so.
 */
function childrenOf(
	folder: string,
	listed: ReadonlyMap<string, Shown>,
	sending: ReadonlyMap<string, readonly TreeNode[]>,
	loading: string,
	moreName: string,
): readonly TreeNode[] {
	const uploads = sending.get(folder) ?? NONE;
	const view = listed.get(folder)?.view;
	if (view === undefined) return uploads;
	switch (view.kind) {
		case "loading":
			return [...uploads, { kind: "loading", id: `loading:${folder}`, name: loading, folder }];
		case "failed":
			return [
				...uploads,
				{ kind: "failed", id: `failed:${folder}`, name: folder, folder, text: view.text, calls: view.calls },
			];
		case "listed": {
			const { rows, more: goesOn, calls } = view;
			const entries: TreeNode[] = rows.map((entry) =>
				entry.kind === "directory"
					? {
							kind: "entry",
							id: entry.path,
							name: entry.name,
							entry,
							children: childrenOf(entry.path, listed, sending, loading, moreName),
						}
					: { kind: "entry", id: entry.path, name: entry.name, entry },
			);
			const more: TreeNode[] = goesOn ? [{ kind: "more", id: `more:${folder}`, name: moreName, folder, calls }] : [];
			return [...uploads, ...entries, ...more];
		}
	}
}

/** One row of the tree (see `TreeNode`). */
const Row = memo(function Row({
	node,
	over,
	selected,
	actions,
	fileActions,
	drops,
	around,
	onSelect,
	onOpen,
	onKeep,
	onUpload,
}: {
	readonly node: TreeNode;
	/** Whether a drop now would go to this row's folder. */
	readonly over: boolean;
	readonly selected: boolean;
	/** None: no upload shows (a reader who may not upload). */
	readonly actions: UploadActions | undefined;
	/** The "…" menus' actions (rename, download, delete, new folder). */
	readonly fileActions: FileActions;
	readonly drops: Drops;
	readonly around: Selection["around"];
	readonly onSelect: Selection["click"];
	readonly onOpen: (entry: FileEntry) => void;
	readonly onKeep: (entry: FileEntry) => void;
	/** None: nothing uploads here. */
	readonly onUpload: ((folder: string) => void) | undefined;
}) {
	const folder = folderOf(node);
	const target = {
		onDragOver: (event: DragEvent) => drops.onDragOver(event, folder),
		onDrop: (event: DragEvent) => drops.onDrop(event, folder),
	};
	switch (node.kind) {
		case "entry": {
			const { entry } = node;
			const isFolder = entry.kind === "directory";
			const onClick = (event: MouseEvent) => {
				onSelect(entry, event);
				// A click that selects neither opens a file nor (the tree's own, unless prevented) expands a folder.
				if (selects(event)) event.preventDefault();
				else if (!isFolder) onOpen(entry);
			};
			return (
				<FileTree.Item
					aria-selected={selected}
					className={styles.folderRow}
					data-files-drop-over={over && isFolder ? "" : undefined}
					data-files-entry={entry.name}
					draggable
					onClick={onClick}
					onDoubleClick={isFolder ? undefined : (event) => (selects(event) ? undefined : onKeep(entry))}
					onDragEnd={drops.onDragEnd}
					onDragStart={(event) => drops.onDragStart(event, around(entry))}
					{...target}
				>
					<FileTree.ItemIcon>{entry.kind === "symlink" ? <LinkIcon /> : undefined}</FileTree.ItemIcon>
					<FileTree.ItemLabel className={styles.treeName}>{entry.name}</FileTree.ItemLabel>
					{!isFolder ? (
						<FileMenu actions={fileActions} entry={entry} />
					) : onUpload === undefined && !fileActions.canEdit && !fileActions.canArchive ? null : (
						<FolderMenu
							folder={entry.path}
							name={entry.name}
							onDelete={fileActions.canEdit ? () => fileActions.onDelete([entry]) : undefined}
							onDownload={fileActions.canArchive ? fileActions.onDownload : undefined}
							onMoveTo={fileActions.canEdit ? fileActions.onMoveTo : undefined}
							entry={entry}
							onNewFolder={fileActions.canEdit ? fileActions.onNewFolder : undefined}
							onRename={fileActions.canEdit ? () => fileActions.onRename(entry) : undefined}
							onUpload={onUpload}
						/>
					)}
				</FileTree.Item>
			);
		}
		case "more":
			return <MoreRow calls={node.calls} folder={node.folder} target={target} />;
		case "loading":
			return (
				<FileTree.Item aria-busy data-files-loading="" {...target}>
					<FileTree.ItemIcon>
						<span />
					</FileTree.ItemIcon>
					<FileTree.ItemLabel className={styles.faded}>{node.name}</FileTree.ItemLabel>
				</FileTree.Item>
			);
		case "failed":
			return <FailedRow calls={node.calls} target={target} text={node.text} />;
		case "upload":
			if (actions === undefined) return null;
			return (
				<FileTree.Item className={styles.uploadRow} {...target}>
					<FileTree.ItemIcon>
						<span />
					</FileTree.ItemIcon>
					<UploadRow actions={actions} upload={node.upload} />
				</FileTree.Item>
			);
	}
});

/** What makes a row a drop's target. */
type DropTarget = {
	readonly onDragOver: (event: DragEvent) => void;
	readonly onDrop: (event: DragEvent) => void;
};

/**
 * A folder whose listing failed: its words, and Retry where the listing can be asked again (its own calls: two folders
 * retried one after the other each ask; a Retry's refusal shows in its row).
 */
function FailedRow({
	calls,
	text,
	target,
}: {
	readonly calls: ListingCalls | undefined;
	readonly text: string;
	readonly target: DropTarget;
}) {
	const { t } = useMessages(messages);
	const action = useAction(calls);
	return (
		<FileTree.Item
			data-files-failed=""
			{...target}
			onClick={calls === undefined ? undefined : () => void action.run((ctx) => calls.refresh({}, ctx))}
		>
			<FileTree.ItemIcon>
				<FolderIcon />
			</FileTree.ItemIcon>
			<FileTree.ItemLabel className={styles.error} role="alert">
				{action.error ?? (calls === undefined ? text : t("failedRetry", text))}
			</FileTree.ItemLabel>
		</FileTree.Item>
	);
}

/** A folder's More: widens its list by a page (pending while the call is out). */
function MoreRow({
	folder,
	calls,
	target,
}: {
	readonly folder: string;
	readonly calls: ListingCalls;
	readonly target: DropTarget;
}) {
	const { t } = useMessages(messages);
	const action = useAction(calls);
	const { pending } = action;
	return (
		<FileTree.Item
			aria-disabled={pending || undefined}
			data-files-more={folder}
			{...target}
			// One page at a time: a press while one is out is busy (it would ask for the page after it too).
			onClick={() => void action.run((ctx) => calls.more({}, ctx))}
		>
			<FileTree.ItemIcon>
				<MoreHorizIcon />
			</FileTree.ItemIcon>
			<FileTree.ItemLabel className={action.error === undefined ? styles.faded : styles.error}>
				{action.error ?? t(pending ? "loading" : "more")}
			</FileTree.ItemLabel>
		</FileTree.Item>
	);
}

/** An upload's card in the tree, as its state stands now (`UploadStates`). */
function UploadRow({ upload, actions }: { readonly upload: Upload; readonly actions: UploadActions }) {
	const state = use(UploadStates).get(upload.id);
	return state === undefined ? null : <UploadCard {...actions} state={state} upload={upload} />;
}

/**
 * A folder's menu: "Upload here…" (the device's file picker, its files going into `folder`; none without `onUpload`),
 * "New folder…" (none without `onNewFolder`), "Rename…", "Move to…", "Download as .zip" and "Delete…" of the folder itself (none
 * without their `onRename`, `onMoveTo`, `onDownload` and `onDelete`), then `children`, the pane's own items (its head's: back to the working folder, hidden
 * entries shown or not).
 */
export function FolderMenu({
	density = "compact",
	folder,
	name,
	onUpload,
	onNewFolder,
	onRename,
	entry,
	onMoveTo,
	onDownload,
	onDelete,
	children,
}: {
	readonly density?: IconButtonDensity;
	readonly folder: string;
	readonly name: string;
	readonly onUpload?: ((folder: string) => void) | undefined;
	readonly onNewFolder?: ((folder: string) => void) | undefined;
	readonly onRename?: (() => void) | undefined;
	/** The folder as its row lists it, for "Move to…"; none at the crumbs, whose folder stays where it is. */
	readonly entry?: FileEntry | undefined;
	readonly onMoveTo?: FileActions["onMoveTo"] | undefined;
	readonly onDownload?: FileActions["onDownload"] | undefined;
	readonly onDelete?: (() => void) | undefined;
	readonly children?: ReactNode;
}) {
	const { t } = useMessages(messages);
	const { t: own } = useMessages(customMessages);
	const popup = usePopup();
	return (
		<Menu.Root popup={popup}>
			<Menu.Trigger
				render={
					<IconButton
						aria-label={t("folderMenu", name)}
						className={styles.folderMenu}
						data-files-folder-menu={folder}
						density={density}
						hierarchy="tertiary"
						// A press or a key on the menu is not one on its row: the row neither expands nor takes it. The tree
						// takes only plain keys (Enter, Space, the arrows, a letter), so only those stop here: a chord goes on to
						// the page's commands (target §21, "Commands and keys").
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
						// The popup is a DOM portal but still a child of its row in the React tree: the menu's own events
						// stop here, so a press on an item neither expands nor opens the row.
						onClick={(event) => event.stopPropagation()}
						onDoubleClick={(event) => event.stopPropagation()}
						onPointerDown={(event) => event.stopPropagation()}
					>
						{onUpload === undefined ? null : (
							<Menu.Item
								data-files-upload-here={folder}
								icon={<UploadFileIcon />}
								onClick={() => onUpload(folder)}
							>
								{t("uploadHere")}
							</Menu.Item>
						)}
						{onNewFolder === undefined ? null : <NewFolderItem folder={folder} onNewFolder={onNewFolder} />}
						{onRename === undefined ? null : (
							<Menu.Item data-files-custom-rename-folder={folder} icon={<EditIcon />} onClick={onRename}>
								{own("rename")}
							</Menu.Item>
						)}
						{entry === undefined || onMoveTo === undefined ? null : (
							<MoveToItem entry={entry} onMoveTo={onMoveTo} />
						)}
						{onDownload === undefined ? null : <DownloadZipItem folder={folder} onDownload={onDownload} />}
						{onDelete === undefined ? null : (
							<Menu.Item data-files-custom-delete-folder={folder} icon={<DeleteIcon />} onClick={onDelete}>
								{own("delete")}
							</Menu.Item>
						)}
						{children}
					</Menu.Popup>
				</Menu.Positioner>
			</Menu.Portal>
		</Menu.Root>
	);
}

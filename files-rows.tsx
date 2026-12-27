// The Files pane's folder on a phone: one folder at a time as rows, in the pickers' look (`ChoiceRow`): where the reader
// may upload (`Sending`), "Upload here…" first (the device's file picker) and the uploads into this folder as cards;
// then its entries (a folder with its ›, a
// link, a file), a tap opening each where it leads (`onOpen`: a folder a step, a file in the File pane's pending tab), a
// file's or folder's "…" opening its action sheet (rename, download, delete, new folder), More while the list goes on;
// loading, an empty folder and a failure (with Retry) as notes. The entries are the folder's `FolderListing`, held by
// the pane (`useListings`), drawn by a part of their own that an upload's progress doesn't render.

import { Button, Stack, Text } from "@earendil-works/elanor-react";
import {
	ChevronRightIcon,
	ChoiceRow,
	DescriptionIcon,
	FolderIcon,
	LinkIcon,
	RowList,
	UploadFileIcon,
	useAction,
	useMessages,
} from "@earendil-works/pi-roam/v1/web";
import { memo } from "react";
import type { FileEntry, FolderEntry } from "./contract.ts";
import { ActionNotice, type FileActions, type FileActionsState } from "./file-actions.tsx";
import styles from "./files.module.css";
import type { Shown } from "./folders.ts";
import { baseMessages as messages } from "./messages.ts";
import { UploadCard } from "./upload-card.tsx";
import type { Sending } from "./uploads.ts";

/** Folder `folder` as rows (see the file's head). */
export function FilesRows({
	folder,
	sending,
	shown,
	fileActions,
	onOpen,
}: {
	readonly folder: string;
	/** None: nothing uploads here. */
	readonly sending: Sending | undefined;
	/** The folder's listing, as the pane holds it. */
	readonly shown: Shown | undefined;
	/** The rows' "…" sheets' actions, the sheets and a refused download's words. */
	readonly fileActions: FileActionsState;
	readonly onOpen: (entry: FileEntry) => void;
}) {
	return (
		<Stack align="stretch" data-files-rows="" gap="xxSmall">
			<ActionNotice text={fileActions.notice} />
			{sending === undefined ? null : <Uploading folder={folder} sending={sending} />}
			{shown === undefined ? null : <Entries actions={fileActions.actions} onOpen={onOpen} shown={shown} />}
			{fileActions.dialogs}
		</Stack>
	);
}

/** "Upload here…" for folder `folder`, then its uploads under way as cards. */
function Uploading({ folder, sending }: { readonly folder: string; readonly sending: Sending }) {
	const { t } = useMessages(messages);
	const { uploads, onUpload } = sending;
	const here = uploads.uploads.filter((upload) => upload.folder === folder);
	return (
		<>
			<RowList>
				<ChoiceRow
					data={{ "data-files-upload-here": folder }}
					Icon={UploadFileIcon}
					name={t("uploadHere")}
					onChoose={() => onUpload(folder)}
				/>
			</RowList>
			{here.length === 0 ? null : (
				<Stack align="stretch" data-files-uploads="" gap="xxSmall">
					{here.map((upload) => {
						const state = uploads.states.get(upload.id);
						return state === undefined ? null : (
							<UploadCard
								key={upload.id}
								onCancel={uploads.cancel}
								onReplace={uploads.replace}
								onRetry={uploads.retry}
								state={state}
								upload={upload}
							/>
						);
					})}
				</Stack>
			)}
		</>
	);
}

/** The folder's entries as its listing holds them, More while it goes on, or why not (see the file's head). */
const Entries = memo(function Entries({
	shown,
	actions,
	onOpen,
}: {
	readonly shown: Shown;
	readonly actions: FileActions;
	readonly onOpen: (entry: FileEntry) => void;
}) {
	const { t } = useMessages(messages);
	const { path, view } = shown;
	// The listing's calls, More and Retry: pending while out, a refusal shown.
	const action = useAction(view.kind === "loading" ? undefined : view.calls);
	const refusal =
		action.error === undefined ? null : (
			<Text className={styles.error} role="alert">
				{action.error}
			</Text>
		);
	switch (view.kind) {
		case "loading":
			return (
				<Text className={styles.faded} data-files-loading="">
					{t("loading")}
				</Text>
			);
		case "failed": {
			const { calls } = view;
			return (
				<Stack className={styles.note} data-files-failed="" gap="xxSmall">
					<Text role="alert">{view.text}</Text>
					{calls === undefined ? null : (
						<div>
							<Button
								data-files-retry=""
								density="compact"
								disabled={action.pending}
								hierarchy="secondary"
								onClick={() => action.run((ctx) => calls.refresh({}, ctx))}
							>
								{t("retry")}
							</Button>
						</div>
					)}
					{refusal}
				</Stack>
			);
		}
		case "listed": {
			const { rows, more, calls } = view;
			if (rows.length === 0) return <Text className={styles.faded}>{t("empty")}</Text>;
			return (
				<>
					<RowList>
						{rows.map((entry) => (
							<EntryRow actions={actions} entry={entry} key={entry.path} onOpen={onOpen} />
						))}
						{more ? (
							<ChoiceRow
								data={{ "data-files-more": path }}
								disabled={action.pending}
								Icon={undefined}
								name={t(action.pending ? "loading" : "more")}
								onChoose={() => action.run((ctx) => calls.more({}, ctx))}
							/>
						) : null}
					</RowList>
					{refusal}
				</>
			);
		}
	}
});

/** One entry: a folder with its ›, a link, a file; a tap opens it where it leads. */
const EntryRow = memo(function EntryRow({
	entry,
	actions,
	onOpen,
}: {
	readonly entry: FolderEntry;
	readonly actions: FileActions;
	readonly onOpen: (entry: FileEntry) => void;
}) {
	const { t } = useMessages(messages);
	// A file's or folder's ⋯ opens its actions (`onMenu`: one sheet on a phone): rename, download, delete, new folder.
	const more =
		entry.kind === "file" || (entry.kind === "directory" && actions.canEdit)
			? {
					label: t("fileMenu", entry.name),
					onChoose: () => actions.onMenu(entry),
					data: { "data-files-custom-menu": entry.path },
				}
			: undefined;
	return (
		<ChoiceRow
			data={{ "data-files-entry": entry.name, "data-files-entry-kind": entry.kind }}
			end={entry.kind === "directory" ? <ChevronRightIcon /> : undefined}
			Icon={entry.kind === "directory" ? FolderIcon : entry.kind === "symlink" ? LinkIcon : DescriptionIcon}
			more={more}
			name={entry.name}
			onChoose={() => onOpen(entry)}
		/>
	);
});

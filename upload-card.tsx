// One upload, a file's or a whole folder's, as a file card (`FileCard`, Max's spec) under the folder it goes to.

import { Button, FileCard, IconButton, Meter } from "@earendil-works/elanor-react";
import { CloseIcon, FolderIcon, RefreshIcon, UploadFileIcon, useMessages } from "@earendil-works/pi-roam/v1/web";
import { messages as customMessages, baseMessages as messages } from "./messages.ts";
import styles from "./upload-card.module.css";
import type { Upload, UploadState } from "./uploads.ts";

/** What an upload's card does. */
export type UploadActions = {
	readonly onReplace: (id: number) => void;
	readonly onRetry: (id: number) => void;
	readonly onCancel: (id: number) => void;
};

/** One upload's card (see the file's head). */
export function UploadCard({
	upload,
	state,
	onReplace,
	onRetry,
	onCancel,
}: { readonly upload: Upload; readonly state: UploadState } & UploadActions) {
	const { t } = useMessages(messages);
	const { t: own } = useMessages(customMessages);
	const { id, kind, name, size } = upload;
	const progress =
		state.kind === "sending"
			? { value: Math.min(state.sent, size), max: size }
			: state.kind === "sending-folder"
				? { value: state.done, max: state.total }
				: undefined;
	const sentence = kind === "folder" && (state.kind === "asking" || state.kind === "failed");
	const words = () => {
		switch (state.kind) {
			case "failed":
				return state.error;
			case "asking":
				return state.count === undefined ? t("replaceShort") : own("folderExisting", state.count);
			case "sending":
				return t("sentOf", Math.min(state.sent, size), size);
			case "sending-folder":
				return own("folderProgress", state.done, state.total);
			case "checking":
				return kind === "folder" ? t("loading") : t("size", size);
		}
	};
	return (
		<FileCard.Root
			className={sentence ? `${styles.card} ${styles.sentence}` : styles.card}
			data-files-upload-row={name}
			data-files-upload-state={state.kind}
		>
			<FileCard.Icon>{kind === "folder" ? <FolderIcon /> : <UploadFileIcon />}</FileCard.Icon>
			<FileCard.Title className={styles.title}>{name}</FileCard.Title>
			<FileCard.Description
				className={state.kind === "failed" ? styles.error : state.kind === "asking" ? styles.question : undefined}
				role={state.kind === "failed" ? "alert" : undefined}
			>
				{words()}
			</FileCard.Description>
			<FileCard.Actions className={styles.actions}>
				{state.kind === "asking" ? (
					<Button
						aria-label={t("replaceFile", name)}
						className={styles.replace}
						data-files-replace=""
						density="compact"
						hierarchy="tertiary"
						onClick={() => onReplace(id)}
					>
						{t("replaceYes")}
					</Button>
				) : null}
				{state.kind === "failed" ? (
					<IconButton aria-label={t("retryUpload", name)} data-files-retry="" onClick={() => onRetry(id)}>
						<RefreshIcon />
					</IconButton>
				) : null}
				<IconButton
					aria-label={t(state.kind === "failed" ? "dismissUpload" : "cancelUpload", name)}
					data-files-cancel=""
					onClick={() => onCancel(id)}
				>
					<CloseIcon />
				</IconButton>
			</FileCard.Actions>
			{progress !== undefined ? (
				<Meter.Root
					aria-label={t("uploadProgress", name)}
					className={styles.progress}
					max={Math.max(progress.max, 1)}
					value={progress.value}
				>
					<Meter.Track>
						<Meter.Indicator />
					</Meter.Track>
				</Meter.Root>
			) : null}
		</FileCard.Root>
	);
}

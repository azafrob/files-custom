// The plugin's name maker on the page: its page slots (`pageSlot`) and its side pane token, which only `/v1/web`'s
// maker declares.

import { plugin } from "@earendil-works/pi-roam/v1/web";
import type { FilesView } from "./spot.ts";

/** The maker of the plugin's names on the page. */
export const filesWeb = plugin("files-custom");

/**
 * The Files Custom pane, a side entry of `SessionParts` at a conversation's start or a spot: the built-in Files pane
 * with a per-file menu to rename, download and delete files (`~side/files-custom.pane/…`).
 */
export const FilesCustomPane = filesWeb.sidePart<FilesView | undefined>("pane");

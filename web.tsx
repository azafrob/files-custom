// The Files Custom plugin on the page: the Files Custom pane as a session side entry (`SessionParts`: the built-in
// Files pane's tree and rows with a per-file "…" menu to rename, download and delete files), and the plugin's own
// texts.

import { defineFacet, Translations } from "@earendil-works/pi-roam/v1";
import { FolderIcon } from "@earendil-works/pi-roam/v1/web";
import { SessionParts, sidePart } from "@earendil-works/pi-roam/v1/web/transcript";
import { FilesCustomPane } from "./web-plugin.ts";
import { FilesPane as FilesPaneView } from "./files-pane.tsx";
import { messages } from "./messages.ts";
import { filesPaneRoute } from "./spot.ts";

export default defineFacet((_host, self) => {
	self.contribute(SessionParts, [
		sidePart({
			token: FilesCustomPane,
			title: messages.message("paneTitle"),
			icon: FolderIcon,
			component: FilesPaneView,
			route: filesPaneRoute,
			// Drawing it again lists every open folder anew and drops the scroll: kept mounted while another view shows.
			keepMounted: true,
		}),
	]);
	self.contribute(Translations, messages.translations);
});

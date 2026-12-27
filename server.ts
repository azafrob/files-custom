// The Files Custom plugin on the server: the edit operations over a machine's files (`FileEdits`, `edits.ts`), and
// nothing else: reading, listing, downloads and uploads stay the built-in Files plugin's objects, which this pane
// uses as they are.

import { defineFacet } from "@earendil-works/pi-roam/v1";
import { serveFileEdits } from "./edits.ts";

export default defineFacet((host) => {
	serveFileEdits(host);
});

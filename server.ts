// The Files Custom plugin on the server: the operations over a machine's files (`FileEdits`, `edits.ts`) and the route
// their archives download from (`archive.ts`), and nothing else: reading, listing, a file's download and uploads stay
// the built-in Files plugin's objects, which this pane uses as they are.

import { defineFacet } from "@earendil-works/pi-roam/v1";
import { serveArchive, Tickets } from "./archive.ts";
import { serveFileEdits } from "./edits.ts";

export default defineFacet((host) => {
	const tickets = new Tickets();
	serveFileEdits(host, tickets);
	serveArchive(host, tickets);
});

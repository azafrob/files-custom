// What a selection's paths say of each other, for the page and the server alike.

import { parentPath, pathBelow } from "@earendil-works/pi-roam/v1";

/** Whether full path `path` is below folder `folder`, not the folder itself. */
export function strictlyBelow(folder: string, path: string): boolean {
	return (pathBelow(folder, path)?.length ?? 0) > 0;
}

/** `paths` without those inside another of them (they go with it) and without repeats, in their order. */
export function outermostOf(paths: readonly string[]): readonly string[] {
	const all = new Set(paths);
	return [...all].filter((path) => {
		for (let at = path, above = parentPath(at); above !== undefined && above !== at; above = parentPath(at)) {
			if (all.has(above)) return false;
			at = above;
		}
		return true;
	});
}

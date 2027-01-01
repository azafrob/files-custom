// What the pane's page test asks the test process: a folder of real files on the case's This device, and what is there.

import { mkdir, readdir, rm, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { BACKGROUND_CONTEXT, type PiRoamPrincipal } from "@earendil-works/pi-roam/v1";
import { caseServer } from "@earendil-works/pi-roam/v1/testing";
import { thisDevice } from "./this-device.ts";

/** A new folder `name` holding `files` (a name ending in `/` is a folder): its path, and where it is reached from. */
export async function folderOf(name: string, files: readonly string[]) {
	const server = caseServer();
	const at = await thisDevice(server, BACKGROUND_CONTEXT);
	const path = join(server.home, name);
	await rm(path, { recursive: true, force: true });
	await mkdir(path, { recursive: true });
	for (const file of files) {
		const full = join(path, file);
		await mkdir(file.endsWith("/") ? full : dirname(full), { recursive: true });
		if (!file.endsWith("/")) await writeFile(full, file);
	}
	return { ...at, path };
}

/** Every path below folder `path`, relative to it, sorted. */
export async function below(path: string): Promise<string[]> {
	return (await readdir(path, { recursive: true })).sort();
}

/** A bearer token for `principal`: a test's sign-in is no row, so no URL token stands for it. */
export async function signInToken(principal: PiRoamPrincipal): Promise<string> {
	return caseServer().token(principal);
}

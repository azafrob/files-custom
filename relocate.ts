// An entry moved on its machine (`relocate`). A rename where it can be one. To another disk, which no rename reaches,
// it is copied (`cp -a` on the machine itself: its bytes never travel, and permissions, times and links are kept) under
// a name of its own beside its place, renamed into it once whole, and only then is the original deleted: a copy that
// fails or is cut leaves the original as it was and nothing at its place. Windows has no such copy: refused there.

import {
	BACKGROUND_CONTEXT,
	type Context,
	invalid,
	lastName,
	parentPath,
	reportError,
	uuidv7,
} from "@earendil-works/pi-roam/v1";
import type { FileError } from "@earendil-works/pi-roam/v1/server";
import type { MachineHost } from "@earendil-works/pi-roam/v1/server/environments";
import { freeTarget, joined, must } from "./machine.ts";
import { baseMessages, messages } from "./messages.ts";

/** Moves entry `from` (itself, a link too) to `to`, where nothing is, on `at`; rejects with the refusal (see the head). */
export async function relocate(at: MachineHost, from: string, to: string, context: Context): Promise<void> {
	const renamed = await at.env.renameFile(from, to, context);
	if (renamed.ok) return;
	if (at.platform === "windows" || !betweenDisks(renamed.error)) return must(renamed);
	// A full path to a new entry has a folder.
	const folder = parentPath(to)!;
	const copy = joined(folder, `.pi-roam-move-${uuidv7()}`);
	try {
		await copied(at, from, copy, context);
		// A copy takes its time: the name may have been taken meanwhile.
		await freeTarget(at, folder, lastName(to), context);
		must(await at.env.renameFile(copy, to, context));
	} catch (error) {
		// Past the call's end: one cut short still clears what it copied.
		const cleared = await at.env.remove(copy, { recursive: true, force: true }, BACKGROUND_CONTEXT);
		if (!cleared.ok)
			reportError(`files-custom: a move's copy ${copy} was not removed`, cleared.error, BACKGROUND_CONTEXT);
		throw error;
	}
	// In its place whole: the move ends whatever becomes of the call.
	const { kind } = must(await at.env.fileInfo(from, BACKGROUND_CONTEXT));
	const gone = await at.env.remove(from, { recursive: kind === "directory", force: false }, BACKGROUND_CONTEXT);
	if (!gone.ok)
		throw invalid("args", `files-custom: ${from} was copied to ${to} but not removed: ${gone.error.message}`, {
			message: messages.message("moveKeptOriginal", lastName(from), gone.error.message),
		});
}

/** Whether a rename failed because its two ends are on two disks: the system's error, which no code of its own says. */
function betweenDisks(error: FileError): boolean {
	return /\bEXDEV\b|cross-device/i.test(`${error.message} ${String(error.cause ?? "")}`);
}

/** How much of what `cp` said is told: its last lines say why it failed. */
const SAID_MAX = 500;

/** Copies `from` to `to` on `at` with everything about it; rejects with what the machine said. */
async function copied(at: MachineHost, from: string, to: string, context: Context): Promise<void> {
	let said = "";
	const ran = await at.env.exec(
		["cp", "-a", "--", from, to],
		{
			onOutput: (text) => {
				said = (said + text).slice(-SAID_MAX);
			},
		},
		context,
	);
	if (ran.ok && ran.value.exitCode === 0) return;
	context.abortSignal?.throwIfAborted();
	const why = ran.ok ? said.trim() || `cp: ${ran.value.exitCode}` : ran.error.message;
	throw invalid("args", `files-custom: ${from} can't be copied to ${to}: ${why}`, {
		message: baseMessages.message("failed", why),
	});
}

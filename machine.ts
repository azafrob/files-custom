// Where a path is on a machine, as the edit operations act on it: the machine reached anew for each use, the path
// full and resolved. No host is kept: one is valid only until the keeper drops its connection. The person's Use on the
// machine is the only rule: any path its connection reaches is the edits' to use (Pi's own data folder too).

import { appendedPath, type Context, invalid, type Reference, type WorkspaceId } from "@earendil-works/pi-roam/v1";
import type { MachineId } from "@earendil-works/pi-roam/v1/environments";
import type { FileError, Result, Things } from "@earendil-works/pi-roam/v1/server";
import { type MachineHost, type MachineKeep, reachMachine } from "@earendil-works/pi-roam/v1/server/environments";
import { baseMessages, messages } from "./messages.ts";

/**
 * Machine `machine`'s host as the server reaches it in `workspace` now (through the keeper, `keep`); refused when it
 * isn't there or can't be reached. The caller's right to it is the admission's, decided before.
 */
export async function reached(
	things: Reference<typeof Things>,
	keep: MachineKeep,
	workspace: WorkspaceId,
	machine: MachineId,
	context: Context,
): Promise<MachineHost> {
	let at: MachineHost | undefined;
	try {
		at = await reachMachine(things, keep, workspace, machine, context);
	} catch (error) {
		context.abortSignal?.throwIfAborted();
		throw unreachable(machine, error);
	}
	if (at === undefined) throw unreachable(machine, undefined);
	return at;
}

/**
 * Relative `relative` (a name) below placed folder `folder`, by the rules of its machine's system only (`appendedPath`:
 * a name never reads as a full path).
 */
export function joined(folder: string, relative: string): string {
	// A placed folder is a full path in its machine's spelling, so it has rules to join by.
	return appendedPath(folder, relative)!;
}

/** `result`'s value, or its failure as the caller reads it. */
export function must<T>(result: Result<T, FileError>): T {
	if (result.ok) return result.value;
	throw refusalOf(result.error);
}

/** The path of `name` in placed folder `folder`; refused when something of that name is there (nothing is replaced). */
export async function freeTarget(at: MachineHost, folder: string, name: string, context: Context): Promise<string> {
	const target = joined(folder, name);
	const found = await at.env.fileInfo(target, context);
	if (found.ok) throw nameTaken(target, name);
	// Only the machine's not-found says the name is free.
	if (found.error.code !== "not_found") must(found);
	return target;
}

/** The refusal of a name something else has. */
export function nameTaken(path: string, name: string) {
	return invalid("args", `files-custom: ${path} is already there`, { message: messages.message("nameTaken", name) });
}

/** The refusal of a machine that can't be reached (`error`: why its connect failed). */
function unreachable(machine: MachineId, error: unknown) {
	const why = error instanceof Error ? `: ${error.message}` : "";
	return invalid("args", `files-custom: machine ${machine} can't be reached${why}`, {
		message: baseMessages.message("unreachable"),
	});
}

/** A machine's file failure as the caller reads it. */
export function refusalOf(error: FileError) {
	return invalid("args", `files-custom: ${error.message}`, { message: messageOf(error) });
}

/** The message of a machine's file failure: the common ones in words, the rest in the machine's. */
function messageOf(error: FileError) {
	switch (error.code) {
		case "not_found":
			return baseMessages.message("notFound");
		case "not_directory":
			return baseMessages.message("notFolder");
		case "is_directory":
			return baseMessages.message("notFile");
		default:
			return baseMessages.message("failed", error.message);
	}
}

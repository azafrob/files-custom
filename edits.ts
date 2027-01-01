// `FileEdits` on the server: renaming, moving and removing entries of a machine from a workspace, and creating a
// folder, for a person with Use on it there (Read alone is refused), and saving entries as one .zip (`archive.ts`), for
// Read too. An entry changed is named by its folder placed through `reachablePath` (links resolved, as Files does) and
// its own name, never followed: renaming, moving or removing a link leaves what it leads to alone. A folder goes with
// all its content, never the root folder.

import {
	type Context,
	type FacetHost,
	forbidden,
	invalid,
	isChordError,
	lastName,
	type MessageData,
	type PiRoamPrincipal,
	parentPath,
	pathBelow,
	resolvedPath,
} from "@earendil-works/pi-roam/v1";
import { Things } from "@earendil-works/pi-roam/v1/server";
import { MachineConnections, type MachineHost } from "@earendil-works/pi-roam/v1/server/environments";
import { foldersNow, PlaceFoldersOf, reachablePath } from "@earendil-works/pi-roam/v1/server/files";
import { SignIns } from "@earendil-works/pi-roam/v1/server/sign-in";
import type { Tickets } from "./archive.ts";
import { FileEdits, type ReadFailure } from "./contract.ts";
import { admitFiles } from "./files-admission.ts";
import { freeTarget, joined, must, nameTaken, reached } from "./machine.ts";
import { baseMessages, messages } from "./messages.ts";
import { outermostOf } from "./paths.ts";
import { relocate } from "./relocate.ts";

/** Use, as `reachablePath` checks a path for it: anywhere the machine's connection reaches. */
const USE_REACH = { kind: "use" } as const;

/** The refusals of a change for a reader with Read alone. */
type NeedsUse = "renameNeedsUse" | "moveNeedsUse" | "deleteNeedsUse" | "createNeedsUse";

/** Serves `FileEdits` on `host`, its archives kept in `tickets`. */
export function serveFileEdits(host: FacetHost<PiRoamPrincipal>, tickets: Tickets): void {
	host.serve(
		FileEdits,
		({ workspace, machine }, _principal, { access }, self) => {
			const things = self.get(Things, {});
			const keep = self.registry(MachineConnections);
			const signIns = self.get(SignIns, {});
			// Read's folders: the place's, read at each use (Use reads none).
			const place = access === "read" ? self.get(PlaceFoldersOf, { workspace, machine }) : undefined;
			// A change needs Use: Read alone sees the place's folders and uploads, and changes nothing.
			const writable = (key: NeedsUse) => {
				if (access === "read") throw forbidden(`files-custom: ${key}`, { message: messages.message(key) });
			};
			const reach = (ctx: Context) => reached(things, keep.value, workspace, machine, ctx);
			/** Entry `path` on `at`, itself: its folder with links resolved, and its name; refused for the root folder. */
			const entryAt = async (at: MachineHost, path: string, ctx: Context) => {
				// `..` taken away first: the last name is the entry's own.
				const full = resolvedPath(path, "") ?? path;
				const above = parentPath(full);
				if (above === undefined || above === full) throw rootRefused(path);
				const folder = await reachablePath(at, USE_REACH, workspace, above, ctx);
				const { kind, name, path: placed } = must(await at.env.fileInfo(joined(folder, lastName(full)), ctx));
				return { folder, name, path: placed, kind };
			};
			/** Folder `path` on `at`, links resolved; refused where it is none. */
			const folderAt = async (at: MachineHost, path: string, ctx: Context) => {
				const folder = await reachablePath(at, USE_REACH, workspace, path, ctx);
				if (must(await at.env.fileInfo(folder, ctx)).kind !== "directory")
					throw invalid("args", `files-custom: ${folder} is no folder`, {
						message: baseMessages.message("notFolder"),
					});
				return folder;
			};
			return {
				rename: async ({ path, name }, ctx) => {
					writable("renameNeedsUse");
					const at = await reach(ctx);
					const source = await entryAt(at, path, ctx);
					if (name === source.name) return { path: source.path };
					const target = await freeTarget(at, source.folder, name, ctx);
					must(await at.env.renameFile(source.path, target, ctx));
					return { path: target };
				},
				move: async ({ paths, folder: named }, ctx) => {
					writable("moveNeedsUse");
					const at = await reach(ctx);
					const folder = await folderAt(at, named, ctx);
					// Everything is checked before anything moves.
					const steps: { readonly asked: string; readonly from: string; readonly to: string }[] = [];
					const names = new Set<string>();
					for (const asked of outermostOf(paths)) {
						const source = await entryAt(at, asked, ctx);
						if (source.folder === folder) continue;
						if (pathBelow(source.path, folder) !== undefined)
							throw invalid("args", `files-custom: ${source.path} can't go into itself`, {
								message: messages.message("moveInside", source.name),
							});
						if (names.has(source.name)) throw nameTaken(joined(folder, source.name), source.name);
						names.add(source.name);
						steps.push({ asked, from: source.path, to: await freeTarget(at, folder, source.name, ctx) });
					}
					const moved: { from: string; to: string }[] = [];
					for (const { asked, from, to } of steps) {
						try {
							await relocate(at, from, to, ctx);
						} catch (error) {
							ctx.abortSignal?.throwIfAborted();
							return { moved, failed: failureOf(error) };
						}
						moved.push({ from: asked, to });
					}
					return { moved };
				},
				remove: async ({ path }, ctx) => {
					writable("deleteNeedsUse");
					const at = await reach(ctx);
					const target = await entryAt(at, path, ctx);
					// A folder goes with everything inside it.
					must(await at.env.remove(target.path, { recursive: target.kind === "directory", force: false }, ctx));
					return {};
				},
				createFolder: async ({ path, name }, ctx) => {
					writable("createNeedsUse");
					const at = await reach(ctx);
					const target = await freeTarget(at, await folderAt(at, path, ctx), name, ctx);
					must(await at.env.createDir(target, { recursive: false }, ctx));
					return { path: target };
				},
				archive: async ({ paths }, ctx) => {
					// The calling sign-in, not the object's principal: one object serves every sign-in of the person.
					const caller = ctx.principal;
					if (caller?.kind !== "person" || caller.signIn === undefined)
						throw forbidden("files-custom: a download needs a sign-in", {
							message: baseMessages.message("noSignIn"),
						});
					const at = await reach(ctx);
					const reaches =
						place === undefined ? USE_REACH : ({ kind: "read", folders: await foldersNow(place, ctx) } as const);
					const asked = outermostOf(paths);
					// Refused here, in words, rather than by a download that fails; the route checks each again.
					for (const path of asked) {
						const placed = await reachablePath(at, reaches, workspace, path, ctx);
						if (parentPath(placed) === placed) throw rootRefused(path);
					}
					const path = tickets.issue({ person: caller.person, workspace, machine, paths: asked });
					return { url: (await signIns.urlToken({ signIn: caller.signIn, path }, ctx)).url };
				},
			};
		},
		{ admit: admitFiles },
	);
}

/** The refusal of the root folder: there is no folder above it to change it in, and no end to it. */
function rootRefused(path: string) {
	return invalid("args", `files-custom: ${path} is the root folder`, { message: messages.message("rootRefused") });
}

/** `error`, a refusal of `must`, as a value the page words (`useFailureText`). */
function failureOf(error: unknown): ReadFailure {
	const details = error instanceof Error ? error.message : String(error);
	const message = isChordError(error)
		? (error.details as { readonly message?: MessageData } | undefined)?.message
		: undefined;
	return message === undefined ? { kind: "failed", details } : { kind: "failed", message, details };
}

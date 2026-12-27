// `FileEdits` on the server: renaming and removing files of a machine from a workspace, for a person with Use on it
// there (Read alone is refused). Every path is placed first through `reachablePath` (links resolved, as Files does),
// and only a regular file is renamed or removed: a folder is never removed recursively here.

import {
	type Context,
	type FacetHost,
	forbidden,
	invalid,
	type PiRoamPrincipal,
	parentPath,
} from "@earendil-works/pi-roam/v1";
import { Things } from "@earendil-works/pi-roam/v1/server";
import { MachineConnections } from "@earendil-works/pi-roam/v1/server/environments";
import { FileEdits } from "./contract.ts";
import { reachablePath } from "@earendil-works/pi-roam/v1/server/files";
import { admitFiles } from "./files-admission.ts";
import { joined, must, reached } from "./machine.ts";
import { baseMessages, messages } from "./messages.ts";

/** Use, as `reachablePath` checks a path for it: anywhere the machine's connection reaches. */
const USE_REACH = { kind: "use" } as const;

/** Serves `FileEdits` on `host`: for a person with Use or Read on the machine in the workspace. */
export function serveFileEdits(host: FacetHost<PiRoamPrincipal>): void {
	host.serve(
		FileEdits,
		({ workspace, machine }, _principal, { access }, self) => {
			const things = self.get(Things, {});
			const keep = self.registry(MachineConnections);
			// A change needs Use: Read alone sees the place's folders and uploads, and changes nothing.
			const writable = (key: "renameNeedsUse" | "deleteNeedsUse") => {
				if (access === "read") throw forbidden(`files-custom: ${key}`, { message: messages.message(key) });
			};
			// The machine reached now, with full path `path` placed on it, links resolved (refused where it names nothing).
			const place = async (path: string, ctx: Context) => {
				const at = await reached(things, keep.value, workspace, machine, ctx);
				return { at, path: await reachablePath(at, USE_REACH, workspace, path, ctx) };
			};
			// Refused unless `path` is a regular file: folders, links and devices are no file to rename or remove.
			const fileAt = async (at: Awaited<ReturnType<typeof reached>>, path: string, ctx: Context) => {
				const info = must(await at.env.fileInfo(path, ctx));
				if (info.kind !== "file")
					throw invalid("args", `files-custom: ${path} is no file`, { message: baseMessages.message("notFile") });
			};
			return {
				rename: async ({ path, name }, ctx) => {
					writable("renameNeedsUse");
					const placed = await place(path, ctx);
					const { at, path: source } = placed;
					await fileAt(at, source, ctx);
					const folder = parentPath(source);
					if (folder === undefined || folder === source)
						throw invalid("args", `files-custom: ${source} is no file to rename`);
					const target = joined(folder, name);
					if (target === source) return { path: source };
					// A name already taken is refused, never replaced: nothing is lost by a rename here.
					const found = await at.env.fileInfo(target, ctx);
					if (found.ok)
						throw invalid("args", `files-custom: ${target} is already there`, {
							message: messages.message("nameTaken", name),
						});
					if (found.error.code !== "not_found") must(found);
					must(await at.env.renameFile(source, target, ctx));
					return { path: target };
				},
				remove: async ({ path }, ctx) => {
					writable("deleteNeedsUse");
					const { at, path: target } = await place(path, ctx);
					await fileAt(at, target, ctx);
					must(await at.env.remove(target, { recursive: false, force: false }, ctx));
					return {};
				},
			};
		},
		{ admit: admitFiles },
	);
}

// `FileEdits` on the server: renaming and removing files and folders of a machine from a workspace, and creating a
// folder, for a person with Use on it there (Read alone is refused). Every path is placed first through
// `reachablePath` (links resolved, as Files does), and only a file or a folder is renamed or removed: a folder goes
// with all its content, never the root folder.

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
			const writable = (key: "renameNeedsUse" | "deleteNeedsUse" | "createNeedsUse") => {
				if (access === "read") throw forbidden(`files-custom: ${key}`, { message: messages.message(key) });
			};
			// The machine reached now, with full path `path` placed on it, links resolved (refused where it names nothing).
			const place = async (path: string, ctx: Context) => {
				const at = await reached(things, keep.value, workspace, machine, ctx);
				return { at, path: await reachablePath(at, USE_REACH, workspace, path, ctx) };
			};
			// Refused unless `path` is a regular file or a folder: links and devices are no entry to rename or remove.
			// Answers what it is (`"file"` or `"directory"`).
			const entryAt = async (
				at: Awaited<ReturnType<typeof reached>>,
				path: string,
				ctx: Context,
			): Promise<"file" | "directory"> => {
				const info = must(await at.env.fileInfo(path, ctx));
				if (info.kind !== "file" && info.kind !== "directory")
					throw invalid("args", `files-custom: ${path} is no file or folder`, {
						message: baseMessages.message("notFile"),
					});
				return info.kind;
			};
			// Refused for the root folder: it has no folder above it to rename it in or remove it from.
			const rootless = (path: string) => {
				const folder = parentPath(path);
				if (folder === undefined || folder === path)
					throw invalid("args", `files-custom: ${path} is the root folder`, {
						message: messages.message("rootRefused"),
					});
			};
			// The name `name` below `folder`; refused when something of that name is already there (nothing is replaced).
			const freeTarget = async (
				at: Awaited<ReturnType<typeof reached>>,
				folder: string,
				name: string,
				ctx: Context,
			) => {
				const target = joined(folder, name);
				const found = await at.env.fileInfo(target, ctx);
				if (found.ok)
					throw invalid("args", `files-custom: ${target} is already there`, {
						message: messages.message("nameTaken", name),
					});
				if (found.error.code !== "not_found") must(found);
				return target;
			};
			return {
				rename: async ({ path, name }, ctx) => {
					writable("renameNeedsUse");
					const { at, path: source } = await place(path, ctx);
					await entryAt(at, source, ctx);
					rootless(source);
					const folder = parentPath(source)!;
					const target = joined(folder, name);
					if (target === source) return { path: source };
					await freeTarget(at, folder, name, ctx);
					must(await at.env.renameFile(source, target, ctx));
					return { path: target };
				},
				remove: async ({ path }, ctx) => {
					writable("deleteNeedsUse");
					const { at, path: target } = await place(path, ctx);
					const kind = await entryAt(at, target, ctx);
					rootless(target);
					// A folder goes with everything inside it.
					must(await at.env.remove(target, { recursive: kind === "directory", force: false }, ctx));
					return {};
				},
				createFolder: async ({ path, name }, ctx) => {
					writable("createNeedsUse");
					const { at, path: folder } = await place(path, ctx);
					const info = must(await at.env.fileInfo(folder, ctx));
					if (info.kind !== "directory")
						throw invalid("args", `files-custom: ${folder} is no folder`, {
							message: baseMessages.message("notFolder"),
						});
					const target = await freeTarget(at, folder, name, ctx);
					must(await at.env.createDir(target, { recursive: false }, ctx));
					return { path: target };
				},
			};
		},
		{ admit: admitFiles },
	);
}

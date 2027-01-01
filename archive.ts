// Files and folders of a machine saved as one .zip: `FileEdits.archive` (`edits.ts`) keeps what was asked as a ticket
// (`Tickets`) and answers this route's address of it (`GET /x/files-custom/archive/<workspace>/<machine>/<ticket>`),
// signed in for that address only and once, as `Files.download`'s is. The route holds `Files` as that person: Use or
// Read withdrawn, or a change of what they reach, ends it. Each path is checked against that reach (`reachablePath`),
// then the archive is written as the browser pulls it (`zip.ts`), nothing of it on the machine or in memory.
// Links inside a folder are never followed (one may lead anywhere, or in a circle), and a file or folder that can't be
// opened doesn't cost the rest: the archive says which it left out in a text file of its own (`LEFT_OUT`). A file that
// fails while it is read breaks the download off, which the browser shows as failed, never as a whole archive.

import { randomBytes } from "node:crypto";
import {
	BACKGROUND_CONTEXT,
	type Context,
	type Ctx,
	checkValue,
	contribute,
	type EpochMs,
	epochNow,
	epochPlus,
	type FacetHost,
	isChordError,
	lastName,
	type PersonId,
	type PiRoamPrincipal,
	parentPath,
	type Reference,
	WorkspaceId,
	withAbortSignal,
} from "@earendil-works/pi-roam/v1";
import { MachineId } from "@earendil-works/pi-roam/v1/environments";
import { Files, type FilesReach } from "@earendil-works/pi-roam/v1/files";
import { abortWhenLost, Http, type HttpRequest, type HttpResponse, Things } from "@earendil-works/pi-roam/v1/server";
import { MachineConnections, type MachineHost, type MachineKeep } from "@earendil-works/pi-roam/v1/server/environments";
import { reachablePath } from "@earendil-works/pi-roam/v1/server/files";
import { joined, must, reached } from "./machine.ts";
import { filesCustomPlugin } from "./plugin.ts";
import { type ZipEntry, zipped } from "./zip.ts";

/** The archive route's path: below it, the workspace, the machine and the ticket. */
const ARCHIVE_PATH = filesCustomPlugin.route("archive");

/** What an archive holds: who asked for it, where, and the full paths (none inside another). */
type Asked = {
	readonly person: PersonId;
	readonly workspace: WorkspaceId;
	readonly machine: MachineId;
	readonly paths: readonly string[];
};

/** How long a ticket lasts: its address's own single use within 60 s. */
const TICKET_MS = 60_000;

/** The archives asked for and not fetched yet, in memory: a restart lets them go, and the page asks again. */
export class Tickets {
	readonly #asked = new Map<string, Asked & { readonly expiresAt: EpochMs }>();

	/** Keeps `asked`; the address its archive is fetched from, once. */
	issue(asked: Asked): string {
		this.#sweep();
		const ticket = randomBytes(16).toString("hex");
		this.#asked.set(ticket, { ...asked, expiresAt: epochPlus(epochNow(), TICKET_MS) });
		return [ARCHIVE_PATH, encodeURIComponent(asked.workspace), encodeURIComponent(asked.machine), ticket].join("/");
	}

	/** Uses up ticket `ticket`; what it asked for, none when it isn't there any more. */
	take(ticket: string): Asked | undefined {
		this.#sweep();
		const asked = this.#asked.get(ticket);
		this.#asked.delete(ticket);
		return asked;
	}

	#sweep(): void {
		const now = epochNow();
		// Kept in the order issued, each lasting as long as the others: the expired ones come first.
		for (const [ticket, { expiresAt }] of this.#asked) {
			if (expiresAt > now) return;
			this.#asked.delete(ticket);
		}
	}
}

/** Serves the archive route on `host`, for the archives in `tickets`. */
export function serveArchive(host: FacetHost<PiRoamPrincipal>, tickets: Tickets): void {
	contribute(host, filesCustomPlugin.id("archive"), (self) => {
		const things = self.get(Things, {});
		const keep = self.registry(MachineConnections);
		self.contribute(Http, {
			routes: {
				[`GET ${ARCHIVE_PATH}/:workspace/:machine/:ticket`]: {
					handler: (request, ctx) => archive(request, tickets, things, keep.value, ctx),
				},
			},
		});
	});
}

/** The answer to `request`: the archive its ticket asked for, 403 when `Files` refuses the person, 404 for none. */
async function archive(
	request: HttpRequest,
	tickets: Tickets,
	things: Reference<typeof Things>,
	keep: MachineKeep,
	ctx: Ctx,
): Promise<HttpResponse> {
	const { workspace, machine, ticket } = request.params;
	if (checkValue(WorkspaceId, workspace) !== undefined || checkValue(MachineId, machine) !== undefined)
		return { kind: "error", status: 400 };
	const asked = tickets.take(ticket ?? "");
	// Pi Roam's server signs requests in as its principals only.
	const person = ctx.principal as PiRoamPrincipal | undefined;
	if (
		asked === undefined ||
		asked.workspace !== workspace ||
		asked.machine !== machine ||
		person?.kind !== "person" ||
		person.person !== asked.person
	)
		return { kind: "error", status: 404 };
	let files: Reference<typeof Files>;
	try {
		files = await ctx.get(Files, { workspace: asked.workspace, machine: asked.machine });
	} catch (error) {
		if (isChordError(error) && error.code === "forbidden") return { kind: "error", status: 403 };
		throw error;
	}
	// Aborted once the hold is lost, the person's reach changes, or the request ends.
	const ended = new AbortController();
	abortWhenLost(files, "read", ended, ctx);
	const working = withAbortSignal(ended.signal, ctx);
	let unwatch = () => {};
	let released = false;
	const release = () => {
		if (released) return;
		released = true;
		ended.abort();
		unwatch();
		files.release();
	};
	try {
		const watch = await files.access.watch(working);
		unwatch = () => void watch.stop();
		const access = watch.value;
		watch.start(async (call) => {
			if (call.kind !== "value" || JSON.stringify(call.value) !== JSON.stringify(access)) ended.abort();
		});
		const at = await reached(things, keep, asked.workspace, asked.machine, working);
		const roots = await rootsOf(at, access, asked, working);
		const chunks = zipped(entriesOf(at, roots, working));
		const end = () => {
			release();
			// A download cut between two reads: what the archive had open closes.
			void chunks.return().catch(() => {});
		};
		const signal = ctx.abortSignal;
		if (signal === undefined || signal.aborted) end();
		else signal.addEventListener("abort", end, { once: true });
		return { kind: "bytes", mime: "application/zip", download: archiveName(asked.paths), read: pulled(chunks) };
	} catch (error) {
		release();
		if (isChordError(error) && error.code === "forbidden") return { kind: "error", status: 403 };
		if (isChordError(error) && error.code === "invalid") return { kind: "error", status: 404 };
		throw error;
	}
}

/** The archive's file name: the one entry's, else the folder's they are all in, else `files`. */
export function archiveName(paths: readonly string[]): string {
	const folders = new Set(paths.map((path) => parentPath(path)));
	const name =
		paths.length === 1 ? lastName(paths[0]!) : folders.size === 1 ? lastName(parentPath(paths[0]!) ?? "") : "";
	return `${name === "" ? "files" : name}.zip`;
}

/** Something put at the archive's top: where it is, and its name there. */
type Root = { readonly path: string; readonly name: string };

/** Where the paths asked for are, each checked as every path of `Files` is, under names no two share. */
async function rootsOf(at: MachineHost, access: FilesReach, asked: Asked, context: Context): Promise<readonly Root[]> {
	const names = new Set<string>();
	const roots: Root[] = [];
	for (const path of asked.paths) {
		const placed = await reachablePath(at, access, asked.workspace, path, context);
		roots.push({ path: placed, name: freeName(names, lastName(path)) });
	}
	return roots;
}

/** `name`, or `name (2)` and on while `taken` has it (whatever its case: a zip is unpacked on any system); now taken. */
function freeName(taken: Set<string>, name: string): string {
	const dot = name.lastIndexOf(".");
	const [stem, end] = dot > 0 ? [name.slice(0, dot), name.slice(dot)] : [name, ""];
	let free = name;
	for (let count = 2; taken.has(free.toLowerCase()); count++) free = `${stem} (${count})${end}`;
	taken.add(free.toLowerCase());
	return free;
}

/** The text file at the archive's top naming what it left out, there only when something was. */
const LEFT_OUT = "NOT INCLUDED.txt";

/** How many entries one read of a folder asks the machine for, and how many bytes one read of a file. */
const FOLDER_BATCH = 1000;
const FILE_CHUNK = 256 * 1024;

/** `roots` and everything below them as an archive's entries, then what was left out (see the file's head). */
async function* entriesOf(at: MachineHost, roots: readonly Root[], context: Context): AsyncGenerator<ZipEntry> {
	const leftOut: string[] = [];
	const failed = (name: string, error: { readonly message: string }) => {
		// The transfer's own end is no file's failure.
		context.abortSignal?.throwIfAborted();
		leftOut.push(`${name}: ${error.message}`);
	};
	const walk = async function* (path: string, name: string): AsyncGenerator<ZipEntry> {
		const info = await at.env.fileInfo(path, context);
		if (!info.ok) return failed(name, info.error);
		const { kind, mtimeMs: modified } = info.value;
		if (kind === "symlink") {
			leftOut.push(`${name}: a link`);
			return;
		}
		if (kind === "directory") {
			yield { kind, name, modified };
			const names = await namesIn(at, path, context);
			if (!names.ok) return failed(`${name}/`, names.error);
			for (const child of names.value) yield* walk(joined(path, child), `${name}/${child}`);
			return;
		}
		const opened = await at.env.openBinaryReader(path, { noFollow: true }, context);
		if (!opened.ok) return failed(name, opened.error);
		const reader = opened.value;
		try {
			const { size } = must(await reader.info(context));
			const bytes = async function* () {
				// Up to the size it had: a file still being written to ends all the same.
				for (let offset = 0; offset < size; ) {
					const chunk = must(await reader.read(offset, Math.min(FILE_CHUNK, size - offset), context));
					if (chunk.length === 0) return;
					offset += chunk.length;
					yield chunk;
				}
			};
			yield { kind: "file", name, modified, size, bytes: bytes() };
		} finally {
			// Past the request's end: a cut download still closes what it opened.
			await reader.close(BACKGROUND_CONTEXT);
		}
	};
	for (const { path, name } of roots) yield* walk(path, name);
	if (leftOut.length === 0) return;
	const text = Buffer.from(`Not in this archive:\n\n${leftOut.join("\n")}\n`);
	const bytes = async function* () {
		yield text;
	};
	const name = freeName(new Set(roots.map((root) => root.name.toLowerCase())), LEFT_OUT);
	yield { kind: "file", name, modified: Date.now(), size: text.length, bytes: bytes() };
}

/** The names in folder `path`, sorted; or why it can't be read. */
async function namesIn(at: MachineHost, path: string, context: Context) {
	const opened = await at.env.openDirReader(path, context);
	if (!opened.ok) return opened;
	const names: string[] = [];
	try {
		for (;;) {
			const page = await opened.value.next(FOLDER_BATCH, context);
			if (!page.ok) return page;
			for (const { name } of page.value.entries) names.push(name);
			if (page.value.done) return { ok: true, value: names.sort() } as const;
		}
	} finally {
		await opened.value.close(BACKGROUND_CONTEXT);
	}
}

/**
 * `chunks` as a route's `read`: each call the next `length` bytes (fewer only at the end). A body without a size is
 * read once, in order, so the offset is always where the last call ended.
 */
export function pulled(chunks: AsyncIterator<Uint8Array>): (offset: number, length: number) => Promise<Uint8Array> {
	let kept: Uint8Array[] = [];
	let size = 0;
	let done = false;
	return async (_offset, length) => {
		while (!done && size < length) {
			const next = await chunks.next();
			if (next.done === true) done = true;
			else {
				kept.push(next.value);
				size += next.value.length;
			}
		}
		const all = Buffer.concat(kept, size);
		const answer = all.subarray(0, length);
		const rest = all.subarray(length);
		kept = rest.length === 0 ? [] : [rest];
		size = rest.length;
		return answer;
	};
}

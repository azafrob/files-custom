// `FileEdits` on a real Pi and This device's real files: moving entries into a folder and what it refuses, a link
// changed as itself, and files and folders saved as one .zip, unpacked by Python's `zipfile`.

import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, statSync } from "node:fs";
import {
	chmod,
	lstat,
	mkdir,
	mkdtemp,
	readdir,
	readFile,
	readlink,
	rm,
	symlink,
	utimes,
	writeFile,
} from "node:fs/promises";
import { join } from "node:path";
import { after, before, beforeEach, it, type TestContext } from "node:test";
import { fileURLToPath } from "node:url";
import { BACKGROUND_CONTEXT as context, type Reference } from "@earendil-works/pi-roam/v1";
import { owner, person, type TestServer, testServer } from "@earendil-works/pi-roam/v1/testing";
import { FileEdits } from "../contract.ts";
import { thisDevice } from "./this-device.ts";

const ROOT = fileURLToPath(new URL("../", import.meta.url));

let server: TestServer;
let edits: Reference<typeof FileEdits>;
let at: Awaited<ReturnType<typeof thisDevice>>;
let work: string;

before(async () => {
	server = await testServer({ plugins: [ROOT] }, context);
	at = await thisDevice(server, context);
	const client = await server.client(await owner(server, context), context);
	edits = await client.get(FileEdits, at, context);
	work = join(server.home, "work");
});

after(async () => {
	edits?.release();
	await server?.close(context);
});

beforeEach(async () => {
	await rm(work, { recursive: true, force: true });
	await mkdir(join(work, "src", "deep"), { recursive: true });
	await mkdir(join(work, "out"));
	await writeFile(join(work, "a.txt"), "a");
	await writeFile(join(work, "b.txt"), "b");
	await writeFile(join(work, "src", "deep", "c.txt"), "c".repeat(100_000));
});

const on = (...names: string[]) => join(work, ...names);

it("moves entries into a folder, those inside a moved folder with it", async () => {
	const { moved, failed } = await edits.move(
		{ paths: [on("a.txt"), on("src"), on("src", "deep", "c.txt")], folder: on("out") },
		context,
	);
	assert.equal(failed, undefined);
	assert.deepEqual(moved, [
		{ from: on("a.txt"), to: on("out", "a.txt") },
		{ from: on("src"), to: on("out", "src") },
	]);
	assert.deepEqual((await readdir(work)).sort(), ["b.txt", "out"]);
	assert.equal((await readFile(on("out", "src", "deep", "c.txt"))).length, 100_000);
});

it("moves nothing when one of them can't go, and leaves one already there", async () => {
	await writeFile(on("out", "b.txt"), "kept");
	await assert.rejects(edits.move({ paths: [on("a.txt"), on("b.txt")], folder: on("out") }, context), /already there/);
	await assert.rejects(edits.move({ paths: [on("a.txt"), on("src")], folder: on("src", "deep") }, context), /itself/);
	await assert.rejects(edits.move({ paths: [on("a.txt")], folder: on("b.txt") }, context), /no folder/);
	assert.equal(await readFile(on("a.txt"), "utf8"), "a");
	assert.equal(await readFile(on("out", "b.txt"), "utf8"), "kept");
	// Two of one name from two folders.
	await writeFile(on("src", "a.txt"), "other");
	await assert.rejects(
		edits.move({ paths: [on("a.txt"), on("src", "a.txt")], folder: on("out") }, context),
		/already there/,
	);
	assert.deepEqual((await edits.move({ paths: [on("a.txt")], folder: work }, context)).moved, []);
});

/** A new folder on another disk than `work`; none where this system has no second one. */
async function otherDisk(t: TestContext): Promise<string | undefined> {
	const disk = "/dev/shm";
	if (!existsSync(disk) || statSync(disk).dev === statSync(work).dev) return undefined;
	const folder = await mkdtemp(join(disk, "files-custom-"));
	t.after(() => rm(folder, { recursive: true, force: true }));
	return folder;
}

it("moves to another disk whole: links, permissions and times kept, nothing left behind", async (t) => {
	const other = await otherDisk(t);
	if (other === undefined) return t.skip("no second disk here");
	await chmod(on("a.txt"), 0o750);
	await utimes(on("a.txt"), 1_000_000, 1_000_000);
	await symlink("deep/c.txt", on("src", "link"));
	await symlink("nowhere", on("-n"));
	const { moved, failed } = await edits.move({ paths: [on("a.txt"), on("src"), on("-n")], folder: other }, context);
	assert.equal(failed, undefined);
	assert.equal(moved.length, 3);
	assert.deepEqual((await readdir(work)).sort(), ["b.txt", "out"]);
	assert.deepEqual((await readdir(other, { recursive: true })).sort(), [
		"-n",
		"a.txt",
		"src",
		"src/deep",
		"src/deep/c.txt",
		"src/link",
	]);
	assert.equal(await readlink(join(other, "src", "link")), "deep/c.txt");
	assert.equal(await readlink(join(other, "-n")), "nowhere");
	const { mode, mtimeMs } = statSync(join(other, "a.txt"));
	assert.deepEqual([mode & 0o777, mtimeMs], [0o750, 1_000_000_000]);
});

it("leaves the original and no half copy when another disk can't take it all", async (t) => {
	const other = await otherDisk(t);
	if (other === undefined) return t.skip("no second disk here");
	await writeFile(on("src", "secret"), "s");
	await chmod(on("src", "secret"), 0o000);
	const { moved, failed } = await edits.move({ paths: [on("a.txt"), on("src"), on("b.txt")], folder: other }, context);
	assert.deepEqual(moved, [{ from: on("a.txt"), to: join(other, "a.txt") }]);
	assert.match(failed?.details ?? "", /secret/);
	assert.deepEqual(await readdir(other), ["a.txt"]);
	assert.deepEqual((await readdir(on("src"))).sort(), ["deep", "secret"]);
	assert.ok(existsSync(on("b.txt")));
});

it("renames, moves and removes a link itself, never what it leads to", async () => {
	await symlink(on("src"), on("link"));
	assert.deepEqual(await edits.rename({ path: on("link"), name: "renamed" }, context), { path: on("renamed") });
	await edits.move({ paths: [on("renamed")], folder: on("out") }, context);
	assert.ok((await lstat(on("out", "renamed"))).isSymbolicLink());
	await edits.remove({ path: on("out", "renamed") }, context);
	assert.deepEqual(await readdir(on("out")), []);
	assert.equal((await readFile(on("src", "deep", "c.txt"))).length, 100_000);
});

it("refuses the root folder", async () => {
	await assert.rejects(edits.remove({ path: "/" }, context), /root folder/);
	await assert.rejects(edits.move({ paths: ["/"], folder: work }, context), /root folder/);
	await assert.rejects(edits.archive({ paths: ["/"] }, context), /root folder/);
});

/** Fetches the archive at `url` as `as`: by a bearer (a test's sign-in is no row, so no URL token stands for it). */
async function fetched(url: string, as?: Awaited<ReturnType<typeof owner>>) {
	const { pathname } = new URL(url, "http://x");
	return fetch(`http://127.0.0.1:${server.port}${pathname}`, {
		headers: { authorization: `Bearer ${server.token(as ?? (await owner(server, context)))}` },
	});
}

/** The archive of `paths` as downloaded: its name and each entry's name and content, checked by Python. */
async function download(paths: string[]) {
	const { url } = await edits.archive({ paths }, context);
	const response = await fetched(url);
	assert.equal(response.status, 200);
	const file = join(server.home, "download.zip");
	await writeFile(file, new Uint8Array(await response.arrayBuffer()));
	const script = `import json,sys,zipfile
z=zipfile.ZipFile(sys.argv[1]); assert z.testzip() is None
print(json.dumps([[i.filename, i.file_size, z.read(i).decode() if i.file_size < 1000 else ""] for i in z.infolist()]))`;
	const entries = JSON.parse(execFileSync("python3", ["-c", script, file], { encoding: "utf8" })) as [
		string,
		number,
		string,
	][];
	return { url, disposition: response.headers.get("content-disposition") ?? "", entries };
}

it("saves a folder as a .zip: every file and empty folder, its address good once", async () => {
	await writeFile(on("src", "ñandú 🐦.txt"), "pío");
	await writeFile(on("src", "empty"), "");
	const { url, disposition, entries } = await download([on("src")]);
	assert.match(disposition, /src\.zip/);
	assert.deepEqual(entries, [
		["src/", 0, ""],
		["src/deep/", 0, ""],
		["src/deep/c.txt", 100_000, ""],
		["src/empty", 0, ""],
		["src/ñandú 🐦.txt", 4, "pío"],
	]);
	assert.notEqual((await fetched(url)).status, 200);
});

it("saves a selection as one .zip, two of one name apart", async () => {
	await writeFile(on("src", "a.txt"), "other");
	const { disposition, entries } = await download([on("a.txt"), on("src", "a.txt"), on("out")]);
	assert.match(disposition, /files\.zip/);
	assert.deepEqual(entries, [
		["a.txt", 1, "a"],
		["a (2).txt", 5, "other"],
		["out/", 0, ""],
	]);
	assert.match((await download([on("a.txt"), on("b.txt")])).disposition, /work\.zip/);
});

it("names what a .zip left out: links and what can't be opened", async () => {
	await symlink("/", on("src", "loop"));
	await writeFile(on("src", "secret"), "s");
	await chmod(on("src", "secret"), 0o000);
	const { entries } = await download([on("src")]);
	const names = entries.map(([name]) => name);
	assert.deepEqual(names, ["src/", "src/deep/", "src/deep/c.txt", "NOT INCLUDED.txt"]);
	assert.match(entries.at(-1)![2], /src\/loop: a link\nsrc\/secret: /);
});

it("keeps out a person with nothing on the machine, and another person's ticket", async () => {
	const ann = await person(server, { name: "Ann" }, context);
	const client = await server.client(ann, context);
	await assert.rejects(client.get(FileEdits, at, context));
	const { url } = await edits.archive({ paths: [on("src")] }, context);
	assert.equal((await fetched(url, ann)).status, 404);
	const anonymous = await fetch(`http://127.0.0.1:${server.port}${new URL(url, "http://x").pathname}`);
	assert.equal(anonymous.status, 401);
});

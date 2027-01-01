// The .zip writer past the format's 16-bit counts, read back by Python's `zipfile`.

import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { it } from "node:test";
import { pulled } from "../archive.ts";
import { type ZipEntry, zipped } from "../zip.ts";

async function* bytes(...chunks: string[]) {
	for (const chunk of chunks) yield Buffer.from(chunk);
}

it("writes more entries than 16 bits count, and a file declared past 4 GiB with 64-bit sizes", async (t) => {
	const dir = await mkdtemp(join(tmpdir(), "files-custom-zip-"));
	t.after(() => rm(dir, { recursive: true }));
	const modified = Date.UTC(2024, 1, 29, 12, 0, 2);
	async function* entries(): AsyncGenerator<ZipEntry> {
		// Declared large, so its header and descriptor are ZIP64's; its bytes end sooner.
		yield { kind: "file", name: "large", modified, size: 5 * 2 ** 30, bytes: bytes("la", "rge") };
		for (let at = 0; at < 70_000; at++) yield { kind: "directory", name: `d${at}`, modified };
		yield { kind: "file", name: "last", modified, size: 4, bytes: bytes("last") };
	}
	const chunks: Uint8Array[] = [];
	for await (const chunk of zipped(entries())) chunks.push(chunk);
	const file = join(dir, "a.zip");
	await writeFile(file, Buffer.concat(chunks));
	const script = `import sys,zipfile
z=zipfile.ZipFile(sys.argv[1]); print(len(z.namelist()), z.read("large").decode(), z.read("last").decode())`;
	assert.equal(execFileSync("python3", ["-c", script, file], { encoding: "utf8" }).trim(), "70002 large last");
});

it("answers a route's reads whole until the end", async () => {
	const read = pulled(bytes("abc", "defgh", "i"));
	const texts: string[] = [];
	for (let offset = 0; ; ) {
		const chunk = await read(offset, 4);
		if (chunk.length === 0) break;
		offset += chunk.length;
		texts.push(Buffer.from(chunk).toString());
	}
	assert.deepEqual(texts, ["abcd", "efgh", "i"]);
});

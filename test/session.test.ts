// The pane in a session of a whole Pi, signed in as a person is: entries dragged with the browser's own drag onto a
// folder move, and onto the conversation are mentions in its composer; a real file and folder dropped from the device
// upload; a folder's .zip is saved by the browser from the address its sign-in was given.

import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { it } from "node:test";
import { fileURLToPath } from "node:url";
import { BACKGROUND_CONTEXT as context } from "@earendil-works/pi-roam/v1";
import { CodingApp } from "@earendil-works/pi-roam/v1/coding";
import { makeWorkspace, Things } from "@earendil-works/pi-roam/v1/server";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import {
	BROWSER_SKIP,
	DESKTOP,
	ids,
	openPage,
	owner,
	TEST_MODEL_PROVIDER,
	targetPath,
	testModelProvider,
} from "@earendil-works/pi-roam/v1/testing";
import { thisDevice } from "./this-device.ts";

const ROOT = fileURLToPath(new URL("../", import.meta.url));

/** Waits until `read` answers `wanted`. */
async function becomes<T>(read: () => Promise<T>, wanted: T): Promise<void> {
	for (;;) {
		const now = await read();
		if (JSON.stringify(now) === JSON.stringify(wanted)) return;
		await new Promise((resolve) => setTimeout(resolve, 50));
	}
}

it("moves, mentions, uploads and downloads in a session", { skip: BROWSER_SKIP }, async (t) => {
	const page = await openPage(
		{ plugins: [ROOT, TEST_MODEL_PROVIDER], as: owner, viewport: DESKTOP, ownServer: "its home holds the files" },
		context,
	);
	t.after(() => page.close(context));
	const { server, browser } = page;
	const { machine } = await thisDevice(server, context);
	const work = join(server.home, "work");
	const device = join(server.home, "device");
	const saved = join(server.home, "saved");
	for (const folder of [join(work, "dir"), join(device, "album", "deep"), saved])
		await mkdir(folder, { recursive: true });
	for (const name of ["a.txt", "b.txt", "c.txt"]) await writeFile(join(work, name), name);
	await writeFile(join(device, "loose.txt"), "loose");
	await writeFile(join(device, "album", "one.txt"), "1");
	await writeFile(join(device, "album", "deep", "two.txt"), "2");

	const pi = await server.host.root(async (ctx) => (await ctx.get(Things, {})).pi({}, ctx), context);
	const provider = await testModelProvider(server, { workspace: pi, by: page.as }, context);
	const session = await server.host.root(async (ctx) => {
		const { workspace } = await makeWorkspace(
			await ctx.get(Things, {}),
			SessionWorkspace,
			{
				workspace: pi,
				name: "Files",
				input: { shared: false, model: { provider, model: ids.model("faux-1"), thinking: "off" } },
				by: { kind: "person", person: page.as.person },
			},
			ctx,
		);
		return workspace;
	}, context);
	const [path, query] = targetPath(
		[pi, session],
		{ kind: "workspace", workspace: session },
		{ kind: "app", app: CodingApp },
	).split("?");
	await page.open(`${path!.replace(/\/-$/, "")}/-/~side/files-custom.pane/${machine}${work}?${query}`);

	const row = (name: string) => `[data-files-entry="${name}"]`;
	const middle = async (selector: string) => {
		const { x, y, width, height } = await browser.box(selector);
		return { x: x + width / 2, y: y + height / 2 };
	};
	const there = async (folder: string) => (await readdir(folder, { recursive: true })).sort();
	await browser.wait(`document.querySelector('${row("a.txt")}') !== null`);

	// Both selected, then dragged as one.
	for (const name of ["a.txt", "b.txt"]) {
		const at = await middle(row(name));
		for (const type of ["mousePressed", "mouseReleased"])
			await browser.call("Input.dispatchMouseEvent", { type, ...at, button: "left", clickCount: 1, modifiers: 2 });
	}
	await browser.wait(`document.querySelector('[data-files-custom-selection="2"]') !== null`);
	const dir = await middle(row("dir"));
	await browser.drag(row("a.txt"), dir.x, dir.y, async () => {
		await browser.wait(`document.querySelector('${row("dir")}').hasAttribute("data-files-drop-over")`);
	});
	await becomes(() => there(work), ["c.txt", "dir", "dir/a.txt", "dir/b.txt"]);

	await browser.wait(`document.querySelector('${row("a.txt")}') === null`);

	// The same drag onto the conversation is a mention in its composer, and moves nothing.
	const composer = '[data-attach-drop] [role="textbox"]';
	await browser.wait(`document.querySelector('${composer}') !== null`);
	const field = await middle(composer);
	await browser.drag(row("c.txt"), field.x, field.y - 200);
	await browser.wait(`document.querySelector('${composer}').textContent.includes("c.txt")`);
	assert.ok(existsSync(join(work, "c.txt")));

	// A file and a folder of the device, as the system hands them to the page.
	const data = { items: [], files: [join(device, "loose.txt"), join(device, "album")], dragOperationsMask: 1 };
	for (const type of ["dragEnter", "dragOver", "drop"])
		await browser.call("Input.dispatchDragEvent", { type, ...(await middle(row("dir"))), data });
	await becomes(
		() => there(join(work, "dir")),
		["a.txt", "album", "album/deep", "album/deep/two.txt", "album/one.txt", "b.txt", "loose.txt"],
	);
	assert.equal(await readFile(join(work, "dir", "album", "deep", "two.txt"), "utf8"), "2");
	await browser.wait(`document.querySelector("[data-files-upload-row]") === null`);

	// The folder's menu saves it whole.
	await browser.call("Page.setDownloadBehavior", { behavior: "allow", downloadPath: saved });
	await browser.click(`[data-files-folder-menu="${join(work, "dir")}"]`);
	await browser.wait(`document.querySelector('[role="menu"] [data-files-custom-download]') !== null`);
	await browser.click('[role="menu"] [data-files-custom-download]');
	await becomes(() => there(saved), ["dir.zip"]);
	const names = execFileSync(
		"python3",
		["-c", "import sys,zipfile;print(*zipfile.ZipFile(sys.argv[1]).namelist())"].concat(join(saved, "dir.zip")),
		{ encoding: "utf8" },
	);
	assert.equal(
		names.trim(),
		"dir/ dir/a.txt dir/album/ dir/album/deep/ dir/album/deep/two.txt dir/album/one.txt dir/b.txt dir/loose.txt",
	);

	// The selection's bar stays at the pane's bottom edge wherever a long list is scrolled, its very end too.
	for (let count = 0; count < 60; count++) await writeFile(join(work, `z${count}.txt`), "");
	await browser.click("[data-files-custom-refresh]");
	await browser.wait(`document.querySelector('${row("z59.txt")}') !== null`);
	const at = await middle(row("c.txt"));
	for (const type of ["mousePressed", "mouseReleased"])
		await browser.call("Input.dispatchMouseEvent", { type, ...at, button: "left", clickCount: 1, modifiers: 2 });
	await browser.wait(`document.querySelector("[data-files-custom-selection]") !== null`);
	const gaps = await browser.evaluate<number[]>(`(() => {
		const bar = document.querySelector("[data-files-custom-selection]");
		let pane = bar.parentElement;
		while (getComputedStyle(pane).overflowY !== "auto") pane = pane.parentElement;
		return [0, 50, pane.scrollHeight].map((top) => {
			pane.scrollTop = top;
			return pane.getBoundingClientRect().bottom - bar.getBoundingClientRect().bottom;
		});
	})()`);
	assert.deepEqual(gaps, [0, 0, 0]);
});

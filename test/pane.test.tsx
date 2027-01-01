// The pane's tree in a page of a real Chromium over real files: selecting with Ctrl and Shift, moving by dragging,
// uploading what is dropped on a folder (folders too), and deleting a selection.

import assert from "node:assert/strict";
import { it } from "node:test";
import type { SessionId } from "@earendil-works/pi-roam/v1";
import type { ConversationKey } from "@earendil-works/pi-roam/v1/harness";
import { type ComponentPage, componentPage } from "@earendil-works/pi-roam/v1/testing/component";
import type { ViewRoute } from "@earendil-works/pi-roam/v1/web";
import { waitFor } from "@testing-library/dom";
import { useState } from "react";
import { FilesPane } from "../files-pane.tsx";
import type { FilesView } from "../spot.ts";
import { below, folderOf, signInToken } from "./pane.node.ts";

/** The pane at `spot`, its moves kept as a route's. */
function Pane({ session, spot }: { readonly session: SessionId; readonly spot: NonNullable<FilesView["spot"]> }) {
	const [value, setValue] = useState<FilesView | undefined>({ spot });
	const route = { value, go: setValue, replace: setValue } as unknown as ViewRoute<FilesView | undefined>;
	return (
		<div style={{ inlineSize: 420 }}>
			<FilesPane conversation={"1" as ConversationKey} route={route} session={session} />
		</div>
	);
}

/** The owner's pane at a new folder of `files`: the folder's path. */
async function shown(page: ComponentPage, files: readonly string[]): Promise<string> {
	const { machine, path, workspace } = await folderOf("work", files);
	page.render(<Pane session={workspace as string as SessionId} spot={{ machine, path }} />);
	await waitFor(() => assert.ok(document.querySelector("[data-files-entry]") !== null));
	return path;
}

const row = (name: string): HTMLElement => {
	const found = document.querySelector<HTMLElement>(`[data-files-entry="${name}"]`);
	assert.ok(found !== null, `a row ${name}`);
	return found;
};
const selected = () =>
	[...document.querySelectorAll<HTMLElement>('[data-files-entry][aria-selected="true"]')].map(
		(each) => each.dataset.filesEntry,
	);
/** A row's click, on its name: its menu's button is another target. */
const click = (page: ComponentPage, name: string) => page.user.click(row(name).querySelector('[dir="auto"]')!);

/** Drags row `name` onto `target` as a browser does, the drag's data kept from its start to its drop. */
function drag(name: string, target: Element, drop = true): DataTransfer {
	const dataTransfer = new DataTransfer();
	const fire = (on: Element, type: string) =>
		on.dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer }));
	fire(row(name), "dragstart");
	const taken = !fire(target, "dragover");
	if (taken && drop) fire(target, "drop");
	fire(row(name), "dragend");
	return dataTransfer;
}

it("selects with Ctrl and Shift, and lets go of it with a plain click or Escape", async () => {
	const page = await componentPage({ as: "owner" });
	await shown(page, ["dir/in.txt", "a.txt", "b.txt", "c.txt", "d.txt"]);
	await page.user.keyboard("{Control>}");
	await click(page, "a.txt");
	await click(page, "c.txt");
	await click(page, "dir");
	await page.user.keyboard("{/Control}");
	assert.deepEqual(selected(), ["dir", "a.txt", "c.txt"]);
	assert.equal(row("dir").getAttribute("aria-expanded"), "false", "selecting a folder doesn't open it");
	assert.equal(document.querySelector("[data-files-custom-selection]")?.textContent, "3 selected");
	// Shift takes the range from the last row clicked, in place of what was selected.
	await page.user.keyboard("{Control>}");
	await click(page, "a.txt");
	await page.user.keyboard("{/Control}{Shift>}");
	await click(page, "c.txt");
	await page.user.keyboard("{/Shift}");
	assert.deepEqual(selected(), ["a.txt", "b.txt", "c.txt"]);
	await page.user.keyboard("{Escape}");
	assert.deepEqual(selected(), []);
	await page.user.keyboard("{Control>}a{/Control}");
	assert.equal(selected().length, 5);
	await click(page, "dir");
	assert.deepEqual(selected(), []);
	assert.equal(row("dir").getAttribute("aria-expanded"), "true", "a plain click opens a folder");
	await waitFor(() => row("in.txt"));
});

it("moves the selection dragged onto a folder, and a row onto another's folder or the free space", async () => {
	const page = await componentPage({ as: "owner" });
	const path = await shown(page, ["dir/in.txt", "a.txt", "b.txt", "c.txt"]);
	await page.user.keyboard("{Control>}");
	await click(page, "a.txt");
	await click(page, "b.txt");
	await page.user.keyboard("{/Control}");
	const data = drag("a.txt", row("dir"));
	assert.equal(data.getData("text/plain"), `${path}/a.txt\n${path}/b.txt`, "its paths, for anything else");
	await waitFor(async () =>
		assert.deepEqual(await below(path), ["c.txt", "dir", "dir/a.txt", "dir/b.txt", "dir/in.txt"]),
	);
	await waitFor(() => assert.ok(document.querySelector('[data-files-entry="a.txt"]') === null));
	// A row takes a drop for the folder it is in.
	await click(page, "dir");
	await waitFor(() => row("in.txt"));
	drag("c.txt", row("in.txt"));
	await waitFor(async () => assert.ok((await below(path)).includes("dir/c.txt")));
	await waitFor(() => assert.equal(document.querySelectorAll('[data-files-entry="c.txt"]').length, 1));
	// The tree's free space is its root's.
	drag("in.txt", document.querySelector("[data-files-drop]")!);
	await waitFor(async () => assert.ok((await below(path)).includes("in.txt")));
	// A folder doesn't go into itself, nor an entry where it is: no drop is offered.
	drag("dir", row("dir"));
	drag("a.txt", row("dir"));
	assert.equal(document.querySelector("[data-files-custom-notice]"), null);
});

it("moves into the parent folder at the crumbs, and says why a move is refused", async () => {
	const page = await componentPage({ as: "owner" });
	const path = await shown(page, ["dir/a.txt", "a.txt"]);
	drag("a.txt", row("dir"));
	await waitFor(() =>
		assert.match(
			document.querySelector("[data-files-custom-notice]")?.textContent ?? "",
			/An entry named a\.txt is already here/,
		),
	);
	const parent = path.slice(0, path.lastIndexOf("/"));
	const crumb = document.querySelector(`[data-files-crumb="${parent}"]`);
	assert.ok(crumb !== null);
	drag("a.txt", crumb);
	await waitFor(async () => assert.deepEqual(await below(path), ["dir", "dir/a.txt"]));
	assert.ok((await below(parent)).includes("a.txt"));
	assert.equal(document.querySelector("[data-files-custom-notice]"), null);
});

it("opens a closed folder a drag stays over", async () => {
	const page = await componentPage({ as: "owner" });
	await shown(page, ["dir/in.txt", "a.txt"]);
	const dataTransfer = new DataTransfer();
	const fire = (on: Element, type: string) =>
		on.dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer }));
	fire(row("a.txt"), "dragstart");
	fire(row("dir"), "dragover");
	await waitFor(() => assert.ok(row("dir").hasAttribute("data-files-drop-over")));
	await waitFor(() => row("in.txt"));
	fire(row("a.txt"), "dragend");
	await waitFor(() => assert.ok(!row("dir").hasAttribute("data-files-drop-over")));
});

/** A dropped folder's entry, as a browser gives it: its entries in two reads. */
function directory(name: string, entries: readonly object[]): object {
	return {
		name,
		isDirectory: true,
		createReader: () => {
			const reads = [entries.slice(0, 1), entries.slice(1)];
			return { readEntries: (resolve: (some: readonly object[]) => void) => resolve(reads.shift() ?? []) };
		},
	};
}
const file = (name: string, text: string): object => ({
	name,
	isDirectory: false,
	file: (resolve: (file: File) => void) => resolve(new File([text], name)),
});

/** Drops `items` from the device on `target`. A page can't make a folder's entry, so the drop's data stands in. */
function dropFromDevice(target: Element, items: readonly object[]): void {
	const event = new DragEvent("drop", { bubbles: true, cancelable: true });
	Object.defineProperty(event, "dataTransfer", { value: { types: ["Files"], items } });
	target.dispatchEvent(event);
}

/** Signs the page's uploads in by a bearer (see `signInToken`). */
async function signUploads(page: ComponentPage): Promise<void> {
	const token = await signInToken({ kind: "person", person: page.person, name: page.name });
	const { send } = XMLHttpRequest.prototype;
	XMLHttpRequest.prototype.send = function (body) {
		this.setRequestHeader("authorization", `Bearer ${token}`);
		send.call(this, body);
	};
}

it("uploads files and folders dropped on a folder, asking once about those already there", async () => {
	const page = await componentPage({ as: "owner" });
	await signUploads(page);
	const path = await shown(page, ["dir/in.txt", "a.txt"]);
	const photos = () =>
		directory("photos", [
			file("one.txt", "1"),
			directory("empty", []),
			directory("deep", [
				file("two.txt", "2"),
				file("three.txt", "3"),
				file("four.txt", "4"),
				file("five.txt", "5"),
			]),
		]);
	const item = (entry: object) => ({ kind: "file", webkitGetAsEntry: () => entry, getAsFile: () => null });
	const loose = { kind: "file", webkitGetAsEntry: () => null, getAsFile: () => new File(["x"], "loose.txt") };
	dropFromDevice(row("dir"), [item(photos()), loose]);
	const all = [
		"a.txt",
		"dir",
		"dir/in.txt",
		"dir/loose.txt",
		"dir/photos",
		"dir/photos/deep",
		"dir/photos/deep/five.txt",
		"dir/photos/deep/four.txt",
		"dir/photos/deep/three.txt",
		"dir/photos/deep/two.txt",
		"dir/photos/empty",
		"dir/photos/one.txt",
	];
	await waitFor(async () => assert.deepEqual(await below(path), all));
	await waitFor(() => assert.equal(document.querySelector("[data-files-upload-row]"), null));
	await waitFor(() => row("photos"));
	// The same folder again, dropped on a file in `dir`: one question for its five files.
	dropFromDevice(row("in.txt"), [item(photos())]);
	await waitFor(() =>
		assert.match(
			document.querySelector('[data-files-upload-state="asking"]')?.textContent ?? "",
			/photos\/5 files are already there\. Replace them\?/,
		),
	);
	await page.user.click(document.querySelector("[data-files-replace]")!);
	await waitFor(() => assert.equal(document.querySelector("[data-files-upload-row]"), null));
	assert.deepEqual(await below(path), all);
});

it("moves to a folder picked: a selection from its bar, and an entry on a phone", async () => {
	const page = await componentPage({ as: "owner" });
	const path = await shown(page, ["dir/deep/in.txt", "a.txt", "b.txt", "c.txt"]);
	const picker = (selector: string) =>
		waitFor(() => {
			const found = document.querySelector(`[data-files-picker="folder"] ${selector}`);
			assert.ok(found !== null, `the picker's ${selector}`);
			return found;
		});
	await page.user.keyboard("{Control>}");
	await click(page, "a.txt");
	await click(page, "b.txt");
	await page.user.keyboard("{/Control}");
	await page.user.click(document.querySelector("[data-files-custom-move-selected]")!);
	// It opens where they are.
	await page.user.click(await picker('[data-files-entry="dir"]'));
	await waitFor(() =>
		assert.equal(
			document.querySelector("[data-files-picker-at]")?.getAttribute("data-files-picker-at"),
			`${path}/dir`,
		),
	);
	await page.user.click(await picker("[data-files-use]"));
	await waitFor(async () => assert.ok((await below(path)).includes("dir/b.txt")));
	assert.deepEqual(await below(path), ["c.txt", "dir", "dir/a.txt", "dir/b.txt", "dir/deep", "dir/deep/in.txt"]);
	await waitFor(() => assert.equal(document.querySelector("[data-files-picker]"), null));
	await page.setViewport({ width: 390, height: 844, phone: true });
	const menu = await waitFor(() => {
		const found = document.querySelector(`[data-files-custom-menu="${path}/c.txt"]`);
		assert.ok(found !== null);
		return found;
	});
	await page.user.click(menu);
	await page.user.click(await page.screen.findByText("Move to…"));
	await page.user.click(await picker('[data-files-entry="dir"]'));
	await waitFor(() =>
		assert.equal(
			document.querySelector("[data-files-picker-at]")?.getAttribute("data-files-picker-at"),
			`${path}/dir`,
		),
	);
	await page.user.click(await picker("[data-files-use]"));
	await waitFor(async () => assert.ok((await below(path)).includes("dir/c.txt")));
});

it("deletes the selection after asking, those inside a selected folder with it", async () => {
	const page = await componentPage({ as: "owner" });
	const path = await shown(page, ["dir/in.txt", "a.txt", "b.txt"]);
	await click(page, "dir");
	await waitFor(() => row("in.txt"));
	await page.user.keyboard("{Shift>}");
	await click(page, "a.txt");
	await page.user.keyboard("{/Shift}");
	assert.deepEqual(selected(), ["dir", "in.txt", "a.txt"]);
	await page.user.keyboard("{Delete}");
	await page.screen.findByText("Delete 2 entries?");
	await page.user.click(await page.screen.findByRole("button", { name: "Delete" }));
	await waitFor(async () => assert.deepEqual(await below(path), ["b.txt"]));
	await waitFor(() => assert.equal(document.querySelector("[data-files-custom-selection]"), null));
});

it("downloads a folder and a selection as one .zip", async () => {
	const page = await componentPage({ as: "owner" });
	const path = await shown(page, ["dir/in.txt", "a.txt"]);
	const token = await signInToken({ kind: "person", person: page.person, name: page.name });
	const saved: string[] = [];
	HTMLAnchorElement.prototype.click = function () {
		saved.push(this.href);
	};
	const archived = async () => {
		await waitFor(() => assert.equal(saved.length, 1));
		const { pathname } = new URL(saved.pop()!);
		const response = await fetch(pathname, { headers: { authorization: `Bearer ${token}` } });
		assert.equal(response.status, 200);
		assert.equal(new TextDecoder().decode((await response.arrayBuffer()).slice(0, 2)), "PK");
		return response.headers.get("content-disposition") ?? "";
	};
	await page.user.hover(row("dir"));
	await page.user.click(document.querySelector(`[data-files-folder-menu="${path}/dir"]`)!);
	await page.user.click(await page.screen.findByRole("menuitem", { name: "Download as .zip" }));
	assert.match(await archived(), /dir\.zip/);
	await waitFor(() => assert.equal(document.querySelector('[role="menu"]'), null));
	await page.user.keyboard("{Control>}");
	await click(page, "a.txt");
	await click(page, "dir");
	await page.user.keyboard("{/Control}");
	await page.user.click(document.querySelector("[data-files-custom-download-selected]")!);
	assert.match(await archived(), /work\.zip/);
});

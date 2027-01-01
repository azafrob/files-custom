// The machine a server test's documents are on: This device, as the Pi seeds it, reached from the Pi's own place.

import assert from "node:assert/strict";
import type { Context, WorkspaceId } from "@earendil-works/pi-roam/v1";
import type { MachineId } from "@earendil-works/pi-roam/v1/environments";
import { type TestServer, thingsStore } from "@earendil-works/pi-roam/v1/testing";

/** Where the documents of `server`'s tests are opened from: its Pi's place and This device. */
export async function thisDevice(
	server: TestServer,
	context: Context,
): Promise<{ readonly workspace: WorkspaceId; readonly machine: MachineId }> {
	const store = await thingsStore(server.host, context);
	const device = (await store.placesIn(store.pi, context)).find((row) => row.kind === "pi.environments.this-device");
	assert.ok(device !== undefined, "This device is seeded in Pi");
	return { workspace: store.pi, machine: device.thing as string as MachineId };
}

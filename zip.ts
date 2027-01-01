// A .zip written as it is read (`zipped`): its bytes come piece by piece from its entries', so an archive of any size
// takes no more memory than a chunk. Each file is deflated, its checksum and sizes after its bytes (a data descriptor);
// sizes and offsets past 4 GiB and more than 65,534 entries go in ZIP64 records. Names are UTF-8, times UTC (the
// extended timestamp) beside the format's own local time. It knows no machine: `archive.ts` gives it the entries.

import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { crc32, createDeflateRaw } from "node:zlib";

/** An entry of an archive: its name in it (`/` between folders, none at the end) and its time in milliseconds. */
export type ZipEntry = {
	readonly name: string;
	readonly modified: number;
} & (
	| { readonly kind: "directory" }
	| {
			readonly kind: "file";
			/** The most bytes `bytes` gives. */
			readonly size: number;
			readonly bytes: AsyncIterable<Uint8Array>;
	  }
);

/** An entry written: what the archive's directory says of it. */
type Written = {
	readonly name: Buffer;
	readonly directory: boolean;
	readonly modified: number;
	readonly crc: number;
	readonly packed: number;
	readonly size: number;
	readonly offset: number;
};

/** The most a 32-bit and a 16-bit field say; the value itself means "in the ZIP64 record". */
const MAX_32 = 0xffffffff;
const MAX_16 = 0xffff;

/** From this size on a file's descriptor is ZIP64's: below 4 GiB by more than deflate can grow a file. */
const LARGE = 0xf0000000;

/** Names are UTF-8 (bit 11); a file's checksum and sizes follow its bytes (bit 3). */
const UTF8 = 0x0800;
const DESCRIPTOR = 0x0008;

/** The archive of `entries`, in their order, as its bytes. */
export async function* zipped(entries: AsyncIterable<ZipEntry>): AsyncGenerator<Uint8Array, void, undefined> {
	const written: Written[] = [];
	let at = 0;
	const sized = (bytes: Uint8Array) => {
		at += bytes.length;
		return bytes;
	};
	for await (const entry of entries) {
		const offset = at;
		const directory = entry.kind === "directory";
		const name = Buffer.from(directory ? `${entry.name}/` : entry.name);
		const { modified } = entry;
		if (entry.kind === "directory") {
			yield sized(localHeader(name, modified, UTF8, 0, false));
			written.push({ name, directory, modified, crc: 0, packed: 0, size: 0, offset });
			continue;
		}
		const large = entry.size >= LARGE;
		yield sized(localHeader(name, modified, UTF8 | DESCRIPTOR, 8, large));
		const sum = { crc: 0, size: 0 };
		const start = at;
		for await (const chunk of deflated(entry.bytes, sum)) yield sized(chunk);
		const packed = at - start;
		yield sized(descriptor(sum.crc, packed, sum.size, large));
		written.push({ name, directory, modified, crc: sum.crc, packed, size: sum.size, offset });
	}
	const start = at;
	for (const entry of written) yield sized(directoryRecord(entry));
	yield endRecords(written.length, start, at - start);
}

/** `bytes` deflated, their checksum and count kept in `sum` as they pass. */
async function* deflated(
	bytes: AsyncIterable<Uint8Array>,
	sum: { crc: number; size: number },
): AsyncGenerator<Uint8Array, void, undefined> {
	const counted = async function* () {
		for await (const chunk of bytes) {
			sum.crc = crc32(chunk, sum.crc);
			sum.size += chunk.length;
			yield chunk;
		}
	};
	// The fast level: a person waits for it, and most of what is large is packed already.
	const deflate = createDeflateRaw({ level: 1 });
	const fed = pipeline(Readable.from(counted()), deflate);
	// A failure of the source ends `deflate`'s own iteration with it; the promise alone would be unhandled.
	fed.catch(() => {});
	for await (const chunk of deflate) yield chunk as Uint8Array;
	await fed;
}

/** What precedes an entry's bytes; with `large`, room for ZIP64 sizes says its descriptor has 64-bit ones. */
function localHeader(name: Buffer, modified: number, flags: number, method: number, large: boolean): Buffer {
	const extra = large ? Buffer.concat([zip64([0, 0]), timestamp(modified)]) : timestamp(modified);
	const head = Buffer.alloc(30);
	head.writeUInt32LE(0x04034b50, 0);
	head.writeUInt16LE(large ? 45 : 20, 4);
	head.writeUInt16LE(flags, 6);
	head.writeUInt16LE(method, 8);
	head.writeUInt32LE(dosTime(modified), 10);
	if (large) {
		head.writeUInt32LE(MAX_32, 18);
		head.writeUInt32LE(MAX_32, 22);
	}
	head.writeUInt16LE(name.length, 26);
	head.writeUInt16LE(extra.length, 28);
	return Buffer.concat([head, name, extra]);
}

/** What follows a file's bytes: its checksum and its sizes, packed and whole. */
function descriptor(crc: number, packed: number, size: number, large: boolean): Buffer {
	const record = Buffer.alloc(large ? 24 : 16);
	record.writeUInt32LE(0x08074b50, 0);
	record.writeUInt32LE(crc, 4);
	if (large) {
		record.writeBigUInt64LE(BigInt(packed), 8);
		record.writeBigUInt64LE(BigInt(size), 16);
	} else {
		record.writeUInt32LE(packed, 8);
		record.writeUInt32LE(size, 12);
	}
	return record;
}

/** An entry's record in the archive's directory. */
function directoryRecord({ name, directory, modified, crc, packed, size, offset }: Written): Buffer {
	// ZIP64's record holds only the values its fields can't, in this order.
	const wide = [size, packed, offset].filter((value) => value >= MAX_32);
	const extra = wide.length === 0 ? timestamp(modified) : Buffer.concat([zip64(wide), timestamp(modified)]);
	const version = wide.length === 0 && size < LARGE ? 20 : 45;
	const record = Buffer.alloc(46);
	record.writeUInt32LE(0x02014b50, 0);
	record.writeUInt16LE(version, 4);
	record.writeUInt16LE(version, 6);
	record.writeUInt16LE(directory ? UTF8 : UTF8 | DESCRIPTOR, 8);
	record.writeUInt16LE(directory ? 0 : 8, 10);
	record.writeUInt32LE(dosTime(modified), 12);
	record.writeUInt32LE(crc, 16);
	record.writeUInt32LE(Math.min(packed, MAX_32), 20);
	record.writeUInt32LE(Math.min(size, MAX_32), 24);
	record.writeUInt16LE(name.length, 28);
	record.writeUInt16LE(extra.length, 30);
	record.writeUInt32LE(directory ? 0x10 : 0, 38);
	record.writeUInt32LE(Math.min(offset, MAX_32), 42);
	return Buffer.concat([record, name, extra]);
}

/** The archive's end: where its directory of `count` entries starts and its size, in ZIP64's records too when wide. */
function endRecords(count: number, start: number, size: number): Buffer {
	const end = Buffer.alloc(22);
	end.writeUInt32LE(0x06054b50, 0);
	end.writeUInt16LE(Math.min(count, MAX_16), 8);
	end.writeUInt16LE(Math.min(count, MAX_16), 10);
	end.writeUInt32LE(Math.min(size, MAX_32), 12);
	end.writeUInt32LE(Math.min(start, MAX_32), 16);
	if (count < MAX_16 && size < MAX_32 && start < MAX_32) return end;
	const wide = Buffer.alloc(56);
	wide.writeUInt32LE(0x06064b50, 0);
	wide.writeBigUInt64LE(44n, 4);
	wide.writeUInt16LE(45, 12);
	wide.writeUInt16LE(45, 14);
	wide.writeBigUInt64LE(BigInt(count), 24);
	wide.writeBigUInt64LE(BigInt(count), 32);
	wide.writeBigUInt64LE(BigInt(size), 40);
	wide.writeBigUInt64LE(BigInt(start), 48);
	const locator = Buffer.alloc(20);
	locator.writeUInt32LE(0x07064b50, 0);
	locator.writeBigUInt64LE(BigInt(start + size), 8);
	locator.writeUInt32LE(1, 16);
	return Buffer.concat([wide, locator, end]);
}

/** The ZIP64 extra field holding `values`. */
function zip64(values: readonly number[]): Buffer {
	const field = Buffer.alloc(4 + values.length * 8);
	field.writeUInt16LE(0x0001, 0);
	field.writeUInt16LE(values.length * 8, 2);
	for (const [index, value] of values.entries()) field.writeBigUInt64LE(BigInt(value), 4 + index * 8);
	return field;
}

/** The extended timestamp extra field: `modified` in whole seconds, UTC. */
function timestamp(modified: number): Buffer {
	const field = Buffer.alloc(9);
	field.writeUInt16LE(0x5455, 0);
	field.writeUInt16LE(5, 2);
	field.writeUInt8(1, 4);
	field.writeInt32LE(Math.min(Math.max(Math.floor(modified / 1000), 0), 0x7fffffff), 5);
	return field;
}

/** `modified` as the format's own time (the time in the low half, the date in the high one), from 1980 to 2107. */
function dosTime(modified: number): number {
	const date = new Date(modified);
	const year = date.getFullYear();
	if (year < 1980) return 0x00210000;
	const days = ((Math.min(year, 2107) - 1980) << 9) | ((date.getMonth() + 1) << 5) | date.getDate();
	const time = (date.getHours() << 11) | (date.getMinutes() << 5) | (date.getSeconds() >> 1);
	return days * 0x10000 + time;
}

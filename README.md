# Files Custom

A customized copy of Pi Roam's built-in Files pane, as a plugin of its own so modifications survive Pi Roam updates.

It adds a **Files Custom** side pane to a session (the session area's "+" menu). It is the Files pane's tree (desktop)
and rows (phone) with:

- A **Refresh** button left of the folder head's "⋯" menu that reads every shown folder's listing again.
- A file's or link's "⋯" menu: **Rename…**, **Move to…**, **Download** (through the built-in `Files.download`), **Delete…**.
- A folder's "⋯" menu (hover on a folder row on desktop, the row's button on phone; the folder at the crumbs too):
  **Upload here…**, **New folder…**, **Rename…**, **Move to…**, **Download as .zip**, **Delete…** (the folder with all its content).

## On a desktop

- **Select several**: Ctrl (Cmd on a Mac) and a click takes an entry in or out, Shift and a click takes the range from
  the last one clicked, Ctrl+A every row; Escape or a plain click lets go. A bar below the rows downloads the selection
  as one .zip, moves it to a folder picked, or deletes it after asking (the Delete key does too).
- **Move by dragging**: a row, or the whole selection when the row is in it, onto a folder, onto any row (the folder it
  is in), onto the tree's free space (its root) or onto the parent folder at the crumbs. Nothing is ever replaced: a
  name taken there moves nothing. Dropped on the conversation instead, the same drag is a mention in the composer.
- **Upload by dropping**: files and whole folders from the device, onto the same places. A folder is one card with its
  progress; files already there are asked about once, when the rest has landed.
- A closed folder a drag stays over opens.

## Access

Everything that changes files goes through the plugin's `FileEdits` object and needs Use on the machine; a reader with
Read alone may only download, in the place's folders. The root folder is never changed, and a link is changed itself,
never what it leads to.

## A .zip's content

The server writes it as the browser takes it (`archive.ts`, `zip.ts`): no temporary file, whatever the size. Links are
not followed and files that can't be opened are skipped; a `NOT INCLUDED.txt` in the archive names them. File
permissions (an executable's bit) aren't kept: a machine doesn't tell them.

## Limits

- A move to another disk (an SD card) is a copy made on the machine, then the original deleted: it takes its time, and
  one that fails leaves the original as it was. On Windows it is refused.
- A change made here shows at once in this pane; the built-in Files pane and other people's show it at their next read.

## More

The built-in Files plugin stays on and keeps doing the rest (reading, listings, uploads, downloads, file mentions,
attachments, viewers and the File pane). See `pi.files` (docs of the pane this plugin copies), `pi:sessions` (session
side entries via `SessionParts`), `pi:writing-plugins` (plugin structure, names, checks).

Tests: `npm test` (the server over real files), `npm run test:page` (the pane in Chromium), `npm run test:session` (a
whole session, with the browser's own drags).

## License

MIT. Much of the pane is copied from [Pi Roam](https://github.com/earendil-works/pi)'s built-in Files plugin, under the
same license; both notices are in `LICENSE`.

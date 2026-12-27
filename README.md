# Files Custom

A customized copy of Pi Roam's built-in Files pane, as a plugin of its own so modifications survive Pi Roam updates.

It adds a **Files Custom** side pane to a session (the session area's "+" menu). It is the Files pane's tree (desktop)
and rows (phone) with:

- A **Refresh** button left of the folder head's "⋯" menu that reads every shown folder's listing again.
- A file's "⋯" menu: **Rename…**, **Download** (through the built-in `Files.download`), **Delete…**.
- A folder's "⋯" menu (hover on a folder row on desktop, the row's button on phone; the folder at the crumbs too):
  **Upload here…**, **New folder…**, **Rename…**, **Delete…** (the folder with all its content).

Rename, Delete and New folder go through the plugin's `FileEdits` object (rename, remove, createFolder) and need Use
on the machine; a reader with Read alone sees Download only on files and no folder actions. Folders are renamed and
removed with all their content (never the root folder; a name already taken is refused, never replaced). Folders keep
the built-in folder menu items (Upload here…, Working folder, Show hidden files).

The built-in Files plugin stays on and keeps doing the rest (reading, listings, uploads, downloads, file mentions,
attachments, viewers and the File pane); this plugin only adds the pane and the two edit operations.

## More

`pi.files` (docs of the pane this plugin copies), `pi:sessions` (session side entries via `SessionParts`),
`pi:writing-plugins` (plugin structure, names, checks).

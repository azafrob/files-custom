# Files Custom

A customized copy of Pi Roam's built-in Files pane, as a plugin of its own so modifications survive Pi Roam updates.

It adds a **Files Custom** side pane to a session (the session area's "+" menu). It is the Files pane's tree (desktop)
and rows (phone) with a per-file "⋯" menu:

- **Rename…** — renames the file in its folder through the plugin's `FileEdits` object.
- **Download** — saves the file through the built-in `Files.download`, like the File pane's Download.
- **Delete…** — removes the file after a confirm, through `FileEdits.remove`.

Rename and Delete need Use on the machine; a reader with Read alone sees Download only. Both refuse folders, links and
anything but a regular file, and Rename refuses a name already taken in the folder. Folders keep the built-in folder
menu (Upload here…, Working folder, Show hidden files).

The built-in Files plugin stays on and keeps doing the rest (reading, listings, uploads, downloads, file mentions,
attachments, viewers and the File pane); this plugin only adds the pane and the two edit operations.

## More

`pi.files` (docs of the pane this plugin copies), `pi:sessions` (session side entries via `SessionParts`),
`pi:writing-plugins` (plugin structure, names, checks).

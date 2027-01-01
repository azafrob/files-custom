# Changelog

## [0.3.2]

- Fixed: in a wide pane the selection bar's buttons stopped short of the right end.

## [0.3.1]

- Fixed: the selection's bar rose by a few pixels as the list reached its end, and dropped again on the way back.

## [0.3.0]

- Folders download as .zip, from their "⋯" menus; a selection as one .zip.
- Several entries are selected with Ctrl, Cmd and Shift, and downloaded or deleted from a bar below the rows.
- Dragging a row or the selection onto a folder, a row, the free space or the crumbs' parent moves it
  (`FileEdits.move`); onto a conversation it is still a mention.
- "Move to…" in every entry's menu, a phone's too, and on the selection's bar: the folder is picked.
- A move to another disk copies on the machine, then deletes the original.
- Folders dropped from the device upload whole, as one card. A drop on a file's row goes to the folder it is in, no
  longer to the tree's root, and a closed folder opens under a drag.
- At most three files upload at once: with many, the addresses of those waiting ran out after a minute and they failed.
- Fixed: `FileEdits.rename` and `remove` of a link changed what it led to. Links have a menu now.
- Fixed: every row of the tree was drawn again at each step of an upload.
- Fixed: a rename or delete done was shown as failed when only the listing's read after it failed.
- The plugin's own texts in Spanish; tests.

## [0.2.0]

- A refresh button left of the folder head's "⋯" menu that reads every shown folder's listing again.
- Folder menus (the folder rows' hover "⋯" and the folder at the crumbs) add "New folder…" (a sheet naming the folder,
  through `FileEdits.createFolder`), "Rename…" and "Delete…" of the folder with all its content
  (`FileEdits.rename`/`remove` now take folders too; the root folder refuses).
- Phone rows give folders a "⋯" action sheet with New folder…, Rename…, Delete…, and the listing menu "New folder…".

## [0.1.0]

- First version: the Files Custom side pane (tree on desktop, rows on phone) with a per-file "⋯" menu to rename,
  download and delete files, over the plugin's `FileEdits` object (rename, remove) and the built-in `Files.download`.

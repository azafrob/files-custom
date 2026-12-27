# Changelog

## [0.2.0]

- A refresh button left of the folder head's "⋯" menu that reads every shown folder's listing again.
- Folder menus (the folder rows' hover "⋯" and the folder at the crumbs) add "New folder…" (a sheet naming the folder,
  through `FileEdits.createFolder`), "Rename…" and "Delete…" of the folder with all its content
  (`FileEdits.rename`/`remove` now take folders too; the root folder refuses).
- Phone rows give folders a "⋯" action sheet with New folder…, Rename…, Delete…, and the listing menu "New folder…".

## [0.1.0]

- First version: the Files Custom side pane (tree on desktop, rows on phone) with a per-file "⋯" menu to rename,
  download and delete files, over the plugin's `FileEdits` object (rename, remove) and the built-in `Files.download`.

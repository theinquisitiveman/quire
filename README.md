# Quire

A book writing and formatting app for the Mac and the web. Write chapters, pick a theme, preview the ebook and the print layout side by side, and export EPUB or a print-ready PDF.

## Your books are Markdown notes

Choose a library folder whose sub-folders are books, such as `Books/Authoring` in an Obsidian vault. Each book is laid out like this:

```
The Long Road/
  The Long Road.md        index note: `type: book`, title, subtitle, author; its
                                 "## Front Matter", "## Contents" and "## Back Matter" lists
                                 link the sections in reading order
  Front Matter/01 Copyright.md
  Manuscript/01 Part/00 Part (part opener).md
  Manuscript/01 Part/01 Chapter.md
  Back Matter/01 Notes.md
  images/…
```

A section note has frontmatter (`type`, `subtitle`, `words`, `chapter`, …), then `# Title`, an optional italic subtitle line, and Markdown text. Images (`![…](../../images/x.png)`) and footnotes (`[^1]` / `[^1]: …`) are supported.

- Quire rewrites a note only when you change it in Quire. Untouched notes stay byte-for-byte as they are, and frontmatter is edited in place, keeping its quoting and any extra keys.
- In the index note, only the three section lists are regenerated, and only when sections are added, removed, renamed or moved. The rest of the note (logline, cover, notes) is left alone.
- Edits made in Obsidian show up in Quire within a few seconds. If a note changes in both places at once, Quire keeps its version and saves the other as `Name (conflict …).md`.
- Leading status emoji in titles (`# 🟡 Andrew Jackson`) are kept in the notes but left out of the printed book and EPUB.
- New sections go into `Front Matter/`, `Back Matter/`, or the current part's `Manuscript/` folder, numbered after the notes already there.

| Where | How books are stored |
| --- | --- |
| Mac app | The library folder on disk |
| Chrome or Edge | The same folder, opened with the File System Access API |
| Safari, Firefox | Browser storage; *Export folder* gives the same folder as a zip |

## Run and build

```sh
npm install
npm run dev               # web app at http://localhost:5173
npm test                  # unit tests
npm run build             # static web app in dist/; pushing to main deploys it to GitHub Pages
npm run tauri dev         # Mac app, live-reloading (needs Rust: https://rustup.rs)
npm run tauri build       # Quire.app and a .dmg in src-tauri/target/release/bundle/
```

## Using it

- **Library:** create a book, restore a `.quire.json` backup, or delete a book.
- **Sections:** front matter (title page, copyright, dedication, epigraph, contents, foreword, preface), body (prologue, chapters, epilogue) and back matter. The title page and contents are generated.
- **Import DOCX:** splits at Heading 1. "Chapter 3: The Storm" becomes a chapter titled "The Storm"; "Prologue", "About the Author" and similar become their section type; paragraphs of `***` or `#` become scene breaks.
- **Formatting:** three presets (Classic, Modern, Elegant) plus fonts, size, spacing, chapter labels, heading case, drop caps, scene-break ornament and trim size (5×8 to 6×9 in).
- **Export EPUB:** an EPUB 3 package with a navigation document.
- **Print / PDF:** paginates with [Paged.js](https://pagedjs.org) and opens the print dialog; choose *Save as PDF*. The Mac app opens a print window first, because its web view ignores `window.print()`. Pages have mirrored margins, running heads (author left, chapter right), chapters starting on right-hand pages, and page numbers counted from the title page.
- **Export folder:** the book folder as a zip. **Import book** in the library takes such a zip (or a Quire 0.1 `.json` backup).

## How it fits together

| File | Owns |
| --- | --- |
| `src/model.ts` | Book and section types, section rules (matter, heading, TOC), numbering |
| `src/themes.ts` | Theme settings and the one stylesheet shared by ebook and print |
| `src/render.ts` | Section HTML, the paginated print document, the ebook preview |
| `src/epub.ts` | EPUB packaging |
| `src/content.ts` | Editor schema, HTML normalisation, DOCX import, backup restore (validated) |
| `src/print.ts` | Sandboxed print frames |
| `src/bookfs.ts` | The on-disk book format, saving, outside-change detection, conflicts, zip import/export |
| `src/markdown.ts` | Editor HTML ⇄ Markdown, frontmatter |
| `src/folders.ts`, `src/macFolder.ts` | Library folders: browser storage, Chrome folders, the Mac app |
| `src/platform.ts` | Choosing the library, saving exported files |
| `src-tauri/` | The Mac app shell and its print window |

Imported and restored content always passes through the editor schema, which drops scripts and unknown markup. Print frames run sandboxed without access to the app's storage.

## Not included

Adding new images from Quire (images already in the book work), custom fonts (system fonts are used), DOCX export, collaboration. Sync is whatever syncs your folder (Obsidian Sync, iCloud, git).

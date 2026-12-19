# Quire

A book planning, writing and formatting app for the Mac and the web. Plan the story on a timeline with a story bible, write chapters, pick a theme, preview the ebook and the print layout side by side, and export EPUB, DOCX or a print-ready PDF.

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
  Planning/Timeline.md           plotlines and beats (frontmatter); the text is yours
  Planning/Scenes/Storm.md       a scene card: beat, plotline, order, characters, places, tags,
                                 section (the chapter it is written in); the text is its description
  Planning/Characters/Ada.md     category, image, tags and custom fields; the text is the description
  Planning/Places/…, Planning/Notes/…
  images/…
Coast Series Bible/Characters/…  shared by every book whose index note has `series: Coast`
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
- **Export DOCX:** the manuscript as a Word document, with headings, footnotes and images (PNG, JPEG, GIF).
- **Export folder:** the book folder as a zip. **Import book** in the library takes such a zip (or a Quire 0.1 `.json` backup).

## Planning

*Plan* (next to *Write* at the top) holds the book's plan. Planning notes follow the same rules as sections: written only when changed in Quire, frontmatter edited in place, outside edits picked up, clashes kept as conflict copies. Cards refer to beats, plotlines, characters and places by name, so the notes read naturally in Obsidian (`characters: ["[[Ada]]"]`); renaming in Quire renames the note and updates the cards that use it. Manuscript notes are never changed by planning.

- **Timeline:** a column per beat (grouped into acts) and a row per plotline, with scene cards in the cells. Drag cards between cells, or set beat and plotline in the card. Filter by character, place or tag (other cards fade), hide plotlines, swap rows and columns, change the card size. Cards whose beat or plotline no longer exists are listed under the grid.
- **Structures:** start from the book's own chapters (one beat and linked card per chapter; parts become acts) or from a template: three-act, hero's journey, fifteen-beat sheet, story circle, seven-point, Freytag, mystery, kishōtenketsu, and for nonfiction big-idea, how-to framework, memoir, and narrative history.
- **Outline:** the cards in reading order under their acts and beats, with the chapter each is written in and its word count. *Start a chapter* creates a chapter from a card (its description becomes the first draft) and links them.
- **Characters, places, notes:** searchable, grouped by category, with an image, tags, custom fields (from templates such as goal-motivation-conflict or a real person's details, or your own) and the scenes they appear in. A book with a *Series* (in Book details) also shows its series bible; the library groups books by series.
- **Relationships:** on a character, add ties to other characters ("Bob is Ada's Parent"), with optional from/until dates and a note. Each tie is kept once, in one character's note (`relationships:` with `to: "[[Bob]]"`, `type`, `from`, `until`, `note`), and shown from the other side by its inverse (Ada is Bob's Child). The *Relationships* tab draws them as a map: family ties as a family tree, older generations above, other ties as dashed lines; cards are coloured by category (for example a family name) and can be dragged; *Show year* fades characters not alive then (from *Born*/*Died* fields) and ties not yet begun or already ended. Obsidian's graph does not draw links nested in a list of maps, so these ties show in Quire, not in Obsidian's graph.
- **Field order:** drag a field (or use its arrows) to reorder it; every entry of that kind takes the same order for the fields it has.
- **Export plan (DOCX):** the outline and the story bible as a Word document.
- **Undo / Redo:** buttons next to *Plan*, or ⌘Z / ⇧⌘Z outside text fields. Every plan change can be stepped back, including adding a structure or building from the chapters; a burst of typing is one step. The history starts afresh when the plan is reloaded from disk. Undoing *Start a chapter* unlinks the card but keeps the chapter.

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
| `src/plan.ts` | Plan types and editing: cards, beats, plotlines, renames, filters, building from the manuscript |
| `src/planfs.ts` | Planning notes on disk (book folder and series bible) |
| `src/structures.ts` | Story and argument structures, bible entry templates |
| `src/PlanView.tsx`, `src/Bible.tsx` | Timeline, outline, scene and beat dialogs; characters, places and notes |
| `src/relations.ts`, `src/RelationMap.tsx` | Character relationships and the relationship map |
| `src/history.ts` | Undo and redo for the plan |
| `src/docx.ts` | Word export of the manuscript and the plan |
| `src-tauri/` | The Mac app shell and its print window |

Imported and restored content always passes through the editor schema, which drops scripts and unknown markup. Print frames run sandboxed without access to the app's storage.

## Not included

Adding new images to the text from Quire (images already in the book work; bible entries can take a new image), custom fonts (system fonts are used), a contents field in DOCX, real-time collaboration. Sync is whatever syncs your folder (Obsidian Sync, iCloud, git).

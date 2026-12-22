# Quire

A book planning, writing and formatting app for the Mac and the web. Plan the story on a plot grid, boards and a story bible, write chapters beside your notes and story elements, track goals, keep versions, pick a theme, preview the ebook and the print layout, and export EPUB, DOCX or a print-ready PDF. No AI.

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
                                 start and end (when it happens), section (the chapter it is
                                 written in); the text is its description
  Planning/Characters/Ada.md     category, image, tags and custom fields; the text is the description
  Planning/Places/…, Planning/Objects/…, Planning/Organizations/…, Planning/Plants/…, Planning/Notes/…
  Planning/Boards/Plot.md        a board: cards (text, links, images, links to chapters or elements) and arrows
  Planning/Progress.md           words in the book at the end of each day you wrote
  Planning/Stash.md              passages cut from the book, kept for later
  Planning/To-do.md              tasks, as Obsidian tasks (`- [ ] Fix the opening 📅 2027-01-10`)
  Planning/Versions/….json       saved versions of the manuscript
  images/…
Coast Series Bible/Characters/…  shared by every book whose index note has `series: Coast`
```

A section note has frontmatter (`type`, `subtitle`, `words`, `chapter`, `goal`, `notes`, …), then `# Title`, an optional italic subtitle line, and Markdown text. Images (`![…](../../images/x.png)`) and footnotes (`[^1]` / `[^1]: …`) are supported. A comment on a passage is written as Obsidian shows it, a highlight followed by a hidden comment: `==the passage==%%the comment%%`; comments never reach the printed book, EPUB or Word file.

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

The screen has three panes. On the left, the **navigator**: the manuscript (drag sections to reorder them), the plan views, boards and story elements. In the middle, the chapter you are writing on a page, with tabs for the sections you have open, or the plan view you picked. On the right, a **panel** (◧ to hide it): *Preview* (print or ebook), *Elements* (the characters, places and so on named in this section), *Notes*, *Goals*, *History* and *Format*. *Aa* sets light or dark, the accent colour and the writing font. Drag the edge of the navigator or the panel to resize it (double-click the edge to reset); the widths are kept on this device. On a narrower window the panel slides over the page, and on a phone-sized one the navigator opens with ☰.

- **Scenes and subchapters:** a *Scene* continues its chapter after a scene break; a *Subchapter* continues it under a smaller heading. Neither starts a page or appears in the contents.
- **Story elements in the text:** names and aliases (*Also known as*) of characters, places, objects and organisations are underlined as you write; click one to see its card. Typing the start of a name offers to complete it (Tab). Each element lists the sections that mention it.
- **Notes:** each section has its own notes (kept in its frontmatter). Select a passage and press 💬 to comment on it, or ⤓ to cut it to the *Stash*, from where it can be put back at the cursor.
- **Goals:** a word goal and deadline for the book (with the words a day needed to finish on time), a goal for each section, and a chart of the words written on each of the last 14 days.
- **History:** a version of the manuscript is kept each day you open the book, and whenever you save one by name. Pick a version to see what changed in the open section, paragraph by paragraph, and restore it if you want it back.
- **To-do:** tasks with due dates, under *Plan*.

- **Library:** create a book, restore a `.quire.json` backup, or delete a book.
- **Sections:** front matter (title page, copyright, dedication, epigraph, contents, foreword, preface), body (prologue, chapters, epilogue) and back matter. The title page and contents are generated.
- **Import DOCX:** splits at Heading 1. "Chapter 3: The Storm" becomes a chapter titled "The Storm"; "Prologue", "About the Author" and similar become their section type; paragraphs of `***` or `#` become scene breaks.
- **Formatting:** three presets (Classic, Modern, Elegant) plus fonts, size, spacing, chapter labels, heading case, drop caps, scene-break ornament and trim size (5×8 to 6×9 in).
- **Export EPUB:** an EPUB 3 package with a navigation document.
- **Print / PDF:** paginates with [Paged.js](https://pagedjs.org) and opens the print dialog; choose *Save as PDF*. The Mac app opens a print window first, because its web view ignores `window.print()`. Pages have mirrored margins, running heads (author left, chapter right), chapters starting on right-hand pages, and page numbers counted from the title page.
- **Export DOCX:** the manuscript as a Word document, with headings, footnotes and images (PNG, JPEG, GIF).
- **Export folder:** the book folder as a zip. **Import book** in the library takes such a zip (or a Quire 0.1 `.json` backup).

## Planning

The *Plan* group in the navigator holds the book's plan. Planning notes follow the same rules as sections: written only when changed in Quire, frontmatter edited in place, outside edits picked up, clashes kept as conflict copies. Cards refer to beats, plotlines, characters and places by name, so the notes read naturally in Obsidian (`characters: ["[[Ada]]"]`); renaming in Quire renames the note and updates the cards that use it. Manuscript notes are never changed by planning.

- **Timeline:** a column per beat (grouped into acts) and a row per plotline, with scene cards in the cells. Drag cards between cells, or set beat and plotline in the card. Filter by character, place or tag (other cards fade), hide plotlines, swap rows and columns, change the card size. Cards whose beat or plotline no longer exists are listed under the grid.
- **Structures:** start from the book's own chapters (one beat and linked card per chapter; parts become acts) or from a template: three-act, hero's journey, fifteen-beat sheet, story circle, seven-point, Freytag, mystery, kishōtenketsu, the 27-chapter method, romancing the beat, and for nonfiction big-idea, how-to framework, memoir, narrative history, biography, book proposal, self-help and thesis. A template can add its beats to the plot grid, a chapter for each beat (with the beat's guidance in the chapter's notes), or both: *Chapters from a template…* in the manuscript's + menu.
- **Boards:** free-form canvases of cards and arrows. Cards hold text, a link, an image, or a chapter, element or scene (double-click to open it). A plot board starts with your beats in order; an elements board with your story elements by kind.
- **Plants:** setups that a later scene calls back to, kept as story elements in `Planning/Plants/`. Add them to a scene under *Plants* (or create one there); the first scene in story order plants it (🌱 on its card), later scenes call back to it (↩). A plant's page lists where it is planted and each callback, and warns when nothing calls back yet; the plot grid can be filtered by plant.
- **Scene dates:** each scene can have a *Begins* and *Ends* date, a year (`1890`) or a full date (`1890-03-12`), shown on its card, in the outline and in the plan export.
- **Outline:** the cards in reading order under their acts and beats, with the chapter each is written in and its word count. *Start a chapter* creates a chapter from a card (its description becomes the first draft) and links them.
- **Characters, places, objects, organisations, notes:** searchable, grouped by category, with an image, tags, custom fields (from templates such as goal-motivation-conflict or a real person's details, or your own) and the scenes they appear in. A book with a *Series* (in Book details) also shows its series bible; the library groups books by series.
- **Relationships:** on a character, add ties to other characters ("Bob is Ada's Parent"), with optional from/until dates and a note. Each tie is kept once, in one character's note (`relationships:` with `to: "[[Bob]]"`, `type`, `from`, `until`, `note`), and shown from the other side by its inverse (Ada is Bob's Child). The *Relationships* tab draws them as a map: family ties as a family tree, older generations above, other ties as dashed lines; cards are coloured by category (for example a family name) and can be dragged; *Show year* fades characters not alive then (from *Born*/*Died* fields) and ties not yet begun or already ended. Obsidian's graph does not draw links nested in a list of maps, so these ties show in Quire, not in Obsidian's graph.
- **Fields:** a field added to one entry is added (empty) to every entry of that kind, and new entries start with them; *Give all … the same fields* fills in fields some entries lack. Drag a field (or use its arrows) to reorder it; every entry of that kind takes the same order. Removing a field removes it from that entry only.
- **Life:** each character has *Born* and *Died* (a year or a date), or *Still alive*, which writes `Died: present`. The relationship map shows the span, and *Show year* uses it.
- **Long family lines:** relationship types reach back to a 5th great-grandparent and a 2nd great-aunt or uncle, so a family tree can span as many generations as the book needs; ties that skip generations are drawn as curves past the rows between. Years are read from dates as written ("12 March 1890", "c. 1890").
- **Export plan (DOCX):** the outline and the story bible as a Word document.
- **Undo / Redo:** buttons in the top bar while a plan view is open, or ⌘Z / ⇧⌘Z outside text fields. Every plan change can be stepped back, including adding a structure or building from the chapters; a burst of typing is one step. The history starts afresh when the plan is reloaded from disk. Undoing *Start a chapter* unlinks the card but keeps the chapter.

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
| `src/BookEditor.tsx`, `src/Sidebar.tsx` | The three-pane workspace and the navigator |
| `src/ChapterEditor.tsx`, `src/mentions.ts`, `src/ElementPanel.tsx` | The editor; story elements named in the text |
| `src/BoardView.tsx` | Boards |
| `src/WritingPanels.tsx`, `src/comments.ts`, `src/versions.ts` | Notes, comments, stash, goals, history, to-do |
| `src/TemplateDialog.tsx` | Starting from a template |
| `src/appearance.ts` | Light and dark, accent colour, writing font |
| `src/docx.ts` | Word export of the manuscript and the plan |
| `src-tauri/` | The Mac app shell and its print window |

Imported and restored content always passes through the editor schema, which drops scripts and unknown markup. Print frames run sandboxed without access to the app's storage.

## Not included

Adding new images to the text from Quire (images already in the book work; bible entries can take a new image), custom fonts (system fonts are used), a contents field in DOCX, real-time collaboration. Sync is whatever syncs your folder (Obsidian Sync, iCloud, git).

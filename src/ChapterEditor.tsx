import Image from '@tiptap/extension-image';
import type { Node as PMNode } from '@tiptap/pm/model';
import { Plugin, PluginKey } from '@tiptap/pm/state';
import { Decoration, DecorationSet } from '@tiptap/pm/view';
import { EditorContent, Extension, useEditor, type Editor } from '@tiptap/react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { extensions } from './content';
import { addComment } from './comments';
import type { Matcher } from './mentions';
import type { Entity } from './plan';

interface Props {
  html: string;
  /** Loads an image by its path in the book folder. */
  imageUrl: (path: string) => Promise<string | null>;
  onChange: (html: string) => void;
  /** Story elements to recognise in the text; a click on one calls onMention. */
  matcher?: Matcher;
  onMention?: (path: string) => void;
  /** The live editor, for the side panel's comments and stash. */
  onEditor?: (editor: Editor | null) => void;
  /** A comment was added on the selection. */
  onComment?: () => void;
  /** The selected passage, cut out to keep in the stash. */
  onStash?: (text: string) => void;
}

const mentionKey = new PluginKey<DecorationSet>('story-mentions');

/** Story element names as highlighted spans: decorations only, so the text itself is unchanged. */
function mentionDecorations(doc: PMNode, matcher: Matcher | undefined): DecorationSet {
  if (!matcher) return DecorationSet.empty;
  const decos: Decoration[] = [];
  doc.descendants((node, pos) => {
    if (!node.isText || !node.text) return;
    for (const m of matcher.find(node.text)) {
      decos.push(Decoration.inline(pos + m.from, pos + m.to, { class: 'mention', 'data-entity': m.path }));
    }
  });
  return DecorationSet.create(doc, decos);
}

function mentionExtension(matcher: () => Matcher | undefined) {
  return Extension.create({
    name: 'storyMentions',
    addProseMirrorPlugins() {
      return [
        new Plugin<DecorationSet>({
          key: mentionKey,
          state: {
            init: (_c, state) => mentionDecorations(state.doc, matcher()),
            apply: (tr, old, _o, state) => (tr.docChanged || tr.getMeta(mentionKey) ? mentionDecorations(state.doc, matcher()) : old),
          },
          props: { decorations: (state) => mentionKey.getState(state) },
        }),
      ];
    },
  });
}

/**
 * The editor schema, with images shown from the book folder. The stored `src` stays the
 * image's path in the book; only what is displayed changes.
 */
function editorExtensions(imageUrl: Props['imageUrl'], matcher: () => Matcher | undefined) {
  const BookImage = Image.extend({
    addNodeView() {
      return ({ node }) => {
        const dom = document.createElement('img');
        const src = String(node.attrs.src ?? '');
        dom.alt = node.attrs.alt ?? '';
        dom.className = 'book-image';
        dom.title = src;
        if (/^[a-z][a-z0-9+.-]*:/i.test(src)) dom.src = src;
        else imageUrl(src).then((url) => (url ? (dom.src = url) : dom.classList.add('missing')));
        return { dom };
      };
    },
  }).configure({ inline: false });
  return [...extensions.map((e) => (e.name === 'image' ? BookImage : e)), mentionExtension(matcher)];
}

/** The word being typed just before the cursor, if any. */
function typedWord(editor: Editor): { word: string; from: number } | null {
  const { from, empty } = editor.state.selection;
  if (!empty) return null;
  const before = editor.state.doc.textBetween(Math.max(0, from - 40), from, '\n', '\n');
  const m = /[\p{L}][\p{L}'’-]*$/u.exec(before);
  return m ? { word: m[0], from: from - m[0].length } : null;
}

/** Rich-text editor for one section. Mount with `key={chapter.id}` so switching sections reloads content. */
export function ChapterEditor({ html, imageUrl, onChange, matcher, onMention, onEditor, onComment, onStash }: Props) {
  const matcherRef = useRef(matcher);
  matcherRef.current = matcher;
  const mentionRef = useRef(onMention);
  mentionRef.current = onMention;
  const [suggest, setSuggest] = useState<{ from: number; to: number; items: { text: string; entity: Entity }[]; at: number; left: number; top: number } | null>(null);
  const suggestRef = useRef(suggest);
  suggestRef.current = suggest;
  const box = useRef<HTMLDivElement>(null);

  const exts = useMemo(() => editorExtensions(imageUrl, () => matcherRef.current), []); // eslint-disable-line react-hooks/exhaustive-deps
  const accept = (ed: Editor, i: number) => {
    const s = suggestRef.current;
    if (!s) return;
    ed.chain().focus().insertContentAt({ from: s.from, to: s.to }, s.items[i].text).run();
    setSuggest(null);
  };
  const editor = useEditor({
    extensions: exts,
    content: html,
    shouldRerenderOnTransaction: true,
    onUpdate: ({ editor }) => onChange(editor.getHTML()),
    onTransaction: ({ editor, transaction }) => {
      if (!transaction.docChanged && !transaction.selectionSet) return;
      const w = transaction.docChanged ? typedWord(editor) : null;
      const items = w && matcherRef.current ? matcherRef.current.complete(w.word) : [];
      if (!w || !items.length) return setSuggest(null);
      const c = editor.view.coordsAtPos(w.from);
      const r = box.current?.getBoundingClientRect();
      setSuggest({ from: w.from, to: editor.state.selection.from, items, at: 0, left: c.left - (r?.left ?? 0), top: c.bottom - (r?.top ?? 0) + 4 });
    },
    editorProps: {
      handleClick: (_view, _pos, event) => {
        const el = (event.target as HTMLElement).closest?.('.mention');
        const path = el?.getAttribute('data-entity');
        if (path && mentionRef.current) mentionRef.current(path);
        return false;
      },
      handleKeyDown: (_view, event) => {
        const s = suggestRef.current;
        if (!s) return false;
        if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
          const n = s.items.length;
          setSuggest({ ...s, at: (s.at + (event.key === 'ArrowDown' ? 1 : n - 1)) % n });
          return true;
        }
        if (event.key === 'Tab') {
          if (editorRef.current) accept(editorRef.current, s.at);
          return true;
        }
        if (event.key === 'Enter') setSuggest(null); // Enter keeps its usual meaning while writing
        if (event.key === 'Escape') {
          setSuggest(null);
          return true;
        }
        return false;
      },
    },
  });

  const editorRef = useRef<Editor | null>(null);
  editorRef.current = editor;
  useEffect(() => {
    onEditor?.(editor);
    return () => onEditor?.(null);
  }, [editor]); // eslint-disable-line react-hooks/exhaustive-deps

  // New or renamed elements: recolour the text.
  useEffect(() => {
    if (editor && !editor.isDestroyed) editor.view.dispatch(editor.state.tr.setMeta(mentionKey, true));
  }, [editor, matcher]);

  if (!editor) return null;
  return (
    <div className="editor" ref={box}>
      <Toolbar editor={editor} onComment={onComment && (() => addComment(editor) && onComment())}
        onStash={onStash && (() => {
          const { from, to, empty } = editor.state.selection;
          if (empty) return;
          const text = editor.state.doc.textBetween(from, to, '\n\n');
          editor.chain().focus().deleteSelection().run();
          onStash(text);
        })} />
      <EditorContent editor={editor} className="editor-body" />
      {suggest && (
        <ul className="suggest" role="listbox" aria-label="Story elements" style={{ left: suggest.left, top: suggest.top }}>
          {suggest.items.map((it, i) => (
            <li key={it.text} role="option" aria-selected={i === suggest.at} className={i === suggest.at ? 'on' : ''}
              onMouseDown={(e) => { e.preventDefault(); accept(editor, i); }}>
              <strong>{it.text}</strong>
              <span>{it.entity.name !== it.text ? `${it.entity.name} · ` : ''}{it.entity.kind}</span>
            </li>
          ))}
          <li className="suggest-hint" aria-hidden>Tab to insert · Esc to dismiss</li>
        </ul>
      )}
    </div>
  );
}

function Toolbar({ editor, onComment, onStash }: { editor: Editor; onComment?: () => void; onStash?: () => void }) {
  const c = () => editor.chain().focus();
  const btn = (label: string, title: string, active: boolean, run: () => void) => (
    <button type="button" title={title} aria-label={title} aria-pressed={active} className={active ? 'on' : ''} onClick={run}>
      {label}
    </button>
  );
  return (
    <div className="toolbar" role="toolbar" aria-label="Formatting">
      {btn('B', 'Bold', editor.isActive('bold'), () => c().toggleBold().run())}
      {btn('I', 'Italic', editor.isActive('italic'), () => c().toggleItalic().run())}
      {btn('U', 'Underline', editor.isActive('underline'), () => c().toggleUnderline().run())}
      <span className="sep" />
      {btn('H2', 'Heading', editor.isActive('heading', { level: 2 }), () => c().toggleHeading({ level: 2 }).run())}
      {btn('H3', 'Subheading', editor.isActive('heading', { level: 3 }), () => c().toggleHeading({ level: 3 }).run())}
      {btn('❝', 'Block quote', editor.isActive('blockquote'), () => c().toggleBlockquote().run())}
      {btn('•', 'Bulleted list', editor.isActive('bulletList'), () => c().toggleBulletList().run())}
      {btn('1.', 'Numbered list', editor.isActive('orderedList'), () => c().toggleOrderedList().run())}
      {btn('✻', 'Scene break', false, () => c().setHorizontalRule().run())}
      <span className="sep" />
      {btn('⇤', 'Align left', editor.isActive({ textAlign: 'left' }), () => c().setTextAlign('left').run())}
      {btn('⇔', 'Align centre', editor.isActive({ textAlign: 'center' }), () => c().setTextAlign('center').run())}
      {btn('⇥', 'Align right', editor.isActive({ textAlign: 'right' }), () => c().setTextAlign('right').run())}
      <span className="sep" />
      {btn('↶', 'Undo', false, () => c().undo().run())}
      {btn('↷', 'Redo', false, () => c().redo().run())}
      {(onComment || onStash) && <span className="sep" />}
      {onComment && (
        <button type="button" title="Comment on the selected passage" aria-label="Comment" disabled={editor.state.selection.empty} onClick={onComment}>💬</button>
      )}
      {onStash && (
        <button type="button" title="Cut the selected passage to the stash, to keep for later" aria-label="Move to stash" disabled={editor.state.selection.empty} onClick={onStash}>⤓</button>
      )}
    </div>
  );
}

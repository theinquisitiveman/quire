import Image from '@tiptap/extension-image';
import { EditorContent, useEditor, type Editor } from '@tiptap/react';
import { useMemo } from 'react';
import { extensions } from './content';

interface Props {
  html: string;
  /** Loads an image by its path in the book folder. */
  imageUrl: (path: string) => Promise<string | null>;
  onChange: (html: string) => void;
}

/**
 * The editor schema, with images shown from the book folder. The stored `src` stays the
 * image's path in the book; only what is displayed changes.
 */
function editorExtensions(imageUrl: Props['imageUrl']) {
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
  return extensions.map((e) => (e.name === 'image' ? BookImage : e));
}

/** Rich-text editor for one section. Mount with `key={chapter.id}` so switching sections reloads content. */
export function ChapterEditor({ html, imageUrl, onChange }: Props) {
  const exts = useMemo(() => editorExtensions(imageUrl), []); // eslint-disable-line react-hooks/exhaustive-deps
  const editor = useEditor({
    extensions: exts,
    content: html,
    shouldRerenderOnTransaction: true,
    onUpdate: ({ editor }) => onChange(editor.getHTML()),
  });
  if (!editor) return null;
  return (
    <div className="editor">
      <Toolbar editor={editor} />
      <EditorContent editor={editor} className="editor-body" />
    </div>
  );
}

function Toolbar({ editor }: { editor: Editor }) {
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
    </div>
  );
}

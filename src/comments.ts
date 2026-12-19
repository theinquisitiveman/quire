import type { Editor } from '@tiptap/react';

/** A comment in the open section: the passage it is on and its text. */
export interface CommentRange {
  from: number;
  to: number;
  note: string;
  text: string;
}

/** Comments in the editor, in reading order; a passage split by bold or italic counts once. */
export function listComments(editor: Editor): CommentRange[] {
  const out: CommentRange[] = [];
  editor.state.doc.descendants((node, pos) => {
    if (!node.isText) return;
    const mark = node.marks.find((m) => m.type.name === 'comment');
    if (!mark) return;
    const last = out.at(-1);
    if (last && last.to === pos && last.note === mark.attrs.note) {
      last.to = pos + node.nodeSize;
      last.text += node.text;
    } else out.push({ from: pos, to: pos + node.nodeSize, note: String(mark.attrs.note ?? ''), text: node.text ?? '' });
  });
  return out;
}

export function addComment(editor: Editor): boolean {
  const { from, to, empty } = editor.state.selection;
  if (empty) return false;
  const type = editor.schema.marks.comment;
  editor.view.dispatch(editor.state.tr.addMark(from, to, type.create({ note: '' })));
  return true;
}

export function setCommentNote(editor: Editor, c: CommentRange, note: string) {
  const type = editor.schema.marks.comment;
  editor.view.dispatch(editor.state.tr.removeMark(c.from, c.to, type).addMark(c.from, c.to, type.create({ note })));
}

export function resolveComment(editor: Editor, c: CommentRange) {
  editor.view.dispatch(editor.state.tr.removeMark(c.from, c.to, editor.schema.marks.comment));
}

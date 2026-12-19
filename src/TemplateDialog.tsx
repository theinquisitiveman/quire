import { useState } from 'react';
import { STRUCTURES, type Structure } from './structures';
import { Modal } from './ui';

/**
 * Start from a template: its beats go into the plot grid, and a chapter can be made for each
 * beat, with the beat's guidance in the chapter's notes so it sits beside the text as you write.
 */
export function TemplateDialog({ initial, hasBeats, onApply, onClose }: {
  initial: Structure | null;
  hasBeats: boolean;
  onApply: (s: Structure, opts: { beats: boolean; chapters: boolean }) => void;
  onClose: () => void;
}) {
  const [picked, setPicked] = useState<Structure | null>(initial);
  const [beats, setBeats] = useState(true);
  const [chapters, setChapters] = useState(!initial);
  return (
    <Modal title={picked ? picked.name : 'Start from a template'} onClose={onClose} wide={!picked}>
      {!picked ? (
        (['Fiction', 'Nonfiction'] as const).map((k) => (
          <section key={k}>
            <h3>{k}</h3>
            <ul className="structure-list">
              {STRUCTURES.filter((s) => s.kind === k).map((s) => (
                <li key={s.name}><button onClick={() => setPicked(s)}><strong>{s.name}</strong><span>{s.beats.length} beats</span></button></li>
              ))}
            </ul>
          </section>
        ))
      ) : (
        <form className="template-form" onSubmit={(e) => { e.preventDefault(); onApply(picked, { beats, chapters }); }}>
          <ol className="template-beats">
            {picked.beats.map((b, i) => <li key={i}><strong>{b.name}</strong> <span className="hint">{b.note}</span></li>)}
          </ol>
          <label className="check"><input type="checkbox" checked={beats} onChange={(e) => setBeats(e.target.checked)} />
            Add these beats to the plot grid{hasBeats ? ', after the ones there' : ''}</label>
          <label className="check"><input type="checkbox" checked={chapters} onChange={(e) => setChapters(e.target.checked)} />
            Add a chapter for each beat to the manuscript, with its guidance in the chapter’s notes</label>
          <div className="picker-actions">
            {!initial && <button type="button" onClick={() => setPicked(null)}>← Templates</button>}
            <button type="submit" className="primary" disabled={!beats && !chapters}>Use template</button>
          </div>
        </form>
      )}
    </Modal>
  );
}

import { FONTS, THEME_PRESETS, TRIMS, type Theme } from './themes';

export function ThemePanel({ theme, onChange }: { theme: Theme; onChange: (t: Theme) => void }) {
  const set = <K extends keyof Theme>(key: K, value: Theme[K]) => onChange({ ...theme, [key]: value, preset: 'custom' });
  const fontOptions = Object.entries(FONTS).map(([k, f]) => <option key={k} value={k}>{f.label}</option>);

  return (
    <div className="theme-panel">
      <fieldset>
        <legend>Theme</legend>
        <div className="presets">
          {Object.entries(THEME_PRESETS).map(([key, preset]) => (
            <button key={key} className={theme.preset === key ? 'on' : ''} onClick={() => onChange({ ...preset })}>
              {key.charAt(0).toUpperCase() + key.slice(1)}
            </button>
          ))}
        </div>
      </fieldset>

      <fieldset>
        <legend>Type</legend>
        <label>Body font<select value={theme.bodyFont} onChange={(e) => set('bodyFont', e.target.value as Theme['bodyFont'])}>{fontOptions}</select></label>
        <label>Heading font<select value={theme.headingFont} onChange={(e) => set('headingFont', e.target.value as Theme['headingFont'])}>{fontOptions}</select></label>
        <label>Print size (pt)
          <input type="number" min={8} max={16} step={0.5} value={theme.fontSizePt}
            onChange={(e) => { const v = Number(e.target.value); if (v >= 8 && v <= 16) set('fontSizePt', v); }} />
        </label>
        <label>Line spacing
          <input type="number" min={1} max={2.5} step={0.05} value={theme.lineHeight}
            onChange={(e) => { const v = Number(e.target.value); if (v >= 1 && v <= 2.5) set('lineHeight', v); }} />
        </label>
        <label className="check"><input type="checkbox" checked={theme.justify} onChange={(e) => set('justify', e.target.checked)} />Justify text</label>
      </fieldset>

      <fieldset>
        <legend>Chapters</legend>
        <label>Number style
          <select value={theme.chapterLabel} onChange={(e) => set('chapterLabel', e.target.value as Theme['chapterLabel'])}>
            <option value="word">Chapter One</option>
            <option value="number">Chapter 1</option>
            <option value="none">No label</option>
          </select>
        </label>
        <label>Heading alignment
          <select value={theme.headingAlign} onChange={(e) => set('headingAlign', e.target.value as Theme['headingAlign'])}>
            <option value="center">Centred</option>
            <option value="left">Left</option>
          </select>
        </label>
        <label>Heading case
          <select value={theme.headingCase} onChange={(e) => set('headingCase', e.target.value as Theme['headingCase'])}>
            <option value="normal">As typed</option>
            <option value="upper">Capitals</option>
            <option value="smallcaps">Small capitals</option>
          </select>
        </label>
        <label className="check"><input type="checkbox" checked={theme.dropCap} onChange={(e) => set('dropCap', e.target.checked)} />Drop cap</label>
        <label>Scene break
          <input type="text" maxLength={20} value={theme.sceneBreak} placeholder="Blank line" onChange={(e) => set('sceneBreak', e.target.value)} />
        </label>
      </fieldset>

      <fieldset>
        <legend>Print</legend>
        <label>Trim size
          <select value={theme.trim} onChange={(e) => set('trim', e.target.value as Theme['trim'])}>
            {Object.entries(TRIMS).map(([k, t]) => <option key={k} value={k}>{t.label}</option>)}
          </select>
        </label>
      </fieldset>
    </div>
  );
}

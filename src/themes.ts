/**
 * A theme is the single source of layout rules. `themeCss` turns it into the
 * stylesheet shared by the ebook (EPUB and its preview) and the print layout.
 */

export const FONTS = {
  georgia: { label: 'Georgia', stack: 'Georgia, "Times New Roman", serif' },
  palatino: { label: 'Palatino', stack: '"Palatino Linotype", Palatino, "Book Antiqua", serif' },
  baskerville: { label: 'Baskerville', stack: 'Baskerville, "Baskerville Old Face", "Libre Baskerville", serif' },
  garamond: { label: 'Garamond', stack: '"EB Garamond", Garamond, "Apple Garamond", serif' },
  helvetica: { label: 'Helvetica', stack: '"Helvetica Neue", Helvetica, Arial, sans-serif' },
  avenir: { label: 'Avenir', stack: '"Avenir Next", Avenir, "Segoe UI", sans-serif' },
} as const;
export type FontKey = keyof typeof FONTS;

/** Trim sizes in inches, width × height, as accepted by KDP and IngramSpark. */
export const TRIMS = {
  '5x8': { label: '5 × 8 in', w: 5, h: 8 },
  '5.25x8': { label: '5.25 × 8 in', w: 5.25, h: 8 },
  '5.5x8.5': { label: '5.5 × 8.5 in', w: 5.5, h: 8.5 },
  '6x9': { label: '6 × 9 in', w: 6, h: 9 },
} as const;
export type TrimKey = keyof typeof TRIMS;

export interface Theme {
  preset: string;
  bodyFont: FontKey;
  headingFont: FontKey;
  fontSizePt: number;
  lineHeight: number;
  trim: TrimKey;
  headingAlign: 'center' | 'left';
  headingCase: 'normal' | 'upper' | 'smallcaps';
  chapterLabel: 'word' | 'number' | 'none';
  dropCap: boolean;
  /** Text drawn for a scene break; empty means a blank line. */
  sceneBreak: string;
  justify: boolean;
}

export const THEME_PRESETS: Record<'classic' | 'modern' | 'elegant', Theme> = {
  classic: {
    preset: 'classic', bodyFont: 'georgia', headingFont: 'georgia', fontSizePt: 11, lineHeight: 1.4,
    trim: '5x8', headingAlign: 'center', headingCase: 'normal', chapterLabel: 'word',
    dropCap: true, sceneBreak: '* * *', justify: true,
  },
  modern: {
    preset: 'modern', bodyFont: 'palatino', headingFont: 'avenir', fontSizePt: 10.5, lineHeight: 1.45,
    trim: '5.5x8.5', headingAlign: 'left', headingCase: 'upper', chapterLabel: 'number',
    dropCap: false, sceneBreak: '', justify: true,
  },
  elegant: {
    preset: 'elegant', bodyFont: 'baskerville', headingFont: 'baskerville', fontSizePt: 11.5, lineHeight: 1.4,
    trim: '6x9', headingAlign: 'center', headingCase: 'smallcaps', chapterLabel: 'word',
    dropCap: true, sceneBreak: '❦', justify: true,
  },
};

export function cssString(s: string): string {
  return `"${s.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\n/g, ' ')}"`;
}

export function themeCss(t: Theme, target: 'ebook' | 'print'): string {
  const print = target === 'print';
  const headingCase =
    t.headingCase === 'upper' ? 'text-transform: uppercase; letter-spacing: 0.08em;'
    : t.headingCase === 'smallcaps' ? 'font-variant: small-caps; letter-spacing: 0.05em;'
    : '';
  return `
body { font-family: ${FONTS[t.bodyFont].stack}; line-height: ${t.lineHeight}; ${print ? `font-size: ${t.fontSizePt}pt;` : 'margin: 0 5%;'} }
h1, h2, h3, h4, .ch-label, .tp-title, .tp-subtitle { font-family: ${FONTS[t.headingFont].stack}; font-weight: normal; }
p { margin: 0; text-align: ${t.justify ? 'justify' : 'left'}; ${print ? 'orphans: 2; widows: 2; hyphens: auto;' : ''} }
.ch-body p + p { text-indent: 1.5em; }
.ch-body p.subhead { text-indent: 0; text-align: left; margin: 1.1em 0 0.35em; ${print ? 'break-after: avoid;' : ''} }
.ch-body > p.subhead:first-child { margin-top: 0; }
.ch-body p.subhead + p { text-indent: 0; }
.ch-body h2, .ch-body h3, .ch-body h4 { margin: 1.2em 0 0.6em; line-height: 1.2; }
.ch-body h2 { font-size: 1.3em; } .ch-body h3 { font-size: 1.15em; } .ch-body h4 { font-size: 1em; font-style: italic; }
.ch-body blockquote { margin: 1em 1.5em; }
.ch-body ul, .ch-body ol { margin: 0.8em 0; padding-left: 1.5em; }
.ch-body hr { border: 0; margin: 1.2em 0; height: 1.2em; text-align: center; overflow: visible; }
.ch-body hr::after { content: ${cssString(t.sceneBreak || ' ')}; letter-spacing: 0.3em; }

.ch-head { text-align: ${t.headingAlign}; margin: ${print ? '1.2in 0 2.5em' : '3em 0 2em'}; }
.ch-label { text-align: inherit; margin: 0 0 0.6em; font-size: 0.85em; text-transform: uppercase; letter-spacing: 0.18em; }
.ch-title { margin: 0; font-size: 1.8em; line-height: 1.2; ${headingCase} }
.ch-subtitle { margin: 0.8em 0 0; font-style: italic; font-size: 1.05em; text-align: inherit; }
.ch-part .ch-head { margin-top: ${print ? '2.2in' : '30%'}; }
.ch-part .ch-title { font-size: 2.1em; }
.ch-subchapter .ch-head { margin: 2em 0 1em; }
.ch-subchapter .ch-title { font-size: 1.3em; }
.ch-scene > .ch-body::before { content: ${cssString(t.sceneBreak || '* * *')}; display: block; text-align: center; letter-spacing: 0.3em; margin: 1.2em 0; }
.ch-body img { display: block; max-width: 100%; max-height: ${print ? '3.4in' : '80vh'}; margin: 1em auto; ${print ? 'break-inside: avoid;' : ''} }
.ch-body img + p > em:only-child, .ch-body p:has(> img) + p > em:only-child { display: block; text-align: center; font-size: 0.85em; }
sup.fn-ref { font-size: 0.7em; line-height: 0; }
sup.fn-ref a, .fn-back { color: inherit; text-decoration: none; }
.notes { margin-top: 2em; padding-top: 0.6em; border-top: 0.5pt solid currentColor; font-size: 0.82em; }
.notes ol { margin: 0; padding-left: 1.4em; }
.notes p { text-indent: 0 !important; text-align: left; margin: 0 0 0.4em; }
.toc .toc-part { margin-top: 0.9em; font-weight: bold; }
.running { display: none; }
${t.dropCap ? `.ch-chapter .ch-body > p:first-child:not(.subhead)::first-letter { float: left; font-size: 3.4em; line-height: 0.85; padding: 0.04em 0.08em 0 0; font-family: ${FONTS[t.headingFont].stack}; }
.ch-chapter .ch-body > p:first-child:not(.subhead) + * { clear: left; }` : ''}

.ch-dedication .ch-body, .ch-epigraph .ch-body { margin-top: ${print ? '2in' : '30%'}; font-style: italic; }
.ch-dedication p, .ch-epigraph p { text-align: center; text-indent: 0 !important; }
.ch-copyright .ch-body { ${print ? 'margin-top: 3.5in;' : 'margin-top: 3em;'} font-size: 0.8em; }
.ch-copyright p { text-align: left; text-indent: 0 !important; margin-bottom: 0.7em; }

.title-page { text-align: center; }
.tp-title { margin: ${print ? '1.6in' : '30%'} 0 0.3em; font-size: 2.4em; line-height: 1.15; ${headingCase} }
.tp-subtitle { margin: 0 0 2em; font-size: 1.2em; font-style: italic; }
.tp-author { margin: 2em 0 0; font-size: 1.2em; text-align: center; letter-spacing: 0.05em; }
.tp-publisher { margin: ${print ? '2.2in' : '4em'} 0 0; font-size: 0.85em; text-align: center; letter-spacing: 0.1em; text-transform: uppercase; }

.toc ol { list-style: none; padding: 0; margin: 0; }
.toc li { margin: 0.45em 0; }
.toc a { color: inherit; text-decoration: none; }
${print ? '.toc a::after { content: target-counter(attr(href), page); float: right; }' : ''}
`;
}

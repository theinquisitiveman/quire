import { useMemo, useRef, useState } from 'react';
import { PLOTLINE_COLORS, type Plan } from './plan';
import { activeIn, aliveIn, lifespan, relationMap, type MapEdge } from './relations';

const W = 150, H = 46, COL = 190, ROW = 140, PAD = 30;

/**
 * Characters as a map of their relationships: a family tree where there are family ties
 * (older generations above), other ties as dashed curves. Drag a character to make room;
 * choose a year to see who was alive and which ties held then.
 */
export function RelationMap({ plan, onOpen }: { plan: Plan; onOpen: (path: string) => void }) {
  const layout = useMemo(() => relationMap(plan), [plan]);
  const [moved, setMoved] = useState<Record<string, { x: number; y: number }>>({});
  const [yearText, setYearText] = useState('');
  const [hover, setHover] = useState<string | null>(null);
  const drag = useRef<{ path: string; dx: number; dy: number; moved: boolean } | null>(null);
  const svg = useRef<SVGSVGElement>(null);
  const year = /^-?\d+$/.test(yearText.trim()) ? Number(yearText.trim()) : null;

  const categories = [...new Set(plan.entities.filter((e) => e.kind === 'character').map((e) => e.category).filter(Boolean))].sort();
  const colorOf = (category: string) => (category ? PLOTLINE_COLORS[categories.indexOf(category) % PLOTLINE_COLORS.length] : 'var(--muted)');

  const pos = new Map(layout.nodes.map((n) => [n.entity.path, moved[n.entity.path] ?? { x: PAD + n.slot * COL, y: PAD + n.gen * ROW }]));
  const width = Math.max(400, ...[...pos.values()].map((p) => p.x + W + PAD));
  const height = Math.max(200, ...[...pos.values()].map((p) => p.y + H + PAD));

  const point = (e: React.PointerEvent) => {
    const r = svg.current!.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };

  if (!layout.nodes.length) {
    return (
      <div className="relation-map empty">
        <p className="hint">No relationships yet. Open a character under <strong>Characters</strong> and add one under <strong>Relationships</strong>, for example “Bob is Ada’s Parent”. Family ties draw a family tree; others are drawn as dashed lines.</p>
      </div>
    );
  }

  // Each parent's line to its children turns at its own height, so lines from different parents don't merge.
  const parents = [...new Set(layout.edges.filter((x) => x.family && x.gap > 0).map((x) => x.a))].sort((p, q) => pos.get(p)!.x - pos.get(q)!.x);
  const turn = (x: MapEdge) => pos.get(x.a)!.y + H + 16 + (parents.indexOf(x.a) % 4) * 14;
  const tree = (x: MapEdge) => x.family && x.gap === 1 && pos.get(x.b)!.y > pos.get(x.a)!.y + H;
  /** A tie that skips generations (great-grandparent, great-aunt): a curve past the rows between. */
  const leap = (x: MapEdge) => x.family && x.gap > 1 && pos.get(x.b)!.y > pos.get(x.a)!.y + H;
  const edgePath = (x: MapEdge) => {
    const a = pos.get(x.a)!, b = pos.get(x.b)!;
    if (leap(x)) {
      const ax = a.x + W / 2, ay = a.y + H, bx = b.x + W / 2, by = b.y;
      // Bow out towards the descendant's side, far enough to clear cards stacked between them.
      const side = (bx < ax ? -1 : 1) * (W * 0.8 + 30);
      return `M${ax},${ay} C${ax + side},${ay + ROW * 0.8} ${bx + side},${by - ROW * 0.8} ${bx},${by}`;
    }
    if (tree(x)) {
      const mid = turn(x);
      return `M${a.x + W / 2},${a.y + H} V${mid} H${b.x + W / 2} V${b.y}`;
    }
    const [l, r] = a.x <= b.x ? [a, b] : [b, a];
    if (Math.abs(l.y - r.y) < 1 && r.x - l.x <= COL + 1) return `M${l.x + W},${l.y + H / 2} H${r.x}`;
    const sx = l.x + W / 2, sy = l.y, ex = r.x + W / 2, ey = r.y;
    return `M${sx},${sy} Q${(sx + ex) / 2},${Math.min(sy, ey) - 50} ${ex},${ey}`;
  };
  const labelAt = (x: MapEdge) => {
    const a = pos.get(x.a)!, b = pos.get(x.b)!;
    if (tree(x) || leap(x)) return { x: b.x + W / 2, y: b.y - 6 };
    if (Math.abs(a.y - b.y) < 1 && Math.abs(a.x - b.x) <= COL + 1) return { x: (a.x + b.x + W) / 2, y: a.y - 6 }; // above the pair
    return { x: (a.x + b.x + W) / 2, y: Math.min(a.y, b.y) - 28 };
  };
  const showLabel = (x: MapEdge) => !(x.family && x.gap === 1 && /^parent$/i.test(x.type)) || x.from || x.until;
  const dates = (x: { from: string; until: string }) => (x.from || x.until ? ` ${x.from}–${x.until}` : '');
  const nameOf = (path: string) => layout.nodes.find((n) => n.entity.path === path)!.entity.name;

  return (
    <div className="relation-map">
      <div className="map-bar">
        <label className="zoom">Show year
          <input className="year" inputMode="numeric" placeholder="any" value={yearText} onChange={(e) => setYearText(e.target.value)} />
        </label>
        {year !== null && <span className="hint">Faded: not alive in {year} (from Born and Died fields) or a tie not yet begun or already ended.</span>}
        {Object.keys(moved).length > 0 && <button className="link" onClick={() => setMoved({})}>Rearrange</button>}
        <span className="map-legend">
          <span><svg width="28" height="8"><line x1="0" y1="4" x2="28" y2="4" className="edge family" /></svg>Family</span>
          <span><svg width="28" height="8"><line x1="0" y1="4" x2="28" y2="4" className="edge other" /></svg>Other</span>
          {categories.map((c) => <span key={c}><i style={{ background: colorOf(c) }} />{c}</span>)}
        </span>
      </div>
      <div className="map-scroll">
        <svg ref={svg} width={width} height={height} role="img" aria-label="Character relationships"
          onPointerMove={(e) => {
            const d = drag.current;
            if (!d) return;
            const p = point(e);
            d.moved = true;
            setMoved((m) => ({ ...m, [d.path]: { x: Math.max(0, p.x - d.dx), y: Math.max(0, p.y - d.dy) } }));
          }}
          onPointerUp={() => {
            const d = drag.current;
            drag.current = null;
            if (d && !d.moved) onOpen(d.path);
          }}>
          {layout.edges.map((x, i) => {
            const on = activeIn(x, year);
            const lit = !hover || hover === x.a || hover === x.b;
            const l = labelAt(x);
            return (
              <g key={i} className={`edge-group${on && lit ? '' : ' faded'}`}>
                <title>{`${nameOf(x.a)} is ${nameOf(x.b)}’s ${x.type || 'relation'}${dates(x)}${x.note ? ` — ${x.note}` : ''}`}</title>
                <path d={edgePath(x)} className={`edge ${x.family ? 'family' : 'other'}`} />
                {showLabel(x) && <text x={l.x} y={l.y} className="edge-label" textAnchor="middle">{(x.type || '') + dates(x)}</text>}
              </g>
            );
          })}
          {layout.nodes.map(({ entity }) => {
            const p = pos.get(entity.path)!;
            const { born, died, living } = lifespan(entity);
            const life = born !== null || died !== null || living ? `${born ?? '?'}–${living ? 'present' : died ?? ''}` : entity.category;
            return (
              <g key={entity.path} className={`node${aliveIn(entity, year) ? '' : ' faded'}`} transform={`translate(${p.x},${p.y})`}
                tabIndex={0} role="button" aria-label={`Open ${entity.name}`}
                onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onOpen(entity.path); } }}
                onPointerEnter={() => setHover(entity.path)} onPointerLeave={() => setHover(null)}
                onPointerDown={(e) => {
                  const q = point(e);
                  svg.current!.setPointerCapture(e.pointerId);
                  drag.current = { path: entity.path, dx: q.x - p.x, dy: q.y - p.y, moved: false };
                }}>
                <rect width={W} height={H} rx={8} style={{ stroke: colorOf(entity.category) }} />
                <rect width={5} height={H} rx={2} style={{ fill: colorOf(entity.category) }} />
                <text x={14} y={life ? 19 : 28} className="node-name">{entity.name.length > 18 ? `${entity.name.slice(0, 17)}…` : entity.name}</text>
                {life && <text x={14} y={36} className="node-sub">{life}</text>}
              </g>
            );
          })}
        </svg>
      </div>
      {layout.loose.length > 0 && <p className="hint">Not on the map (no relationships yet): {layout.loose.map((e) => e.name).join(', ')}.</p>}
    </div>
  );
}

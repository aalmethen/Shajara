import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { select, zoom, zoomIdentity } from 'd3';
import { toArabicDigits } from '../../lib/arabic';
import { BOX, layoutTree, openingView } from '../../lib/treeLayout';

function Node({ node, isFocus, isMe, onOpen, onToggle }) {
  const { person, spouseLine, motherLine, hasKids, hiddenKids } = node;
  const lines = [motherLine, spouseLine].filter(Boolean);
  const man = person.gender === 'male';
  const gone = person.status === 'deceased' && !person.hidden;
  const press = (action) => ({
    role: 'button',
    tabIndex: 0,
    onClick: action,
    onKeyDown: (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); action(); } },
    style: { cursor: 'pointer' },
  });
  return (
    <g transform={`translate(${node.x},${node.y})`} textAnchor="middle">
      <g {...press(() => onOpen(person))} aria-label={[person.first_name, gone && `الله يرحم${man ? 'ه' : 'ها'}`, ...lines].filter(Boolean).join('، ')}>
        <rect
          x={-BOX.width / 2} width={BOX.width} height={BOX.height} rx={man ? 12 : 34}
          fill={isFocus ? '#fde5cf' : '#ffffff'} stroke={isFocus || isMe ? '#0d5459' : '#748c8e'} strokeWidth={isFocus || isMe ? 3 : 1.5}
        />
        <text y={[42, 33, 24][lines.length]} fontSize="16" fontWeight="700" fill="#12292c">
          {gone && <tspan fontSize="11" fill="#0d5459">◆ </tspan>}{person.first_name}{isMe ? ' (أنت)' : ''}
        </text>
        {lines.map((line, i) => (
          <text key={line} y={(lines.length === 1 ? 54 : 43) + i * 16} fontSize="12.5" fill="#4c6163">{line}</text>
        ))}
      </g>
      {hasKids && (
        <g {...press(() => onToggle(person.id))} transform={`translate(0,${BOX.height + 5})`} aria-label={hiddenKids ? `افتح عيال ${person.first_name}` : `سكّر عيال ${person.first_name}`}>
          <circle r="20" fill="transparent" />
          <circle r="12" fill={hiddenKids ? '#0d5459' : '#ffffff'} stroke="#0d5459" strokeWidth="1.5" />
          <text y="5" fontSize="13" fontWeight="700" fill={hiddenKids ? '#ffffff' : '#0d5459'}>{hiddenKids ? toArabicDigits(hiddenKids) : '−'}</text>
        </g>
      )}
    </g>
  );
}

/** The whole family at once. Drag and pinch to move, tap a name to open the person. */
export default function FullTree({ family, rootId, focus, me, onOpen }) {
  const frame = useRef(null);
  const svg = useRef(null);
  const zoomer = useRef(null);
  const [view, setView] = useState({ x: 0, y: 0, k: 1 });
  const [size, setSize] = useState(null);
  const [collapsed, setCollapsed] = useState(() => new Set());
  const [withDaughters, setWithDaughters] = useState(false);
  const layout = useMemo(() => layoutTree(family, rootId, { collapsed, withDaughters }), [family, rootId, collapsed, withDaughters]);

  useLayoutEffect(() => {
    const measure = () => setSize({ width: frame.current.clientWidth, height: frame.current.clientHeight });
    measure();
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, []);

  useEffect(() => {
    const behaviour = zoom().scaleExtent([0.15, 2]).on('zoom', ({ transform }) => setView({ x: transform.x, y: transform.y, k: transform.k }));
    zoomer.current = behaviour;
    const el = select(svg.current).call(behaviour).on('dblclick.zoom', null);
    return () => { el.on('.zoom', null); };
  }, []);

  const moveTo = useCallback((v) => {
    select(svg.current).call(zoomer.current.transform, zoomIdentity.translate(v.x, v.y).scale(v.k));
  }, []);

  // Place the view once; after that, it only moves when asked.
  const placed = useRef(false);
  useEffect(() => {
    if (!layout || !size?.width || placed.current) return;
    placed.current = true;
    moveTo(openingView(layout, focus?.id, rootId, size.width, size.height));
  }, [layout, size, focus, rootId, moveTo]);

  const toggle = (id) => {
    const before = layout.at.get(id);
    const next = new Set(collapsed);
    if (!next.delete(id)) next.add(id);
    const after = layoutTree(family, rootId, { collapsed: next, withDaughters }).at.get(id);
    setCollapsed(next);
    // Keep the tapped person under the finger.
    moveTo({ k: view.k, x: view.x + view.k * (before.x - after.x), y: view.y + view.k * (before.y - after.y) });
  };

  const button = 'flex size-12 items-center justify-center rounded-xl border-[1.5px] border-edge bg-white text-2xl font-bold text-door';
  return (
    <div ref={frame} className="relative min-h-0 flex-1 overflow-hidden">
      <svg ref={svg} width={size?.width || 0} height={size?.height || 0} className="touch-none" direction="rtl" role="group" aria-label="الشجرة كاملة">
        {layout && (
          <g transform={`translate(${view.x},${view.y}) scale(${view.k})`}>
            {layout.links.map(({ from, to }) => {
              const start = from.y + BOX.height, middle = start + 30;
              return <path key={to.person.id} d={`M${from.x},${start}V${middle}H${to.x}V${to.y}`} fill="none" stroke="#0d5459" strokeWidth="1.5" />;
            })}
            {layout.nodes.map((n) => (
              <Node key={n.person.id} node={n} isFocus={n.person.id === focus?.id} isMe={n.person.id === me?.id} onOpen={onOpen} onToggle={toggle} />
            ))}
          </g>
        )}
      </svg>
      <div className="absolute end-4 bottom-4 flex flex-col gap-2">
        <button type="button" aria-label="قرّب" className={button} onClick={() => select(svg.current).call(zoomer.current.scaleBy, 1.3)}>+</button>
        <button type="button" aria-label="بعّد" className={button} onClick={() => select(svg.current).call(zoomer.current.scaleBy, 1 / 1.3)}>−</button>
      </div>
      <p className="pointer-events-none absolute start-4 bottom-18 rounded-full bg-page/85 px-3 text-sm text-muted"><span className="text-door">◆</span> الله يرحمهم</p>
      <label className="absolute start-4 bottom-4 flex min-h-12 items-center gap-2 rounded-xl border-[1.5px] border-edge bg-white px-4 font-bold text-door">
        <input type="checkbox" className="size-5 accent-door" checked={withDaughters} onChange={(e) => setWithDaughters(e.target.checked)} />
        عيال البنات
      </label>
    </div>
  );
}

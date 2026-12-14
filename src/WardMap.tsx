import mapImage from './assets/map.png';
import { listedSpots, wardState } from '@/lib/wardHabits';
import { formatTimes, type Position, type Spot } from '@/lib/wards';

export type Layer = { id: string; label: string; position: Position; color: string; spots: Spot[] };

/** Map coordinates run from 64 to 192, with y pointing up. */
const toX = (x: number) => x - 64;
const toY = (y: number) => 192 - y;

export default function WardMap({ layers, clock }: { layers: Layer[]; clock: number | null }) {
  const markers = layers
    .flatMap((layer) => {
      const { observers, sentries } = listedSpots(layer.spots, layer.position);
      const other = layer.spots.filter((s) => s.kind === 'observer' && !observers.includes(s));
      return [
        ...other.map((spot) => ({ layer, spot, number: 0, rank: 0 })),
        ...sentries.map((spot) => ({ layer, spot, number: 0, rank: 1 })),
        ...observers.map((spot, i) => ({ layer, spot, number: i + 1, rank: 2 })), // the same numbers as in the list
      ];
    })
    .sort((a, b) => a.rank - b.rank || a.spot.games - b.spot.games); // the most common on top

  return (
    <svg viewBox="0 0 128 128" role="img" aria-label="Likely ward spots" className="aspect-square w-full rounded-lg bg-[#0d1512]">
      <image href={mapImage} width="128" height="128" opacity="0.3" />
      <text x="5" y="123" className="fill-white/60 text-[4px]">Radiant</text>
      <text x="123" y="8" textAnchor="end" className="fill-white/60 text-[4px]">Dire</text>
      {markers.map(({ layer, spot, number }) => (
        <g
          key={`${layer.id}:${spot.kind}:${spot.times[0]}:${spot.x}:${spot.y}`}
          transform={`translate(${toX(spot.x)} ${toY(spot.y)})`}
        >
          <title>
            {`${layer.label}: ${spot.kind}, ${spot.games} of ${spot.of} games, usually at ${formatTimes(spot)}`}
          </title>
          <Marker
            kind={spot.kind}
            color={layer.color}
            number={number}
            share={spot.games / spot.of}
            state={clock === null ? null : wardState(spot, clock)}
          />
        </g>
      ))}
    </svg>
  );
}

type MarkerProps = {
  kind: Spot['kind'];
  color: string;
  /** 0 for a spot that is not in the list. */
  number?: number;
  share?: number;
  state?: 'later' | 'up' | 'gone' | null;
};

function Marker({ kind, color, number = 0, share = 0, state = null }: MarkerProps) {
  const size = kind === 'sentry' ? 1.3 : number ? 2.1 + share * 2 : 0.9;
  return (
    <g opacity={state === 'gone' ? 0.3 : 1}>
      {state === 'up' && (number > 0 || kind === 'sentry') && (
        <circle r={size + 1.2} fill="none" stroke="white" strokeWidth="0.5" />
      )}
      {kind === 'observer' ? (
        <circle r={size} fill={color} stroke="#0d1512" strokeWidth="0.4" />
      ) : (
        <rect
          x={-size} y={-size} width={size * 2} height={size * 2} transform="rotate(45)"
          fill="#0d1512" stroke={color} strokeWidth="0.7"
        />
      )}
      {number > 0 && (
        <text y="1.1" textAnchor="middle" fill="#0d1512" className="text-[3.2px] font-bold">{number}</text>
      )}
    </g>
  );
}

/** Explains the marks with the same drawing that the map uses. */
export function Legend({ live }: { live: boolean }) {
  const items: [string, Omit<MarkerProps, 'color'>][] = [
    ['Observer, numbered as in the list. Bigger: more games', { kind: 'observer', number: 1, share: 0.4 }],
    ['Observer, rarer spot', { kind: 'observer' }],
    ['Sentry', { kind: 'sentry' }],
  ];
  if (live) {
    items.push(
      ['White ring: likely standing now', { kind: 'observer', number: 1, state: 'up' }],
      ['Faded: likely run out', { kind: 'observer', number: 1, state: 'gone' }],
    );
  }

  return (
    <ul aria-label="Legend" className="mt-3 flex flex-wrap gap-x-5 gap-y-2 text-xs">
      {items.map(([label, props]) => (
        <li key={label} className="flex items-center gap-2">
          <svg viewBox="-5 -5 10 10" className="size-6 shrink-0 rounded bg-[#0d1512]" aria-hidden="true">
            <Marker {...props} color="#d4d4d4" />
          </svg>
          {label}
        </li>
      ))}
    </ul>
  );
}

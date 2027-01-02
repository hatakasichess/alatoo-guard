import type { ReactNode } from 'react';
import { MapPinOff } from 'lucide-react';
import type { MountainRoute } from '../../data/routes';
import { projectTrack, trackPaths } from '../../utils/trackShape';

/** Takes the place of a map that the device cannot draw. */
export function MapUnavailable({ title, body, children }: { title: string; body: string; children?: ReactNode }) {
  return (
    <div className="flex h-full w-full flex-col items-center justify-center gap-4 p-5 text-center">
      {children}
      <div role="status" className="max-w-sm shrink-0 space-y-1">
        <p className="flex items-center justify-center gap-2 text-sm font-semibold text-white">
          <MapPinOff className="h-4 w-4 shrink-0 text-amber-300" aria-hidden="true" />
          {title}
        </p>
        <p className="text-xs leading-relaxed text-slate-300">{body}</p>
      </div>
    </div>
  );
}

const SIZE = 300;
const PAD = 16;

/** The line of the trail, north up, with the hiker on it: plain SVG, so it needs no WebGL. */
export function TrackSketch({
  route,
  user,
  label
}: {
  route: Pick<MountainRoute, 'polyline' | 'noTrail'>;
  /** [lon, lat] when the hiker is near the route. */
  user: [number, number] | null;
  label: string;
}) {
  if (route.polyline.length < 2) return null;
  const box = { x: PAD, y: PAD, w: SIZE - PAD * 2, h: SIZE - PAD * 2 };
  const points = projectTrack(user ? [...route.polyline, user] : route.polyline, box);
  const here = user ? points.pop() : undefined;
  const { trail, gaps } = trackPaths(points, route.noTrail);
  const start = points[0];
  const end = points[points.length - 1];
  return (
    <svg viewBox={`0 0 ${SIZE} ${SIZE}`} role="img" aria-label={label} className="min-h-0 w-full max-w-md flex-1">
      <g fill="none" stroke="#FF7A33" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round">
        <path d={trail} />
        <path d={gaps} strokeDasharray="1 7" />
      </g>
      <circle cx={end[0]} cy={end[1]} r="6" fill="#FF3B30" stroke="#fff" strokeWidth="2" />
      <circle cx={start[0]} cy={start[1]} r="6" fill="#10B981" stroke="#fff" strokeWidth="2" />
      {here && <circle data-testid="sketch-user" cx={here[0]} cy={here[1]} r="7" fill="#0EA5E9" stroke="#fff" strokeWidth="2.5" />}
    </svg>
  );
}

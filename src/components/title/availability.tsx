'use client';

import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/client/api';
import { useSession } from '../providers';
import { countryName } from '@/lib/classification';
import { TMDB_IMAGE_BASE } from '@/lib/config';
import type { WatchAvailability } from '@/server/providers/types';

/** Where to watch, per region. Data from JustWatch via TMDB; never presented as a guarantee. */
export function Availability({ titleKey }: { titleKey: string }) {
  const { preferences, setPreference, mode } = useSession();
  const region = preferences.region ?? 'US';
  const q = useQuery({
    queryKey: ['availability', titleKey, region],
    queryFn: () => api<{ availability: WatchAvailability | null }>(`/api/titles/${encodeURIComponent(titleKey)}/availability?region=${region}`),
    staleTime: 6 * 3600_000,
    enabled: mode.metadata === 'tmdb',
  });
  if (mode.metadata !== 'tmdb') {
    return <p className="text-[14px] text-muted">Streaming availability needs a TMDB connection. Demo mode never shows made-up services.</p>;
  }
  const a = q.data?.availability;
  const groups: [string, WatchAvailability['flatrate']][] = a
    ? [
        ['Stream', a.flatrate],
        ['Free', a.free],
        ['Rent', a.rent],
        ['Buy', a.buy],
      ]
    : [];
  const any = groups.some(([, list]) => list.length);
  return (
    <div>
      <div className="mb-3 flex items-center gap-2 text-[13px]">
        <label htmlFor="region" className="text-muted">
          Region
        </label>
        <select id="region" value={region} onChange={(e) => setPreference('region', e.target.value)} className="field !w-auto !py-1.5 !text-[13px]">
          {['US', 'GB', 'CA', 'AU', 'IN', 'KR', 'JP', 'DE', 'FR', 'ES', 'IT', 'BR', 'MX', 'SG', 'PH', 'TH', 'ID', 'NL', 'SE'].map((c) => (
            <option key={c} value={c}>
              {countryName(c)}
            </option>
          ))}
        </select>
      </div>
      {q.isPending && <div className="skeleton h-12 w-full rounded-stub" />}
      {q.isError && <p className="text-[14px] text-muted">Availability couldn&apos;t be loaded right now.</p>}
      {a && !any && <p className="text-[14px] text-muted">No services listed for {countryName(region)}.</p>}
      {any && (
        <div className="space-y-3">
          {groups
            .filter(([, list]) => list.length)
            .map(([label, list]) => (
              <div key={label}>
                <p className="mb-1.5 text-[12px] font-semibold text-muted">{label}</p>
                <ul className="flex flex-wrap gap-2">
                  {list.map((p) => (
                    <li key={p.name} className="flex items-center gap-2 rounded-full border border-line bg-surface py-1 pl-1 pr-3 text-[13px]">
                      {p.logoPath ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={`${TMDB_IMAGE_BASE}/w45${p.logoPath}`} alt="" className="h-6 w-6 rounded-full" loading="lazy" />
                      ) : (
                        <span className="h-6 w-6 rounded-full bg-sunken" />
                      )}
                      {p.name}
                    </li>
                  ))}
                </ul>
              </div>
            ))}
        </div>
      )}
      {a && (
        <p className="mt-3 text-[12px] text-faint">
          Availability data from JustWatch, via TMDB · checked {new Date(a.fetchedAt).toLocaleDateString()}. Services change often, so it may be out of date. {/* JustWatch attribution is required by TMDB. */}
          {a.link && (
            <a href={a.link} target="_blank" rel="noopener noreferrer" className="font-semibold text-muted underline-offset-2 hover:underline">
              Open on TMDB
            </a>
          )}
        </p>
      )}
    </div>
  );
}

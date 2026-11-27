'use client';

import { useState } from 'react';
import Link from 'next/link';
import { Dialog, Portrait } from '../ui';
import type { TitleDetail } from '@/lib/client/hooks';

type CastMember = TitleDetail['cast'][number];

export function CastStrip({ cast, crew, isAnimation }: { cast: TitleDetail['cast']; crew: TitleDetail['crew']; isAnimation: boolean }) {
  const [all, setAll] = useState(false);
  const top = cast.slice(0, 16);
  const keyCrew = dedupeCrew(crew).slice(0, 8);
  if (!cast.length && !crew.length) return <p className="text-[14px] text-muted">The provider has no cast or crew listed for this title.</p>;
  return (
    <div>
      {cast.length > 0 && (
        <>
          <ul className="scrollbar-none -mx-4 flex gap-3 overflow-x-auto px-4 pb-2 sm:mx-0 sm:px-0">
            {top.map((c) => (
              <li key={`${c.personKey}-${c.character}`} className="w-[96px] shrink-0 sm:w-[108px]">
                <CastCard c={c} isAnimation={isAnimation} />
              </li>
            ))}
          </ul>
          {cast.length > top.length && (
            <button className="btn-ghost -ml-4 mt-1" onClick={() => setAll(true)}>
              See all {cast.length} cast
            </button>
          )}
        </>
      )}
      {keyCrew.length > 0 && (
        <dl className="mt-4 grid grid-cols-1 gap-x-6 gap-y-2 sm:grid-cols-2">
          {keyCrew.map((c) => (
            <div key={c.personKey} className="flex gap-2 text-[14px]">
              <dt className="w-28 shrink-0 text-muted">{c.jobs.join(', ')}</dt>
              <dd>
                <Link href={`/person/${c.personKey}`} className="font-semibold hover:text-accent">
                  {c.name}
                </Link>
              </dd>
            </div>
          ))}
        </dl>
      )}
      <Dialog open={all} onOpenChange={setAll} title="Full cast" size="lg">
        <ul className="divide-y divide-line">
          {cast.map((c) => (
            <li key={`${c.personKey}-${c.character}`}>
              <Link href={`/person/${c.personKey}`} className="flex items-center gap-3 py-2 hover:text-accent">
                <div className="w-10 shrink-0">
                  <Portrait path={c.profilePath} name={c.name} />
                </div>
                <div className="min-w-0">
                  <p className="text-[14px] font-semibold">{c.name}</p>
                  <p className="text-[13px] text-muted">
                    {c.character ? c.character.replace(/\s*\(voice\)/gi, '') : 'Role not listed'}
                    {c.isVoice && ' · Voice'}
                    {c.episodeCount ? ` · ${c.episodeCount} episodes` : ''}
                  </p>
                </div>
              </Link>
            </li>
          ))}
        </ul>
      </Dialog>
    </div>
  );
}

function CastCard({ c, isAnimation }: { c: CastMember; isAnimation: boolean }) {
  const character = c.character?.replace(/\s*\(voice\)/gi, '').trim();
  return (
    <Link href={`/person/${c.personKey}`} className="group block">
      <Portrait path={c.profilePath} name={c.name} />
      <p className="mt-1.5 line-clamp-2 text-[13px] font-semibold leading-tight group-hover:text-accent">{c.name}</p>
      <p className="line-clamp-2 text-[12px] leading-tight text-muted">{character || 'Role not listed'}</p>
      {(c.isVoice || isAnimation) && <p className="mt-0.5 text-[11px] font-semibold text-faint">Voice{c.originalName && c.originalName !== c.name ? ` · ${c.originalName}` : ''}</p>}
    </Link>
  );
}

function dedupeCrew(crew: TitleDetail['crew']) {
  const map = new Map<string, { personKey: string; name: string; jobs: string[] }>();
  for (const c of crew) {
    const cur = map.get(c.personKey) ?? { personKey: c.personKey, name: c.name, jobs: [] };
    if (c.job && !cur.jobs.includes(c.job)) cur.jobs.push(c.job);
    map.set(c.personKey, cur);
  }
  const priority = ['Director', 'Creator', 'Screenplay', 'Writer', 'Series Composition', 'Novel', 'Original Music Composer'];
  return [...map.values()].sort((a, b) => {
    const pa = Math.min(...a.jobs.map((j) => (priority.indexOf(j) + 1 || 99)));
    const pb = Math.min(...b.jobs.map((j) => (priority.indexOf(j) + 1 || 99)));
    return pa - pb;
  });
}

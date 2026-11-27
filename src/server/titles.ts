import 'server-only';
import { withUser, db } from './db';
import { HttpError } from './auth';
import { ensurePerson, parsePersonKey, titleKey } from './catalog';
import { getEntryForTitle } from './library';
import { listEpisodeNotes, listSessions, progressSummary } from './progress';
import type { FilmographyCredit, TitleSnapshot } from './providers/types';
import { getProvider, isProviderId } from './providers';

export async function getTitleDetail(userId: string, titleId: string, today: string) {
  return withUser(userId, async (tx) => {
    const rows = await tx<{
      id: string; kind: 'movie' | 'tv'; source: string; displayTitle: string; originalTitle: string | null; originalLanguage: string | null;
      originalLanguageName: string | null; overview: string | null; tagline: string | null; releaseDate: string | null; lastAirDate: string | null;
      year: number | null; runtime: number | null; episodeRuntime: number | null; productionStatus: string | null; format: string | null;
      numberOfSeasons: number | null; numberOfEpisodes: number | null; posterPath: string | null; backdropPath: string | null;
      externalRating: number | null; externalRatingCount: number | null; externalRatingSource: string | null;
      isAnimation: boolean; isAnime: boolean; animeBasis: string | null; homepage: string | null; extra: Record<string, unknown>;
      detailsFetchedAt: string | null; refreshError: string | null; provider: string | null; mediaType: string | null; externalId: string | null;
    }[]>`
      select t.id, t.kind, t.source, t.display_title as "displayTitle", t.original_title as "originalTitle",
             t.original_language as "originalLanguage", l.name as "originalLanguageName", t.overview, t.tagline,
             t.release_date as "releaseDate", t.last_air_date as "lastAirDate", t.release_year as year,
             t.runtime_minutes as runtime, t.episode_runtime_minutes as "episodeRuntime", t.production_status as "productionStatus",
             t.format, t.number_of_seasons as "numberOfSeasons", t.number_of_episodes as "numberOfEpisodes",
             t.poster_path as "posterPath", t.backdrop_path as "backdropPath", t.external_rating as "externalRating",
             t.external_rating_count as "externalRatingCount", t.external_rating_source as "externalRatingSource",
             t.is_animation as "isAnimation", t.is_anime as "isAnime", t.anime_basis as "animeBasis", t.homepage, t.extra,
             t.details_fetched_at as "detailsFetchedAt", t.refresh_error as "refreshError",
             ti.provider, ti.media_type as "mediaType", ti.external_id as "externalId"
      from titles t
      left join languages l on l.code = t.original_language
      left join title_identities ti on ti.title_id = t.id and ti.is_primary
      where t.id = ${titleId}`;
    const t = rows[0];
    if (!t) throw new HttpError(404, 'Title not found.');

    const [countries, languages, genres, altTitles, cast, crew, seasons, identities] = await Promise.all([
      tx<{ code: string; name: string; role: string }[]>`
        select c.code, c.name, tc.role from title_countries tc join countries c on c.code = tc.country_code
        where tc.title_id = ${titleId} order by tc.role, c.name`,
      tx<{ code: string; name: string; role: string }[]>`
        select l.code, l.name, tl.role from title_languages tl join languages l on l.code = tl.language_code
        where tl.title_id = ${titleId} order by tl.role, l.name`,
      tx<{ id: string; name: string }[]>`
        select g.id, g.name from title_genres tg join genres g on g.id = tg.genre_id where tg.title_id = ${titleId} order by g.name`,
      tx<{ title: string; country: string | null }[]>`
        select title, country_code as country from title_alt_titles where title_id = ${titleId} limit 12`,
      tx<{ personKey: string; name: string; originalName: string | null; profilePath: string | null; character: string | null; isVoice: boolean; episodeCount: number | null; order: number }[]>`
        select p.provider || '-' || p.external_id as "personKey", p.name, p.original_name as "originalName", p.profile_path as "profilePath",
               c.character, c.is_voice as "isVoice", c.episode_count as "episodeCount", c.ordering as order
        from credits c join people p on p.id = c.person_id
        where c.title_id = ${titleId} and c.credit_type = 'cast' order by c.ordering limit 100`,
      tx<{ personKey: string; name: string; profilePath: string | null; job: string | null; department: string | null }[]>`
        select p.provider || '-' || p.external_id as "personKey", p.name, p.profile_path as "profilePath", c.job, c.department
        from credits c join people p on p.id = c.person_id
        where c.title_id = ${titleId} and c.credit_type = 'crew' order by c.ordering, c.job limit 40`,
      tx<{ seasonNumber: number; name: string | null; airDate: string | null; episodeCount: number | null; posterPath: string | null; overview: string | null }[]>`
        select season_number as "seasonNumber", name, air_date as "airDate", episode_count as "episodeCount", poster_path as "posterPath", overview
        from seasons where title_id = ${titleId} order by case when season_number = 0 then 1 else 0 end, season_number`,
      tx<{ provider: string; mediaType: string; externalId: string }[]>`
        select provider, media_type as "mediaType", external_id as "externalId" from title_identities where title_id = ${titleId}`,
    ]);

    const entry = await getEntryForTitle(tx, userId, titleId);
    let entryExtras = null;
    if (entry) {
      const [tags, collections, sessions, episodeNotes] = await Promise.all([
        tx<{ id: string; name: string }[]>`select t.id, t.name from entry_tags et join tags t on t.id = et.tag_id where et.entry_id = ${entry.id} order by lower(t.name)`,
        tx<{ id: string; name: string }[]>`select c.id, c.name from collection_items ci join collections c on c.id = ci.collection_id where ci.entry_id = ${entry.id} order by lower(c.name)`,
        listSessions(tx, entry.id),
        listEpisodeNotes(tx, entry.id),
      ]);
      const progress = t.kind === 'tv' ? await progressSummary(tx, entry.id, titleId, entry.currentCycle, entry.includeSpecials, today) : null;
      entryExtras = { tags, collections, sessions, episodeNotes, progress };
    }

    // Annotate related titles with library membership (snapshots only; never mirrored).
    const extra = (t.extra ?? {}) as { recommendations?: TitleSnapshot[]; similar?: TitleSnapshot[]; videos?: unknown[]; episodeGroupCount?: number };
    const related = [...(extra.recommendations ?? []), ...(extra.similar ?? [])];
    const uniq = [...new Map(related.map((r) => [titleKey(r.provider, r.mediaType, r.externalId), r])).values()].slice(0, 18);
    const inLib = await annotateKeys(tx, userId, uniq.map((r) => ({ provider: r.provider, mediaType: r.mediaType, externalId: r.externalId })));

    const effectiveCountries = entry?.overrideCountries?.length
      ? entry.overrideCountries
      : (countries.some((c) => c.role === 'origin') ? countries.filter((c) => c.role === 'origin') : countries.filter((c) => c.role === 'production')).map((c) => c.code);

    return {
      title: {
        ...t,
        key: t.provider ? titleKey(t.provider, t.mediaType!, t.externalId!) : t.id,
        countries,
        languages,
        genres,
        altTitles,
        identities,
        videos: (extra.videos ?? []) as { key: string; site: string; type: string; name: string; official: boolean }[],
        episodeGroupCount: extra.episodeGroupCount ?? 0,
        effectiveCountries: [...new Set(effectiveCountries)],
        effectiveIsAnime: entry?.overrideIsAnime ?? t.isAnime,
      },
      cast,
      crew,
      seasons,
      related: uniq.map((r) => {
        const key = titleKey(r.provider, r.mediaType, r.externalId);
        return { ...r, key, library: inLib.get(key) ?? null };
      }),
      entry: entry ? { ...entry, ...entryExtras } : null,
    };
  });
}

async function annotateKeys(
  tx: Parameters<Parameters<typeof withUser>[1]>[0],
  userId: string,
  keys: { provider: string; mediaType: string; externalId: string }[],
) {
  const map = new Map<string, { entryId: string; status: string; rating: number | null }>();
  if (!keys.length) return map;
  const rows = await tx<{ provider: string; media_type: string; external_id: string; entry_id: string; status: string; rating: number | null }[]>`
    select ti.provider, ti.media_type, ti.external_id, le.id as entry_id, le.status, le.rating
    from title_identities ti
    join library_entries le on le.title_id = ti.title_id and le.user_id = ${userId}
    join unnest(${keys.map((k) => k.provider)}::text[], ${keys.map((k) => k.mediaType)}::text[], ${keys.map((k) => k.externalId)}::text[])
      as want(provider, media_type, external_id)
      on want.provider = ti.provider and want.media_type = ti.media_type and want.external_id = ti.external_id`;
  for (const r of rows) map.set(titleKey(r.provider, r.media_type, r.external_id), { entryId: r.entry_id, status: r.status, rating: r.rating });
  return map;
}

export async function getPersonDetail(userId: string, personKey: string) {
  const parsed = parsePersonKey(personKey);
  if (!parsed) throw new HttpError(404, 'Person not found.');
  const ensured = await ensurePerson(parsed.provider, parsed.externalId);
  return withUser(userId, async (tx) => {
    const [p] = await tx<{
      id: string; name: string; originalName: string | null; profilePath: string | null; biography: string | null; birthday: string | null;
      deathday: string | null; placeOfBirth: string | null; knownForDepartment: string | null; filmography: FilmographyCredit[] | null;
      detailsFetchedAt: string | null;
    }[]>`
      select id, name, original_name as "originalName", profile_path as "profilePath", biography, birthday, deathday,
             place_of_birth as "placeOfBirth", known_for_department as "knownForDepartment", filmography,
             details_fetched_at as "detailsFetchedAt"
      from people where id = ${ensured.personId}`;
    const credits = p.filmography ?? [];
    const lib = await annotateKeys(tx, userId, credits.map((c) => ({ provider: parsed.provider, mediaType: c.mediaType, externalId: c.externalId })));
    // Merge credits for the same title (e.g. director + writer) into one row.
    const merged = new Map<string, FilmographyCredit & { key: string; roles: string[] }>();
    for (const c of credits) {
      const key = titleKey(parsed.provider, c.mediaType, c.externalId);
      const role = c.character ? c.character : c.job ?? c.department;
      const existing = merged.get(key);
      if (existing) {
        if (role && !existing.roles.includes(role)) existing.roles.push(role);
      } else {
        merged.set(key, { ...c, key, roles: role ? [role] : [] });
      }
    }
    const favorite = await tx`select 1 from favorite_people where user_id = ${userId} and person_id = ${p.id}`;
    const filmography = [...merged.values()]
      .map((c) => ({ ...c, library: lib.get(c.key) ?? null }))
      .sort((a, b) => (b.date ?? '0000').localeCompare(a.date ?? '0000'));
    return {
      person: { ...p, key: personKey, filmography: undefined, favorite: favorite.length > 0 },
      filmography,
      stale: ensured.stale,
      error: ensured.error,
    };
  });
}

export async function getAvailability(titleId: string, region: string) {
  const rows = await db()<{ provider: string; media_type: 'movie' | 'tv'; external_id: string }[]>`
    select provider, media_type, external_id from title_identities where title_id = ${titleId} and is_primary`;
  const ref = rows[0];
  if (!ref || !isProviderId(ref.provider)) return null;
  const cacheKey = `${ref.provider}:avail:${ref.media_type}:${ref.external_id}:${region}`;
  const cached = await db()<{ payload: unknown; fetched_at: string }[]>`select payload, fetched_at from provider_cache where key = ${cacheKey}`;
  if (cached[0] && Date.now() - new Date(cached[0].fetched_at).getTime() < 24 * 3600 * 1000) return cached[0].payload;
  const data = await getProvider(ref.provider).getAvailability(ref.media_type, ref.external_id, region);
  if (data) {
    await db()`insert into provider_cache (key, payload, fetched_at) values (${cacheKey}, ${db().json(data as never)}, now())
               on conflict (key) do update set payload = excluded.payload, fetched_at = now()`;
  }
  return data;
}

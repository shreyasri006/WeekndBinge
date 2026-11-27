import { route } from '@/server/http';
import { requireUser } from '@/server/auth';
import { entriesToCsv, exportAll } from '@/server/portability';
import { APP_NAME } from '@/lib/config';

export const GET = route(async (req) => {
  const user = await requireUser();
  const format = new URL(req.url).searchParams.get('format') === 'csv' ? 'csv' : 'json';
  const data = await exportAll(user.id, user.email);
  const stamp = new Date().toISOString().slice(0, 10);
  const slug = APP_NAME.toLowerCase().replace(/[^a-z0-9]+/g, '-');
  if (format === 'csv') {
    return new Response('﻿' + entriesToCsv(data.entries), {
      headers: {
        'content-type': 'text/csv; charset=utf-8',
        'content-disposition': `attachment; filename="${slug}-library-${stamp}.csv"`,
        'cache-control': 'no-store',
      },
    });
  }
  return new Response(JSON.stringify(data, null, 2), {
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'content-disposition': `attachment; filename="${slug}-library-${stamp}.json"`,
      'cache-control': 'no-store',
    },
  });
});

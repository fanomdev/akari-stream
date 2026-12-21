import { NextResponse } from 'next/server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * Server-side relay for the AniList GraphQL API.
 *
 * Cloudflare Workers egress IPs are blocked by AniList (HTTP 403). The AKARI
 * Worker calls this route instead of graphql.anilist.co directly, and this
 * route forwards the request from Vercel's runtime, which AniList accepts.
 */
const ANILIST_ENDPOINT = 'https://graphql.anilist.co';
const MAX_BODY_BYTES = 16 * 1024;

function graphQLError(message: string, status: number, headers?: Record<string, string>) {
  return NextResponse.json(
    { errors: [{ message, status }] },
    { status, headers: { 'Cache-Control': 'no-store', ...headers } },
  );
}

export async function POST(request: Request) {
  const contentType = (request.headers.get('content-type') ?? '').toLowerCase();
  if (!contentType.includes('application/json')) {
    return graphQLError('Expected an application/json GraphQL request.', 415);
  }

  const raw = await request.text();
  if (!raw) return graphQLError('Missing GraphQL request body.', 400);
  if (raw.length > MAX_BODY_BYTES) return graphQLError('GraphQL request body is too large.', 413);

  let payload: { query?: unknown; variables?: unknown; operationName?: unknown };
  try {
    payload = JSON.parse(raw) as typeof payload;
  } catch {
    return graphQLError('GraphQL request body must be valid JSON.', 400);
  }
  if (!payload || typeof payload !== 'object' || typeof payload.query !== 'string' || !payload.query.trim()) {
    return graphQLError('GraphQL request must include a query string.', 400);
  }
  if (payload.query.length > MAX_BODY_BYTES) {
    return graphQLError('GraphQL query is too large.', 413);
  }

  try {
    const upstream = await fetch(ANILIST_ENDPOINT, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({
        query: payload.query,
        ...(payload.variables !== undefined ? { variables: payload.variables } : {}),
        ...(payload.operationName !== undefined ? { operationName: payload.operationName } : {}),
      }),
      cache: 'no-store',
      signal: AbortSignal.timeout(10_000),
    });

    const text = await upstream.text();
    return new NextResponse(text, {
      status: upstream.status,
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'no-store',
      },
    });
  } catch {
    return graphQLError('AniList relay could not reach the provider.', 503);
  }
}

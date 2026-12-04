import { NextRequest, NextResponse } from 'next/server';
import { graveyardDb } from '@/lib/db';
import { 
  isAuthorizedBot, 
  unauthorizedBotResponse, 
  validateRequestOrigin, 
  getSecurityHeaders 
} from '@/lib/auth/admin';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  // Enforce security authorization
  if (!isAuthorizedBot(request)) {
    return unauthorizedBotResponse();
  }

  const headers = getSecurityHeaders();

  try {
    const [stats, candidates, submissions, entities] = await Promise.all([
      graveyardDb.getStats(),
      graveyardDb.getDiscoveryCandidates(),
      graveyardDb.getAllSubmissions(),
      graveyardDb.getAllEntities(),
    ]);

    return NextResponse.json(
      {
        stats,
        candidates,
        submissions,
        entities
      },
      { headers }
    );
  } catch (err: any) {
    return NextResponse.json(
      { error: err.message || 'Bot data fetch failed' }, 
      { status: 500, headers }
    );
  }
}

export async function POST(request: NextRequest) {
  // Enforce security authorization
  if (!isAuthorizedBot(request)) {
    return unauthorizedBotResponse();
  }

  const headers = getSecurityHeaders();

  // Enforce CSRF / origin validation
  if (!validateRequestOrigin(request)) {
    return NextResponse.json(
      { error: 'Forbidden: Invalid request origin' },
      { status: 403, headers }
    );
  }

  try {
    const body = await request.json().catch(() => ({}));
    const { action } = body;

    if (action === 'update_candidate') {
      const { id, status } = body;
      const ok = await graveyardDb.updateCandidateStatus(id, status);
      return NextResponse.json({ success: ok }, { headers });
    }

    if (action === 'update_submission') {
      const { id, status } = body;
      const ok = await graveyardDb.updateSubmissionStatus(id, status);
      return NextResponse.json({ success: ok }, { headers });
    }

    if (action === 'save_entity') {
      const { entity } = body;
      const saved = await graveyardDb.saveEntity(entity);
      return NextResponse.json({ success: true, entity: saved }, { headers });
    }

    if (action === 'delete_entity') {
      const { slug } = body;
      const deleted = await graveyardDb.deleteEntity(slug);
      return NextResponse.json({ success: deleted }, { headers });
    }

    return NextResponse.json({ error: 'Unknown bot action' }, { status: 400, headers });
  } catch (err: any) {
    return NextResponse.json(
      { error: err.message || 'Bot operation failed' }, 
      { status: 500, headers }
    );
  }
}

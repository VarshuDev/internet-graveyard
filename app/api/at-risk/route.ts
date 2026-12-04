import { NextResponse } from 'next/server';
import { graveyardDb } from '@/lib/db';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const atRisk = await graveyardDb.getAtRiskEntities();
    return NextResponse.json({
      count: atRisk.length,
      entities: atRisk
    });
  } catch (err: any) {
    return NextResponse.json({ error: err.message || 'Failed to fetch at-risk entities' }, { status: 500 });
  }
}

import fs from 'fs';
import path from 'path';
import { getDb } from '../lib/db/neon';
import {
  entities,
  epitaphs,
  graveOfferings,
  userSubmissions,
  discoveryCandidates,
  discoveryRuns,
} from '../lib/db/schema';
import { ALL_SEED_ENTITIES } from '../data/seed-entities-batch2';
import type {
  GraveEntity,
  UserSubmission,
  DiscoveryCandidate,
  GraveOfferings,
} from '../types/graveyard';

const DATA_DIR = path.join(process.cwd(), 'data');
const DB_FILE = path.join(DATA_DIR, 'graveyard.json');
const INQUESTS_FILE = path.join(DATA_DIR, 'inquests.json');

async function seed() {
  console.log('Connecting to Neon Serverless Postgres...');
  const db = getDb();

  let rawEntities: GraveEntity[] = ALL_SEED_ENTITIES;
  let rawSubmissions: UserSubmission[] = [];
  let rawCandidates: DiscoveryCandidate[] = [];
  let rawOfferings: Record<string, GraveOfferings> = {};

  if (fs.existsSync(DB_FILE)) {
    console.log('Reading local snapshot from data/graveyard.json...');
    const parsed = JSON.parse(fs.readFileSync(DB_FILE, 'utf-8'));
    if (Array.isArray(parsed.entities) && parsed.entities.length > 0) {
      rawEntities = parsed.entities;
    }
    rawSubmissions = parsed.submissions || [];
    rawCandidates = parsed.discovery_candidates || [];
    rawOfferings = parsed.offerings || {};
  }

  // Ensure any newer seed entities not in graveyard.json are included
  const slugSet = new Set(rawEntities.map((e) => e.slug.toLowerCase()));
  for (const seedEnt of ALL_SEED_ENTITIES) {
    if (!slugSet.has(seedEnt.slug.toLowerCase())) {
      rawEntities.push(seedEnt);
      slugSet.add(seedEnt.slug.toLowerCase());
    }
  }

  console.log(`Seeding ${rawEntities.length} entities in batches...`);
  const CHUNK_SIZE = 50;
  let insertedEntities = 0;

  for (let i = 0; i < rawEntities.length; i += CHUNK_SIZE) {
    const batch = rawEntities.slice(i, i + CHUNK_SIZE);
    const values = batch.map((e) => ({
      id: e.id || `grave-${e.slug}`,
      slug: e.slug,
      name: e.name,
      tagline: e.tagline || '',
      description: e.description,
      category: e.category,
      status: e.status,
      status_reason: e.status_reason || null,
      founded_year: e.founded_year,
      death_date: e.death_date || null,
      death_year: e.death_year ?? null,
      lifespan: e.lifespan,
      cause_of_death_summary: e.cause_of_death_summary,
      cause_category: e.cause_category,
      logo_url: e.logo_url || '',
      hero_image_url: e.hero_image_url || null,
      primary_domain: e.primary_domain,
      popularity_peak: e.popularity_peak || null,
      peak_users: e.peak_users || null,
      country: e.country || 'Global',
      parent_company: e.parent_company || null,
      confidence_score: e.confidence_score ?? 90,
      candle_count: e.candle_count ?? 0,
      is_verified: e.is_verified ?? true,
      final_moments: e.final_moments || '',
      last_known_state: e.last_known_state,
      timeline: e.timeline || [],
      evidence: e.evidence || [],
      successors: e.successors || [],
      archives: e.archives || [],
      risk_signals: e.risk_signals || [],
      related_slugs: e.related_slugs || [],
      verified_at: e.verified_at ? new Date(e.verified_at) : new Date(),
      created_at: e.created_at ? new Date(e.created_at) : new Date(),
      updated_at: e.updated_at ? new Date(e.updated_at) : new Date(),
    }));

    await db.insert(entities).values(values).onConflictDoNothing({ target: entities.slug });
    insertedEntities += batch.length;
    process.stdout.write(`\r  Processed ${insertedEntities}/${rawEntities.length} entities`);
  }
  console.log('\nEntities seeded.');

  // Seed embedded epitaphs
  const allEpitaphRows: Array<{
    id: string;
    entity_id: string;
    entity_slug: string;
    author_name: string;
    content: string;
    years_used: string | null;
    candle_lit: boolean;
    offering_type: 'CANDLE' | 'ROSE' | 'FLOPPY' | 'BELL';
    hearts: number;
    country_code: string | null;
    status: 'APPROVED' | 'PENDING' | 'REJECTED';
    created_at: Date;
  }> = [];

  for (const e of rawEntities) {
    if (Array.isArray(e.epitaphs)) {
      for (const ep of e.epitaphs) {
        allEpitaphRows.push({
          id: ep.id || `ep-${e.slug}-${Math.random().toString(36).slice(2, 8)}`,
          entity_id: ep.entity_id || e.id,
          entity_slug: e.slug,
          author_name: ep.author_name || 'Anonymous Pilgrim',
          content: ep.content,
          years_used: ep.years_used || null,
          candle_lit: ep.candle_lit ?? true,
          offering_type: ep.offering_type || 'CANDLE',
          hearts: ep.hearts ?? 1,
          country_code: ep.country_code || null,
          status: ep.status || 'APPROVED',
          created_at: ep.created_at ? new Date(ep.created_at) : new Date(),
        });
      }
    }
  }

  if (allEpitaphRows.length > 0) {
    console.log(`Seeding ${allEpitaphRows.length} community epitaphs...`);
    for (let i = 0; i < allEpitaphRows.length; i += CHUNK_SIZE) {
      await db
        .insert(epitaphs)
        .values(allEpitaphRows.slice(i, i + CHUNK_SIZE))
        .onConflictDoNothing({ target: epitaphs.id });
    }
  }

  // Seed custom offerings map
  const offeringEntries = Object.entries(rawOfferings);
  if (offeringEntries.length > 0) {
    console.log(`Seeding ${offeringEntries.length} grave offering tallies...`);
    for (let i = 0; i < offeringEntries.length; i += CHUNK_SIZE) {
      const batch = offeringEntries.slice(i, i + CHUNK_SIZE).map(([slug, o]) => ({
        entity_slug: slug,
        candles: o.candles ?? 0,
        roses: o.roses ?? 0,
        floppy_disks: o.floppy_disks ?? 0,
        bells_tolled: o.bells_tolled ?? 0,
      }));
      await db
        .insert(graveOfferings)
        .values(batch)
        .onConflictDoNothing({ target: graveOfferings.entity_slug });
    }
  }

  // Seed user submissions
  if (rawSubmissions.length > 0) {
    console.log(`Seeding ${rawSubmissions.length} user submissions...`);
    await db
      .insert(userSubmissions)
      .values(
        rawSubmissions.map((s) => ({
          id: s.id,
          service_name: s.service_name,
          url: s.url,
          what_happened: s.what_happened,
          shutdown_date: s.shutdown_date || null,
          sources: s.sources,
          submitter_memory: s.submitter_memory || null,
          submitter_email: s.submitter_email || null,
          status: s.status,
          created_at: s.created_at ? new Date(s.created_at) : new Date(),
        }))
      )
      .onConflictDoNothing({ target: userSubmissions.id });
  }

  // Seed discovery candidates
  if (rawCandidates.length > 0) {
    console.log(`Seeding ${rawCandidates.length} discovery candidates...`);
    await db
      .insert(discoveryCandidates)
      .values(
        rawCandidates.map((c) => ({
          id: c.id,
          service_name: c.service_name,
          domain: c.domain,
          category: c.category,
          detected_signals: c.detected_signals || [],
          confidence_score: c.confidence_score,
          raw_evidence: c.raw_evidence || '',
          status: c.status,
          created_at: c.created_at ? new Date(c.created_at) : new Date(),
        }))
      )
      .onConflictDoNothing({ target: discoveryCandidates.id });
  }

  // Seed cron inquest reports
  if (fs.existsSync(INQUESTS_FILE)) {
    try {
      const reports = JSON.parse(fs.readFileSync(INQUESTS_FILE, 'utf-8'));
      if (Array.isArray(reports) && reports.length > 0) {
        console.log(`Seeding ${reports.length} automated inquest runs...`);
        await db
          .insert(discoveryRuns)
          .values(
            reports.map((r: any) => ({
              id: `run-${r.timestamp}`,
              scan_type: 'CRON',
              summary: r.summary || 'Automated archaeology run',
              report: r,
              created_at: r.timestamp ? new Date(r.timestamp) : new Date(),
            }))
          )
          .onConflictDoNothing({ target: discoveryRuns.id });
      }
    } catch (err) {
      console.warn('Skipping inquests.json seed:', err);
    }
  }

  console.log('Neon Postgres seed complete!');
}

seed()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error('Seed failed:', err);
    process.exit(1);
  });

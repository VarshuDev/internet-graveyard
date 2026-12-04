import { asc, desc, eq, inArray, ne, sql } from 'drizzle-orm';
import { getDb } from './neon';
import {
  entities,
  epitaphs,
  graveOfferings,
  userSubmissions,
  discoveryCandidates,
  discoveryRuns,
} from './schema';
import {
  GraveEntity,
  GraveyardStats,
  EpitaphItem,
  UserSubmission,
  DiscoveryCandidate,
  GraveOfferings,
  OfferingKind,
} from '@/types/graveyard';
import { rankEntitiesByQuery } from '@/lib/search/searchEngine';
import type { AutomationRunReport } from '@/lib/automation/cronEngine';

type EntityRow = typeof entities.$inferSelect;
type EpitaphRow = typeof epitaphs.$inferSelect;
type SubmissionRow = typeof userSubmissions.$inferSelect;
type CandidateRow = typeof discoveryCandidates.$inferSelect;

function toIso(value: Date | string | null | undefined): string {
  if (!value) return new Date().toISOString();
  if (value instanceof Date) return value.toISOString();
  return value;
}

function mapEpitaphRow(row: EpitaphRow): EpitaphItem {
  return {
    id: row.id,
    entity_id: row.entity_id,
    author_name: row.author_name,
    content: row.content,
    years_used: row.years_used ?? undefined,
    candle_lit: row.candle_lit,
    offering_type: row.offering_type ?? 'CANDLE',
    hearts: row.hearts ?? 1,
    country_code: row.country_code ?? undefined,
    status: row.status,
    created_at: toIso(row.created_at),
  };
}

function mapEntityRow(row: EntityRow, entityEpitaphs: EpitaphItem[] = []): GraveEntity {
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    tagline: row.tagline,
    description: row.description,
    category: row.category,
    status: row.status,
    status_reason: row.status_reason ?? undefined,
    founded_year: row.founded_year,
    death_date: row.death_date ?? undefined,
    death_year: row.death_year ?? undefined,
    lifespan: row.lifespan,
    cause_of_death_summary: row.cause_of_death_summary,
    cause_category: row.cause_category,
    logo_url: row.logo_url,
    hero_image_url: row.hero_image_url ?? undefined,
    primary_domain: row.primary_domain,
    popularity_peak: row.popularity_peak ?? undefined,
    peak_users: row.peak_users ?? undefined,
    country: row.country,
    parent_company: row.parent_company ?? undefined,
    confidence_score: row.confidence_score,
    candle_count: row.candle_count,
    is_verified: row.is_verified,
    verified_at: toIso(row.verified_at),
    created_at: toIso(row.created_at),
    updated_at: toIso(row.updated_at),
    last_known_state: row.last_known_state,
    final_moments: row.final_moments,
    timeline: row.timeline ?? [],
    evidence: row.evidence ?? [],
    successors: row.successors ?? [],
    archives: row.archives ?? [],
    risk_signals: row.risk_signals ?? [],
    related_slugs: row.related_slugs ?? [],
    epitaphs: entityEpitaphs,
  };
}

function mapSubmissionRow(row: SubmissionRow): UserSubmission {
  return {
    id: row.id,
    service_name: row.service_name,
    url: row.url,
    what_happened: row.what_happened,
    shutdown_date: row.shutdown_date ?? undefined,
    sources: row.sources,
    submitter_memory: row.submitter_memory ?? undefined,
    submitter_email: row.submitter_email ?? undefined,
    status: row.status,
    created_at: toIso(row.created_at),
  };
}

function mapCandidateRow(row: CandidateRow): DiscoveryCandidate {
  return {
    id: row.id,
    service_name: row.service_name,
    domain: row.domain,
    category: row.category,
    detected_signals: row.detected_signals ?? [],
    confidence_score: row.confidence_score,
    raw_evidence: row.raw_evidence,
    status: row.status,
    created_at: toIso(row.created_at),
  };
}

function groupEpitaphsBySlug(rows: EpitaphRow[]): Map<string, EpitaphItem[]> {
  const map = new Map<string, EpitaphItem[]>();
  for (const row of rows) {
    const key = row.entity_slug.toLowerCase();
    const list = map.get(key) || [];
    list.push(mapEpitaphRow(row));
    map.set(key, list);
  }
  return map;
}

export const postgresStore = {
  async getStats(): Promise<GraveyardStats> {
    const db = getDb();
    const [entityStats] = await db
      .select({
        total_archived: sql<number>`count(*)::int`,
        confirmed_dead: sql<number>`count(*) filter (where ${entities.status} = 'CONFIRMED_DEAD')::int`,
        abandoned: sql<number>`count(*) filter (where ${entities.status} = 'ABANDONED')::int`,
        zombie_services: sql<number>`count(*) filter (where ${entities.status} = 'ZOMBIE')::int`,
        at_risk: sql<number>`count(*) filter (where ${entities.status} = 'AT_RISK')::int`,
        offline: sql<number>`count(*) filter (where ${entities.status} = 'OFFLINE')::int`,
        total_candles_lit: sql<number>`coalesce(sum(${entities.candle_count}), 0)::int`,
      })
      .from(entities);

    const [epitaphStats] = await db
      .select({
        total_epitaphs: sql<number>`count(*)::int`,
      })
      .from(epitaphs);

    return {
      total_archived: entityStats?.total_archived ?? 0,
      confirmed_dead: entityStats?.confirmed_dead ?? 0,
      abandoned: entityStats?.abandoned ?? 0,
      zombie_services: entityStats?.zombie_services ?? 0,
      at_risk: entityStats?.at_risk ?? 0,
      offline: entityStats?.offline ?? 0,
      total_candles_lit: entityStats?.total_candles_lit ?? 0,
      total_epitaphs: epitaphStats?.total_epitaphs ?? 0,
    };
  },

  async getAllEntities(params?: {
    search?: string;
    category?: string;
    status?: string;
    yearFrom?: number;
    yearTo?: number;
    cause?: string;
    sort?: 'recently_buried' | 'name' | 'candles' | 'oldest' | 'newest';
  }): Promise<GraveEntity[]> {
    const db = getDb();
    const [entityRows, epitaphRows] = await Promise.all([
      db.select().from(entities),
      db.select().from(epitaphs).orderBy(desc(epitaphs.created_at)),
    ]);

    const epitaphMap = groupEpitaphsBySlug(epitaphRows);
    let result = entityRows.map((row) =>
      mapEntityRow(row, epitaphMap.get(row.slug.toLowerCase()) || [])
    );

    if (params?.status && params.status !== 'ALL') {
      result = result.filter(
        (e) => e.status.toUpperCase() === params.status?.toUpperCase()
      );
    }

    if (params?.category && params.category !== 'ALL') {
      result = result.filter(
        (e) => e.category.toLowerCase() === params.category?.toLowerCase()
      );
    }

    if (params?.cause && params.cause !== 'ALL') {
      result = result.filter(
        (e) => e.cause_category.toLowerCase() === params.cause?.toLowerCase()
      );
    }

    if (params?.yearFrom) {
      result = result.filter(
        (e) => (e.death_year || e.founded_year) >= params.yearFrom!
      );
    }

    if (params?.yearTo) {
      result = result.filter(
        (e) => (e.death_year || e.founded_year) <= params.yearTo!
      );
    }

    if (params?.search) {
      result = rankEntitiesByQuery(result, params.search);
    } else if (params?.sort === 'candles') {
      result.sort((a, b) => b.candle_count - a.candle_count);
    } else if (params?.sort === 'name') {
      result.sort((a, b) => a.name.localeCompare(b.name));
    } else if (params?.sort === 'oldest') {
      result.sort((a, b) => a.founded_year - b.founded_year);
    } else {
      result.sort((a, b) => (b.death_year || 2024) - (a.death_year || 2024));
    }

    return result;
  },

  async getEntityBySlug(slug: string): Promise<GraveEntity | null> {
    const db = getDb();
    const [row] = await db
      .select()
      .from(entities)
      .where(sql`lower(${entities.slug}) = lower(${slug})`)
      .limit(1);

    if (!row) return null;

    const epRows = await db
      .select()
      .from(epitaphs)
      .where(sql`lower(${epitaphs.entity_slug}) = lower(${row.slug})`)
      .orderBy(desc(epitaphs.created_at));

    return mapEntityRow(row, epRows.map(mapEpitaphRow));
  },

  async getRandomEntity(excludeSlug?: string): Promise<GraveEntity> {
    const db = getDb();
    const query = excludeSlug
      ? db
          .select()
          .from(entities)
          .where(ne(entities.slug, excludeSlug))
          .orderBy(sql`random()`)
          .limit(1)
      : db.select().from(entities).orderBy(sql`random()`).limit(1);

    let [row] = await query;
    if (!row) {
      [row] = await db.select().from(entities).orderBy(asc(entities.slug)).limit(1);
    }
    if (!row) {
      throw new Error('No entities found in database.');
    }

    const epRows = await db
      .select()
      .from(epitaphs)
      .where(eq(epitaphs.entity_slug, row.slug))
      .orderBy(desc(epitaphs.created_at));

    return mapEntityRow(row, epRows.map(mapEpitaphRow));
  },

  async getRecentlyBuried(limit = 12): Promise<GraveEntity[]> {
    const db = getDb();
    const rows = await db
      .select()
      .from(entities)
      .where(inArray(entities.status, ['CONFIRMED_DEAD', 'ZOMBIE']))
      .orderBy(desc(sql`coalesce(${entities.death_year}, 2024)`))
      .limit(limit);

    if (rows.length === 0) return [];
    const slugs = rows.map((r) => r.slug);
    const epRows = await db
      .select()
      .from(epitaphs)
      .where(inArray(epitaphs.entity_slug, slugs))
      .orderBy(desc(epitaphs.created_at));

    const epitaphMap = groupEpitaphsBySlug(epRows);
    return rows.map((r) => mapEntityRow(r, epitaphMap.get(r.slug.toLowerCase()) || []));
  },

  async getRecentlyUpdated(limit = 8): Promise<GraveEntity[]> {
    const db = getDb();
    const rows = await db
      .select()
      .from(entities)
      .orderBy(desc(entities.updated_at), desc(sql`coalesce(${entities.death_year}, 2024)`))
      .limit(limit);

    if (rows.length === 0) return [];
    const slugs = rows.map((r) => r.slug);
    const epRows = await db
      .select()
      .from(epitaphs)
      .where(inArray(epitaphs.entity_slug, slugs))
      .orderBy(desc(epitaphs.created_at));

    const epitaphMap = groupEpitaphsBySlug(epRows);
    return rows.map((r) => mapEntityRow(r, epitaphMap.get(r.slug.toLowerCase()) || []));
  },

  async getAtRiskEntities(): Promise<GraveEntity[]> {
    const db = getDb();
    const rows = await db
      .select()
      .from(entities)
      .where(eq(entities.status, 'AT_RISK'))
      .orderBy(desc(entities.confidence_score));

    return rows.map((r) => mapEntityRow(r, []));
  },

  async getTimelineEntities(category?: string): Promise<Record<number, GraveEntity[]>> {
    const all = await this.getAllEntities({ category });
    const grouped: Record<number, GraveEntity[]> = {};
    for (const e of all) {
      const year = e.death_year || e.founded_year;
      if (!grouped[year]) grouped[year] = [];
      grouped[year].push(e);
    }
    return grouped;
  },

  async lightCandle(slug: string): Promise<number> {
    const db = getDb();
    const [updated] = await db
      .update(entities)
      .set({
        candle_count: sql`${entities.candle_count} + 1`,
        updated_at: new Date(),
      })
      .where(sql`lower(${entities.slug}) = lower(${slug})`)
      .returning({ candle_count: entities.candle_count });

    return updated?.candle_count ?? 0;
  },

  async getOfferings(slug: string): Promise<GraveOfferings> {
    const db = getDb();
    const [existing] = await db
      .select()
      .from(graveOfferings)
      .where(sql`lower(${graveOfferings.entity_slug}) = lower(${slug})`)
      .limit(1);

    if (existing) {
      return {
        candles: existing.candles,
        roses: existing.roses,
        floppy_disks: existing.floppy_disks,
        bells_tolled: existing.bells_tolled,
      };
    }

    const [ent] = await db
      .select({ slug: entities.slug, candle_count: entities.candle_count })
      .from(entities)
      .where(sql`lower(${entities.slug}) = lower(${slug})`)
      .limit(1);

    const targetSlug = ent?.slug || slug;
    const defaultCandles = ent?.candle_count || 1200;
    const initial: GraveOfferings = {
      candles: defaultCandles,
      roses: Math.round(defaultCandles * 0.4),
      floppy_disks: Math.round(defaultCandles * 0.25),
      bells_tolled: Math.round(defaultCandles * 0.15),
    };

    await db
      .insert(graveOfferings)
      .values({
        entity_slug: targetSlug,
        candles: initial.candles,
        roses: initial.roses,
        floppy_disks: initial.floppy_disks,
        bells_tolled: initial.bells_tolled,
      })
      .onConflictDoNothing();

    const [created] = await db
      .select()
      .from(graveOfferings)
      .where(eq(graveOfferings.entity_slug, targetSlug))
      .limit(1);

    return created
      ? {
          candles: created.candles,
          roses: created.roses,
          floppy_disks: created.floppy_disks,
          bells_tolled: created.bells_tolled,
        }
      : initial;
  },

  async recordOffering(slug: string, kind: OfferingKind): Promise<GraveOfferings> {
    const db = getDb();
    await this.getOfferings(slug);

    const [ent] = await db
      .select({ slug: entities.slug })
      .from(entities)
      .where(sql`lower(${entities.slug}) = lower(${slug})`)
      .limit(1);
    const targetSlug = ent?.slug || slug;

    const updateSet: Record<string, any> = { updated_at: new Date() };
    if (kind === 'CANDLE') {
      updateSet.candles = sql`${graveOfferings.candles} + 1`;
    } else if (kind === 'ROSE') {
      updateSet.roses = sql`${graveOfferings.roses} + 1`;
    } else if (kind === 'FLOPPY') {
      updateSet.floppy_disks = sql`${graveOfferings.floppy_disks} + 1`;
    } else if (kind === 'BELL') {
      updateSet.bells_tolled = sql`${graveOfferings.bells_tolled} + 1`;
    }

    const [updated] = await db
      .update(graveOfferings)
      .set(updateSet)
      .where(eq(graveOfferings.entity_slug, targetSlug))
      .returning();

    if (kind === 'CANDLE') {
      await this.lightCandle(targetSlug);
    }

    return {
      candles: updated.candles,
      roses: updated.roses,
      floppy_disks: updated.floppy_disks,
      bells_tolled: updated.bells_tolled,
    };
  },

  async heartEpitaph(slug: string, epitaphId: string): Promise<number> {
    const db = getDb();
    const [updated] = await db
      .update(epitaphs)
      .set({ hearts: sql`${epitaphs.hearts} + 1` })
      .where(
        sql`${epitaphs.id} = ${epitaphId} AND lower(${epitaphs.entity_slug}) = lower(${slug})`
      )
      .returning({ hearts: epitaphs.hearts });

    return updated?.hearts ?? 0;
  },

  async addEpitaph(
    slug: string,
    epitaph: {
      author_name: string;
      content: string;
      years_used?: string;
      offering_type?: OfferingKind;
      country_code?: string;
    }
  ): Promise<EpitaphItem | null> {
    const db = getDb();
    const [entity] = await db
      .select({ id: entities.id, slug: entities.slug })
      .from(entities)
      .where(sql`lower(${entities.slug}) = lower(${slug})`)
      .limit(1);

    if (!entity) return null;

    const id = `ep-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const [inserted] = await db
      .insert(epitaphs)
      .values({
        id,
        entity_id: entity.id,
        entity_slug: entity.slug,
        author_name: epitaph.author_name.trim() || 'Anonymous Pilgrim',
        content: epitaph.content.trim(),
        years_used: epitaph.years_used?.trim() || null,
        candle_lit: true,
        offering_type: epitaph.offering_type || 'CANDLE',
        hearts: 1,
        country_code: epitaph.country_code || null,
        status: 'APPROVED',
      })
      .returning();

    if (epitaph.offering_type) {
      await this.recordOffering(entity.slug, epitaph.offering_type);
    } else {
      await this.lightCandle(entity.slug);
    }

    return mapEpitaphRow(inserted);
  },

  async submitCandidate(
    sub: Omit<UserSubmission, 'id' | 'status' | 'created_at'>
  ): Promise<UserSubmission> {
    const db = getDb();
    const id = `sub-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`;
    const [inserted] = await db
      .insert(userSubmissions)
      .values({
        id,
        service_name: sub.service_name.trim(),
        url: sub.url.trim(),
        what_happened: sub.what_happened.trim(),
        shutdown_date: sub.shutdown_date?.trim() || null,
        sources: sub.sources.trim(),
        submitter_memory: sub.submitter_memory?.trim() || null,
        submitter_email: sub.submitter_email?.trim() || null,
        status: 'PENDING',
      })
      .returning();

    return mapSubmissionRow(inserted);
  },

  async getAllSubmissions(): Promise<UserSubmission[]> {
    const db = getDb();
    const rows = await db
      .select()
      .from(userSubmissions)
      .orderBy(desc(userSubmissions.created_at));
    return rows.map(mapSubmissionRow);
  },

  async updateSubmissionStatus(
    id: string,
    status: UserSubmission['status']
  ): Promise<boolean> {
    const db = getDb();
    const updated = await db
      .update(userSubmissions)
      .set({ status })
      .where(eq(userSubmissions.id, id))
      .returning({ id: userSubmissions.id });
    return updated.length > 0;
  },

  async getDiscoveryCandidates(): Promise<DiscoveryCandidate[]> {
    const db = getDb();
    const rows = await db
      .select()
      .from(discoveryCandidates)
      .orderBy(desc(discoveryCandidates.created_at));
    return rows.map(mapCandidateRow);
  },

  async addDiscoveryCandidate(
    candidate: Omit<DiscoveryCandidate, 'id' | 'created_at'>
  ): Promise<DiscoveryCandidate> {
    const db = getDb();
    const id = `dc-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`;
    const [inserted] = await db
      .insert(discoveryCandidates)
      .values({
        id,
        service_name: candidate.service_name,
        domain: candidate.domain,
        category: candidate.category,
        detected_signals: candidate.detected_signals || [],
        confidence_score: candidate.confidence_score,
        raw_evidence: candidate.raw_evidence || '',
        status: candidate.status || 'PENDING',
      })
      .returning();

    return mapCandidateRow(inserted);
  },

  async updateCandidateStatus(
    id: string,
    status: DiscoveryCandidate['status']
  ): Promise<boolean> {
    const db = getDb();
    const updated = await db
      .update(discoveryCandidates)
      .set({ status })
      .where(eq(discoveryCandidates.id, id))
      .returning({ id: discoveryCandidates.id });
    return updated.length > 0;
  },

  async saveEntity(entityData: GraveEntity): Promise<GraveEntity> {
    const db = getDb();
    const now = new Date();
    const id = entityData.id || `grave-${Date.now()}`;

    const [saved] = await db
      .insert(entities)
      .values({
        id,
        slug: entityData.slug,
        name: entityData.name,
        tagline: entityData.tagline || '',
        description: entityData.description,
        category: entityData.category,
        status: entityData.status,
        status_reason: entityData.status_reason || null,
        founded_year: entityData.founded_year,
        death_date: entityData.death_date || null,
        death_year: entityData.death_year ?? null,
        lifespan: entityData.lifespan,
        cause_of_death_summary: entityData.cause_of_death_summary,
        cause_category: entityData.cause_category,
        logo_url: entityData.logo_url || '',
        hero_image_url: entityData.hero_image_url || null,
        primary_domain: entityData.primary_domain,
        popularity_peak: entityData.popularity_peak || null,
        peak_users: entityData.peak_users || null,
        country: entityData.country || 'Global',
        parent_company: entityData.parent_company || null,
        confidence_score: entityData.confidence_score ?? 90,
        candle_count: entityData.candle_count ?? 0,
        is_verified: entityData.is_verified ?? true,
        final_moments: entityData.final_moments || '',
        last_known_state: entityData.last_known_state,
        timeline: entityData.timeline || [],
        evidence: entityData.evidence || [],
        successors: entityData.successors || [],
        archives: entityData.archives || [],
        risk_signals: entityData.risk_signals || [],
        related_slugs: entityData.related_slugs || [],
        verified_at: entityData.verified_at ? new Date(entityData.verified_at) : now,
        created_at: entityData.created_at ? new Date(entityData.created_at) : now,
        updated_at: now,
      })
      .onConflictDoUpdate({
        target: entities.slug,
        set: {
          name: entityData.name,
          tagline: entityData.tagline || '',
          description: entityData.description,
          category: entityData.category,
          status: entityData.status,
          status_reason: entityData.status_reason || null,
          founded_year: entityData.founded_year,
          death_date: entityData.death_date || null,
          death_year: entityData.death_year ?? null,
          lifespan: entityData.lifespan,
          cause_of_death_summary: entityData.cause_of_death_summary,
          cause_category: entityData.cause_category,
          logo_url: entityData.logo_url || '',
          hero_image_url: entityData.hero_image_url || null,
          primary_domain: entityData.primary_domain,
          popularity_peak: entityData.popularity_peak || null,
          peak_users: entityData.peak_users || null,
          country: entityData.country || 'Global',
          parent_company: entityData.parent_company || null,
          confidence_score: entityData.confidence_score ?? 90,
          candle_count: entityData.candle_count ?? 0,
          is_verified: entityData.is_verified ?? true,
          final_moments: entityData.final_moments || '',
          last_known_state: entityData.last_known_state,
          timeline: entityData.timeline || [],
          evidence: entityData.evidence || [],
          successors: entityData.successors || [],
          archives: entityData.archives || [],
          risk_signals: entityData.risk_signals || [],
          related_slugs: entityData.related_slugs || [],
          updated_at: now,
        },
      })
      .returning();

    return mapEntityRow(saved, entityData.epitaphs || []);
  },

  async deleteEntity(slug: string): Promise<boolean> {
    const db = getDb();
    await db
      .delete(epitaphs)
      .where(sql`lower(${epitaphs.entity_slug}) = lower(${slug})`);
    await db
      .delete(graveOfferings)
      .where(sql`lower(${graveOfferings.entity_slug}) = lower(${slug})`);
    const deleted = await db
      .delete(entities)
      .where(sql`lower(${entities.slug}) = lower(${slug})`)
      .returning({ id: entities.id });
    return deleted.length > 0;
  },

  async saveDiscoveryRun(report: AutomationRunReport): Promise<void> {
    const db = getDb();
    await db
      .insert(discoveryRuns)
      .values({
        id: `run-${report.timestamp}`,
        scan_type: 'CRON',
        summary: report.summary,
        report,
        created_at: new Date(report.timestamp),
      })
      .onConflictDoNothing();
  },

  async getDiscoveryRuns(limit = 50): Promise<AutomationRunReport[]> {
    const db = getDb();
    const rows = await db
      .select()
      .from(discoveryRuns)
      .orderBy(desc(discoveryRuns.created_at))
      .limit(limit);
    return rows.map((r) => r.report as AutomationRunReport);
  },
};

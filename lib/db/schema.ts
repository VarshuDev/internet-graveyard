import {
  pgTable,
  varchar,
  text,
  integer,
  boolean,
  timestamp,
  jsonb,
  index,
} from 'drizzle-orm/pg-core';
import type {
  LastKnownState,
  TimelineEvent,
  EvidenceItem,
  SuccessorItem,
  ArchiveSnapshot,
  RiskSignal,
  GraveStatus,
  GraveCategory,
  CauseCategory,
  OfferingKind,
} from '@/types/graveyard';

// 1. Entities (Core digital cemetery records)
export const entities = pgTable(
  'entities',
  {
    id: varchar('id', { length: 128 }).primaryKey(),
    slug: varchar('slug', { length: 255 }).notNull().unique(),
    name: varchar('name', { length: 255 }).notNull(),
    tagline: text('tagline').notNull().default(''),
    description: text('description').notNull(),
    category: varchar('category', { length: 100 }).$type<GraveCategory>().notNull(),
    status: varchar('status', { length: 50 }).$type<GraveStatus>().notNull().default('CONFIRMED_DEAD'),
    status_reason: text('status_reason'),
    founded_year: integer('founded_year').notNull(),
    death_date: varchar('death_date', { length: 100 }),
    death_year: integer('death_year'),
    lifespan: varchar('lifespan', { length: 64 }).notNull(),
    cause_of_death_summary: text('cause_of_death_summary').notNull(),
    cause_category: varchar('cause_category', { length: 100 }).$type<CauseCategory>().notNull(),
    logo_url: text('logo_url').notNull().default(''),
    hero_image_url: text('hero_image_url'),
    primary_domain: varchar('primary_domain', { length: 255 }).notNull(),
    popularity_peak: varchar('popularity_peak', { length: 255 }),
    peak_users: varchar('peak_users', { length: 255 }),
    country: varchar('country', { length: 100 }).notNull().default('Global'),
    parent_company: varchar('parent_company', { length: 255 }),
    confidence_score: integer('confidence_score').notNull().default(90),
    candle_count: integer('candle_count').notNull().default(0),
    is_verified: boolean('is_verified').notNull().default(true),
    final_moments: text('final_moments').notNull().default(''),
    last_known_state: jsonb('last_known_state').$type<LastKnownState>().notNull(),
    timeline: jsonb('timeline').$type<TimelineEvent[]>().default([]),
    evidence: jsonb('evidence').$type<EvidenceItem[]>().default([]),
    successors: jsonb('successors').$type<SuccessorItem[]>().default([]),
    archives: jsonb('archives').$type<ArchiveSnapshot[]>().default([]),
    risk_signals: jsonb('risk_signals').$type<RiskSignal[]>().default([]),
    related_slugs: jsonb('related_slugs').$type<string[]>().default([]),
    verified_at: timestamp('verified_at', { withTimezone: true }).defaultNow().notNull(),
    created_at: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updated_at: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => ({
    slugIdx: index('idx_entities_slug').on(table.slug),
    statusIdx: index('idx_entities_status').on(table.status),
    categoryIdx: index('idx_entities_category').on(table.category),
    deathYearIdx: index('idx_entities_death_year').on(table.death_year),
  })
);

// 2. Community Epitaphs
export const epitaphs = pgTable(
  'epitaphs',
  {
    id: varchar('id', { length: 128 }).primaryKey(),
    entity_id: varchar('entity_id', { length: 128 }).notNull(),
    entity_slug: varchar('entity_slug', { length: 255 }).notNull(),
    author_name: varchar('author_name', { length: 100 }).notNull(),
    content: text('content').notNull(),
    years_used: varchar('years_used', { length: 64 }),
    candle_lit: boolean('candle_lit').notNull().default(true),
    offering_type: varchar('offering_type', { length: 32 }).$type<OfferingKind>().default('CANDLE'),
    hearts: integer('hearts').notNull().default(1),
    country_code: varchar('country_code', { length: 16 }),
    status: varchar('status', { length: 32 }).$type<'APPROVED' | 'PENDING' | 'REJECTED'>().notNull().default('APPROVED'),
    created_at: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => ({
    entitySlugIdx: index('idx_epitaphs_entity_slug').on(table.entity_slug),
  })
);

// 3. Grave Offerings Tally
export const graveOfferings = pgTable('grave_offerings', {
  entity_slug: varchar('entity_slug', { length: 255 }).primaryKey(),
  candles: integer('candles').notNull().default(0),
  roses: integer('roses').notNull().default(0),
  floppy_disks: integer('floppy_disks').notNull().default(0),
  bells_tolled: integer('bells_tolled').notNull().default(0),
  updated_at: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

// 4. Community User Submissions
export const userSubmissions = pgTable('user_submissions', {
  id: varchar('id', { length: 128 }).primaryKey(),
  service_name: varchar('service_name', { length: 255 }).notNull(),
  url: text('url').notNull(),
  what_happened: text('what_happened').notNull(),
  shutdown_date: varchar('shutdown_date', { length: 100 }),
  sources: text('sources').notNull(),
  submitter_memory: text('submitter_memory'),
  submitter_email: varchar('submitter_email', { length: 255 }),
  status: varchar('status', { length: 32 }).$type<'PENDING' | 'INVESTIGATING' | 'APPROVED' | 'REJECTED'>().notNull().default('PENDING'),
  created_at: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

// 5. Discovery Candidates (Bot / Scraper Moderation Queue)
export const discoveryCandidates = pgTable('discovery_candidates', {
  id: varchar('id', { length: 128 }).primaryKey(),
  service_name: varchar('service_name', { length: 255 }).notNull(),
  domain: varchar('domain', { length: 255 }).notNull(),
  category: varchar('category', { length: 100 }).$type<GraveCategory>().notNull(),
  detected_signals: jsonb('detected_signals').$type<string[]>().notNull().default([]),
  confidence_score: integer('confidence_score').notNull(),
  raw_evidence: text('raw_evidence').notNull().default(''),
  status: varchar('status', { length: 32 }).$type<'PENDING' | 'APPROVED' | 'REJECTED' | 'INVESTIGATING'>().notNull().default('PENDING'),
  created_at: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

// 6. Automated Archaeology Cron / Discovery Runs
export const discoveryRuns = pgTable('discovery_runs', {
  id: varchar('id', { length: 128 }).primaryKey(),
  scan_type: varchar('scan_type', { length: 64 }).notNull().default('CRON'),
  summary: text('summary').notNull(),
  report: jsonb('report').$type<Record<string, any>>().notNull(),
  created_at: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

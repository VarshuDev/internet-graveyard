-- Neon Serverless PostgreSQL Schema for INTERNET GRAVEYARD
-- Matches Drizzle schema in lib/db/schema.ts

CREATE TABLE IF NOT EXISTS entities (
    id VARCHAR(128) PRIMARY KEY,
    slug VARCHAR(255) UNIQUE NOT NULL,
    name VARCHAR(255) NOT NULL,
    tagline TEXT NOT NULL DEFAULT '',
    description TEXT NOT NULL,
    category VARCHAR(100) NOT NULL,
    status VARCHAR(50) NOT NULL DEFAULT 'CONFIRMED_DEAD',
    status_reason TEXT,
    founded_year INT NOT NULL,
    death_date VARCHAR(100),
    death_year INT,
    lifespan VARCHAR(64) NOT NULL,
    cause_of_death_summary TEXT NOT NULL,
    cause_category VARCHAR(100) NOT NULL,
    logo_url TEXT NOT NULL DEFAULT '',
    hero_image_url TEXT,
    primary_domain VARCHAR(255) NOT NULL,
    popularity_peak VARCHAR(255),
    peak_users VARCHAR(255),
    country VARCHAR(100) NOT NULL DEFAULT 'Global',
    parent_company VARCHAR(255),
    confidence_score INT NOT NULL DEFAULT 90,
    candle_count INT NOT NULL DEFAULT 0,
    is_verified BOOLEAN NOT NULL DEFAULT TRUE,
    final_moments TEXT NOT NULL DEFAULT '',
    last_known_state JSONB NOT NULL,
    timeline JSONB DEFAULT '[]'::jsonb,
    evidence JSONB DEFAULT '[]'::jsonb,
    successors JSONB DEFAULT '[]'::jsonb,
    archives JSONB DEFAULT '[]'::jsonb,
    risk_signals JSONB DEFAULT '[]'::jsonb,
    related_slugs JSONB DEFAULT '[]'::jsonb,
    verified_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS epitaphs (
    id VARCHAR(128) PRIMARY KEY,
    entity_id VARCHAR(128) NOT NULL,
    entity_slug VARCHAR(255) NOT NULL,
    author_name VARCHAR(100) NOT NULL,
    content TEXT NOT NULL,
    years_used VARCHAR(64),
    candle_lit BOOLEAN NOT NULL DEFAULT TRUE,
    offering_type VARCHAR(32) DEFAULT 'CANDLE',
    hearts INT NOT NULL DEFAULT 1,
    country_code VARCHAR(16),
    status VARCHAR(32) NOT NULL DEFAULT 'APPROVED',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS grave_offerings (
    entity_slug VARCHAR(255) PRIMARY KEY,
    candles INT NOT NULL DEFAULT 0,
    roses INT NOT NULL DEFAULT 0,
    floppy_disks INT NOT NULL DEFAULT 0,
    bells_tolled INT NOT NULL DEFAULT 0,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS user_submissions (
    id VARCHAR(128) PRIMARY KEY,
    service_name VARCHAR(255) NOT NULL,
    url TEXT NOT NULL,
    what_happened TEXT NOT NULL,
    shutdown_date VARCHAR(100),
    sources TEXT NOT NULL,
    submitter_memory TEXT,
    submitter_email VARCHAR(255),
    status VARCHAR(32) NOT NULL DEFAULT 'PENDING',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS discovery_candidates (
    id VARCHAR(128) PRIMARY KEY,
    service_name VARCHAR(255) NOT NULL,
    domain VARCHAR(255) NOT NULL,
    category VARCHAR(100) NOT NULL,
    detected_signals JSONB NOT NULL DEFAULT '[]'::jsonb,
    confidence_score INT NOT NULL,
    raw_evidence TEXT NOT NULL DEFAULT '',
    status VARCHAR(32) NOT NULL DEFAULT 'PENDING',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS discovery_runs (
    id VARCHAR(128) PRIMARY KEY,
    scan_type VARCHAR(64) NOT NULL DEFAULT 'CRON',
    summary TEXT NOT NULL,
    report JSONB NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_entities_slug ON entities(slug);
CREATE INDEX IF NOT EXISTS idx_entities_status ON entities(status);
CREATE INDEX IF NOT EXISTS idx_entities_category ON entities(category);
CREATE INDEX IF NOT EXISTS idx_entities_death_year ON entities(death_year);
CREATE INDEX IF NOT EXISTS idx_epitaphs_entity_slug ON epitaphs(entity_slug);

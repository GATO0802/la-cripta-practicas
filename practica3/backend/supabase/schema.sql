-- Ejecutar una vez en Supabase > SQL Editor.
-- El esquema p3 no debe agregarse a los esquemas expuestos por la Data API.
CREATE SCHEMA IF NOT EXISTS extensions;
CREATE EXTENSION IF NOT EXISTS vector WITH SCHEMA extensions;
CREATE SCHEMA IF NOT EXISTS p3;

REVOKE ALL ON SCHEMA p3 FROM PUBLIC;
REVOKE ALL ON ALL TABLES IN SCHEMA p3 FROM PUBLIC;
REVOKE ALL ON SCHEMA p3 FROM anon, authenticated, service_role;
REVOKE ALL ON ALL TABLES IN SCHEMA p3 FROM anon, authenticated, service_role;

CREATE TABLE IF NOT EXISTS p3.conversations (
    id uuid PRIMARY KEY,
    owner_id uuid NOT NULL,
    title text NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS p3_conversations_owner_updated_idx
    ON p3.conversations (owner_id, updated_at DESC);

CREATE TABLE IF NOT EXISTS p3.knowledge_chunks (
    id uuid PRIMARY KEY,
    owner_id uuid NOT NULL,
    content text NOT NULL,
    source text NOT NULL,
    page integer,
    embedding extensions.vector(768) NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS p3_knowledge_owner_source_idx
    ON p3.knowledge_chunks (owner_id, source);

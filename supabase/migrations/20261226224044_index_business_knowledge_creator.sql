-- Index the business knowledge creator foreign key for efficient deletes and joins.
create index business_knowledge_created_by_idx on public.business_knowledge(created_by);

import { integer, sqliteTable, text } from 'drizzle-orm/sqlite-core';

export const projects = sqliteTable('projects', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  path: text('path').notNull(),
  gitUrl: text('git_url'),
  createdAt: text('created_at').notNull(),
});

export const runs = sqliteTable('runs', {
  id: text('id').primaryKey(),
  projectId: text('project_id')
    .notNull()
    .references(() => projects.id, { onDelete: 'cascade' }),
  status: text('status').notNull(), // queued | running | completed | failed
  branch: text('branch'),
  baselineJson: text('baseline_json'),
  finalJson: text('final_json'),
  healthScore: integer('health_score').notNull().default(100),
  healthBreakdownJson: text('health_breakdown_json'),
  toolSummariesJson: text('tool_summaries_json'),
  reportMarkdown: text('report_markdown'),
  logsJson: text('logs_json'),
  error: text('error'),
  startedAt: text('started_at').notNull(),
  finishedAt: text('finished_at'),
});

export const findings = sqliteTable('findings', {
  id: text('id').primaryKey(),
  runId: text('run_id')
    .notNull()
    .references(() => runs.id, { onDelete: 'cascade' }),
  tool: text('tool').notNull(),
  category: text('category').notNull().default('lint'),
  file: text('file').notNull(),
  line: integer('line'),
  rule: text('rule').notNull(),
  message: text('message').notNull(),
  severity: text('severity').notNull(), // info | warning | error
  bucket: text('bucket').notNull(), // SAFE | REVIEW | REPORT_ONLY
  autoFixable: integer('auto_fixable', { mode: 'boolean' }).notNull().default(false),
  status: text('status').notNull().default('pending'), // pending | approved | skipped | applied | reverted
  diff: text('diff'),
  reason: text('reason'),
  dynamicUsageDetected: integer('dynamic_usage_detected', { mode: 'boolean' })
    .notNull()
    .default(false),
});

export const settings = sqliteTable('settings', {
  id: text('id').primaryKey(),
  projectId: text('project_id').references(() => projects.id, { onDelete: 'cascade' }),
  configJson: text('config_json').notNull(),
});

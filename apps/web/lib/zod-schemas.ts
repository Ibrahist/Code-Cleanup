import { z } from 'zod';

export const createProjectSchema = z
  .object({
    name: z.string().trim().min(1, 'Project name is required').max(120),
    path: z.string().trim().optional(),
    gitUrl: z
      .string()
      .trim()
      .url('Must be a valid Git repository URL')
      .refine((u) => u.startsWith('https://') || u.startsWith('http://'), {
        message: 'Only http(s) Git URLs are allowed',
      })
      .optional(),
  })
  .refine((data) => Boolean(data.path) || Boolean(data.gitUrl), {
    message: 'Provide either a local project path or a Git URL',
  });

export const startRunSchema = z.object({
  projectId: z.string().trim().min(1),
  dryRun: z.boolean().default(true),
  runBaseline: z.boolean().default(true),
});

export const applyFixesSchema = z.object({
  findingIds: z.array(z.string().min(1)).min(1, 'Select at least one finding'),
  branchName: z
    .string()
    .trim()
    .regex(/^cleanup\/[a-zA-Z0-9._-]+$/, 'Branch must start with cleanup/')
    .optional(),
  allowUnverified: z.boolean().optional(),
});

export const updateFindingStatusSchema = z.object({
  findingId: z.string().min(1),
  status: z.enum(['pending', 'approved', 'skipped']),
});

export const explainSchema = z.object({
  findingId: z.string().min(1),
  runId: z.string().min(1),
});

export const cleanupConfigSchema = z.object({
  ignorePaths: z.array(z.string().trim().min(1)).default([]),
  maxFilesPerCommit: z.number().int().min(1).max(100).default(30),
  maxDepth: z.number().int().min(1).max(20).default(4),
  maxComplexity: z.number().int().min(1).max(100).default(12),
  maxLinesPerFunction: z.number().int().min(10).max(500).default(80),
  minDuplicationTokens: z.number().int().min(10).max(500).default(50),
  ruleOverrides: z.record(z.enum(['off', 'warn', 'error'])).default({}),
  tools: z.object({
    eslint: z.boolean(),
    prettier: z.boolean(),
    knip: z.boolean(),
    depcheck: z.boolean(),
    madge: z.boolean(),
    tsc: z.boolean(),
    jscpd: z.boolean(),
    ruff: z.boolean(),
    gofmt: z.boolean(),
    'golangci-lint': z.boolean(),
    'cargo-fmt': z.boolean(),
    'cargo-clippy': z.boolean(),
  }),
});

export const updateSettingsSchema = z.object({
  projectId: z.string().optional(),
  config: cleanupConfigSchema,
});

export const scannerFindingSchema = z.object({
  id: z.string(),
  tool: z.string(),
  category: z.string(),
  file: z.string(),
  line: z.number().nullable(),
  rule: z.string(),
  message: z.string(),
  severity: z.enum(['info', 'warning', 'error']),
  bucket: z.enum(['SAFE', 'REVIEW', 'REPORT_ONLY']),
  autoFixable: z.boolean(),
  status: z.enum(['pending', 'approved', 'skipped', 'applied', 'reverted']),
  diff: z.string().optional(),
  reason: z.string().optional(),
  dynamicUsageDetected: z.boolean().optional(),
});

export const scannerOutputSchema = z.object({
  projectPath: z.string(),
  health: z.object({
    score: z.number(),
    incomplete: z.boolean().optional(),
    failedTools: z.array(z.string()).optional(),
    lintErrors: z.number(),
    lintWarnings: z.number(),
    formattingIssues: z.number(),
    deadCodeCount: z.number(),
    duplicationCount: z.number(),
    complexityHotspots: z.number(),
    typeErrors: z.number(),
    circularDeps: z.number(),
  }),
  findings: z.array(scannerFindingSchema),
  reportMarkdown: z.string(),
});

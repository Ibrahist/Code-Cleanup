export type Bucket = 'SAFE' | 'REVIEW' | 'REPORT_ONLY';

export type Severity = 'info' | 'warning' | 'error';

export type FindingStatus = 'pending' | 'approved' | 'skipped' | 'applied' | 'reverted';

export type ToolName =
  | 'eslint'
  | 'prettier'
  | 'knip'
  | 'depcheck'
  | 'madge'
  | 'tsc'
  | 'jscpd'
  | 'ruff'
  | 'gofmt'
  | 'golangci-lint'
  | 'cargo-fmt'
  | 'cargo-clippy';

export type PackageManager = 'pnpm' | 'npm' | 'yarn' | 'bun' | 'unknown';

export interface ToolAvailability {
  name: ToolName | 'git';
  installed: boolean;
  source: 'local-bin' | 'global-path' | 'npx' | 'missing';
  version?: string;
}

export interface StackInfo {
  rootPath: string;
  languages: Array<'javascript' | 'typescript' | 'python' | 'go' | 'rust'>;
  packageManager: PackageManager;
  isMonorepo: boolean;
  frameworks: string[];
  hasTypeScript: boolean;
  hasTests: boolean;
  hasBuild: boolean;
  testCommand: string[] | null;
  buildCommand: string[] | null;
  tools: ToolAvailability[];
}

export interface CleanTreeResult {
  isGitRepo: boolean;
  isClean: boolean;
  currentBranch: string | null;
  dirtyFiles: string[];
  error?: string;
}

export interface ToolToggles {
  eslint: boolean;
  prettier: boolean;
  knip: boolean;
  depcheck: boolean;
  madge: boolean;
  tsc: boolean;
  jscpd: boolean;
  ruff: boolean;
  gofmt: boolean;
  'golangci-lint': boolean;
  'cargo-fmt': boolean;
  'cargo-clippy': boolean;
}

export interface CleanupConfig {
  ignorePaths: string[];
  maxFilesPerCommit: number;
  maxDepth: number;
  maxComplexity: number;
  maxLinesPerFunction: number;
  minDuplicationTokens: number;
  ruleOverrides: Record<string, 'off' | 'warn' | 'error'>;
  tools: ToolToggles;
}

export interface Finding {
  id: string;
  tool: ToolName;
  category: string;
  file: string;
  line: number | null;
  column?: number | null;
  rule: string;
  message: string;
  severity: Severity;
  bucket: Bucket;
  autoFixable: boolean;
  status: FindingStatus;
  diff?: string;
  reason?: string;
  dynamicUsageDetected?: boolean;
}

export interface BaselineResult {
  ranTests: boolean;
  testsPassed: boolean;
  testExitCode: number | null;
  testOutput: string;
  ranBuild: boolean;
  buildPassed: boolean;
  buildExitCode: number | null;
  buildOutput: string;
  skipped?: boolean;
}

export interface ToolExecutionSummary {
  tool: ToolName;
  status: 'ran' | 'skipped-missing' | 'skipped-disabled' | 'skipped-stack' | 'failed';
  durationMs: number;
  findingsCount: number;
  message?: string;
}

export interface HealthBreakdown {
  score: number;
  incomplete?: boolean;
  failedTools?: ToolName[];
  lintErrors: number;
  lintWarnings: number;
  formattingIssues: number;
  deadCodeCount: number;
  duplicationCount: number;
  complexityHotspots: number;
  typeErrors: number;
  circularDeps: number;
}

export interface ScanProgressEvent {
  stage: 'init' | 'detect' | 'baseline' | 'scan' | 'triage' | 'diff' | 'report' | 'done' | 'error';
  message: string;
  tool?: ToolName;
  progress?: number;
  timestamp: string;
}

export interface ScanOptions {
  projectPath: string;
  allowedRoot?: string;
  dryRun?: boolean;
  runBaseline?: boolean;
  allowLocalBinaries?: boolean;
  configOverrides?: Partial<CleanupConfig>;
  onProgress?: (event: ScanProgressEvent) => void;
}

export interface ScanResult {
  projectPath: string;
  stack: StackInfo;
  cleanTree: CleanTreeResult;
  config: CleanupConfig;
  baseline: BaselineResult;
  toolSummaries: ToolExecutionSummary[];
  findings: Finding[];
  health: HealthBreakdown;
  reportMarkdown: string;
  scannedAt: string;
}

export interface RunSummary {
  id: string;
  projectId: string;
  status: 'queued' | 'running' | 'completed' | 'failed';
  branch: string | null;
  healthScore: number;
  startedAt: string;
  finishedAt: string | null;
}

export interface ApplyCommitRecord {
  category: string;
  commitSha: string | null;
  files: string[];
  findingIds: string[];
  status: 'applied' | 'reverted' | 'skipped';
  testPassed: boolean;
  message: string;
}

export interface ApplyFixesOptions {
  projectPath: string;
  allowedRoot?: string;
  findings: Finding[];
  approvedIds: string[];
  branchName?: string;
  baseline?: BaselineResult;
  configOverrides?: Partial<CleanupConfig>;
  dryRun?: boolean;
  allowUnverified?: boolean;
}

export interface ApplyResult {
  branch: string;
  commits: ApplyCommitRecord[];
  appliedIds: string[];
  revertedIds: string[];
  skippedIds: string[];
  baseline: BaselineResult | null;
  final: BaselineResult | null;
  error?: string;
}

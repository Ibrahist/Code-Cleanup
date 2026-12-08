# Dead-Code Pitfalls Checklist

Never delete code reported by `knip`, `depcheck`, or lint unused-export rules without checking every item below:

1. **Dynamic `import()` and `require(variable)`**:
   - e.g., `import(\`./plugins/\${name}\`)`, `require(modulePath)`
2. **String / reflection / registry lookups**:
   - e.g., `handlers[actionName]`, `Object.values(commands)`
3. **Public library / package exports**:
   - Entry points declared in `package.json` (`main`, `module`, `exports`, `bin`)
4. **Framework conventions**:
   - **Next.js App/Pages Router**: `page.tsx`, `layout.tsx`, `route.ts`, `loading.tsx`, `error.tsx`, `middleware.ts`, exported `GET`/`POST`/`metadata`/`generateMetadata`
   - **Express / Fastify / Hono**: route handlers and middleware mounted dynamically
   - **NestJS**: `@Controller()`, `@Injectable()`, `@Module()`, `@Get()` classes wired via DI
   - **React**: `React.lazy(() => import(...))` components
5. **Config files & test fixtures**:
   - `vitest.config.ts`, `playwright.config.ts`, `eslint.config.mjs`, `drizzle.config.ts`, `__fixtures__/*`

When any of these apply, downgrade the finding to `REPORT_ONLY` and explain why instead of deleting.

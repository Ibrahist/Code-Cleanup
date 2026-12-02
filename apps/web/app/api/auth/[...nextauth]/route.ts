import { getAuthHandlers } from '@/lib/auth';

export async function GET(req: Request) {
  const { handlers } = await getAuthHandlers();
  return handlers.GET(req as never);
}

export async function POST(req: Request) {
  const { handlers } = await getAuthHandlers();
  return handlers.POST(req as never);
}

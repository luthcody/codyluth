import { toast } from 'react-toastify';

export class ApiError extends Error {
  constructor(message: string, public status: number) {
    super(message);
  }
}

export async function api<T = any>(path: string, init: RequestInit = {}): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`/api/games${path}`, { cache: 'no-store', ...init });
  } catch {
    throw new ApiError("Can't reach the game. Check your connection.", 0);
  }
  const body = await response.json().catch(() => null);
  if (!response.ok || !body) throw new ApiError(body?.error || 'Something went wrong. Try again.', response.status);
  return body;
}

export const sendJson = (method: string, body: unknown, headers: Record<string, string> = {}): RequestInit => ({
  method,
  headers: { 'Content-Type': 'application/json', ...headers },
  body: JSON.stringify(body),
});

export const showError = (error: any) => toast.error(error.message, { toastId: error.message });

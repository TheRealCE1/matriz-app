/** Error de la API con el código y detalles que devuelve el servidor. */
export class ApiError extends Error {
  status: number;
  code: string;
  details: { path: string; message: string }[];

  constructor(status: number, code: string, message: string, details: ApiError['details'] = []) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

interface ErrorBody {
  error?: { code?: string; message?: string; details?: ApiError['details'] };
}

/**
 * URL de la API relativa a <base href> (el servidor lo fija según BASE_PATH), así la app funciona
 * en la raíz o bajo un subpath sin recompilar.
 */
export const apiUrl = (path: string) => new URL(`api${path}`, document.baseURI).toString();

/** Se emite cuando una petición responde 401: la sesión expiró (p. ej. por inactividad). */
export const SESSION_EXPIRED = 'matriz:session-expired';

async function toError(res: Response, path: string) {
  if (res.status === 401 && !path.startsWith('/auth/')) {
    window.dispatchEvent(new Event(SESSION_EXPIRED));
  }
  const data = (await res.json().catch(() => ({}))) as ErrorBody;
  return new ApiError(
    res.status,
    data.error?.code ?? 'ERROR',
    data.error?.message ?? `Error ${res.status}`,
    data.error?.details,
  );
}

let csrfToken: string | null = null;

async function getCsrfToken(force = false): Promise<string> {
  if (!csrfToken || force) {
    const res = await fetch(apiUrl('/auth/csrf'), { credentials: 'same-origin' });
    if (!res.ok) throw new ApiError(res.status, 'CSRF', 'No se pudo iniciar la sesión segura');
    csrfToken = ((await res.json()) as { token: string }).token;
  }
  return csrfToken;
}

type Options = { method?: 'GET' | 'POST' | 'PUT' | 'DELETE'; body?: unknown; form?: FormData };

/**
 * Llama a la API en el mismo origen. Añade el token CSRF en métodos que modifican datos
 * y lo renueva una vez si el servidor lo rechaza (p. ej. tras reiniciar).
 */
export async function api<T>(path: string, { method = 'GET', body, form }: Options = {}) {
  const send = async (retryCsrf: boolean): Promise<T> => {
    const headers: Record<string, string> = { Accept: 'application/json' };
    let payload: BodyInit | undefined;
    if (form) payload = form;
    else if (body !== undefined) {
      headers['Content-Type'] = 'application/json';
      payload = JSON.stringify(body);
    }
    if (method !== 'GET') headers['x-csrf-token'] = await getCsrfToken();

    const res = await fetch(apiUrl(path), {
      method,
      headers,
      body: payload,
      credentials: 'same-origin',
    });
    if (res.ok) return (res.status === 204 ? undefined : await res.json()) as T;
    const err = await toError(res, path);
    if (retryCsrf && err.code.startsWith('FST_CSRF')) {
      await getCsrfToken(true);
      return send(false);
    }
    throw err;
  };
  return send(true);
}

/** Mensaje legible para mostrar al usuario a partir de cualquier error. */
export function errorMessage(err: unknown): string {
  if (err instanceof ApiError) {
    const detail = err.details.map((d) => `${d.path ? `${d.path}: ` : ''}${d.message}`).join(' · ');
    return detail ? `${err.message}: ${detail}` : err.message;
  }
  return 'No se pudo conectar con el servidor';
}

// -----------------------------------------------------------------------------
// The one HTTP helper: a timeout on every request, an honest User-Agent, and
// errors that carry the HTTP status. The PECO map files are public JSON: no
// cookie, no key, nothing that imitates a browser.
// (From guim31/gladys-us-grid, reading JSON instead of text.)
// -----------------------------------------------------------------------------

export const REQUEST_TIMEOUT_MS = 20_000;
export const USER_AGENT = 'gladys-peco (+https://github.com/guim31/gladys-peco)';

/** A non-2xx answer, an unreachable server, or a body that is not JSON. */
export class HttpError extends Error {
  /**
   * @param {string} message
   * @param {object} [details]
   * @param {number} [details.status] HTTP status
   */
  constructor(message, { status } = {}) {
    super(message);
    this.name = 'HttpError';
    this.status = status;
  }
}

/**
 * Run one GET request and return its body as JSON.
 * @param {typeof fetch} fetchImpl
 * @param {string} url
 * @param {string} what the source named in the error messages
 */
export async function requestJson(fetchImpl, url, what) {
  let response;
  try {
    response = await fetchImpl(url, {
      headers: { 'user-agent': USER_AGENT, accept: 'application/json' },
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
  } catch (err) {
    // A DNS failure, a refused connection, the timeout: the cause names it.
    const cause = err?.cause?.code ?? err?.cause?.message ?? err?.name ?? 'network error';
    throw new HttpError(`${what} is unreachable (${cause})`);
  }
  if (!response.ok) {
    throw new HttpError(`${what} answered HTTP ${response.status}`, { status: response.status });
  }
  try {
    return await response.json();
  } catch {
    throw new HttpError(`${what} answered something that is not JSON`);
  }
}

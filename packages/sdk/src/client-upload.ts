export type ClientUploadProgress = Readonly<{ loaded: number; total: number | null }>;
/** Same cookie/header/origin contract as the SDK fetch path. XHR is used only
 * when a caller needs browser-reported multipart upload byte progress. */
export function clientUploadResponse(url: string, body: FormData, method: string, headers: Headers,
  signal: AbortSignal, progress: (event: ClientUploadProgress) => void): Promise<Response> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) { reject(new DOMException("Upload cancelled", "AbortError")); return; }
    const xhr = new XMLHttpRequest();
    const abort = () => xhr.abort();
    const clean = () => { signal.removeEventListener("abort", abort); xhr.upload.onprogress = null; };
    xhr.open(method, url); xhr.withCredentials = true;
    headers.forEach((value, key) => xhr.setRequestHeader(key, value));
    xhr.upload.onprogress = e => progress({ loaded: e.loaded, total: e.lengthComputable && e.total > 0 ? e.total : null });
    xhr.onerror = () => { clean(); reject(new TypeError("Upload network error")); };
    xhr.onabort = () => { clean(); reject(new DOMException("Upload cancelled", "AbortError")); };
    xhr.onload = () => {
      clean();
      const responseHeaders = new Headers();
      for (const key of ["content-type", "x-correlation-id", "x-aij-error-code"]) {
        const value = xhr.getResponseHeader(key); if (value) responseHeaders.set(key, value);
      }
      if (xhr.status < 200 || xhr.status > 599) { reject(new TypeError("Upload response unavailable")); return; }
      resolve(new Response(xhr.status === 204 ? null : xhr.responseText, { status: xhr.status, headers: responseHeaders }));
    };
    signal.addEventListener("abort", abort, { once: true });
    progress({ loaded: 0, total: null });
    xhr.send(body);
  });
}

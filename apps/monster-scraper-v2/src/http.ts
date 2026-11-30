const headers = {
  "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
  Accept: "application/json, text/javascript, */*; q=0.01",
  "Accept-Language": "zh-CN,zh;q=0.9,en-US;q=0.8",
  "Cache-Control": "no-cache",
};

export async function fetchText(url: string, referer = url, timeoutMs = 60_000): Promise<string> {
  let lastError: Error | undefined;
  for (let attempt = 0; attempt <= 10; attempt++) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const response = await fetch(url, { headers: { ...headers, Referer: referer }, signal: controller.signal });
      if (response.ok) return await response.text();
      if (![429, 500, 502, 503, 504, 567].includes(response.status) || attempt === 10) {
        throw new Error(`HTTP ${response.status}: ${response.statusText}`);
      }
      lastError = new Error(`HTTP ${response.status}: ${response.statusText}`);
    } catch (error) {
      lastError = error instanceof Error ? error : new Error(String(error));
      if (attempt === 10) break;
    } finally {
      clearTimeout(timeout);
    }
    await new Promise((resolve) => setTimeout(resolve, 2 ** attempt * 1000));
  }
  throw lastError ?? new Error("未知的 HTTP 錯誤");
}

export async function fetchJson<T>(url: string, referer: string): Promise<T> {
  return JSON.parse(await fetchText(url, referer)) as T;
}

export function probeEndpoint(value) {
  const url = new URL(value);
  const local = ['127.0.0.1', 'localhost'].includes(url.hostname) &&
    url.protocol === 'http:' && url.pathname === '/exec';
  const google = url.origin === 'https://script.google.com' &&
    /^\/macros\/s\/[\w-]+\/exec$/.test(url.pathname);
  if ((!local && !google) || url.username || url.password || url.search || url.hash) {
    throw new Error('請輸入本機測試端點或 GAS 正式版測試網址');
  }
  return url.href;
}

export async function callProbe(endpoint, body, signal = AbortSignal.timeout(12000)) {
  try {
    const options = { credentials: 'omit', mode: 'cors', cache: 'no-store', signal };
    if (body) {
      options.method = 'POST';
      options.headers = { 'Content-Type': 'text/plain;charset=UTF-8' };
      options.body = JSON.stringify(body);
    }
    const response = await fetch(probeEndpoint(endpoint), options);
    if (!response.ok) throw new Error('Unexpected HTTP status');
    const output = await response.json();
    if (!['ok', 'rejected', 'unknown'].includes(output?.status)) {
      throw new Error('Unexpected response');
    }
    return output;
  } catch (_) {
    return { status: 'unknown', code: 'TRANSPORT_UNCERTAIN' };
  }
}

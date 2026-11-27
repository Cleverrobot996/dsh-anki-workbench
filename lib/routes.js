/**
 * Same-origin HTTP surface for the minimal batch page. The fence mirrors the
 * host's browser-trust rule: loopback Host only, no cross-site fetch, and an
 * Origin that is either absent, the desktop shell, or the same hostname.
 */

const BASE = '/api/anki-workbench';

function header(request, name) {
  const value = request.headers?.[name];
  return typeof value === 'string' ? value : undefined;
}

function isLoopbackHostname(hostname) {
  if (hostname === 'localhost' || hostname === '[::1]' || hostname === '::1') return true;
  const parts = hostname.split('.');
  return parts.length === 4 && parts[0] === '127' && parts.every((part) => /^\d{1,3}$/.test(part) && Number(part) <= 255);
}

export function isTrustedApiRequest(request) {
  const host = header(request, 'host');
  if (host === undefined) return false;
  let hostUrl;
  try {
    hostUrl = new URL(`http://${host}`);
  } catch {
    return false;
  }
  if (!isLoopbackHostname(hostUrl.hostname)) return false;
  if (header(request, 'sec-fetch-site') === 'cross-site') return false;
  const origin = header(request, 'origin');
  if (origin === undefined) return true;
  if (origin === 'dsh-app://app') return true;
  try {
    return new URL(origin).hostname === hostUrl.hostname;
  } catch {
    return false;
  }
}

async function readJsonBody(req, limit = 1 << 20) {
  const chunks = [];
  let total = 0;
  for await (const chunk of req) {
    const buffer = Buffer.from(chunk);
    total += buffer.length;
    if (total > limit) throw new Error('请求体过大');
    chunks.push(buffer);
  }
  const text = Buffer.concat(chunks).toString('utf8');
  if (text.trim() === '') return {};
  try {
    return JSON.parse(text);
  } catch {
    throw new Error('请求体不是合法 JSON');
  }
}

function writeJson(res, status, body) {
  if (res.headersSent) {
    res.destroy?.();
    return;
  }
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
  });
  res.end(JSON.stringify(body));
}

function writeError(res, error, status = 400) {
  writeJson(res, status, { error: String(error?.message ?? error) });
}

export function createAnkiWorkbenchRoutes(runtime) {
  return [
    {
      kind: 'prefix',
      path: BASE,
      async handler(req, res) {
        if (!isTrustedApiRequest(req)) {
          writeError(res, new Error('仅允许本机访问'), 403);
          return;
        }
        const url = new URL(req.url ?? BASE, 'http://127.0.0.1');
        const sub = url.pathname.startsWith(BASE) ? url.pathname.slice(BASE.length) || '/' : url.pathname;
        try {
          if (req.method === 'GET' && sub === '/health') {
            writeJson(res, 200, await runtime.health());
            return;
          }
          if (req.method === 'GET' && sub === '/stats') {
            writeJson(res, 200, await runtime.stats());
            return;
          }
          if (req.method === 'GET' && sub === '/models') {
            writeJson(res, 200, { models: await runtime.listModels({ fresh: url.searchParams.get('fresh') === '1' }) });
            return;
          }
          if (req.method === 'GET' && sub === '/decks') {
            writeJson(res, 200, { decks: await runtime.listDecks({ fresh: url.searchParams.get('fresh') === '1' }) });
            return;
          }
          if (req.method === 'GET' && sub === '/batches') {
            writeJson(res, 200, runtime.queryBatches({
              from: url.searchParams.get('from') ?? '',
              to: url.searchParams.get('to') ?? '',
              limit: Number(url.searchParams.get('limit') ?? 0),
              offset: Number(url.searchParams.get('offset') ?? 0),
            }));
            return;
          }
          if (req.method === 'GET' && sub === '/batches/detail') {
            writeJson(res, 200, await runtime.batchDetail({ batchId: url.searchParams.get('batchId') ?? '' }));
            return;
          }
          if (req.method === 'POST' && sub === '/batches/delete-notes') {
            const body = await readJsonBody(req);
            writeJson(res, 200, await runtime.deleteBatchNotes({
              batchId: body.batchId,
              noteIds: body.noteIds,
              confirm: body.confirm === true,
            }));
            return;
          }
          if (req.method === 'POST' && sub === '/batches/delete-cards') {
            const body = await readJsonBody(req);
            writeJson(res, 200, await runtime.deleteBatchCards({
              batchId: body.batchId,
              cardIds: body.cardIds,
              confirm: body.confirm === true,
            }));
            return;
          }
          if (req.method === 'GET' && sub === '/templates') {
            writeJson(res, 200, { templates: runtime.listTemplates({ query: url.searchParams.get('q') ?? '' }) });
            return;
          }
          if (req.method === 'GET' && sub === '/templates/get') {
            writeJson(res, 200, { template: runtime.getTemplate({
              templateId: url.searchParams.get('templateId') ?? '',
              title: url.searchParams.get('title') ?? '',
            }) });
            return;
          }
          if (req.method === 'POST' && sub === '/templates/summarize') {
            const body = await readJsonBody(req);
            writeJson(res, 200, { template: await runtime.summarizeTemplateFromBatch({
              templateId: body.templateId,
              batchId: body.batchId,
              batchIds: body.batchIds,
            }) });
            return;
          }
          if (req.method === 'POST' && sub === '/templates/from-batch') {
            const body = await readJsonBody(req);
            writeJson(res, 200, await runtime.createTemplateFromBatch({
              batchId: body.batchId,
              batchIds: body.batchIds,
              title: body.title ?? '',
            }));
            return;
          }
          if (req.method === 'POST' && sub === '/templates/save') {
            const body = await readJsonBody(req);
            writeJson(res, 200, { template: await runtime.saveTemplate(body) });
            return;
          }
          if (req.method === 'POST' && sub === '/templates/delete') {
            const body = await readJsonBody(req);
            writeJson(res, 200, await runtime.deleteTemplate({ templateId: body.templateId }));
            return;
          }
          if (req.method === 'POST' && sub === '/batches/undo') {
            const body = await readJsonBody(req);
            writeJson(res, 200, await runtime.undoBatch({ batchId: String(body.batchId ?? '') }));
            return;
          }
          if (req.method === 'GET' && sub === '/voices') {
            writeJson(res, 200, await runtime.voices({ fresh: url.searchParams.get('fresh') === '1' }));
            return;
          }
          if (req.method === 'GET' && sub === '/settings') {
            writeJson(res, 200, { settings: runtime.store.getSettings() });
            return;
          }
          if (req.method === 'POST' && sub === '/settings') {
            const body = await readJsonBody(req);
            const settings = await runtime.store.updateSettings(body);
            runtime.applySettings();
            writeJson(res, 200, { settings });
            return;
          }
          if (req.method === 'GET' && sub === '/ui-request') {
            writeJson(res, 200, { open: runtime.consumeOpenRequest() });
            return;
          }
          writeError(res, new Error(`未知接口：${req.method} ${sub}`), 404);
        } catch (error) {
          writeError(res, error, 400);
        }
      },
    },
  ];
}

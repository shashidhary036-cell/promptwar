import handleVercelRequest from '../backend/dist/vercelHandler.js';

export const config = {
  api: {
    bodyParser: false,
  },
};

export default async function handler(req, res) {
  if (typeof req.url === 'string' && req.url.startsWith('/api/index')) {
    const parsed = new URL(req.url, 'http://localhost');
    const vpath = parsed.searchParams.get('__vpath');
    if (vpath !== null) {
      parsed.searchParams.delete('__vpath');
      const qs = parsed.searchParams.toString();
      req.url = `/api/${vpath}${qs ? `?${qs}` : ''}`;
    }
  }
  return handleVercelRequest(req, res);
}

import handleVercelRequest from '../backend/dist/vercelHandler.js';

export const config = {
  api: {
    bodyParser: false,
  },
};

export default async function handler(req, res) {
  return handleVercelRequest(req, res);
}

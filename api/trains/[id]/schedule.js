import vercelHandler from '../../../server/src/vercel-handler.js';

export default function handler(request, response) {
  return vercelHandler(request, response);
}

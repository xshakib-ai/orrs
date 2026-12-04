import { createApp } from './index.js';

let app;

export default async function vercelHandler(request, response) {
  app ||= createApp({ seed: false });
  return (await app)(request, response);
}

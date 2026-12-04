import { createApp } from '../server/src/index.js';

let app;

export default async function handler(request, response) {
  app ||= createApp({ seed: false });
  return (await app)(request, response);
}

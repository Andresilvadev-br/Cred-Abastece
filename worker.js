import { onRequest } from './functions/api/[route].js';

export default {
  fetch(request, env) {
    const path = new URL(request.url).pathname;
    if (path.startsWith('/api/')) {
      return onRequest({ request, env, params: { route: path.slice('/api/'.length) } });
    }
    return env.ASSETS.fetch(request);
  },
};

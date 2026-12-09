import { createApiApp } from "./apiApp";

let appPromise: ReturnType<typeof createApiApp> | undefined;

export default async function handler(req: any, res: any) {
  if (!appPromise) {
    appPromise = createApiApp();
  }
  let app;
  try {
    app = await appPromise;
  } catch (error) {
    // A failed app bootstrap must not poison every later request; retry
    // constructing the app on the next incoming request.
    appPromise = undefined;
    throw error;
  }
  return app(req, res);
}

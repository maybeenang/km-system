import app from "./index";
import { createRequestDb } from "./db/client";
import { runAutomaticClosings } from "./services/automatic-closing-service";
import type { Bindings } from "./types/env";

export default {
  fetch: app.fetch,
  async scheduled(controller: ScheduledController, env: Bindings) {
    const { db, close } = createRequestDb(env);
    try {
      await runAutomaticClosings(db, controller.scheduledTime);
    } finally {
      await close();
    }
  },
};

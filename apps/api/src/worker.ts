import app from "./index";
import { runAutomaticClosings } from "./services/automatic-closing-service";
import type { Bindings } from "./types/env";

export default {
  fetch: app.fetch,
  async scheduled(controller: ScheduledController, env: Bindings) {
    await runAutomaticClosings(env.DB, controller.scheduledTime);
  },
};

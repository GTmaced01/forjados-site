import { initBotId } from "botid/client/core";

initBotId({
  protect: [{ path: "/api/registration-challenge", method: "POST", advancedOptions: { checkLevel: "basic" } }],
});

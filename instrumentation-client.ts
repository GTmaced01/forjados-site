import { initBotId } from "botid/client/core";

initBotId({
  protect: [{ path: "/api/pagamento", method: "POST", advancedOptions: { checkLevel: "basic" } }, { path: "/api/registration-challenge", method: "POST", advancedOptions: { checkLevel: "basic" } }, { path: "/api/participacao", method: "POST", advancedOptions: { checkLevel: "basic" } }],
});

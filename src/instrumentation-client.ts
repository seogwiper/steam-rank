import { initBotId } from "botid/client/core";
import { BOT_PROTECTED_ROUTES } from "@/lib/bot-protected-routes";

initBotId({ protect: BOT_PROTECTED_ROUTES });

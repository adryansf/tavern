import type { GameModule } from "@tavern/core";
import { createRuntime } from "./runtime.ts";

export { createRuntime } from "./runtime.ts";

export const pokeidle: GameModule = {
  id: "pokeidle",
  name: "PokéIdle",
  site: "https://pokeidle.io",
  create: createRuntime,
};

export default pokeidle;

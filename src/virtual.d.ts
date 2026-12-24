declare module "virtual:@wyattjoh/astro-bun-adapter/config" {
  import type { AdapterOptions, ISROptions } from "./types.ts";

  export const host: string | boolean;
  export const port: number;
  export const server: AdapterOptions["server"];
  export const adapterDir: string;
  export const staticCacheControl: string;
  export const imageEndpointRoute: string;
  export const isr: false | ISROptions;
}

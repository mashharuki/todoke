import { createApp } from "../app";
import { apiDeps, tableFromEnv } from "./compose";
import { stageCrs } from "./crs";
import { handleHttpApi } from "./http-api";

// Runs once per cold start, before the first request.
stageCrs(new URL("./crs/", import.meta.url));
process.env.ELIGIBILITY_CIRCUIT_PATH ??= new URL("./eligibility.json", import.meta.url).pathname;

export const handler = handleHttpApi(createApp(apiDeps(process.env, tableFromEnv(process.env))));

import { MemoryRunStore } from "../src/runs/store";
import { runStoreContract } from "./contract/run-store.contract";

runStoreContract("memory", () => new MemoryRunStore());

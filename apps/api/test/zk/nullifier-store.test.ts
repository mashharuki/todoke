import { MemoryNullifierStore } from "../../src/zk/nullifier-store";
import { nullifierStoreContract } from "../contract/nullifier-store.contract";

nullifierStoreContract("memory", (clock) => new MemoryNullifierStore(() => clock.now));

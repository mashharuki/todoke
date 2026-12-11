import { MemoryRegistryStore } from "../../src/zk/registry-store";
import { registryStoreContract } from "../contract/registry-store.contract";

registryStoreContract("memory", () => new MemoryRegistryStore());

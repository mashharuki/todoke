import { MemoryFundingStore } from "../../src/settlement/store";
import { creatingUnitContract, fundingStoreContract } from "../contract/funding-store.contract";

fundingStoreContract("memory", (clock) => new MemoryFundingStore(() => clock.now));
creatingUnitContract("memory", () => new MemoryFundingStore());

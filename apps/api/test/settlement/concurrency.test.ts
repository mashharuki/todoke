import { MemoryFundingStore } from "../../src/settlement/store";
import { concurrentSettlementContract } from "../contract/concurrent-settlement.contract";

concurrentSettlementContract("memory", (now) => new MemoryFundingStore(() => now));

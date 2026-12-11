import { MemoryFundingStore } from "../../src/settlement/store";
import { fundingRecoveryContract } from "../contract/funding-recovery.contract";

fundingRecoveryContract("memory", (now) => new MemoryFundingStore(() => now));

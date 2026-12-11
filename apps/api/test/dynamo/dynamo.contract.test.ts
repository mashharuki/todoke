import { randomUUID } from "node:crypto";
import {
  CreateTableCommand,
  DeleteTableCommand,
  DynamoDBClient,
  waitUntilTableExists,
} from "@aws-sdk/client-dynamodb";
import { DynamoDBDocumentClient } from "@aws-sdk/lib-dynamodb";
import { afterAll, beforeAll, describe, it } from "vitest";
import { DynamoFundingStore } from "../../src/dynamo/funding-store";
import { DynamoNullifierStore } from "../../src/dynamo/nullifier-store";
import { DynamoRegistryStore } from "../../src/dynamo/registry-store";
import { DynamoRunStore } from "../../src/dynamo/run-store";
import { makeTable, type Table } from "../../src/dynamo/table";
import { concurrentSettlementContract } from "../contract/concurrent-settlement.contract";
import { fundingRecoveryContract } from "../contract/funding-recovery.contract";
import { creatingUnitContract, fundingStoreContract } from "../contract/funding-store.contract";
import { nullifierStoreContract } from "../contract/nullifier-store.contract";
import { registryStoreContract } from "../contract/registry-store.contract";
import { runStoreContract } from "../contract/run-store.contract";

/**
 * The same contract tests as the memory stores, against a real DynamoDB table.
 * Off by default (it needs AWS credentials and creates a temporary on-demand table):
 *   TODOKE_DYNAMODB_TEST=1 AWS_REGION=ap-northeast-1 pnpm --filter @todoke/api test:dynamo
 */
if (process.env.TODOKE_DYNAMODB_TEST !== "1") {
  describe("DynamoDB stores (set TODOKE_DYNAMODB_TEST=1 to run)", () => {
    it.skip("needs AWS credentials", () => undefined);
  });
} else {
  const region = process.env.AWS_REGION ?? "ap-northeast-1";
  const tableName = `todoke-test-${randomUUID().slice(0, 8)}`;
  const client = new DynamoDBClient({ region });
  const doc = DynamoDBDocumentClient.from(client, {
    marshallOptions: { removeUndefinedValues: true },
  });

  /** A store of its own: a fresh key prefix keeps the tests apart in the shared table. */
  const table = (now?: () => number): Table =>
    makeTable({ doc, name: tableName, prefix: `${randomUUID()}#`, now });

  beforeAll(async () => {
    await client.send(
      new CreateTableCommand({
        TableName: tableName,
        BillingMode: "PAY_PER_REQUEST",
        AttributeDefinitions: [
          { AttributeName: "pk", AttributeType: "S" },
          { AttributeName: "sk", AttributeType: "S" },
        ],
        KeySchema: [
          { AttributeName: "pk", KeyType: "HASH" },
          { AttributeName: "sk", KeyType: "RANGE" },
        ],
      }),
    );
    await waitUntilTableExists({ client, maxWaitTime: 120 }, { TableName: tableName });
  }, 150_000);

  afterAll(async () => {
    await client.send(new DeleteTableCommand({ TableName: tableName }));
  }, 60_000);

  nullifierStoreContract("dynamodb", (clock) => new DynamoNullifierStore(table(() => clock.now)));
  fundingStoreContract("dynamodb", (clock) => new DynamoFundingStore(table(() => clock.now)));
  creatingUnitContract("dynamodb", () => new DynamoFundingStore(table()));
  registryStoreContract("dynamodb", () => new DynamoRegistryStore(table()));
  runStoreContract("dynamodb", () => new DynamoRunStore(table()));
  concurrentSettlementContract("dynamodb", (now) => new DynamoFundingStore(table(() => now)));
  fundingRecoveryContract("dynamodb", (now) => new DynamoFundingStore(table(() => now)));
}

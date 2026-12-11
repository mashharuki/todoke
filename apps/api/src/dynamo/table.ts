import {
  ConditionalCheckFailedException,
  TransactionCanceledException,
} from "@aws-sdk/client-dynamodb";
import {
  type DynamoDBDocumentClient,
  type NativeAttributeValue,
  QueryCommand,
  type QueryCommandInput,
  TransactWriteCommand,
  type TransactWriteCommandInput,
} from "@aws-sdk/lib-dynamodb";

/**
 * Where the state lives: one table with a string partition key `pk` and sort key `sk`.
 * `prefix` goes in front of every `pk`, so tests can share one table without seeing each other.
 */
export type Table = {
  /** Built by `makeTable`, which makes it retry when other transactions hold the same items. */
  doc: DynamoDBDocumentClient;
  name: string;
  prefix: string;
  /** Unix seconds. */
  now: () => number;
};

export type Item = Record<string, NativeAttributeValue>;

/** Every item of a strongly consistent query, following the pages. */
export async function queryAll(
  t: Table,
  input: Omit<QueryCommandInput, "TableName" | "ConsistentRead" | "ExclusiveStartKey">,
): Promise<Item[]> {
  const out: Item[] = [];
  let start: Item | undefined;
  do {
    const page = await t.doc.send(
      new QueryCommand({
        ...input,
        TableName: t.name,
        ConsistentRead: true,
        ExclusiveStartKey: start,
      }),
    );
    out.push(...(page.Items ?? []));
    start = page.LastEvaluatedKey;
  } while (start);
  return out;
}

export const key = (t: Table, pk: string, sk = "META") => ({ pk: `${t.prefix}${pk}`, sk });

/** Drops the key attributes from a stored item. */
export function strip<T>(item: Item | undefined): T | undefined {
  if (!item) return undefined;
  const { pk: _pk, sk: _sk, ...rest } = item;
  return rest as T;
}

/** True when a conditional write was refused because its condition did not hold. */
export const isConditionFailure = (e: unknown): boolean =>
  e instanceof ConditionalCheckFailedException;

type Reason = { Code?: string };

/** The per-item reasons of a cancelled transaction, in the order of the request. */
export function cancellationCodes(e: unknown): string[] | undefined {
  if (!(e instanceof TransactionCanceledException)) return undefined;
  return ((e.CancellationReasons ?? []) as Reason[]).map((r) => r.Code ?? "None");
}

/** Cancellation codes that mean "other requests were touching the same items just now". */
const TRANSIENT_CODES = new Set([
  "TransactionConflict",
  "ThrottlingError",
  "ProvisionedThroughputExceeded",
]);

/** Errors thrown for the same reason by single-item requests. The SDK does not retry these. */
const TRANSIENT_ERRORS = new Set([
  "TransactionConflictException",
  "ThrottlingException",
  "ProvisionedThroughputExceededException",
  "RequestLimitExceeded",
]);

const MAX_ATTEMPTS = 12;
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const backoff = (attempt: number) => sleep(Math.random() * Math.min(400, 15 * 2 ** attempt));

/** Runs `fn` again, after a random wait, while the failure is only contention. */
async function retrying<T>(fn: () => Promise<T>, isTransient: (e: unknown) => boolean): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await fn();
    } catch (e) {
      if (!isTransient(e) || attempt >= MAX_ATTEMPTS) throw e;
      await backoff(attempt);
    }
  }
}

const isTransientError = (e: unknown) => e instanceof Error && TRANSIENT_ERRORS.has(e.name);

/**
 * True when a cancelled transaction hit contention on ANY item. Even if another item's condition
 * failed, an item that was contended has no answer yet, so the whole transaction is sent again:
 * only a cancellation with no contention in it is a final answer.
 */
const isContention = (e: unknown) =>
  cancellationCodes(e)?.some((c) => TRANSIENT_CODES.has(c)) ?? false;

/** The table, with a client that retries single requests refused because a transaction holds the item. */
export function makeTable(args: {
  doc: DynamoDBDocumentClient;
  name: string;
  prefix?: string;
  now?: () => number;
}): Table {
  const send = args.doc.send.bind(args.doc) as (command: unknown) => Promise<unknown>;
  const doc: DynamoDBDocumentClient = Object.create(args.doc, {
    send: { value: (command: unknown) => retrying(() => send(command), isTransientError) },
  });
  return {
    doc,
    name: args.name,
    prefix: args.prefix ?? "",
    now: args.now ?? (() => Math.floor(Date.now() / 1000)),
  };
}

/**
 * Sends a transaction. When it is cancelled only because other transactions were touching the
 * same items, it is sent again after a short random wait; a cancellation caused by a failed
 * condition is an answer and is thrown at once. If contention never ends, the error is thrown:
 * "could not decide" must never be reported as "the condition was false".
 */
export async function transact(t: Table, items: TransactWriteCommandInput["TransactItems"]) {
  await retrying(
    () => t.doc.send(new TransactWriteCommand({ TransactItems: items })),
    (e) => isContention(e) || isTransientError(e),
  );
}

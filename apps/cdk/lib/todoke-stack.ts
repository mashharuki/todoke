import { fileURLToPath } from "node:url";
import { CfnOutput, Duration, RemovalPolicy, Stack, type StackProps, Tags } from "aws-cdk-lib";
import { HttpApi, HttpStage } from "aws-cdk-lib/aws-apigatewayv2";
import { HttpLambdaIntegration } from "aws-cdk-lib/aws-apigatewayv2-integrations";
import { AttributeType, BillingMode, StreamViewType, Table } from "aws-cdk-lib/aws-dynamodb";
import { PolicyStatement, Role, ServicePrincipal } from "aws-cdk-lib/aws-iam";
import {
  Architecture,
  Code,
  FilterCriteria,
  FilterRule,
  Function as LambdaFunction,
  Runtime,
  StartingPosition,
} from "aws-cdk-lib/aws-lambda";
import { DynamoEventSource } from "aws-cdk-lib/aws-lambda-event-sources";
import { CfnSchedule } from "aws-cdk-lib/aws-scheduler";
import { Secret } from "aws-cdk-lib/aws-secretsmanager";
import type { Construct } from "constructs";

const omit = (env: Record<string, string>, names: string[]) =>
  Object.fromEntries(Object.entries(env).filter(([name]) => !names.includes(name)));

export type TodokeStackProps = StackProps & {
  /** Browser origins allowed to call the API (the deployed web app). */
  corsOrigins: string[];
  /** Demo: how many synthetic households may register themselves. 0 = only the operator. */
  demoSelfRegistration: number;
  /** Seconds the Escrows of a pass stay open for the shop after the pass expires, then go back. */
  settlementGraceSeconds: number;
  /** Bedrock model (or inference profile) ID for AI extraction. Empty = extraction off. */
  bedrockModelId: string;
  /** Folder with the built Lambda bundle (`pnpm --filter @todoke/cdk build:lambda`). */
  assetDir?: string;
};

/**
 * The Todoke backend: an HTTP API in front of an API Lambda, a worker Lambda started by the
 * table's stream (follow-up jobs) and by a schedule (the Keeper), and one DynamoDB table that
 * holds all state. See docs/dynamodb-state-design.md.
 */
export class TodokeStack extends Stack {
  constructor(scope: Construct, id: string, props: TodokeStackProps) {
    super(scope, id, props);
    Tags.of(this).add("project", "todoke");

    // ---- state: every pass, Escrow, receipt and run lives here, so it is never deleted with the stack
    const table = new Table(this, "State", {
      partitionKey: { name: "pk", type: AttributeType.STRING },
      sortKey: { name: "sk", type: AttributeType.STRING },
      billingMode: BillingMode.PAY_PER_REQUEST,
      timeToLiveAttribute: "ttl",
      stream: StreamViewType.NEW_IMAGE,
      pointInTimeRecoverySpecification: { pointInTimeRecoveryEnabled: true },
      removalPolicy: RemovalPolicy.RETAIN,
    });

    // ---- settings that must not be in the code
    // `ADMIN_API_TOKEN` is generated. The Testnet seeds start empty: put your own values in with
    // `aws secretsmanager put-secret-value`, then deploy again so the Lambdas pick them up.
    const apiSecret = new Secret(this, "ApiSecret", {
      description: "Todoke API: admin token (generated) and XRPL Testnet seeds (fill in)",
      generateSecretString: {
        secretStringTemplate: JSON.stringify({
          XRPL_ORACLE_SEED: "",
          XRPL_PREFECTURE_SEED: "",
          XRPL_NGO_SEED: "",
          XRPL_SETTLER_SEED: "",
        }),
        generateStringKey: "ADMIN_API_TOKEN",
        passwordLength: 40,
        excludePunctuation: true,
      },
    });
    const signingSecret = new Secret(this, "TicketSigningSecret", {
      description: "Todoke API: random input of the pass signing key (changing it voids passes)",
      generateSecretString: { passwordLength: 64, excludePunctuation: true },
    });
    const fromApiSecret = (name: string) => apiSecret.secretValueFromJson(name).unsafeUnwrap();

    const environment: Record<string, string> = {
      NODE_ENV: "production",
      TABLE_NAME: table.tableName,
      REQUIRE_ELIGIBILITY_PROOF: "1",
      DEMO_SELF_REGISTRATION: String(props.demoSelfRegistration),
      SETTLEMENT_GRACE_SECONDS: String(props.settlementGraceSeconds),
      BEDROCK_MODEL_ID: props.bedrockModelId,
      CORS_ORIGINS: props.corsOrigins.join(","),
      // The Testnet seeds and tokens are resolved by CloudFormation at deploy time, and only when
      // the function is updated. Bump `-c secretsRevision=<n>` after editing the secret.
      SECRETS_REVISION: String(this.node.tryGetContext("secretsRevision") ?? "1"),
      ADMIN_API_TOKEN: fromApiSecret("ADMIN_API_TOKEN"),
      TICKET_SIGNING_SECRET: signingSecret.secretValue.unsafeUnwrap(),
      XRPL_ORACLE_SEED: fromApiSecret("XRPL_ORACLE_SEED"),
      XRPL_PREFECTURE_SEED: fromApiSecret("XRPL_PREFECTURE_SEED"),
      XRPL_NGO_SEED: fromApiSecret("XRPL_NGO_SEED"),
      XRPL_SETTLER_SEED: fromApiSecret("XRPL_SETTLER_SEED"),
    };

    const code = Code.fromAsset(
      props.assetDir ?? fileURLToPath(new URL("../dist/lambda", import.meta.url)),
    );
    const common = { runtime: Runtime.NODEJS_24_X, architecture: Architecture.ARM_64, code };

    // ---- the API: verifies zero-knowledge proofs, so it gets the memory the measurement asked for
    const api = new LambdaFunction(this, "ApiFn", {
      ...common,
      handler: "api.handler",
      memorySize: 1769,
      timeout: Duration.seconds(29),
      environment,
    });
    table.grantReadWriteData(api);
    api.addToRolePolicy(
      new PolicyStatement({
        actions: ["bedrock:InvokeModel"],
        resources: [
          "arn:aws:bedrock:*::foundation-model/*",
          `arn:aws:bedrock:*:${this.account}:inference-profile/*`,
        ],
      }),
    );

    const httpApi = new HttpApi(this, "HttpApi", {
      createDefaultStage: false,
      defaultIntegration: new HttpLambdaIntegration("ApiIntegration", api),
    });
    new HttpStage(this, "Stage", {
      httpApi,
      stageName: "$default",
      autoDeploy: true,
      throttle: { rateLimit: 50, burstLimit: 100 },
    });

    // ---- the worker: follow-up jobs from the stream, and the Keeper on a schedule
    const worker = new LambdaFunction(this, "WorkerFn", {
      ...common,
      handler: "worker.handler",
      memorySize: 1024,
      timeout: Duration.minutes(5),
      // The worker never serves requests or signs passes: it gets neither of those secrets.
      environment: omit(environment, [
        "ADMIN_API_TOKEN",
        "TICKET_SIGNING_SECRET",
        "CORS_ORIGINS",
        "DEMO_SELF_REGISTRATION",
      ]),
    });
    table.grantReadWriteData(worker);
    worker.addEventSource(
      new DynamoEventSource(table, {
        startingPosition: StartingPosition.LATEST,
        batchSize: 1,
        retryAttempts: 3,
        filters: [
          FilterCriteria.filter({
            eventName: FilterRule.isEqual("INSERT"),
            dynamodb: { Keys: { pk: { S: FilterRule.beginsWith("JOB#") } } },
          }),
        ],
      }),
    );

    const schedulerRole = new Role(this, "KeeperRole", {
      assumedBy: new ServicePrincipal("scheduler.amazonaws.com"),
    });
    worker.grantInvoke(schedulerRole);
    new CfnSchedule(this, "Keeper", {
      description: "Returns expired, unused Escrows to the donors",
      scheduleExpression: "rate(1 minute)",
      flexibleTimeWindow: { mode: "OFF" },
      target: {
        arn: worker.functionArn,
        roleArn: schedulerRole.roleArn,
        input: JSON.stringify({ kind: "expire" }),
      },
    });

    new CfnOutput(this, "ApiUrl", { value: httpApi.apiEndpoint });
    new CfnOutput(this, "TableName", { value: table.tableName });
    new CfnOutput(this, "ApiSecretName", { value: apiSecret.secretName });
    new CfnOutput(this, "TicketSigningSecretName", { value: signingSecret.secretName });
  }
}

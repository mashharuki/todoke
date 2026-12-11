import { App } from "aws-cdk-lib";
import { TodokeStack } from "../lib/todoke-stack";

const app = new App();

// `cdk deploy -c corsOrigins=https://todoke.example -c demoSelfRegistration=64`
// (`-c bedrockModelId=...` changes the AI extraction model)
// (`-c settlementGraceSeconds=300` shortens how long units stay open after a pass expires, so a
// demo can show the return to the donors within minutes; the default is one hour)
const corsOrigins = String(app.node.tryGetContext("corsOrigins") ?? "http://localhost:5173")
  .split(",")
  .map((origin) => origin.trim())
  .filter(Boolean);

new TodokeStack(app, "TodokeStack", {
  description: "Todoke backend: HTTP API, API and worker Lambdas, DynamoDB state",
  env: { account: process.env.CDK_DEFAULT_ACCOUNT, region: "ap-northeast-1" },
  corsOrigins,
  demoSelfRegistration: Number(app.node.tryGetContext("demoSelfRegistration") ?? 64),
  settlementGraceSeconds: Number(app.node.tryGetContext("settlementGraceSeconds") ?? 3600),
  bedrockModelId: String(app.node.tryGetContext("bedrockModelId") ?? "jp.amazon.nova-2-lite-v1:0"),
});

import { Stack, type StackProps, Tags } from "aws-cdk-lib";
import type { Construct } from "constructs";

/**
 * Scaffold only. No resources are defined yet, so this stack is NOT deployable
 * as a working backend. Planned: API Gateway, Lambda, Step Functions,
 * Aurora PostgreSQL Serverless v2 (RDS Data API), EventBridge Scheduler,
 * Secrets Manager. See docs/architecture/.
 */
export class TodokeStack extends Stack {
  constructor(scope: Construct, id: string, props?: StackProps) {
    super(scope, id, props);
    Tags.of(this).add("project", "todoke");
  }
}

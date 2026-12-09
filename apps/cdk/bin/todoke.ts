import { App } from "aws-cdk-lib";
import { TodokeStack } from "../lib/todoke-stack";

const app = new App();
new TodokeStack(app, "TodokeStack", {
  // env is intentionally unset until an AWS account/region is chosen.
  description: "Todoke backend (scaffold only; no resources yet)",
});

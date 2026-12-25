import { defineRailway, github, project, service } from "railway/iac";
// This repository manages only its own resources in the environment. Other
// repositories export their own partial name.
// See https://docs.railway.com/infrastructure-as-code#multi-repo-projects
export const partial = "web";
export default defineRailway(() => {
  const web = service("web", {
    source: github("techvaults-jobs/govcollegeibadan-portal", { branch: "main", checkSuites: false }),
    // The release gate runs on Railway's own build: schema valid, types, lint
    // (errors), production build. Any failure stops the deploy and the
    // version already running stays live. Node is pinned in nixpacks.toml.
    build: { buildCommand: "npm run deploy:build", buildEnvironment: "V3", builder: "NIXPACKS" },
    // deploy:start runs the schema guard (applies additive changes, refuses
    // drops unless ALLOW_DESTRUCTIVE_SCHEMA carries the printed fingerprint),
    // then the seed (only fills in what is missing), then next start.
    start: "npm run deploy:start",
    // Queries the database: a server cut off from its data fails the check
    // and Railway keeps the previous version.
    healthcheck: "/api/health",
    healthcheckTimeout: 300,
    replicas: { "us-west2": 1 },
  });

  return project("gci-portal", {
    variables: { managed: false },
    resources: [web],
  });
});

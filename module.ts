import { appRoot } from "@prisma/composer";
import { variable } from "@prisma/composer-prisma-cloud";
import { postgres } from "@prisma/composer-prisma-cloud/orm";

import { appContract } from "./src/prisma/composer.ts";
import app from "./service.ts";

export default appRoot("server", ({ provision }) => {
  const jwtSecret = provision(variable.secret({ name: "JWT_SECRET" }));
  const database = provision(
    postgres({
      name: "database",
      contract: appContract,
      config: "./prisma.config.ts",
      targetRef: "@contract",
    }),
    { id: "database" },
  );

  provision(app, { input: { jwtSecret }, deps: { database } });
});

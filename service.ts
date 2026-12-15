import node from "@prisma/composer/node";
import { compute } from "@prisma/composer-prisma-cloud";
import { postgres } from "@prisma/composer-prisma-cloud/orm";
import { secretString } from "@prisma/composer/arktype";
import { type } from "arktype";

import { appContract } from "./src/prisma/composer.ts";

export default compute({
  name: "app",
  input: type({ jwtSecret: secretString() }),
  deps: {
    database: postgres(appContract),
  },
  build: node({ module: import.meta.url, entry: "./dist/server.mjs" }),
});

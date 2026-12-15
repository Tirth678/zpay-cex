import { node } from "@elysia/node";
import { Elysia } from "elysia";
import service from "../service.ts";
import { createAuthController } from './v1/auth/routes'
import { createExchangeModule } from './v1/exchange/routes'
import { listUsers } from "./prisma/users";

const jwtSecret = service.input().jwtSecret.expose();
const port = service.port();

const app = new Elysia({ adapter: "Bun" in globalThis ? undefined : node() })

.use(createAuthController(jwtSecret))
.use(createExchangeModule(jwtSecret))
  
.get("/", () => {
    return {
      message: "Elysia Server active on port 3000",
    };
  })

.get("/users", async ({ set }) => {
    const users = await listUsers(10).catch((error: unknown) => {
      console.error("Failed to query users:", error);
      return undefined;
    });

    if (!users) {
      set.status = 500;
      return { error: "Could not query users." };
    }

    return users;
  })

.listen({ port });

console.log(`Server running at http://localhost:${port}`);

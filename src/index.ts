import { node } from "@elysia/node";
import { Elysia } from "elysia";
import { authController } from './modules/auth/auth.controller'
import { listUsers } from "./prisma/users";

const port = 3000;

const app = new Elysia({ adapter: "Bun" in globalThis ? undefined : node() })

.use(authController)
  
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

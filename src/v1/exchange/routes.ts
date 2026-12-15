import { Elysia } from "elysia";
import jwt from "@elysiajs/jwt";
import { orderIdParams, placeOrderDto, symbolParams } from "./schema";
import {
  cancelOrder,
  ExchangeError,
  getBalances,
  getOrderBook,
  getUserOrders,
  placeOrder,
} from "./service";

export function createExchangeModule(secret: string) {
  return new Elysia({ prefix: "/exchange/v1" })
  .use(jwt({ name: "jwt", secret }))
 
.derive(async ({ headers, jwt }) => {
    const authorization = headers.authorization;
    if (!authorization?.startsWith("Bearer ")) return { userId: null as number | null };

    try {
      const payload = await jwt.verify(authorization.slice(7));
      if (!payload) return { userId: null as number | null };
      const userId = Number(payload?.sub);
      return { userId: Number.isSafeInteger(userId) && userId > 0 ? userId : null };
    } catch {
      return { userId: null as number | null };
    }
  })

  .onError(({ error, set }) => {
    if (error instanceof ExchangeError) {
      set.status = error.status;
      return { error: error.message };
    }
  })

  .post("/orders", async ({ body, userId, set }) => {
    if (userId === null) {
      set.status = 401;
      return { error: "Authentication required" };
    }
    return placeOrder(userId, body);
  }, { body: placeOrderDto })

  .get("/orders", ({ userId, set }) => {
    if (userId === null) {
      set.status = 401;
      return { error: "Authentication required" };
    }
    return getUserOrders(userId);
  })

  .delete("/orders/:id", async ({ params, userId, set }) => {
    if (userId === null) {
      set.status = 401;
      return { error: "Authentication required" };
    }
    const orderId = Number(params.id);
    if (!Number.isSafeInteger(orderId) || orderId <= 0) {
      set.status = 400;
      return { error: "Invalid order id" };
    }
    return cancelOrder(userId, orderId);
  }, { params: orderIdParams })

  .get("/depth/:symbol", ({ params, userId, set }) => {
    if (userId === null) {
      set.status = 401;
      return { error: "Authentication required" };
    }
    return getOrderBook(params.symbol);
  }, { params: symbolParams })

  .get("/balances", ({ userId, set }) => {
    if (userId === null) {
      set.status = 401;
      return { error: "Authentication required" };
    }
    return getBalances(userId);
  });
}

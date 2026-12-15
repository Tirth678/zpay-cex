import { t } from "elysia";

const MAX_INT = 2_147_483_647;

const marketFields = {
  symbol: t.String({ minLength: 1, maxLength: 20 }),
  side: t.Union([t.Literal("BUY"), t.Literal("SELL")]),
  qty: t.Integer({ minimum: 1, maximum: MAX_INT }),
};

export const placeOrderDto = t.Union([
  t.Object({ ...marketFields, type: t.Literal("LIMIT"), price: t.Integer({ minimum: 1, maximum: MAX_INT }) }),
  t.Object({ ...marketFields, type: t.Literal("MARKET") }),
]);

export const symbolParams = t.Object({
  symbol: t.String({ minLength: 1, maxLength: 20 }),
});

export const orderIdParams = t.Object({
  id: t.String({ pattern: "^[1-9][0-9]*$", maxLength: 10 }),
});

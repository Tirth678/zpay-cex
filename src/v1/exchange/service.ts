import { db } from "../../prisma/db";

export type OrderSide = "BUY" | "SELL";
export type PlaceOrderInput =
  | { symbol: string; side: OrderSide; type: "LIMIT"; price: number; qty: number }
  | { symbol: string; side: OrderSide; type: "MARKET"; qty: number };

export class ExchangeError extends Error {
  constructor(
    message: string,
    readonly status: 400 | 404 | 409,
  ) {
    super(message);
    this.name = "ExchangeError";
  }
}

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

function balanceAsset(side: OrderSide, symbol: string) {
  return side === "BUY" ? "USD" : symbol;
}

async function lockedBalance(tx: Tx, userId: number, asset: string) {
  const balance = await tx.orm.public.Balance
    .where({ userId, asset })
    .forNoKeyUpdate()
    .first();

  if (!balance) {
    throw new ExchangeError(`No ${asset} balance is configured for this account`, 409);
  }

  return balance;
}

function assertPositiveInteger(value: number, label: string) {
  if (!Number.isSafeInteger(value) || value <= 0 || value > 2_147_483_647) {
    throw new ExchangeError(`${label} must be a positive 32-bit integer`, 400);
  }
}

export async function placeOrder(userId: number, input: PlaceOrderInput) {
  if (input.type === "LIMIT") assertPositiveInteger(input.price, "price");
  assertPositiveInteger(input.qty, "qty");
  if (input.type === "LIMIT") assertPositiveInteger(input.price * input.qty, "order notional");

  return db.transaction(async (tx) => {
    const stock = await tx.orm.public.Stock
      .where({ symbol: input.symbol })
      .forNoKeyUpdate()
      .first();
    if (!stock) throw new ExchangeError("Unknown market symbol", 404);

    const opposingSide: OrderSide = input.side === "BUY" ? "SELL" : "BUY";
    const statuses = ["OPEN", "PARTIALLY_FILLED"] as const;
    const restingOrders = [];
    for (const status of statuses) {
      const matchingStatusOrders = await tx.orm.public.Order
        .where({ stockId: stock.id, side: opposingSide, type: "LIMIT", status })
        .forUpdate()
        .all();
      restingOrders.push(...matchingStatusOrders);
    }
    restingOrders.sort((a, b) => {
      const priceDiff = input.side === "BUY" ? a.price! - b.price! : b.price! - a.price!;
      return priceDiff || a.id - b.id;
    });

    let marketBuyReserve = 0;
    if (input.type === "MARKET" && input.side === "BUY") {
      let plannedQty = 0;
      for (const resting of restingOrders) {
        const restingPrice = resting.price;
        if (restingPrice === null) continue;
        const tradeQty = Math.min(resting.qty - resting.filledQty, input.qty - plannedQty);
        if (tradeQty <= 0) break;
        if (resting.userId === userId) {
          throw new ExchangeError("Market order would trade against your own resting order", 409);
        }
        marketBuyReserve += restingPrice * tradeQty;
        plannedQty += tradeQty;
        if (plannedQty === input.qty) break;
      }
      if (!Number.isSafeInteger(marketBuyReserve) || marketBuyReserve > 2_147_483_647) {
        throw new ExchangeError("Market order notional exceeds the supported balance range", 400);
      }
    }

    const reserveAsset = balanceAsset(input.side, stock.symbol);
    let reserveAmount: number;
    if (input.side === "SELL") reserveAmount = input.qty;
    else if (input.type === "MARKET") reserveAmount = marketBuyReserve;
    else reserveAmount = input.price * input.qty;
    const ownBalance = await lockedBalance(tx, userId, reserveAsset);
    if (ownBalance.available < reserveAmount) {
      throw new ExchangeError(`Insufficient available ${reserveAsset}`, 409);
    }
    await tx.orm.public.Balance.where({ id: ownBalance.id }).update({
      available: ownBalance.available - reserveAmount,
      reserved: ownBalance.reserved + reserveAmount,
    });

    const order = await tx.orm.public.Order.create({
      userId,
      stockId: stock.id,
      side: input.side,
      type: input.type,
      price: input.type === "LIMIT" ? input.price : null,
      qty: input.qty,
    });

    let filledQty = 0;
    for (const resting of restingOrders) {
      const restingPrice = resting.price;
      if (restingPrice === null) continue;
      if (input.type === "LIMIT" && (input.side === "BUY" ? restingPrice > input.price : restingPrice < input.price)) break;
      if (resting.userId === userId) {
        throw new ExchangeError("Order would trade against your own resting order", 409);
      }

      const availableOnResting = resting.qty - resting.filledQty;
      const remaining = input.qty - filledQty;
      const tradeQty = Math.min(availableOnResting, remaining);
      if (tradeQty <= 0) break;

      const executionPrice = restingPrice;
      if (input.side === "BUY") {
        const sellerBase = await lockedBalance(tx, resting.userId, stock.symbol);
        const buyerBase = await lockedBalance(tx, userId, stock.symbol);
        const sellerQuote = await lockedBalance(tx, resting.userId, "USD");
        const buyerQuote = await lockedBalance(tx, userId, "USD");
        const quoteCost = executionPrice * tradeQty;
        const buyerReservedCost = input.type === "LIMIT" ? input.price * tradeQty : quoteCost;

        if (sellerBase.reserved < tradeQty || buyerQuote.reserved < buyerReservedCost) {
          throw new ExchangeError("Balance reservation is inconsistent with the open order", 409);
        }
        await tx.orm.public.Balance.where({ id: sellerBase.id }).update({ reserved: sellerBase.reserved - tradeQty });
        await tx.orm.public.Balance.where({ id: buyerBase.id }).update({ available: buyerBase.available + tradeQty });
        await tx.orm.public.Balance.where({ id: sellerQuote.id }).update({ available: sellerQuote.available + quoteCost });
        await tx.orm.public.Balance.where({ id: buyerQuote.id }).update({
          available: buyerQuote.available + (buyerReservedCost - quoteCost),
          reserved: buyerQuote.reserved - buyerReservedCost,
        });
      } else {
        const buyerQuote = await lockedBalance(tx, resting.userId, "USD");
        const sellerQuote = await lockedBalance(tx, userId, "USD");
        const buyerBase = await lockedBalance(tx, resting.userId, stock.symbol);
        const sellerBase = await lockedBalance(tx, userId, stock.symbol);
        const quoteCost = executionPrice * tradeQty;

        if (buyerQuote.reserved < quoteCost || sellerBase.reserved < tradeQty) {
          throw new ExchangeError("Balance reservation is inconsistent with the open order", 409);
        }
        await tx.orm.public.Balance.where({ id: buyerQuote.id }).update({ reserved: buyerQuote.reserved - quoteCost });
        await tx.orm.public.Balance.where({ id: buyerBase.id }).update({ available: buyerBase.available + tradeQty });
        await tx.orm.public.Balance.where({ id: sellerQuote.id }).update({ available: sellerQuote.available + quoteCost });
        await tx.orm.public.Balance.where({ id: sellerBase.id }).update({ reserved: sellerBase.reserved - tradeQty });
      }

      const restingFilledQty = resting.filledQty + tradeQty;
      await tx.orm.public.Order.where({ id: resting.id }).update({
        filledQty: restingFilledQty,
        status: restingFilledQty === resting.qty ? "FILLED" : "PARTIALLY_FILLED",
      });
      await tx.orm.public.Fill.create({
        stockId: stock.id,
        price: executionPrice,
        qty: tradeQty,
        buyOrderId: input.side === "BUY" ? order.id : resting.id,
        sellOrderId: input.side === "SELL" ? order.id : resting.id,
      });
      filledQty += tradeQty;
      if (filledQty === input.qty) break;
    }

    const complete = filledQty === input.qty;
    const status = complete
      ? "FILLED"
      : input.type === "MARKET"
        ? "CANCELLED"
        : filledQty > 0
          ? "PARTIALLY_FILLED"
          : "OPEN";

    if (input.type === "MARKET" && input.side === "SELL" && filledQty < input.qty) {
      const sellerBase = await lockedBalance(tx, userId, stock.symbol);
      const unfilledQty = input.qty - filledQty;
      if (sellerBase.reserved < unfilledQty) {
        throw new ExchangeError("Balance reservation is inconsistent with the market order", 409);
      }
      await tx.orm.public.Balance.where({ id: sellerBase.id }).update({
        available: sellerBase.available + unfilledQty,
        reserved: sellerBase.reserved - unfilledQty,
      });
    }

    const updatedOrder = await tx.orm.public.Order
      .where({ id: order.id })
      .update({
        filledQty,
        status,
      });

    return updatedOrder;
  });
}

export async function cancelOrder(userId: number, orderId: number) {
  return db.transaction(async (tx) => {
    const order = await tx.orm.public.Order.where({ id: orderId }).first();
    if (!order || order.userId !== userId) throw new ExchangeError("Order not found", 404);

    const stock = await tx.orm.public.Stock.where({ id: order.stockId }).forNoKeyUpdate().first();
    if (!stock) throw new ExchangeError("Market not found", 404);
    const lockedOrder = await tx.orm.public.Order.where({ id: orderId }).forUpdate().first();
    if (!lockedOrder || lockedOrder.userId !== userId) throw new ExchangeError("Order not found", 404);
    if (lockedOrder.status === "CANCELLED" || lockedOrder.status === "FILLED") {
      throw new ExchangeError("Order is not open", 409);
    }

    const remainingQty = lockedOrder.qty - lockedOrder.filledQty;
    const asset = balanceAsset(lockedOrder.side, stock.symbol);
    const amount = lockedOrder.side === "BUY" ? lockedOrder.price! * remainingQty : remainingQty;
    const balance = await lockedBalance(tx, userId, asset);
    if (balance.reserved < amount) throw new ExchangeError("Balance reservation is inconsistent with the order", 409);

    await tx.orm.public.Balance.where({ id: balance.id }).update({
      available: balance.available + amount,
      reserved: balance.reserved - amount,
    });
    return tx.orm.public.Order.where({ id: orderId }).update({ status: "CANCELLED" });
  });
}

export async function getOrderBook(symbol: string) {
  const stock = await db.orm.public.Stock.where({ symbol }).first();
  if (!stock) throw new ExchangeError("Unknown market symbol", 404);

  const openOrders = await db.orm.public.Order
    .where({ stockId: stock.id, status: "OPEN", type: "LIMIT" })
    .all();
  const partiallyFilled = await db.orm.public.Order
    .where({ stockId: stock.id, status: "PARTIALLY_FILLED", type: "LIMIT" })
    .all();
  const levels = new Map<string, { price: number; side: OrderSide; qty: number }>();

  for (const order of [...openOrders, ...partiallyFilled]) {
    if (order.price === null) continue;
    const key = `${order.side}:${order.price}`;
    const level = levels.get(key) ?? { price: order.price, side: order.side, qty: 0 };
    level.qty += order.qty - order.filledQty;
    levels.set(key, level);
  }

  const bids = [...levels.values()].filter((level) => level.side === "BUY").sort((a, b) => b.price - a.price);
  const asks = [...levels.values()].filter((level) => level.side === "SELL").sort((a, b) => a.price - b.price);
  return { symbol: stock.symbol, bids, asks };
}

export async function getBalances(userId: number) {
  return db.orm.public.Balance.where({ userId }).all();
}

export async function getUserOrders(userId: number) {
  return db.orm.public.Order.where({ userId }).orderBy((order) => order.createdAt.desc()).all();
}

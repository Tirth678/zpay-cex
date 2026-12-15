import { filterChildren } from "@prisma/orm-framework/psl-parser/syntax";

interface Balances {
    [key: string]: number;
}

interface User {
    id: string,
    balances: Balances
}

interface Order {
    userId: number,
    price: number,
    quantity: number
}

export const TICKER = "APPLE";

const users: User[] = [{
    id: "1",
    balances: {
        "APPLE": 10,
        "USD": 120000
    }},
    {
        id: "2",
        balances: {
            "APPLE": 10,
        
    }
}];

const bids: Order[] = [];
const asks: Order[] = [];

// place a limit order
.post('/order', async ({body}) => {
    const side: string = body.side;
    const price: number = body.price;
    const quantity: number = body.quantity;
    const userId: number = body.userId

    // is this order matchable on the spot? (in first go)
    const remainQty = fillOrders(side, price, quantity, userId);

    if(remainQty == 0){
        return json({filledQty: number});
    }

    if(side == 'bid'){
        bids.push({
            userId,
            price,
            quantity: remainQty
        });
    bids.sort((a,b) => a.price < b.price ? 1 : -1); // to be sorted for fast matching
   } 
    else {
    asks.push({
        userId,
        price,
        quantity: remainQty
    })
    bids.sort((a,b) => a.price < b.price ? 1 : -1)
   }
   json({
    filledQty = quantity - remainQty;
   })
})
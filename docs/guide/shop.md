# Selling things

Discord can sell subscriptions and other products of your bot, and handles the payments. Turn it on and add products under
**Monetization** in the [developer portal](https://discord.com/developers/applications). Discord's
[overview](https://docs.discord.com/developers/monetization/overview) lists who can do that.

## Check what someone has

Every interaction already knows it, so this does not ask Discord:

```ts
import { button, row } from "aypa";

const PREMIUM = "PRODUCT_ID";

client.command({
  name: "stats",
  description: "Show detailed statistics",
  async run(interaction) {
    if (!interaction.hasProduct(PREMIUM)) {
      return interaction.reply({
        content: "This is part of Premium.",
        components: [row(button({ productId: PREMIUM }))],
        ephemeral: true,
      });
    }
    await interaction.reply("Here are your statistics.");
  },
});
```

`hasProduct()` is true if the person bought it, or if it was bought for this server. `button({ productId })` opens the
purchase window. Discord chooses its text and color.

Everywhere else, ask Discord:

```ts
const purchases = await client.fetchPurchases({ userId: "USER_ID", productIds: ["PRODUCT_ID"] });
const premium = purchases.some((purchase) => purchase.active);
```

Use `guildId` for what a server has. `client.fetchProducts()` lists what your bot sells.

## Things that are used up

For consumable products, such as 100 coins, give people what they bought and then use up the purchase. Only then can they buy
it again. `addCoins` is your own function:

```ts
client.on("purchaseCreate", async (purchase) => {
  if (purchase.productId !== "COINS_ID" || !purchase.userId) return;
  await addCoins(purchase.userId, 100);
  await purchase.consume();
});
```

The bot misses the event while it is offline. Look for purchases that were not used up yet when it starts:
`(await client.fetchPurchases()).filter((purchase) => purchase.active)`.

## Events

| Event | Argument | When |
| --- | --- | --- |
| `purchaseCreate` | `Purchase` | Someone bought or got a product |
| `purchaseUpdate` | `Purchase` | Usually because a subscription has ended |
| `purchaseDelete` | `Purchase` | The money was given back, or a test purchase was deleted |
| `subscriptionCreate`, `subscriptionUpdate`, `subscriptionDelete` | `Subscription` | A subscription was started, renewed, canceled and so on |

Use purchases to decide what people get. Subscriptions are about payments, which can be late:
`client.fetchSubscriptions(productId, userId)` tells you when the next one is.

## Try it without paying

```ts
const purchase = await client.createTestPurchase({ productId: "PRODUCT_ID", userId: "USER_ID" });
await purchase.delete();
```

Use `guildId` for subscriptions that are for a whole server. Restart Discord to see the change there.

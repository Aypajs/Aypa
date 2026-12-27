export default (client) => { client.order.push("b"); client.command({ name: "b", description: "d", run: (i) => i.reply("b") }); };

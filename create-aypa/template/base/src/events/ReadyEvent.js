import { event } from "aypa";

export default event({
  name: "ready",
  run(client) {
    console.log(`${client.user.tag} is online`);
  },
});

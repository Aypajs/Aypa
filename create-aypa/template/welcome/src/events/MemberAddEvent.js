import { event } from "aypa";

export default event({
  name: "memberAdd",
  async run(client, member) {
    // The channel for system messages, from the server's settings.
    const channelId = member.guild?.systemChannelId;
    if (channelId) await client.sendMessage(channelId, `Welcome ${member}!`);
  },
});

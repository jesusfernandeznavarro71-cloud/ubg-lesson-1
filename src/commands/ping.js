import { SlashCommandBuilder, MessageFlags } from "discord.js";

export const data = new SlashCommandBuilder()
  .setName("ping")
  .setDescription("Check that the bot is online and measure latency.");

export async function execute(interaction) {
  const sent = await interaction.reply({
    content: "Pinging...",
    flags: MessageFlags.Ephemeral,
  });
  const roundtrip = sent.createdTimestamp - interaction.createdTimestamp;
  await interaction.editReply(
    `Pong! Round-trip: ${roundtrip}ms | WebSocket: ${interaction.client.ws.ping}ms`
  );
}
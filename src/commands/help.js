import { SlashCommandBuilder, MessageFlags } from "discord.js";

export const data = new SlashCommandBuilder()
  .setName("help")
  .setDescription("List the available commands.");

export async function execute(interaction) {
  const commands = interaction.client.commands;
  const lines = [...commands.values()]
    .map((c) => `**/${c.data.name}** — ${c.data.description}`)
    .sort();

  await interaction.reply({
    content: lines.length
      ? `**Available commands**\n${lines.join("\n")}`
      : "No commands are loaded.",
    flags: MessageFlags.Ephemeral,
  });
}
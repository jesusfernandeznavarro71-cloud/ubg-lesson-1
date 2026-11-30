import "dotenv/config";
import { Client, GatewayIntentBits, Events, Collection, MessageFlags } from "discord.js";
import { readdir } from "node:fs/promises";
import { fileURLToPath, pathToFileURL } from "node:url";
import path from "node:path";
import { startKeepAlive } from "./keepalive.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const client = new Client({
  intents: [GatewayIntentBits.Guilds],
});

client.commands = new Collection();

// --- Load command modules from ./commands ---
async function loadCommands() {
  const commandsDir = path.join(__dirname, "commands");
  let files;
  try {
    files = await readdir(commandsDir);
  } catch {
    console.warn("[commands] No commands directory found; skipping.");
    return;
  }

  for (const file of files.filter((f) => f.endsWith(".js"))) {
    const mod = await import(pathToFileURL(path.join(commandsDir, file)).href);
    if (!mod.data || !mod.execute) {
      console.warn(`[commands] ${file} is missing "data" or "execute" export; skipped.`);
      continue;
    }
    client.commands.set(mod.data.name, mod);
  }
  console.log(`[commands] Loaded ${client.commands.size} command(s).`);
}

client.once(Events.ClientReady, (c) => {
  console.log(`[ready] Logged in as ${c.user.tag} (${c.user.id})`);
  console.log(`[ready] Serving ${c.guilds.cache.size} guild(s).`);
});

client.on(Events.InteractionCreate, async (interaction) => {
  if (!interaction.isChatInputCommand()) return;

  const command = client.commands.get(interaction.commandName);
  if (!command) {
    console.warn(`[interaction] Unknown command: ${interaction.commandName}`);
    return;
  }

  try {
    await command.execute(interaction);
  } catch (err) {
    console.error(`[interaction] Error in /${interaction.commandName}:`, err);
    const payload = {
      content: "There was an error while running this command.",
      flags: MessageFlags.Ephemeral,
    };
    if (interaction.replied || interaction.deferred) {
      await interaction.followUp(payload).catch(() => {});
    } else {
      await interaction.reply(payload).catch(() => {});
    }
  }
});

client.on(Events.Error, (err) => console.error("[client] Error:", err));
process.on("unhandledRejection", (err) => console.error("[unhandledRejection]", err));
process.on("uncaughtException", (err) => console.error("[uncaughtException]", err));

async function main() {
  if (!process.env.DISCORD_TOKEN) {
    console.error("[fatal] DISCORD_TOKEN is not set. Copy .env.example to .env and fill it in.");
    process.exit(1);
  }

  await loadCommands();

  // Optional keep-alive web server so free hosts (Render, etc.) get health checks
  // and the bot stays awake instead of sleeping.
  if (process.env.DISABLE_KEEPALIVE !== "true") {
    startKeepAlive();
  }

  await client.login(process.env.DISCORD_TOKEN);
}

main();